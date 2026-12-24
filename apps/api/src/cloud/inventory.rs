use super::*;
use axum::extract::Query;
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Filters {
    id: Option<Uuid>,
    q: String,
    service: String,
    region: String,
    offset: i64,
    provider: String,
    category: String,
}

pub async fn resources(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Query(f): Query<Filters>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let items:Vec<Value>=sqlx::query_scalar("SELECT resource FROM cloud_inventory WHERE org_id=$1 AND ($2::uuid IS NULL OR connection_id=$2) AND ($3='' OR resource->>'service'=$3) AND ($4='' OR resource->>'region'=$4) AND strpos(lower(resource::text),lower($5))>0 AND ($7='' OR provider=$7) AND ($8='' OR resource->>'category'=$8) ORDER BY provider,account,resource->>'service',resource->>'region',resource->>'id' LIMIT 51 OFFSET $6").bind(org).bind(f.id).bind(f.service).bind(f.region).bind(f.q).bind(f.offset.max(0)).bind(f.provider).bind(f.category).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"items":items.iter().take(50).collect::<Vec<_>>(),"more":items.len()>50}),
    ))
}
pub async fn costs(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Query(f): Query<Filters>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, FIN).await?;
    let items:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('provider',provider,'account',account,'days',costs,'updated',costs_at) FROM cloud_connections WHERE org_id=$1 AND ($2::uuid IS NULL OR id=$2) AND costs_at IS NOT NULL ORDER BY account").bind(org).bind(f.id).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!(items)))
}
