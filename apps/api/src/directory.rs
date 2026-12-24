//! Small workspace projections for the interactive client. Preserve v1 list endpoints.
use super::*;
use axum::extract::Query;

#[derive(Deserialize)]
pub struct Page {
    #[serde(default)]
    offset: u32,
    section: String,
}
pub async fn directory(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Query(page): Query<Page>,
) -> Api {
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    let team = page.section == "team";
    let projects = matches!(page.section.as_str(), "overview" | "projects");
    if !team && !projects {
        return Err(Error(400, "Unknown section"));
    }
    let admin = team && MANAGE.contains(&role.as_str());
    let result:Value=sqlx::query_scalar(r#"
    SELECT jsonb_build_object(
      'memberCount',(SELECT count(*) FROM memberships WHERE org_id=$1),
      'projectCount',(SELECT count(*) FROM projects WHERE org_id=$1),
      'pendingCount',CASE WHEN $4 THEN (SELECT count(*) FROM invitations WHERE org_id=$1 AND expires>now()) ELSE 0 END,
      'projects',COALESCE((SELECT jsonb_agg(p) FROM
       (SELECT id,name,environment,description FROM projects WHERE org_id=$1 AND $2 ORDER BY created_at,id LIMIT 50 OFFSET $5) p),'[]'),
      'people',COALESCE((SELECT jsonb_agg(m) FROM
       (SELECT id,name,email,role FROM memberships JOIN users ON id=user_id WHERE org_id=$1 AND $3 ORDER BY role,name,id LIMIT 50 OFFSET $5) m),'[]'),
      'pending',COALESCE((SELECT jsonb_agg(i) FROM
       (SELECT email,role FROM invitations WHERE org_id=$1 AND $4 AND expires>now() ORDER BY email LIMIT 50 OFFSET $5) i),'[]'))
    "#).bind(id).bind(projects).bind(team).bind(admin).bind(i64::from(page.offset)).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(result))
}
