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
 )
 SELECT jsonb_build_object(
 'unmatched_tags',coalesce((SELECT jsonb_agg(DISTINCT tag ORDER BY tag) FROM raw WHERE project_id IS NULL AND tag<>''),'[]'),
 'today',(now() AT TIME ZONE 'UTC')::date,
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('provider',provider,'account',account,'id',id,'name',name,'default_project',default_project,'costs_at',costs_at,'scanned_at',scanned_at,'findings',findings,'errors',errors) ORDER BY name) FROM cloud_connections WHERE org_id=$1),'[]'),
 'projects',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name) FROM projects WHERE org_id=$1),'[]'),
 'charges',coalesce((SELECT jsonb_agg(jsonb_build_object('provider',provider,'account',account,'date',day,'service',service,'amount',amount::text,'project',project_id,'estimated',estimated,'tag',tag)) FROM charges),'[]'),
 'budgets',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY project) FROM budget_status b WHERE org_id=$1),'[]'),
 'weekly',(SELECT weekly FROM memberships WHERE org_id=$1 AND user_id=$2),
 'last_report',(SELECT max(queued_at) FROM finops_deliveries WHERE org_id=$1 AND user_id=$2 AND event='weekly')
 )"#).bind(org).bind(uid).bind(options.summary).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(data))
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
