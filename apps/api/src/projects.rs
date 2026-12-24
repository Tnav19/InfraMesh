use super::*;
#[derive(Deserialize)]
pub struct Project {
    name: String,
    environment: String,
    #[serde(default)]
    description: String,
}
pub async fn projects(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, id, MEMBER).await?;
    let list: Vec<Value> = sqlx::query_scalar(
        "SELECT to_jsonb(p) FROM projects p WHERE org_id=$1 ORDER BY created_at",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!(list)))
}
pub async fn project(State(a): State<App>, h: HeaderMap, Path((id, p)): Path<(Uuid, Uuid)>) -> Api {
    let (mut tx, _) = access(&a, &h, id, MEMBER).await?;
    let value = sqlx::query_scalar("SELECT to_jsonb(p) FROM projects p WHERE org_id=$1 AND id=$2")
        .bind(id)
        .bind(p)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(value))
}
async fn save(mut tx: Tx, id: Uuid, p: Option<Uuid>, data: Project) -> Api {
    if data.description.len() > 2000 {
        return Err(Error(400, "Description too long"));
    }
    let q = if p.is_some() {
        "UPDATE projects SET name=$2,environment=$3,description=$4 WHERE org_id=$1 AND id=$5 RETURNING id"
    } else {
        "INSERT INTO projects(org_id,name,environment,description) VALUES($1,$2,$3,$4) RETURNING id"
    };
    let mut query = sqlx::query_scalar(q)
        .bind(id)
        .bind(check(&data.name, 100)?)
        .bind(data.environment)
        .bind(data.description);
    if let Some(pid) = p {
        query = query.bind(pid)
    }
    let pid: Uuid = query.fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":pid})))
}
pub async fn create_project(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(data): Json<Project>,
) -> Api {
    save(access(&a, &h, id, WRITE).await?.0, id, None, data).await
}
pub async fn edit_project(
    State(a): State<App>,
    h: HeaderMap,
    Path((id, p)): Path<(Uuid, Uuid)>,
    Json(data): Json<Project>,
) -> Api {
    save(access(&a, &h, id, WRITE).await?.0, id, Some(p), data).await
}
pub async fn delete_project(
    State(a): State<App>,
    h: HeaderMap,
    Path((id, p)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, _) = access(&a, &h, id, MANAGE).await?;
    let n = sqlx::query("DELETE FROM projects WHERE org_id=$1 AND id=$2")
        .bind(id)
        .bind(p)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    done(tx, n).await
}
