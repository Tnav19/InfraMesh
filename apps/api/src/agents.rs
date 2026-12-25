use super::*;
use ai::{Agent, Plan, Scope, Tool};
use axum::extract::Query;
mod changes;
pub use changes::*;

pub fn start(db: PgPool) {
    tokio::spawn(async move {
        loop {
            match sqlx::query_scalar::<_, bool>("SELECT execute_agent_change()")
                .fetch_one(&db)
                .await
            {
                Ok(true) => continue,
                Err(e) => eprintln!("Agent queue: {e}"),
                _ => {}
            }
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        }
    });
}

fn agent_name(agent: Agent) -> &'static str {
    if agent == Agent::Cloud {
        "cloud"
    } else {
        "finops"
    }
}
async fn audit(tx: &mut Tx, id: Uuid, uid: Uuid, event: &str, tool: &str) -> Api<()> {
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool) VALUES($1,$2,$3,$4)")
        .bind(id)
        .bind(uid)
        .bind(event)
        .bind(tool)
        .execute(&mut **tx)
        .await?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Question {
    message: String,
    agent: Agent,
}
#[derive(Deserialize)]
pub struct Conversation {
    agent: Agent,
}
pub async fn history(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Query(q): Query<Conversation>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    if q.agent == Agent::Finops && !finance(&role) {
        return Err(DENIED);
    }
    let mut turns:Vec<Value>=sqlx::query_scalar("SELECT response||jsonb_build_object('id',id,'question',question,'created_at',created_at) FROM agent_turns WHERE org_id=$1 AND user_id=$2 AND agent=$3 AND (NOT financial OR $4) ORDER BY created_at DESC LIMIT 30").bind(id).bind(uid).bind(agent_name(q.agent)).bind(finance(&role)).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    turns.reverse();
    Ok(Json(json!(turns)))
}
pub async fn clear(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Query(q): Query<Conversation>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, id, MEMBER).await?;
    sqlx::query("DELETE FROM agent_turns WHERE org_id=$1 AND user_id=$2 AND agent=$3")
        .bind(id)
        .bind(uid)
        .bind(agent_name(q.agent))
        .execute(&mut *tx)
        .await?;
    done(tx, 1).await
}
pub async fn chat(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(q): Json<Question>,
) -> Api {
    let uid = user(&a, &h).await?;
    let question = check(&q.message.replace(['\r', '\n', '\t'], " "), 1500)?;
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    let sandbox: bool = sqlx::query_scalar("SELECT sandbox FROM organizations WHERE id=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let agent = agent_name(q.agent);
    let prior:Option<Value>=sqlx::query_scalar("SELECT scope FROM agent_turns WHERE org_id=$1 AND user_id=$2 AND agent=$3 AND (NOT financial OR $4) ORDER BY created_at DESC LIMIT 1").bind(id).bind(uid).bind(agent).bind(finance(&role)).fetch_optional(&mut *tx).await?;
    let prior = prior.and_then(|v| serde_json::from_value::<Scope>(v).ok());
    let count:i64=sqlx::query_scalar("SELECT count(*) FROM agent_audit WHERE actor=$1 AND event='planning' AND created_at>now()-interval '1 minute'").bind(uid).fetch_one(&mut *tx).await?;
    if count >= 30 {
        return Err(Error(429, "Please wait a minute before asking again"));
    }
    billing::consume_ai_quota(&mut tx, id).await?;
    audit(&mut tx, id, uid, "planning", agent).await?;
    tx.commit().await?;
    // Never hold a membership lock or database connection while awaiting a remote model.
    let planned = tokio::time::timeout(
        std::time::Duration::from_secs(25),
        ai::plan(q.agent, &role, sandbox, &question, prior.as_ref()),
    )
    .await;
    let (mut tx, current) = access(&a, &h, id, MEMBER).await?;
    let plan = match planned {
        Ok(Ok(Some(p))) if p.tool.allowed(&current, q.agent, sandbox) => p,
        Ok(Ok(_)) => {
            audit(&mut tx, id, uid, "denied", agent).await?;
            tx.commit().await?;
            return Err(Error(
                403,
                "That tool is unavailable for this role, agent or environment",
            ));
        }
        _ => {
            audit(&mut tx, id, uid, "failed", agent).await?;
            tx.commit().await?;
            return Err(Error(
                502,
                "The planner could not choose a safe tool. Try a more specific question.",
            ));
        }
    };
    let response = run(&mut tx, id, &plan).await?;
    let turn:Uuid=sqlx::query_scalar("INSERT INTO agent_turns(org_id,user_id,agent,question,tool,scope,financial,response) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id").bind(id).bind(uid).bind(agent).bind(&question).bind(plan.tool.name()).bind(json!(&plan.scope)).bind(plan.tool.financial()).bind(&response).fetch_one(&mut *tx).await?;
    audit(&mut tx, id, uid, "read", plan.tool.name()).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":turn,"response":response})))
}

pub(crate) async fn run(tx: &mut Tx, id: Uuid, plan: &Plan) -> Api<Value> {
    let provider = &plan.scope.provider;
    let days = plan.scope.days as i32;
    let mut lines = vec![];
    let mut draft = None;
    let all = if provider.is_empty() {
        "all providers"
    } else {
        provider
    };
    let message=match plan.tool {
 Tool::Inventory=>{
 let rows:Vec<(String,String,i64)>=sqlx::query_as("SELECT provider,category,count(*) FROM control_inventory WHERE org_id=$1 AND ($2='' OR provider=$2) GROUP BY 1,2 ORDER BY 1,3 DESC,2").bind(id).bind(provider).fetch_all(&mut **tx).await?;
 let n:i64=rows.iter().map(|r|r.2).sum();
 for (p,category,num) in rows{lines.push(format!("{p} · {category} · {num}"))}
 format!("I found {n} resources across {all} in the latest inventory. Open Resources for individual names and states.")
 }
 Tool::Health=>{
 let rows:Vec<(String,String,String,String)>=sqlx::query_as("SELECT provider,name,status,coalesce(to_char(attempted AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI'),'Never') FROM cloud_connections WHERE org_id=$1 AND ($2='' OR provider=$2) ORDER BY provider,name").bind(id).bind(provider).fetch_all(&mut **tx).await?;
 let ready=rows.iter().filter(|v|v.2=="ready").count();
 for (p,name,state,at) in rows{lines.push(format!("{p} · {name} · {state} · {at}"))}
 format!("{ready} of {} accounts are ready. Times show the last sync attempt in UTC.",lines.len())
 }
 Tool::Costs|Tool::Projects=>{
 let project=plan.tool==Tool::Projects;
 let rows:Vec<(String,f64,f64)>=sqlx::query_as(r#"WITH period AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today)
 SELECT CASE WHEN $4 THEN coalesce(project,'Unallocated') ELSE provider END AS label,
 coalesce(sum(amount) FILTER(WHERE day>=today-$3::int),0)::float8,
 coalesce(sum(amount) FILTER(WHERE day<today-$3::int),0)::float8
 FROM allocated_costs CROSS JOIN period WHERE org_id=$1 AND ($2='' OR provider=$2) AND day>=today-2*$3::int AND day<today GROUP BY 1 ORDER BY 2 DESC,1"#)
 .bind(id).bind(provider).bind(days).bind(project).fetch_all(&mut **tx).await?;
 let total:f64=rows.iter().map(|r|r.1).sum();
 let last:f64=rows.iter().map(|r|r.2).sum();
 for (label,now,prev) in rows.iter().take(15){lines.push(format!("{label} · ${now:.2} vs ${prev:.2}"))}
 let driver:Option<(String,String,f64)>=sqlx::query_as("SELECT provider,service,sum(amount)::float8 FROM allocated_costs WHERE org_id=$1 AND ($2='' OR provider=$2) AND day>=(now() AT TIME ZONE 'UTC')::date-$3::int AND day<(now() AT TIME ZONE 'UTC')::date GROUP BY 1,2 ORDER BY 3 DESC LIMIT 1").bind(id).bind(provider).bind(days).fetch_optional(&mut **tx).await?;
 let stale:i64=sqlx::query_scalar("SELECT count(*) FROM cloud_connections WHERE org_id=$1 AND ($2='' OR provider=$2) AND (costs_at IS NULL OR costs_at<date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' OR errors ? 'cost' OR errors ? 'connection')").bind(id).bind(provider).fetch_one(&mut **tx).await?;
 if stale>0{lines.push(format!("{stale} account(s) have stale or unavailable billing. Totals may be incomplete."))}
 if let Some((p,service,value))=driver{
 let trend=if last>0.0{format!("{:+.1}% versus the previous {days} days",100.0*(total-last)/last)}else{"no positive comparison baseline".into()};
 let recommendation=if project&&rows.iter().any(|(k,v,_)|k=="Unallocated"&&*v>0.0){"Review unallocated charges and assign project tags."}else{"Check utilization and workload schedules before resizing."};
 format!("Spend across {all} was ${total:.2} over the last {days} complete UTC days ({trend}). The largest service was {p} {service} at ${value:.2}. {recommendation} Figures include estimates.")
 }else{format!("No charges recorded for {all} over the last {days} complete days. Check billing sync before assuming zero spend.")}
 }
 Tool::Findings=>{
 let rows:Vec<(String,String,String)>=sqlx::query_as("SELECT name,f->>'id',f->>'detail' FROM cloud_connections CROSS JOIN LATERAL jsonb_array_elements(findings) f WHERE org_id=$1 AND ($2='' OR provider=$2) ORDER BY name LIMIT 25").bind(id).bind(provider).fetch_all(&mut **tx).await?;
 for (name,r,why) in rows {lines.push(format!("{name} · {r} · {why}"))}
 "Review candidates from AWS telemetry only (up to 25). An empty list can mean missing metrics. Confirm workload ownership and recovery needs before changes.".into()
 }
 Tool::Budgets=>{
 let rows:Vec<(String,f64,f64,i32)>=sqlx::query_as("SELECT coalesce(project,'Organization'),spent::float8,cents::float8/100,threshold FROM budget_status WHERE org_id=$1 ORDER BY spent DESC").bind(id).fetch_all(&mut **tx).await?;
 let mut alerts=0;
 for (name,spend,limit,threshold) in rows{let pct=100.*spend/limit;if pct>=threshold as f64{alerts+=1}lines.push(format!("{name} · ${spend:.2} of ${limit:.2} ({pct:.1}%) · alert at {threshold}%"))}
 format!("Across all providers, {alerts} of {} monthly budgets have reached their alert level this UTC month.",lines.len())
 }
 Tool::BudgetDraft=>{draft=Some("budget");"Choose a scope, amount and alert percentage below. A second administrator must approve the exact budget before it takes effect.".into()}
 Tool::ComputeDraft=>{draft=Some("compute");"Choose a sandbox compute resource and operation below. This simulation affects inventory only and requires separate approval.".into()}
 Tool::VmPlan|Tool::StoragePlan|Tool::DatabasePlan|Tool::NetworkPlan|Tool::ContainerPlan|Tool::FunctionPlan=>format!("Open Control plane and use Plan with AI for a {} cost comparison across {all}. Review the target and request independent approval.",plan.tool.kind().unwrap_or_default()),
 Tool::Help=>"I can summarize inventory and sync health. Finance roles can compare spend, review idle resources and propose budgets. I cannot approve requests or change live cloud resources.".into()
 };
    Ok(
        json!({"message":message,"lines":lines,"tool":plan.tool,"scope":plan.scope,"model":plan.model,"draft":draft}),
    )
}
