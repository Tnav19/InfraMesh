use super::*;
pub(super) async fn access(
    a: &App,
    h: &HeaderMap,
    id: Uuid,
    allowed: &[&str],
) -> Api<(Tx, String)> {
    let uid = user(a, h).await?;
    let (tx, role) = inframesh_database::membership(&a.db, uid, id)
        .await?
        .ok_or(DENIED)?;
    if !allowed.contains(&role.as_str()) {
        return Err(DENIED);
    }
    Ok((tx, role))
}
pub(super) async fn done(tx: Tx, n: u64) -> Api {
    if n == 0 {
        return Err(Error(404, "Record not found or protected"));
    }
    tx.commit().await?;
    Ok(Json(json!({"ok":true})))
}
