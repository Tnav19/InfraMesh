use super::*;
use axum::response::sse::{Event, KeepAlive, Sse};
use std::convert::Infallible;

const INVALID_PLAN: Error = Error(400, "Invalid resource configuration");
const UNAVAILABLE: Error = Error(
    409,
    "This operation is unavailable for the selected resource, state or access mode",
);
pub(super) fn live_enabled() -> bool {
    var("ALLOW_LIVE_CLOUDS").as_deref() == Ok("true")
        && var("ALLOW_LIVE_WRITES").as_deref() == Ok("true")
        && var("APP_ENV").as_deref() != Ok("testing")
}

pub async fn types(State(a): State<App>, h: HeaderMap) -> Api {
    user(&a, &h).await?;
    let rows:Vec<Value>=sqlx::query_scalar("SELECT to_jsonb(t)||jsonb_build_object('capabilities',(SELECT jsonb_object_agg(action,live) FROM resource_capabilities WHERE kind=t.kind)) FROM resource_types t WHERE kind<>'inventory' ORDER BY kind").fetch_all(&a.db).await?;
    Ok(Json(json!(rows)))
}
pub async fn schema(State(a): State<App>, h: HeaderMap, Path(kind): Path<String>) -> Api {
    user(&a, &h).await?;
    let row:Value=sqlx::query_scalar("SELECT to_jsonb(t)||jsonb_build_object('capabilities',(SELECT jsonb_object_agg(action,live) FROM resource_capabilities WHERE kind=t.kind)) FROM resource_types t WHERE kind=$1").bind(&kind).fetch_one(&a.db).await?;
    Ok(Json(
        json!({"type":"object","additionalProperties":false,"required":["connection_id","kind","name","region","profile"],
 "properties":{"connection_id":{"type":"string","format":"uuid"},"kind":{"const":kind},"name":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,46}[a-z0-9]$"},"region":{"type":"string"},"variant":{"type":"string"},"profile":{"type":"string"},"depends_on":{"type":"string","format":"uuid"}},"catalog":row}),
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Grant {
    mode: String,
    regions: Vec<String>,
    max_resources: i32,
    max_cents: i64,
}
pub async fn grant(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, account)): Path<(Uuid, Uuid)>,
    Json(g): Json<Grant>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    if !matches!(
        g.mode.as_str(),
        "read-only" | "operations" | "provisioning" | "governance"
    ) || g.regions.len() > 30
        || !g.regions.iter().all(|s| cloud_catalog::label(s))
        || g.mode != "read-only" && g.regions.is_empty()
    {
        return Err(INVALID_PLAN);
    }
    let (mock,authorized):(bool,bool)=sqlx::query_as("SELECT mock,authorized_at IS NOT NULL AND authorized_by IS NOT NULL FROM cloud_connections WHERE id=$1 AND org_id=$2 FOR UPDATE").bind(account).bind(org).fetch_one(&mut *tx).await?;
    if !mock && g.mode != "read-only" && (!authorized || !live_enabled()) {
        return Err(DENIED);
    }
    sqlx::query("INSERT INTO governance_policies(org_id,connection_id,mode,regions,max_resources,max_cents,granted_by) VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(org_id,connection_id) DO UPDATE SET mode=excluded.mode,regions=excluded.regions,max_resources=excluded.max_resources,max_cents=excluded.max_cents,granted_by=excluded.granted_by,revision=governance_policies.revision+1").bind(org).bind(account).bind(&g.mode).bind(g.regions).bind(g.max_resources).bind(g.max_cents).bind(uid).execute(&mut *tx).await?;
    sqlx::query(
        "INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES($1,$2,$3,'access mode',$4)",
    )
    .bind(org)
    .bind(uid)
    .bind(g.mode)
    .bind(account)
    .execute(&mut *tx)
    .await?;
    done(tx, 1).await
}

pub async fn dashboard(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let data:Value=sqlx::query_scalar("SELECT jsonb_build_object('live_enabled',$3::boolean,
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'provider',c.provider,'name',c.name,'account',c.account,'mock',c.mock,'choices',coalesce((SELECT choices FROM deployment_revisions WHERE connection_id=c.id),'[]'),'policy',to_jsonb(p)) ORDER BY c.name) FROM cloud_connections c LEFT JOIN governance_policies p ON c.id=p.connection_id WHERE c.org_id=$1),'[]'),
 'resources',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM managed_resources WHERE org_id=$1 AND imported IS NULL AND state NOT IN ('deleted','requested') ORDER BY created_at DESC LIMIT 200)x),'[]'),
 'operations',coalesce((SELECT jsonb_agg(x) FROM (SELECT id,status,action,plan,resource_id,created_at,requester=$2 AS mine,result FROM cloud_operations WHERE org_id=$1 ORDER BY created_at DESC LIMIT 100)x),'[]'))").bind(org).bind(uid).bind(live_enabled()).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(data))
}

#[derive(Deserialize, Serialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct RequestPlan {
    connection_id: Option<Uuid>,
    kind: Option<String>,
    region: Option<String>,
    name: Option<String>,
    profile: Option<String>,
    action: Option<String>,
    tags: Option<Value>,
    depends_on: Option<Uuid>,
    recovery_point: Option<Uuid>,
    stack: bool,
    variant: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    workload: Option<releases::Workload>,
}

pub async fn create(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(q): Json<RequestPlan>,
) -> Api {
    submit(a, h, org, None, "create", q).await
}
pub async fn configure(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(q): Json<RequestPlan>,
) -> Api {
    submit(a, h, org, Some(id), "configure", q).await
}
pub async fn delete(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    submit(a, h, org, Some(id), "delete", RequestPlan::default()).await
}
pub async fn action(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(mut q): Json<RequestPlan>,
) -> Api {
    let act = q.action.take().ok_or(INVALID_PLAN)?;
    if !matches!(
        act.as_str(),
        "start" | "stop" | "restart" | "resize" | "release"
    ) {
        return Err(INVALID_PLAN);
    }
    submit(a, h, org, Some(id), &act, q).await
}
async fn submit(
    a: App,
    h: HeaderMap,
    org: Uuid,
    id: Option<Uuid>,
    action: &str,
    q: RequestPlan,
) -> Api {
    let uid = user(&a, &h).await?;
    let key = h
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or(Error(400, "Provide a UUID Idempotency-Key"))?;
    let hash = digest(&json!([id, action, q]).to_string());
    let (mut tx, _) = access(&a, &h, org, WRITE).await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    let existing:Option<(Uuid,Vec<u8>,Uuid)>=sqlx::query_as("SELECT id,request_hash,resource_id FROM cloud_operations WHERE org_id=$1 AND requester=$2 AND request_key=$3").bind(org).bind(uid).bind(key).fetch_optional(&mut *tx).await?;
    if let Some((op, seen, rid)) = existing {
        if hash != seen {
            return Err(Error(
                409,
                "Idempotency key reused with a different request",
            ));
        }
        return Ok(Json(json!({"id":op,"resource_id":rid})));
    }
    if q.action.is_some()
        || q.tags.is_some() != (action == "configure")
        || q.profile.is_some() != matches!(action, "create" | "resize")
    {
        return Err(INVALID_PLAN);
    }
    let rid = id.unwrap_or_else(Uuid::new_v4);
    let (account, kind, name, region, old, state, version, previous): (
        Uuid,
        String,
        String,
        String,
        String,
        String,
        i64,
        i64,
    ) = if id.is_some() {
        if q.connection_id.is_some()
            || q.kind.is_some()
            || q.name.is_some()
            || q.region.is_some()
            || q.depends_on.is_some()
        {
            return Err(INVALID_PLAN);
        }
        sqlx::query_as("SELECT connection_id,kind,name,region,profile,state,version,cents FROM managed_resources WHERE org_id=$1 AND id=$2 FOR UPDATE").bind(org).bind(rid).fetch_one(&mut *tx).await?
    } else {
        (
            q.connection_id.ok_or(INVALID_PLAN)?,
            q.kind.ok_or(INVALID_PLAN)?,
            q.name.ok_or(INVALID_PLAN)?,
            q.region.ok_or(INVALID_PLAN)?,
            String::new(),
            "new".into(),
            0,
            0,
        )
    };
    let application = matches!(kind.as_str(), "container" | "function");
    if q.workload.is_some() != (application && action != "delete")
        || application
            && (q.variant.is_some()
                || q.recovery_point.is_some()
                || q.depends_on.is_some()
                || q.stack)
        || q.workload.as_ref().is_some_and(|w| !w.validate())
    {
        return Err(INVALID_PLAN);
    }
    if action != "create" && (q.stack || q.recovery_point.is_some()) {
        return Err(INVALID_PLAN);
    }
    if action == "delete"
        && sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT FROM automation_rules WHERE resource_id=$1 AND protect)",
        )
        .bind(rid)
        .fetch_one(&mut *tx)
        .await?
    {
        return Err(UNAVAILABLE);
    }
    let profile = q.profile.unwrap_or(old);
    let mut tags = q.tags.unwrap_or(json!({}));
    if !cloud_catalog::label(&name) || !cloud_catalog::valid_tags(&tags) {
        return Err(INVALID_PLAN);
    }
    let (provider,mock,mode,regions,cap,quota,revision):(String,bool,String,Vec<String>,i64,i32,i64)=sqlx::query_as(
 "SELECT c.provider,c.mock,p.mode,p.regions,p.max_cents,p.max_resources,p.revision FROM cloud_connections c JOIN governance_policies p ON p.connection_id=c.id WHERE c.id=$1 AND c.org_id=$2 FOR SHARE OF p").bind(account).bind(org).fetch_optional(&mut *tx).await?.ok_or(DENIED)?;
    let mut parameters = Value::Null;
    if application && !mock && var("ALLOW_PROVIDER_STACKS").as_deref() != Ok("true") {
        return Err(DENIED);
    }
    if let Some(ref option) = q.variant {
        if action != "create" || !cloud_catalog::label(option) {
            return Err(INVALID_PLAN);
        }
        parameters=sqlx::query_scalar("SELECT item->'parameters' FROM deployment_revisions d CROSS JOIN LATERAL jsonb_array_elements(choices) item WHERE d.connection_id=$1 AND item->>'region'=$2 AND item->>'kind'=$3 AND item->>'profile'=$4 AND item->>'variant'=$5 FOR SHARE OF d")
        .bind(account).bind(&region).bind(&kind).bind(&profile).bind(option).fetch_optional(&mut *tx).await?.ok_or(INVALID_PLAN)?;
    }
    let mut source = None;
    if let Some(point) = q.recovery_point {
        let snapshot:Value=sqlx::query_scalar("SELECT snapshot FROM recovery_points WHERE org_id=$1 AND id=$2 AND captured>now()-interval '30 days'").bind(org).bind(point).fetch_one(&mut *tx).await?;
        if snapshot["kind"] != kind || !mock {
            return Err(UNAVAILABLE);
        }
        tags = snapshot["tags"].clone();
        source = Some(snapshot);
    }
    if !policy::allows(&mode, action) || (!mock && !live_enabled()) {
        return Err(DENIED);
    }
    let profiles:Value=sqlx::query_scalar("SELECT t.profiles FROM resource_types t JOIN resource_capabilities c USING(kind) WHERE t.kind=$1 AND c.action=$2 AND (c.live OR $3)").bind(&kind).bind(action).bind(mock).fetch_optional(&mut *tx).await?.ok_or(UNAVAILABLE)?;
    if !orchestration::allowed(&state, action) || !regions.contains(&region) {
        return Err(UNAVAILABLE);
    }
    let imported = id.is_some()
        && sqlx::query_scalar::<_, bool>(
            "SELECT imported IS NOT NULL FROM managed_resources WHERE org_id=$1 AND id=$2",
        )
        .bind(org)
        .bind(rid)
        .fetch_one(&mut *tx)
        .await?;
    let cents = if imported {
        if !matches!(action, "start" | "stop") {
            return Err(UNAVAILABLE);
        }
        previous
    } else {
        cloud_catalog::estimate(&profiles, &provider, &profile).ok_or(INVALID_PLAN)?
    };
    let cents = q.workload.as_ref().map_or(cents, |w| w.estimate(cents));
    let assessments = q.workload.as_ref().map(|w| w.review(cents));
    if matches!(action, "create" | "resize" | "release") {
        let (count,total):(i64,i64)=sqlx::query_as("SELECT count(*),coalesce(sum(greatest(r.cents,(o.plan->>'monthly_cents')::bigint)),0)::bigint FROM managed_resources r LEFT JOIN cloud_operations o ON o.resource_id=r.id AND o.status IN ('pending','queued','running','reconcile') WHERE r.org_id=$1 AND r.connection_id=$2 AND r.imported IS NULL AND r.state<>'deleted'").bind(org).bind(account).fetch_one(&mut *tx).await?;
        if !policy::fits(
            count + i64::from(id.is_none()),
            total - previous + cents,
            quota,
            cap,
        ) {
            return Err(Error(
                409,
                "Account resource or estimated spend limit exceeded",
            ));
        }
    }
    if id.is_none() {
        sqlx::query("INSERT INTO managed_resources(org_id,id,connection_id,kind,name,region,profile,cents) VALUES($1,$2,$3,$4,$5,$6,$7,$8)").bind(org).bind(rid).bind(account).bind(&kind).bind(&name).bind(&region).bind(&profile).bind(cents).execute(&mut *tx).await?;
        if let Some(dep) = q.depends_on {
            let n=sqlx::query("INSERT INTO resource_dependencies SELECT $1,$2,id FROM managed_resources WHERE org_id=$1 AND id=$3 AND connection_id=$4 AND state NOT IN ('deleted','requested') AND NOT EXISTS(SELECT FROM cloud_operations WHERE resource_id=$3 AND action='delete' AND status IN ('pending','running','queued','reconcile'))").bind(org).bind(rid).bind(dep).bind(account).execute(&mut *tx).await?.rows_affected();
            if n == 0 {
                return Err(INVALID_PLAN);
            }
        }
    }
    if action=="delete" && sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT FROM resource_dependencies d JOIN managed_resources m ON m.id=d.resource_id WHERE d.depends_on=$1 AND m.state<>'deleted')").bind(rid).fetch_one(&mut *tx).await? {return Err(Error(409,"Remove dependent resources first"))}
    let plan = json!({"workload":q.workload,"assessments":assessments,"variant":q.variant,"parameters":parameters,"stack":q.stack,"recovery_point":q.recovery_point,"source":source,"provider":provider,"connection_id":account,"kind":kind,"name":name,"region":region,"profile":profile,"mock":mock,"before":state,"monthly_cents":if action=="delete"{0}else{cents},"tags":tags,"depends_on":q.depends_on});
    let op:Uuid=sqlx::query_scalar("INSERT INTO cloud_operations(org_id,resource_id,requester,request_key,request_hash,action,plan,baseline,policy_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id").bind(org).bind(rid).bind(uid).bind(key).bind(hash).bind(action).bind(&plan).bind(version).bind(revision).fetch_one(&mut *tx).await?;
    if q.stack {
        let document = json!({"terraform":{"required_version":">= 1.4.0"},"resource":{"terraform_data":{"inframesh":{"input":{"variant":q.variant,"connection_id":account,"kind":kind,"name":name,"region":region,"profile":profile,"depends_on":q.depends_on,"recovery_point":q.recovery_point,"stack":true}}}}});
        sqlx::query(
            "INSERT INTO infrastructure_stacks(org_id,operation_id,document) VALUES($1,$2,$3)",
        )
        .bind(org)
        .bind(op)
        .bind(document)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"id":op,"resource_id":rid})))
}

#[derive(Deserialize)]
pub struct Decision {
    decision: String,
}
pub async fn review(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(d): Json<Decision>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, role) = access(&a, &h, org, MEMBER).await?;
    let owner:Uuid=sqlx::query_scalar("SELECT requester FROM cloud_operations WHERE org_id=$1 AND id=$2 AND status='pending' AND created_at>now()-interval '24 hours' FOR UPDATE").bind(org).bind(id).fetch_optional(&mut *tx).await?.ok_or(UNAVAILABLE)?;
    let next = orchestration::decision(owner == uid, MANAGE.contains(&role.as_str()), &d.decision)
        .ok_or(DENIED)?;
    let n=sqlx::query("UPDATE cloud_operations SET reviewer=$1,status=$2,due=now(),updated_at=now() WHERE id=$3 AND org_id=$4").bind((owner!=uid).then_some(uid)).bind(next).bind(id).bind(org).execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}
async fn detail(a: App, h: HeaderMap, org: Uuid, id: Uuid, sql: &str) -> Api {
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let data: Value = sqlx::query_scalar(sql)
        .bind(org)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(data))
}
pub async fn operation(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    detail(a,h,org,id,"SELECT (to_jsonb(o)-'request_hash'-'request_key'-'lease')||jsonb_build_object('steps',(SELECT jsonb_agg(s ORDER BY s.id) FROM operation_steps s WHERE s.operation_id=o.id)) FROM cloud_operations o WHERE org_id=$1 AND id=$2").await
}
pub async fn get_resource(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    detail(a,h,org,id,"SELECT to_jsonb(m)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(s ORDER BY version) FROM resource_state_history s WHERE s.resource_id=m.id),'[]')) FROM managed_resources m WHERE org_id=$1 AND id=$2").await
}
pub async fn metrics(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    detail(a,h,org,id,"SELECT coalesce((SELECT jsonb_agg(x) FROM (SELECT metric,value,observed_at FROM resource_metrics WHERE resource_id=m.id ORDER BY observed_at DESC LIMIT 100)x),'[]') FROM managed_resources m WHERE org_id=$1 AND id=$2").await
}
pub async fn logs(State(a): State<App>, h: HeaderMap, Path((org, id)): Path<(Uuid, Uuid)>) -> Api {
    detail(a,h,org,id,"SELECT coalesce((SELECT jsonb_agg(x) FROM (SELECT action,s.status,s.message,s.created_at FROM operation_steps s JOIN cloud_operations o ON o.id=s.operation_id WHERE o.resource_id=m.id ORDER BY s.id DESC LIMIT 100)x),'[]') FROM managed_resources m WHERE org_id=$1 AND id=$2").await
}

pub async fn stream(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
) -> Result<impl IntoResponse, Error> {
    let (tx, _) = access(&a, &h, org, MEMBER).await?;
    tx.commit().await?;
    let events = futures_util::stream::unfold((a, h, 0_i64), move |(a, h, last)| async move {
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        let (mut tx, _) = access(&a, &h, org, MEMBER).await.ok()?;
        let seq: i64 =
            sqlx::query_scalar("SELECT coalesce(max(id),0) FROM operation_steps WHERE org_id=$1")
                .bind(org)
                .fetch_one(&mut *tx)
                .await
                .ok()?;
        tx.commit().await.ok()?;
        let event = if seq == last {
            Event::default().comment("keepalive")
        } else {
            Event::default().data(seq.to_string())
        };
        Some((Ok::<_, Infallible>(event), (a, h, seq)))
    });
    Ok(Sse::new(events).keep_alive(KeepAlive::default()))
}
