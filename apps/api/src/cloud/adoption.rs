//! Track discovered assets in-place without recreating them or mutating provider tags.
use super::*;
use axum::extract::Query;

pub async fn release(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    let released: bool = sqlx::query_scalar("SELECT release_import($1,$2,$3)")
        .bind(org)
        .bind(id)
        .bind(uid)
        .fetch_one(&mut *tx)
        .await?;
    if !released {
        return Err(Error(409, "Import is unavailable, protected or in use"));
    }
    done(tx, 1).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Import {
    all: bool,
    resource_id: Option<String>,
    service: Option<String>,
    region: Option<String>,
}

pub async fn adopt(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, account)): Path<(Uuid, Uuid)>,
    Json(q): Json<Import>,
) -> Api {
    if (q.all && (q.resource_id.is_some() || q.service.is_some() || q.region.is_some()))
        || (!q.all && (q.resource_id.is_none() || q.service.is_none() || q.region.is_none()))
    {
        return Err(Error(400, "Supply one complete inventory identity or all"));
    }
    let actor = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    sqlx::query_scalar::<_,Uuid>("SELECT id FROM cloud_connections WHERE id=$1 AND org_id=$2 AND inventory_at IS NOT NULL AND (mock OR authorized_by IS NOT NULL AND authorized_at IS NOT NULL) FOR SHARE").bind(account).bind(org).fetch_one(&mut *tx).await?;
    let n=sqlx::query("WITH candidates AS (
    SELECT d.*,gen_random_uuid() rid,
    CASE WHEN (provider='AWS' AND service='EC2' AND resource_id ~ '^i-[0-9a-f]{8,17}$') OR (provider='Azure' AND lower(kind)='microsoft.compute/virtualmachines') OR (provider='GCP' AND kind='compute.googleapis.com/Instance') THEN 'vm' ELSE 'inventory' END model
    FROM cloud_resources d WHERE org_id=$1 AND connection_id=$2 AND ($3 OR (resource_id=$4 AND service=$5 AND region=$6))
    AND NOT EXISTS(SELECT FROM managed_resources m WHERE m.connection_id=d.connection_id AND m.native_id=d.resource_id AND m.region=d.region AND m.state<>'deleted' AND (m.imported IS NULL OR m.imported->>'service'=d.service))
    ORDER BY service,region,resource_id LIMIT 500),
    imports AS (INSERT INTO managed_resources(org_id,id,connection_id,kind,name,region,profile,cents,state,native_id,imported,adopted_by)
    SELECT org_id,rid,connection_id,model,'import-'||rid::text,region,kind,0,
    CASE WHEN model<>'vm' THEN 'available' WHEN lower(state) IN ('deallocated','stopped','terminated') THEN 'stopped' WHEN lower(state) IN ('running','succeeded') THEN 'running' ELSE 'unknown' END,
    resource_id,jsonb_build_object('name',name,'kind',kind,'state',state,'service',service),$7 FROM candidates
    ON CONFLICT DO NOTHING RETURNING org_id,id)
    INSERT INTO agent_audit(org_id,actor,event,tool,target) SELECT org_id,$7,'imported','inventory',id FROM imports")
    .bind(org).bind(account).bind(q.all).bind(q.resource_id).bind(q.service).bind(q.region).bind(actor).execute(&mut *tx).await?.rows_affected();
    tx.commit().await?;
    Ok(Json(json!({"imported":n})))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Page {
    offset: i64,
    q: String,
}

pub async fn list(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, account)): Path<(Uuid, Uuid)>,
    Query(page): Query<Page>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let items:Vec<Value>=sqlx::query_scalar("SELECT to_jsonb(s) FROM adoption_status s WHERE org_id=$1 AND connection_id=$2 AND strpos(lower(native_id||' '||coalesce(name,imported->>'name')||' '||drift),lower($3))>0 ORDER BY created_at,id LIMIT 51 OFFSET $4").bind(org).bind(account).bind(page.q).bind(page.offset.max(0)).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"items":items.iter().take(50).collect::<Vec<_>>(),"more":items.len()>50}),
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Baseline {
    name: String,
    kind: String,
    state: String,
}
pub async fn accept(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(q): Json<Baseline>,
) -> Api {
    let actor = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    let n=sqlx::query("UPDATE managed_resources m SET imported=m.imported||jsonb_build_object('name',s.name,'kind',s.observed_kind,'state',s.observed_state),profile=s.observed_kind,
 state=CASE WHEN m.kind<>'vm' THEN 'available' WHEN lower(s.observed_state) IN ('stopped','deallocated','terminated') THEN 'stopped' WHEN lower(s.observed_state) IN ('running','succeeded') THEN 'running' ELSE 'unknown' END,
 version=m.version+1 FROM adoption_status s WHERE m.org_id=$1 AND m.id=$2 AND s.id=m.id AND s.drift='changed' AND s.name=$3 AND s.observed_kind=$4 AND s.observed_state=$5
 AND NOT EXISTS(SELECT FROM cloud_operations o WHERE o.resource_id=m.id AND o.status IN ('queued','running','pending','reconcile'))").bind(org).bind(id).bind(q.name).bind(q.kind).bind(q.state).execute(&mut *tx).await?.rows_affected();
    if n != 1 {
        return Err(Error(409, "Observation changed or operation outstanding"));
    }
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES($1,$2,'accepted drift','inventory',$3)").bind(org).bind(actor).bind(id).execute(&mut *tx).await?;
    done(tx, n).await
}
