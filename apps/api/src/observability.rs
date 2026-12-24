//! Zero-dependency readiness probe, structured request logging and Prometheus metrics.
use super::*;
use std::sync::{
    Arc,
    atomic::{AtomicU64, Ordering},
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

#[derive(Clone, Default)]
pub struct Metrics {
    requests: Arc<AtomicU64>,
    errors_5xx: Arc<AtomicU64>,
    in_flight: Arc<AtomicU64>,
    duration_ms: Arc<AtomicU64>,
}

fn secret_eq(a: &[u8], b: &[u8]) -> bool {
    let mut diff = (a.len() ^ b.len()) as u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub async fn track(State(m): State<Metrics>, req: Request, next: Next) -> Response {
    let started = Instant::now();
    let method = req.method().as_str().to_owned();
    let path = req.uri().path().to_owned();
    let request_id = req
        .headers()
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty() && s.len() <= 128 && s.bytes().all(|b| b.is_ascii_graphic()))
        .map(str::to_owned)
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    m.in_flight.fetch_add(1, Ordering::Relaxed);
    let mut res = next.run(req).await;
    m.in_flight.fetch_sub(1, Ordering::Relaxed);

    let status = res.status().as_u16();
    let elapsed_ms = started.elapsed().as_millis() as u64;
    m.requests.fetch_add(1, Ordering::Relaxed);
    m.duration_ms.fetch_add(elapsed_ms, Ordering::Relaxed);
    if status >= 500 {
        m.errors_5xx.fetch_add(1, Ordering::Relaxed);
    }

    if let Ok(val) = request_id.parse() {
        res.headers_mut().insert("x-request-id", val);
    }
    if path != "/health" && path != "/metrics" {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        println!(
            "{}",
            json!({
                "ts": ts,
                "request_id": request_id,
                "method": method,
                "path": path,
                "status": status,
                "duration_ms": elapsed_ms,
            })
        );
    }
    res
}

pub async fn ready(State(a): State<App>) -> Response {
    match sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&a.db)
        .await
    {
        Ok(_) => (
            StatusCode::OK,
            Json(json!({"status": "ready", "database": "ok"})),
        )
            .into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({"status": "degraded", "database": "unavailable"})),
        )
            .into_response(),
    }
}

pub async fn metrics(State(a): State<App>, h: HeaderMap) -> Response {
    let expected = var("METRICS_TOKEN").unwrap_or_default();
    if expected.is_empty() {
        if !matches!(var("APP_ENV").as_deref(), Ok("development") | Ok("testing")) {
            return StatusCode::FORBIDDEN.into_response();
        }
    } else {
        let provided = h
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.strip_prefix("Bearer "))
            .unwrap_or("");
        if !secret_eq(provided.as_bytes(), expected.as_bytes()) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }

    let mail_pending: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mail_queue WHERE failed_at IS NULL")
            .fetch_one(&a.jobs)
            .await
            .unwrap_or(-1);
    let mail_failed: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mail_queue WHERE failed_at IS NOT NULL")
            .fetch_one(&a.jobs)
            .await
            .unwrap_or(-1);
    let sync_failed: i64 =
        sqlx::query_scalar("SELECT count(*) FROM cloud_connections WHERE status = 'failed'")
            .fetch_one(&a.jobs)
            .await
            .unwrap_or(-1);

    let body = format!(
        "# TYPE inframesh_http_requests_total counter\n\
inframesh_http_requests_total {}\n\
# TYPE inframesh_http_errors_5xx_total counter\n\
inframesh_http_errors_5xx_total {}\n\
# TYPE inframesh_http_requests_in_flight gauge\n\
inframesh_http_requests_in_flight {}\n\
# TYPE inframesh_http_request_duration_ms_total counter\n\
inframesh_http_request_duration_ms_total {}\n\
# TYPE inframesh_mail_queue_pending gauge\n\
inframesh_mail_queue_pending {}\n\
# TYPE inframesh_mail_queue_failed gauge\n\
inframesh_mail_queue_failed {}\n\
# TYPE inframesh_cloud_sync_failed gauge\n\
inframesh_cloud_sync_failed {}\n",
        a.metrics.requests.load(Ordering::Relaxed),
        a.metrics.errors_5xx.load(Ordering::Relaxed),
        a.metrics.in_flight.load(Ordering::Relaxed),
        a.metrics.duration_ms.load(Ordering::Relaxed),
        mail_pending,
        mail_failed,
        sync_failed,
    );
    (
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            "text/plain; version=0.0.4; charset=utf-8",
        )],
        body,
    )
        .into_response()
}
