use super::*;
// Scope billing and delivery settings to the current organization.

pub fn start(db: PgPool) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(60));
        loop {
            interval.tick().await;
            if let Err(e) = sqlx::query("SELECT schedule_finops(now())")
                .execute(&db)
                .await
            {
                eprintln!("FinOps scheduler: {e}")
            }
        }
    });
}
#[derive(Deserialize)]
pub struct ReportOptions {
    #[serde(default)]
    summary: bool,
}
pub async fn dashboard(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    axum::extract::Query(options): axum::extract::Query<ReportOptions>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let data=sqlx::query_scalar(r#"
 WITH raw AS MATERIALIZED (SELECT * FROM allocated_costs WHERE org_id=$1),
 charges AS (
  SELECT provider,account,day,service,amount,project_id,estimated,tag FROM raw WHERE NOT $3
  UNION ALL
  SELECT provider,account,day,service,sum(amount),project_id,bool_or(estimated),NULL::text
  FROM raw WHERE $3 AND day >= (now() AT TIME ZONE 'UTC')::date - 30
    AND day < (now() AT TIME ZONE 'UTC')::date
  GROUP BY provider,account,day,service,project_id
 ),
 anomaly_rows AS (
  SELECT provider,service,
    coalesce(sum(amount) FILTER (WHERE day >= (now() AT TIME ZONE 'UTC')::date - 7 AND day < (now() AT TIME ZONE 'UTC')::date),0) AS recent,
    coalesce(sum(amount) FILTER (WHERE day >= (now() AT TIME ZONE 'UTC')::date - 28 AND day < (now() AT TIME ZONE 'UTC')::date - 7),0) / 3.0 AS baseline
  FROM raw
  GROUP BY provider,service
 ),
 anomalies AS (
  SELECT provider,service,round(recent,2) AS recent,round(baseline,2) AS baseline,
    round(((recent - baseline) / baseline) * 100,1) AS delta_pct
  FROM anomaly_rows
  WHERE recent >= 10 AND baseline > 0 AND recent >= baseline * 1.5
  ORDER BY (recent - baseline) DESC
  LIMIT 10
 ),
 savings AS (
  SELECT coalesce(sum(
    CASE WHEN (f->>'monthly_savings') ~ '^[0-9]+(\.[0-9]+)?$'
         THEN (f->>'monthly_savings')::numeric ELSE 0 END
  ),0) AS monthly
  FROM cloud_connections c
  CROSS JOIN LATERAL jsonb_array_elements(c.findings) f
  WHERE c.org_id=$1
 )
 SELECT jsonb_build_object(
 'unmatched_tags',coalesce((SELECT jsonb_agg(DISTINCT tag ORDER BY tag) FROM raw WHERE project_id IS NULL AND tag<>''),'[]'),
 'today',(now() AT TIME ZONE 'UTC')::date,
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('provider',provider,'account',account,'id',id,'name',name,'default_project',default_project,'costs_at',costs_at,'scanned_at',scanned_at,'findings',findings,'errors',errors) ORDER BY name) FROM cloud_connections WHERE org_id=$1),'[]'),
 'projects',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name) FROM projects WHERE org_id=$1),'[]'),
 'charges',coalesce((SELECT jsonb_agg(jsonb_build_object('provider',provider,'account',account,'date',day,'service',service,'amount',amount::text,'project',project_id,'estimated',estimated,'tag',tag)) FROM charges),'[]'),
 'budgets',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY project) FROM budget_status b WHERE org_id=$1),'[]'),
 'anomalies',coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM anomalies a),'[]'),
 'savings_monthly',round((SELECT monthly FROM savings),2),
 'weekly',(SELECT weekly FROM memberships WHERE org_id=$1 AND user_id=$2),
 'last_report',(SELECT max(queued_at) FROM finops_deliveries WHERE org_id=$1 AND user_id=$2 AND event='weekly')
 )"#).bind(org).bind(uid).bind(options.summary).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(data))
}

#[derive(Deserialize)]
pub struct ExportOptions {
    #[serde(default)]
    days: Option<i64>,
    #[serde(default)]
    provider: String,
}

fn csv_cell(value: &str, numeric: bool) -> String {
    let needs_prefix = !numeric
        && value
            .bytes()
            .next()
            .is_some_and(|b| matches!(b, b'=' | b'+' | b'-' | b'@' | b'\t' | b'\r'));
    let escaped = if needs_prefix {
        format!("'{value}")
    } else {
        value.to_owned()
    };
    if escaped.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", escaped.replace('"', "\"\""))
    } else {
        escaped
    }
}

pub async fn export_csv(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    axum::extract::Query(options): axum::extract::Query<ExportOptions>,
) -> Api<Response> {
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let days = options.days.unwrap_or(30).clamp(1, 60);
    let rows: Vec<(String, String, String, String, String, String, bool, String)> = sqlx::query_as(
        r#"
        SELECT day::text, provider, account, service, coalesce(project,'Unallocated'),
               coalesce(tag,''), coalesce(estimated,false), round(amount,4)::text
        FROM allocated_costs
        WHERE org_id=$1
          AND day >= (now() AT TIME ZONE 'UTC')::date - $2::int
          AND day < (now() AT TIME ZONE 'UTC')::date
          AND ($3='' OR provider=$3)
        ORDER BY day DESC, provider, account, service
        "#,
    )
    .bind(org)
    .bind(days as i32)
    .bind(&options.provider)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    let mut out = String::from("date,provider,account,service,project,tag,estimated,amount_usd\n");
    for (day, provider, account, service, project, tag, estimated, amount) in rows {
        out.push_str(&csv_cell(&day, false));
        out.push(',');
        out.push_str(&csv_cell(&provider, false));
        out.push(',');
        out.push_str(&csv_cell(&account, false));
        out.push(',');
        out.push_str(&csv_cell(&service, false));
        out.push(',');
        out.push_str(&csv_cell(&project, false));
        out.push(',');
        out.push_str(&csv_cell(&tag, false));
        out.push(',');
        out.push_str(if estimated { "true" } else { "false" });
        out.push(',');
        out.push_str(&csv_cell(&amount, true));
        out.push('\n');
    }

    let mut response = (StatusCode::OK, out).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        "text/csv; charset=utf-8".parse().unwrap(),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        "attachment; filename=\"inframesh-costs.csv\""
            .parse()
            .unwrap(),
    );
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::csv_cell;

    #[test]
    fn csv_neutralizes_formulas_and_quotes() {
        assert_eq!(csv_cell("=SUM(A1)", false), "'=SUM(A1)");
        assert_eq!(csv_cell("-12.34", true), "-12.34");
        assert_eq!(
            csv_cell("EC2, \"Compute\"", false),
            "\"EC2, \"\"Compute\"\"\""
        );
        assert_eq!(csv_cell("AWS", false), "AWS");
    }
}
#[derive(Deserialize)]
pub struct Budget {
    project_id: Option<Uuid>,
    cents: i64,
    threshold: i32,
}
pub async fn budget(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(b): Json<Budget>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let n=sqlx::query("INSERT INTO budgets(org_id,project_id,cents,threshold) SELECT $1,$2,$3,$4 WHERE $2::uuid IS NULL OR EXISTS(SELECT FROM projects WHERE org_id=$1 AND id=$2) ON CONFLICT(org_id,project_id) DO UPDATE SET cents=excluded.cents,threshold=excluded.threshold").bind(org).bind(b.project_id).bind(b.cents).bind(b.threshold).execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}
pub async fn delete_budget(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let n = sqlx::query("DELETE FROM budgets WHERE org_id=$1 AND id=$2")
        .bind(org)
        .bind(id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    done(tx, n).await
}
#[derive(Deserialize)]
pub struct Allocation {
    project_id: Option<Uuid>,
}
pub async fn allocate(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(b): Json<Allocation>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let n=sqlx::query("UPDATE cloud_connections SET default_project=$3 WHERE org_id=$1 AND id=$2 AND ($3::uuid IS NULL OR EXISTS(SELECT FROM projects WHERE org_id=$1 AND id=$3))").bind(org).bind(id).bind(b.project_id).execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}
#[derive(Deserialize)]
pub struct Subscription {
    weekly: bool,
}
pub async fn subscribe(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(s): Json<Subscription>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let n = sqlx::query("UPDATE memberships SET weekly=$3 WHERE org_id=$1 AND user_id=$2")
        .bind(org)
        .bind(uid)
        .bind(s.weekly)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    done(tx, n).await
}
