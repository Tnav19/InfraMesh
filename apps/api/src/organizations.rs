use super::*;
#[derive(Deserialize)]
pub struct Name {
    name: String,
}
pub async fn orgs(State(a): State<App>, h: HeaderMap) -> Api {
    let mut list: Vec<Value> = sqlx::query_scalar("SELECT * FROM my_organizations($1)")
        .bind(user(&a, &h).await?)
        .fetch_all(&a.db)
        .await?;
    for org in &mut list {
        let role = org["role"].as_str().ok_or(INTERNAL)?;
        org["permissions"] = json!({
            "owner": OWNER.contains(&role),
            "admin": MANAGE.contains(&role),
            "write": WRITE.contains(&role),
            "finance": finance(role),
            "assignable": MEMBER.iter().filter(|target|can_assign(role,target)).collect::<Vec<_>>()
        });
    }
    Ok(Json(json!(list)))
}
pub async fn create_org(State(a): State<App>, h: HeaderMap, Json(n): Json<Name>) -> Api {
    let uid = user(&a, &h).await?;
    let id: Uuid = sqlx::query_scalar("SELECT create_workspace($1,$2)")
        .bind(uid)
        .bind(check(&n.name, 100)?)
        .fetch_one(&a.db)
        .await?;
    Ok(Json(json!({"id":id})))
}
pub async fn rename(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(n): Json<Name>,
) -> Api {
    let (mut tx, _) = access(&a, &h, id, OWNER).await?;
    sqlx::query("UPDATE organizations SET name=$2 WHERE id=$1")
        .bind(id)
        .bind(check(&n.name, 100)?)
        .execute(&mut *tx)
        .await?;
    done(tx, 1).await
}
pub async fn delete_org(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, id, OWNER).await?;
    sqlx::query("DELETE FROM organizations WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    done(tx, 1).await
}
