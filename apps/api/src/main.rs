use axum::{
    Json, Router,
    extract::{Path, Request, State},
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use inframesh_auth::{digest, token};
use inframesh_database::Tx;
use inframesh_mailer as mail;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use std::env::var;
use uuid::Uuid;
mod agents;
mod auth;
mod billing;
mod cloud;
mod directory;
mod finops;
mod memberships;
mod observability;
mod organizations;
mod projects;
mod routes;
mod tenancy;
use auth::*;
use inframesh_core::*;
use memberships::*;
use organizations::*;
use projects::*;
use tenancy::*;

#[derive(Clone)]
struct App {
    vault: inframesh_auth::mfa::Vault,
    oidc: Option<auth::oidc::Config>,
    stripe: Option<billing::StripeConfig>,
    db: PgPool,
    jobs: PgPool,
    metrics: observability::Metrics,
    key: String,
    web: String,
    secure: bool,
    ttl: i64,
}

struct Error(u16, &'static str);
type Api<T = Json<Value>> = Result<T, Error>;
const DENIED: Error = Error(403, "Insufficient permissions");
const AUTH: Error = Error(401, "Please sign in");
const INVALID: Error = Error(400, "Invalid or expired link");
const INTERNAL: Error = Error(500, "Server error");
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"error":self.1})),
        )
            .into_response()
    }
}
impl From<sqlx::Error> for Error {
    fn from(e: sqlx::Error) -> Self {
        if matches!(e, sqlx::Error::RowNotFound) {
            return Error(404, "Record not found");
        }
        if let Some(d) = e.as_database_error() {
            if d.is_unique_violation() {
                return Error(409, "Record already exists");
            }
            if d.is_check_violation() {
                return Error(400, "Invalid value");
            }
        }
        eprintln!(
            "Database operation failed: {:?}",
            e.as_database_error().and_then(|d| d.code())
        );
        INTERNAL
    }
}
fn check(s: &str, n: usize) -> Api<String> {
    let s = s.trim();
    if s.is_empty() || s.len() > n || s.chars().any(char::is_control) {
        return Err(Error(400, "Invalid field length or characters"));
    }
    Ok(s.into())
}
async fn guard(req: Request, next: Next) -> Response {
    if req.method() != "GET"
        && req
            .headers()
            .get("x-inframesh")
            .and_then(|v| v.to_str().ok())
            != Some("1")
    {
        return DENIED.into_response();
    }
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    headers.insert(header::X_FRAME_OPTIONS, "DENY".parse().unwrap());
    headers.insert(header::REFERRER_POLICY, "no-referrer".parse().unwrap());
    res
}
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    if std::env::args().nth(1).as_deref() == Some("migrate") {
        let db = inframesh_database::migrate().await?;
        let mut script = include_str!("../../../scripts/provision-db-roles.sql").to_owned();
        for login in ["api", "jobs", "sync"] {
            let password = var(format!("{}_DB_PASSWORD", login.to_uppercase()))?;
            anyhow::ensure!(
                password.len() == 48 && password.bytes().all(|c| c.is_ascii_alphanumeric()),
                "Invalid runtime password format"
            );
            script = script.replace(&format!(":'{login}_password'"), &format!("'{password}'"));
        }
        let mut tx = db.begin().await?;
        sqlx::raw_sql(&script).execute(&mut *tx).await?;
        tx.commit().await?;
        db.close().await;
        return Ok(());
    }
    let key = var("JWT_SECRET")?;
    anyhow::ensure!(key.len() >= 32, "JWT_SECRET needs at least 32 bytes");
    let web = var("FRONTEND_URL")?;
    let secure = web.starts_with("https://");
    let vault = match var("MFA_ENCRYPTION_KEY") {
        Ok(value) if !value.is_empty() => inframesh_auth::mfa::Vault::from_config(&value)?,
        _ if matches!(var("APP_ENV")?.as_str(), "development" | "testing") => {
            inframesh_auth::mfa::Vault::development(&key)
        }
        _ => anyhow::bail!("A dedicated MFA_ENCRYPTION_KEY is required in production"),
    };
    let oidc = auth::oidc::Config::load()?;
    let stripe = billing::StripeConfig::load()?;
    anyhow::ensure!(
        secure || matches!(var("APP_ENV").as_deref(), Ok("development" | "testing")),
        "HTTPS required"
    );
    let inframesh_database::Pools { api: db, jobs } = inframesh_database::connect().await?;
    mail::start(jobs.clone())?;
    finops::start(jobs.clone());
    auth::security::start_cleanup(jobs.clone());
    agents::start(jobs.clone());
    let state = App {
        vault,
        oidc,
        stripe,
        db,
        jobs,
        metrics: observability::Metrics::default(),
        key,
        web,
        secure,
        ttl: var("JWT_EXPIRATION_SECONDS")?
            .parse::<i64>()?
            .clamp(30, 3600),
    };
    let app = routes::router(state);
    let listener =
        tokio::net::TcpListener::bind(format!("{}:{}", var("APP_HOST")?, var("APP_PORT")?)).await?;
    axum::serve(listener, app).await?;
    Ok(())
}
