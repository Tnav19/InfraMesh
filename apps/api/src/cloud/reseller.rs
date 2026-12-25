use super::*;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    partner: String,
    month: String,
    markup_bps: i32,
    fixed_cents: i64,
}
pub async fn draft(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(q): Json<Draft>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let month = q.month.as_bytes();
    if month.len() != 7
        || month[4] != b'-'
        || !month[..4].iter().chain(&month[5..]).all(u8::is_ascii_digit)
        || !(1..=12).contains(&q.month[5..].parse::<i32>().unwrap_or(0))
        || !(0..=5000).contains(&q.markup_bps)
        || !(0..=100000000).contains(&q.fixed_cents)
    {
        return Err(Error(400, "Invalid billing terms"));
    }
    let id:Uuid=sqlx::query_scalar("WITH period AS (SELECT ($2::text||'-01')::date d), charges AS (
 SELECT provider,account,round(sum(amount)*100)::bigint cents FROM daily_costs,period WHERE org_id=$1 AND day>=d AND day<d+interval '1 month' GROUP BY provider,account HAVING NOT bool_or(estimated)
 ), totals AS (SELECT coalesce(sum(cents),0)::bigint usage,coalesce(jsonb_agg(charges ORDER BY provider,account),'[]') items FROM charges)
 INSERT INTO reseller_statements(org_id,period,partner,markup_bps,fixed_cents,usage_cents,total_cents,items,creator)
 SELECT $1,d,$3,$4,$5,usage,usage+round(usage::numeric*$4::int/10000)::bigint+$5::bigint,items,$6 FROM totals,period WHERE d<date_trunc('month',current_date) AND d>=date '2000-01-01' AND NOT EXISTS(SELECT FROM daily_costs WHERE org_id=$1 AND day>=d AND day<d+interval '1 month' AND estimated) AND (items<>'[]'::jsonb OR $5>0)
 RETURNING id").bind(org).bind(q.month).bind(check(&q.partner,100)?).bind(q.markup_bps).bind(q.fixed_cents).bind(uid).fetch_optional(&mut *tx).await?.ok_or(Error(409,"Choose a closed period without estimates and include charges"))?;
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES($1,$2,'draft','reseller statement',$3)").bind(org).bind(uid).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    decision: String,
}
pub async fn decide(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(d): Json<Decision>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    if !matches!(d.decision.as_str(), "issued" | "void") {
        return Err(Error(400, "Invalid decision"));
    }
    let rows=sqlx::query("UPDATE reseller_statements SET status=$1,reviewer=$2 WHERE org_id=$3 AND id=$4 AND status='draft' AND creator<>$2 AND EXISTS(SELECT FROM memberships WHERE org_id=$3 AND user_id=creator AND role IN ('Owner','Admin'))").bind(&d.decision).bind(uid).bind(org).bind(id).execute(&mut *tx).await?.rows_affected();
    if rows == 0 {
        return Err(DENIED);
    }
    sqlx::query("INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES($1,$2,$3,'reseller statement',$4)").bind(org).bind(uid).bind(d.decision).bind(id).execute(&mut *tx).await?;
    done(tx, rows).await
}
