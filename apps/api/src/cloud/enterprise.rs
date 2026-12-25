use super::*;

pub async fn overview(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let data:Value=sqlx::query_scalar("SELECT jsonb_build_object(
 'rules',coalesce((SELECT jsonb_agg(x) FROM automation_rules x WHERE org_id=$1),'[]'),
 'alerts',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM security_findings WHERE org_id=$1 ORDER BY resolved NULLS FIRST,opened DESC LIMIT 100)x),'[]'),
 'points',coalesce((SELECT jsonb_agg(x) FROM (SELECT * FROM recovery_points WHERE org_id=$1 ORDER BY captured DESC LIMIT 100)x),'[]'),
 'metrics',coalesce((SELECT jsonb_agg(x) FROM (SELECT DISTINCT ON(resource_id,metric) * FROM resource_metrics WHERE org_id=$1 AND metric IN ('inventory_visible','simulated_cpu_percent','cpu_percent') ORDER BY resource_id,metric,observed_at DESC)x),'[]'),
 'stacks',coalesce((SELECT jsonb_agg(x) FROM (SELECT s.document,o.id,o.status,o.plan,o.resource_id,(m.profile<>o.plan->>'profile' OR m.state='deleted') drift FROM infrastructure_stacks s JOIN cloud_operations o ON o.id=s.operation_id JOIN managed_resources m ON m.id=o.resource_id WHERE s.org_id=$1 ORDER BY o.created_at DESC LIMIT 100)x),'[]'),
 'pending',(SELECT count(*) FROM cloud_operations WHERE org_id=$1 AND status='pending'),
 'members',(SELECT count(*) FROM memberships WHERE org_id=$1),
 'admins',(SELECT count(*) FROM memberships WHERE org_id=$1 AND role IN ('Owner','Admin')),
 'resources',(SELECT count(*) FROM managed_resources WHERE org_id=$1 AND state NOT IN ('deleted','requested')),
 'open',(SELECT count(*) FROM security_findings WHERE org_id=$1 AND resolved IS NULL))").bind(org).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(data))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Rule {
    threshold: i32,
    interval_hours: i32,
    protect: bool,
}
pub async fn save(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(rule): Json<Rule>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    if !(1..=100).contains(&rule.threshold) || !matches!(rule.interval_hours, 0 | 1 | 6 | 24) {
        return Err(Error(400, "Invalid schedule or threshold"));
    }
    sqlx::query_scalar::<_,Uuid>("SELECT id FROM managed_resources WHERE id=$1 AND org_id=$2 AND state NOT IN ('deleted','requested') FOR UPDATE").bind(id).bind(org).fetch_one(&mut *tx).await?;
    if sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT FROM cloud_operations WHERE resource_id=$1 AND action='delete' AND status IN ('pending','queued','running','reconcile'))").bind(id).fetch_one(&mut *tx).await?{return Err(Error(409,"Deletion already requested"))}
    sqlx::query("INSERT INTO automation_rules(org_id,resource_id,author,threshold,interval_hours,protect) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(resource_id) DO UPDATE SET author=excluded.author,threshold=excluded.threshold,interval_hours=excluded.interval_hours,protect=excluded.protect,due=CASE WHEN automation_rules.interval_hours=excluded.interval_hours THEN automation_rules.due ELSE now() END").bind(org).bind(id).bind(uid).bind(rule.threshold).bind(rule.interval_hours).bind(rule.protect).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES($1,$2,'updated','monitoring and protection',$3)").bind(org).bind(uid).bind(id).execute(&mut *tx).await?;
    done(tx, 1).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Prompt {
    message: String,
    #[serde(default)]
    finops: bool,
}
pub async fn suggest(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(q): Json<Prompt>,
) -> Api {
    let uid = user(&a, &h).await?;
    let prompt = check(&q.message, 500)?;
    let (mut tx, role) = access(&a, &h, org, WRITE).await?;
    let sandbox: bool = sqlx::query_scalar("SELECT sandbox FROM organizations WHERE id=$1")
        .bind(org)
        .fetch_one(&mut *tx)
        .await?;
    billing::consume_ai_quota(&mut tx, org).await?;
    if q.finops {
        if !finance(&role) {
            return Err(DENIED);
        }
        billing::consume_ai_quota(&mut tx, org).await?;
    }
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool) VALUES($1,$2,'planning','infrastructure')").bind(org).bind(uid).execute(&mut *tx).await?;
    tx.commit().await?;
    let plan = tokio::time::timeout(
        std::time::Duration::from_secs(25),
        ai::plan(ai::Agent::Cloud, &role, sandbox, &prompt, None),
    )
    .await
    .ok()
    .and_then(Result::ok)
    .flatten()
    .ok_or(Error(400, "Could not plan this request"))?;
    let kind = plan.tool.kind().ok_or(Error(
        400,
        "Ask to create a VM, database, network, container, function or storage bucket",
    ))?;
    // Hand off only the normalized scope. The second agent never sees user text.
    let review = if q.finops {
        let provider = &plan.scope.provider;
        let scope = if provider.is_empty() {
            "all providers"
        } else {
            provider.as_str()
        };
        let request = format!("Compare {scope} costs over 30 days");
        let check = tokio::time::timeout(
            std::time::Duration::from_secs(25),
            ai::plan(ai::Agent::Finops, &role, sandbox, &request, None),
        )
        .await
        .ok()
        .and_then(Result::ok)
        .flatten()
        .filter(|r| {
            r.tool == ai::Tool::Costs && r.scope.provider == *provider && r.scope.days == 30
        })
        .ok_or(Error(
            409,
            "FinOps review did not match the deployment scope",
        ))?;
        Some(check)
    } else {
        None
    };
    let (mut tx, current) = access(&a, &h, org, WRITE).await?;
    let assessment = if let Some(check) = review {
        if !finance(&current) {
            return Err(DENIED);
        }
        sqlx::query(
            "INSERT INTO agent_audit(org_id,actor,event,tool) VALUES($1,$2,'planning','costs')",
        )
        .bind(org)
        .bind(uid)
        .execute(&mut *tx)
        .await?;
        Some(crate::agents::run(&mut tx, org, &check).await?)
    } else {
        None
    };
    let options:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('connection_id',c.id,'provider',c.provider,'account',c.name,'region',region,'kind',t.kind,'profile',p.key,'monthly_cents',p.value::int) FROM cloud_connections c JOIN governance_policies g ON g.connection_id=c.id CROSS JOIN resource_types t CROSS JOIN LATERAL jsonb_each_text(t.profiles->c.provider) p CROSS JOIN LATERAL unnest(g.regions) region WHERE c.org_id=$1 AND t.kind=$2 AND ($3='' OR c.provider=$3) AND g.mode='provisioning' AND c.mock AND p.value::int<=g.max_cents ORDER BY p.value::int,c.name,region LIMIT 50").bind(org).bind(kind).bind(plan.scope.provider).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"model":plan.model,"options":options,"finops":assessment}),
    ))
}
