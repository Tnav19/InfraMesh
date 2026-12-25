//! Approval-bound service operations. Never accept native roles, endpoints or executable input.
use super::*;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Command {
    action: String,
    archive: Option<Uuid>,
    principal: Option<Uuid>,
}

pub async fn request(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(q): Json<Command>,
) -> Api {
    let actor = user(&a, &h).await?;
    let key = h
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or(Error(400, "UUID Idempotency-Key required"))?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let hash = digest(&json!(["service", id, q]).to_string());
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    let existing:Option<(Uuid,Vec<u8>)>=sqlx::query_as("SELECT id,request_hash FROM cloud_operations WHERE org_id=$1 AND requester=$2 AND request_key=$3").bind(org).bind(actor).bind(key).fetch_optional(&mut *tx).await?;
    if let Some((op, seen)) = existing {
        if hash != seen {
            return Err(Error(409, "Idempotency key reused"));
        }
        return Ok(Json(json!({"id":op,"resource_id":id})));
    }
    let action = q.action.as_str();
    let iam = matches!(action, "grant-reader" | "revoke-reader");
    let recovery = matches!(action, "restore" | "failover" | "failback");
    if (!iam && !recovery && action != "backup")
        || iam != q.principal.is_some()
        || recovery != q.archive.is_some()
    {
        return Err(Error(400, "Unsupported service plan"));
    }
    let (mut plan,version,revision,mock,kind):(Value,i64,i64,bool,String)=sqlx::query_as("SELECT jsonb_build_object('service',true,'provider',c.provider,'connection_id',c.id,'mock',c.mock,'kind',r.kind,'region',r.region,'profile',r.profile,'name',r.name,'monthly_cents',r.cents,'before',r.state),r.version,p.revision,c.mock,r.kind FROM managed_resources r JOIN cloud_connections c ON r.connection_id=c.id JOIN governance_policies p ON p.connection_id=c.id JOIN resource_capabilities cap ON cap.kind=r.kind AND cap.action=$3 WHERE r.org_id=$1 AND r.id=$2 AND r.state IN ('available','running','stopped') AND r.region=ANY(p.regions) AND p.mode=$4 AND (c.mock OR c.authorized_by IS NOT NULL AND c.authorized_at IS NOT NULL) FOR UPDATE OF r").bind(org).bind(id).bind(action).bind(if iam{"governance"}else{"provisioning"}).fetch_optional(&mut *tx).await?.ok_or(DENIED)?;
    if !mock
        && !(super::control::live_enabled()
            && var("ALLOW_SERVICE_OPERATIONS").as_deref() == Ok("true"))
    {
        return Err(DENIED);
    }
    if let Some(person) = q.principal {
        sqlx::query_scalar::<_, Uuid>(
            "SELECT user_id FROM memberships WHERE org_id=$1 AND user_id=$2",
        )
        .bind(org)
        .bind(person)
        .fetch_one(&mut *tx)
        .await?;
        plan["principal"] = json!(person);
    }
    if let Some(archive) = q.archive {
        let (source,v,policy,reference):(Uuid,i64,i64,String)=sqlx::query_as("SELECT s.id,s.version,p.revision,f.reference FROM service_receipts f JOIN managed_resources s ON s.id=f.resource_id JOIN governance_policies p ON p.connection_id=s.connection_id WHERE f.org_id=$1 AND f.operation_id=$2 AND f.action='backup' AND f.completed>now()-interval '30 days' AND s.kind=$3 AND s.id<>$4 AND p.mode='provisioning' AND NOT EXISTS(SELECT FROM cloud_operations o WHERE o.resource_id=s.id AND o.status IN ('pending','queued','running','reconcile')) FOR UPDATE OF s").bind(org).bind(archive).bind(&kind).bind(id).fetch_one(&mut *tx).await?;
        let routed: Option<Uuid> =
            sqlx::query_scalar("SELECT active_id FROM service_routes WHERE source_id=$1")
                .bind(source)
                .fetch_optional(&mut *tx)
                .await?;
        if (action == "failback" && routed != Some(id))
            || (action != "failback" && routed.is_some())
        {
            return Err(Error(409, "Unexpected routing state"));
        }
        if action!="failback" && sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT FROM service_receipts WHERE resource_id=$1 AND action IN ('restore','failover')) OR EXISTS(SELECT FROM service_routes WHERE active_id=$1 OR source_id=$1)").bind(id).fetch_one(&mut *tx).await?{return Err(Error(409,"Choose an unused recovery target"))}
        plan["archive"] = json!(archive);
        plan["source_id"] = json!(source);
        plan["source_version"] = json!(v);
        plan["source_policy"] = json!(policy);
        plan["reference"] = json!(reference);
    }
    let op:Uuid=sqlx::query_scalar("INSERT INTO cloud_operations(org_id,resource_id,requester,request_key,request_hash,action,plan,baseline,policy_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id").bind(org).bind(id).bind(actor).bind(key).bind(hash).bind(action).bind(plan).bind(version).bind(revision).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":op,"resource_id":id})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Log {
    event: String,
    severity: String,
    duration_ms: Option<i32>,
}
pub async fn ingest(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(q): Json<Log>,
) -> Api {
    let actor = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, WRITE).await?;
    if !cloud_catalog::label(&q.event)
        || !matches!(q.severity.as_str(), "info" | "warn" | "error")
        || !(0..=86400000).contains(&q.duration_ms.unwrap_or_default())
    {
        return Err(Error(400, "Invalid log event"));
    }
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,4))")
        .bind(actor.to_string())
        .execute(&mut *tx)
        .await?;
    let n=sqlx::query("INSERT INTO application_logs(org_id,resource_id,severity,event,duration_ms,actor) SELECT org_id,id,$3,$4,$5,$6 FROM managed_resources WHERE org_id=$1 AND id=$2 AND state<>'deleted' AND (SELECT count(*) FROM application_logs WHERE actor=$6 AND recorded>now()-interval '1 minute')<300").bind(org).bind(id).bind(q.severity).bind(q.event).bind(q.duration_ms).bind(actor).execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}

pub async fn report(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let data:Value=sqlx::query_scalar("SELECT jsonb_build_object(
 'receipts',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM service_receipts WHERE org_id=$1 ORDER BY completed DESC LIMIT 100)x),'[]'),
 'routes',coalesce((SELECT jsonb_agg(x) FROM service_routes x WHERE org_id=$1),'[]'),
 'bindings',coalesce((SELECT jsonb_agg(x) FROM sandbox_bindings x WHERE org_id=$1),'[]'),
 'events',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM application_logs WHERE org_id=$1 ORDER BY recorded DESC LIMIT 100)x),'[]'),
 'statements',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM reseller_statements WHERE org_id=$1 ORDER BY created_at DESC LIMIT 24)x),'[]'),
 'compliance',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'resource',r.name,'protected',coalesce(a.protect,false),'backup',EXISTS(SELECT FROM service_receipts f WHERE f.resource_id=r.id AND f.action='backup' AND f.completed>now()-interval '24 hours'),'owner',coalesce(r.tags->>'owner','')<>'','separation',EXISTS(SELECT FROM memberships m WHERE m.org_id=r.org_id AND m.role='Admin'))) FROM managed_resources r LEFT JOIN automation_rules a ON a.resource_id=r.id WHERE r.org_id=$1 AND r.state NOT IN ('requested','deleted')),'[]'))").bind(org).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(data))
}
