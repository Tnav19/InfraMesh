use super::*;
pub mod oidc;
pub mod security;
#[derive(Deserialize)]
pub struct Credentials {
    email: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    password: String,
}
#[derive(Deserialize)]
pub struct Link {
    pub token: String,
}
pub fn email(s: &str) -> Api<String> {
    let e = check(s, 254)?.to_lowercase();
    if !mail::valid_recipient(&e) {
        return Err(Error(400, "Invalid email"));
    }
    Ok(e)
}
async fn limit(a: &App, e: &str) -> Api<()> {
    let hits:i32=sqlx::query_scalar("INSERT INTO auth_limits VALUES($1,1,now()+interval '10 minutes') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN auth_limits.resets<now() THEN 1 ELSE auth_limits.hits+1 END,resets=CASE WHEN auth_limits.resets<now() THEN excluded.resets ELSE auth_limits.resets END RETURNING hits").bind(e).fetch_one(&a.db).await?;
    if hits > 15 {
        return Err(Error(429, "Too many attempts. Try again in ten minutes."));
    }
    Ok(())
}
pub async fn register(State(a): State<App>, Json(c): Json<Credentials>) -> Api {
    let e = email(&c.email)?;
    let name = check(&c.name, 80)?;
    limit(&a, &e).await?;
    if !(10..=256).contains(&c.password.len()) {
        return Err(Error(400, "Password must be 10–256 bytes"));
    }
    let hash = tokio::task::spawn_blocking(move || inframesh_auth::hash_password(&c.password))
        .await
        .map_err(|_| INTERNAL)?
        .map_err(|_| INTERNAL)?;
    let mut tx = a.db.begin().await?;
    let code = token();
    sqlx::query("INSERT INTO users(name,email,password_hash,verification,expires) VALUES($1,$2,$3,$4,now()+interval '1 day')").bind(name).bind(&e).bind(hash).bind(digest(&code)).execute(&mut *tx).await?;
    mail::enqueue(&mut tx, &a.web, &e, mail::LinkKind::Verify, &code).await?;
    tx.commit().await?;
    Ok(Json(json!({"ok":true})))
}
pub async fn resend(State(a): State<App>, Json(c): Json<Credentials>) -> Api {
    let e = email(&c.email)?;
    limit(&a, &e).await?;
    let mut tx = a.db.begin().await?;
    let code = token();
    if sqlx::query("UPDATE users SET verification=$1,expires=now()+interval '1 day' WHERE email=$2 AND NOT verified").bind(digest(&code)).bind(&e).execute(&mut *tx).await?.rows_affected()>0{
 mail::enqueue(&mut tx,&a.web,&e,mail::LinkKind::Verify,&code).await?;
 }
    tx.commit().await?;
    Ok(Json(json!({"ok":true})))
}
pub async fn verify(State(a): State<App>, Json(c): Json<Link>) -> Api {
    if sqlx::query("UPDATE users SET verified=true,verification=NULL,expires=NULL WHERE verification=$1 AND expires>now()").bind(digest(&c.token)).execute(&a.db).await?.rows_affected()==0{return Err(INVALID)}
    Ok(Json(json!({"ok":true})))
}
fn cookie<'a>(h: &'a HeaderMap, name: &str) -> Api<&'a str> {
    h.get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| {
            v.split(';').find_map(|s| {
                s.trim()
                    .split_once('=')
                    .filter(|(k, _)| *k == name)
                    .map(|(_, v)| v)
            })
        })
        .ok_or(AUTH)
}
fn cookies(a: &App, access: &str, refresh: &str) -> Response {
    let mut r = Json(json!({"ok":true})).into_response();
    for (k, v, ttl) in [
        ("im_access", access, a.ttl),
        ("im_refresh", refresh, 604800),
    ] {
        let val = format!(
            "{k}={v}; HttpOnly; SameSite=Lax; Path=/api/v1; Max-Age={}{}",
            if v.is_empty() { 0 } else { ttl },
            if a.secure { "; Secure" } else { "" }
        );
        r.headers_mut()
            .append(header::SET_COOKIE, val.parse().unwrap());
    }
    r
}
fn issue(a: &App, sub: Uuid, sid: Uuid, refresh: &str) -> Api<Response> {
    let jwt = inframesh_auth::issue(a.key.as_bytes(), a.ttl, sub, sid).map_err(|_| INTERNAL)?;
    Ok(cookies(a, &jwt, refresh))
}
pub async fn login(
    State(a): State<App>,
    h: HeaderMap,
    Json(c): Json<Credentials>,
) -> Api<Response> {
    let e = email(&c.email)?;
    limit(&a, &e).await?;
    let bad = Error(401, "Incorrect email or password");
    let (id, hash, verified): (Uuid, String, bool) =
        sqlx::query_as("SELECT id,password_hash,verified FROM users WHERE email=$1")
            .bind(&e)
            .fetch_optional(&a.db)
            .await?
            .ok_or(Error(401, "Incorrect email or password"))?;
    let checked = hash.clone();
    if !tokio::task::spawn_blocking(move || inframesh_auth::verify_password(&c.password, &checked))
        .await
        .map_err(|_| INTERNAL)?
    {
        sqlx::query("INSERT INTO account_activity(user_id,event) VALUES($1,'Incorrect password')")
            .bind(id)
            .execute(&a.db)
            .await?;
        return Err(bad);
    }
    if !verified {
        return Err(Error(403, "Verify your email before signing in"));
    }
    let mut tx = a.db.begin().await?;
    sqlx::query("SELECT id FROM users WHERE id=$1 AND password_hash=$2 AND verified FOR UPDATE")
        .bind(id)
        .bind(hash)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AUTH)?;
    security::begin_login(&a, &h, tx, id, "password").await
}
pub async fn refresh(State(a): State<App>, h: HeaderMap) -> Api<Response> {
    let code = token();
    let (id,sid)=sqlx::query_as("UPDATE sessions SET refresh_hash=$1,last_used=now() WHERE refresh_hash=$2 AND expires>now() RETURNING user_id,id").bind(digest(&code)).bind(digest(cookie(&h,"im_refresh")?)).fetch_optional(&a.db).await?.ok_or(AUTH)?;
    issue(&a, id, sid, &code)
}
pub async fn logout(State(a): State<App>, h: HeaderMap) -> Api<Response> {
    if let Ok(s) = cookie(&h, "im_refresh") {
        sqlx::query("WITH removed AS (DELETE FROM sessions WHERE refresh_hash=$1 RETURNING user_id) INSERT INTO account_activity(user_id,event) SELECT user_id,'Signed out' FROM removed")
            .bind(digest(s))
            .execute(&a.db)
            .await?;
    }
    Ok(cookies(&a, "", ""))
}
pub async fn user(a: &App, h: &HeaderMap) -> Api<Uuid> {
    let (sub, sid) =
        inframesh_auth::session(a.key.as_bytes(), cookie(h, "im_access")?).map_err(|_| AUTH)?;
    sqlx::query_scalar("SELECT user_id FROM sessions WHERE id=$1 AND user_id=$2 AND expires>now()")
        .bind(sid)
        .bind(sub)
        .fetch_optional(&a.db)
        .await?
        .ok_or(AUTH)
}
pub async fn me(State(a): State<App>, h: HeaderMap) -> Api {
    Ok(Json(
        sqlx::query_scalar(
            "SELECT jsonb_build_object('id',id,'email',email,'name',name) FROM users WHERE id=$1",
        )
        .bind(user(&a, &h).await?)
        .fetch_one(&a.db)
        .await?,
    ))
}
