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
    let items: Vec<Value> = sqlx::query_scalar(
        r#"
        SELECT jsonb_build_object(
            'id', r.resource_id,
            'control_id', r.control_id,
            'name', r.name,
            'region', r.region,
            'service', r.service,
            'category', r.category,
            'kind', r.kind,
            'state', coalesce(p.state, r.state),
            'account', r.account,
            'connection', r.connection_id,
            'provider', r.provider
        )
        FROM control_inventory r
        LEFT JOIN sandbox_power p
          ON p.connection_id = r.connection_id
         AND p.region = r.region
         AND p.resource_id = r.resource_id
        WHERE r.org_id = $1
          AND ($2::uuid IS NULL OR r.connection_id = $2)
          AND ($3 = '' OR r.service = $3)
          AND ($4 = '' OR r.region = $4)
          AND ($5 = '' OR strpos(lower(r.resource_id || ' ' || r.name || ' ' || r.service || ' ' || r.kind || ' ' || r.region || ' ' || r.account || ' ' || coalesce(p.state, r.state)), lower($5)) > 0)
          AND ($7 = '' OR r.provider = $7)
          AND ($8 = '' OR r.category = $8)
        ORDER BY r.provider, r.account, r.service, r.region, r.resource_id
        LIMIT 51 OFFSET $6
        "#,
    )
    .bind(org)
    .bind(f.id)
    .bind(f.service)
    .bind(f.region)
    .bind(f.q)
    .bind(f.offset.max(0))
    .bind(f.provider)
    .bind(f.category)
    .fetch_all(&mut *tx)
    .await?;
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
