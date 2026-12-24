use super::*;
#[derive(Deserialize)]
pub struct Member {
    #[serde(default)]
    role: String,
    #[serde(default)]
    email: String,
}
pub async fn members(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    let people:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('id',id,'name',name,'email',email,'role',role) FROM memberships JOIN users ON id=user_id WHERE org_id=$1 ORDER BY role,name").bind(id).fetch_all(&mut *tx).await?;
    let pending: Vec<Value> = if MANAGE.contains(&role.as_str()) {
        sqlx::query_scalar("SELECT jsonb_build_object('email',email,'role',role) FROM invitations WHERE org_id=$1 AND expires>now() ORDER BY email").bind(id).fetch_all(&mut *tx).await?
    } else {
        vec![]
    };
    tx.commit().await?;
    Ok(Json(json!({"members":people,"pending":pending})))
}
fn assign(actor: &str, role: &str) -> Api<()> {
    if !can_assign(actor, role) {
        return Err(DENIED);
    }
    Ok(())
}
pub async fn invite(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(m): Json<Member>,
) -> Api {
    let (mut tx, role) = access(&a, &h, id, MANAGE).await?;
    assign(&role, &m.role)?;
    let e = email(&m.email)?;
    let existing_invite: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT FROM invitations WHERE org_id=$1 AND email=$2 AND expires>now())",
    )
    .bind(id)
    .bind(&e)
    .fetch_one(&mut *tx)
    .await?;
    if !existing_invite {
        billing::check_member_quota(&mut tx, id).await?;
    }
    let code = token();
    let n=sqlx::query("INSERT INTO invitations(org_id,email,role,token,expires) SELECT $1,$2,$3::text::member_role,$4,now()+interval '7 days' WHERE NOT EXISTS(SELECT 1 FROM memberships JOIN users ON user_id=id WHERE org_id=$1 AND email=$2) ON CONFLICT(org_id,email) DO UPDATE SET role=excluded.role, token=excluded.token,expires=excluded.expires WHERE invitations.role!='Admin' OR $5").bind(id).bind(&e).bind(m.role).bind(digest(&code)).bind(role=="Owner").execute(&mut *tx).await?.rows_affected();
    if n == 0 {
        return Err(Error(409, "Already a member or protected invitation"));
    }
    mail::enqueue(&mut tx, &a.web, &e, mail::LinkKind::Invite, &code).await?;
    done(tx, n).await
}
pub async fn revoke(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(m): Json<Member>,
) -> Api {
    let (mut tx, role) = access(&a, &h, id, MANAGE).await?;
    let n = sqlx::query(
        "DELETE FROM invitations WHERE org_id=$1 AND email=$2 AND (role!='Admin' OR $3)",
    )
    .bind(id)
    .bind(email(&m.email)?)
    .bind(role == "Owner")
    .execute(&mut *tx)
    .await?
    .rows_affected();
    done(tx, n).await
}
pub async fn accept(State(a): State<App>, h: HeaderMap, Json(link): Json<Link>) -> Api {
    let uid = user(&a, &h).await?;
    let id: Uuid = sqlx::query_scalar::<_, Option<Uuid>>("SELECT join_workspace($1,$2)")
        .bind(uid)
        .bind(digest(&link.token))
        .fetch_one(&a.db)
        .await?
        .ok_or(INVALID)?;
    Ok(Json(json!({"id":id})))
}
pub async fn change_role(
    State(a): State<App>,
    h: HeaderMap,
    Path((id, uid)): Path<(Uuid, Uuid)>,
    Json(m): Json<Member>,
) -> Api {
    let (mut tx, role) = access(&a, &h, id, MANAGE).await?;
    assign(&role, &m.role)?;
    let n=sqlx::query("UPDATE memberships SET role=$3::text::member_role WHERE org_id=$1 AND user_id=$2 AND role!='Owner' AND (role!='Admin' OR $4)").bind(id).bind(uid).bind(m.role).bind(role=="Owner").execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}
pub async fn remove(
    State(a): State<App>,
    h: HeaderMap,
    Path((id, uid)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, role) = access(&a, &h, id, MANAGE).await?;
    let n=sqlx::query("DELETE FROM memberships WHERE org_id=$1 AND user_id=$2 AND role!='Owner' AND (role!='Admin' OR $3)").bind(id).bind(uid).bind(role=="Owner").execute(&mut *tx).await?.rows_affected();
    done(tx, n).await
}
