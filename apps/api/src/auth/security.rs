use super::*;

const WRONG: Error = Error(403, "Invalid password or verification code");
const BAD_CODE: Error = Error(
    403,
    "Invalid or already used code. Try the next code or a recovery code.",
);

async fn event(tx: &mut Tx, uid: Uuid, name: &str) -> Api<()> {
    sqlx::query("INSERT INTO account_activity(user_id,event) VALUES($1,$2)")
        .bind(uid)
        .bind(name)
        .execute(&mut **tx)
        .await?;
    Ok(())
}
async fn password_hash(password: String) -> Api<String> {
    if !(10..=256).contains(&password.len()) {
        return Err(Error(400, "Password must be 10–256 bytes"));
    }
    tokio::task::spawn_blocking(move || inframesh_auth::hash_password(&password))
        .await
        .map_err(|_| INTERNAL)?
        .map_err(|_| INTERNAL)
}
pub async fn forgot(State(a): State<App>, Json(c): Json<Credentials>) -> Api {
    let e = email(&c.email)?;
    limit(&a, &format!("reset:{e}")).await?;
    let code = token();
    let mut tx = a.db.begin().await?;
    let uid:Option<Uuid>=sqlx::query_scalar("UPDATE users SET reset_digest=$1,reset_until=now()+interval '15 minutes' WHERE email=$2 AND verified RETURNING id").bind(digest(&code)).bind(&e).fetch_optional(&mut *tx).await?;
    if let Some(id) = uid {
        mail::enqueue(&mut tx, &a.web, &e, mail::LinkKind::Reset, &code).await?;
        event(&mut tx, id, "Password reset requested").await?;
    }
    done(tx, 1).await
}
#[derive(Deserialize)]
pub struct Reset {
    token: String,
    password: String,
}

async fn replace_password(mut tx: Tx, id: Uuid, hash: String, action: &str) -> Api {
    sqlx::query("UPDATE users SET password_hash=$2,reset_digest=NULL,reset_until=NULL,pending_secret=NULL,pending_until=NULL WHERE id=$1").bind(id).bind(hash).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM sessions WHERE user_id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM login_challenges WHERE user_id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    event(&mut tx, id, action).await?;
    done(tx, 1).await
}
pub async fn reset(State(a): State<App>, Json(c): Json<Reset>) -> Api {
    let proof = digest(&c.token);
    let id: Uuid = sqlx::query_scalar(
        "SELECT id FROM users WHERE reset_digest=$1 AND reset_until>now() AND verified",
    )
    .bind(&proof)
    .fetch_optional(&a.db)
    .await?
    .ok_or(INVALID)?;
    limit(&a, &format!("reset-finish:{id}")).await?;
    let hash = password_hash(c.password).await?;
    let mut tx = a.db.begin().await?;
    let id:Uuid=sqlx::query_scalar("SELECT id FROM users WHERE id=$1 AND reset_digest=$2 AND reset_until>clock_timestamp() FOR UPDATE").bind(id).bind(proof).fetch_optional(&mut *tx).await?.ok_or(INVALID)?;
    replace_password(tx, id, hash, "Password reset").await
}

fn session_id(a: &App, h: &HeaderMap) -> Api<Uuid> {
    inframesh_auth::session(a.key.as_bytes(), cookie(h, "im_access")?)
        .map(|x| x.1)
        .map_err(|_| AUTH)
}

#[derive(Deserialize)]
pub struct Proof {
    password: String,
    #[serde(default)]
    code: String,
    #[serde(default)]
    new_password: String,
}

// Check the password off the async executor, then lock the matching credential version.
async fn confirm(a: &App, h: &HeaderMap, password: String) -> Api<(Tx, Uuid)> {
    let uid = user(a, h).await?;
    limit(a, &format!("sensitive:{uid}")).await?;
    let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id=$1")
        .bind(uid)
        .fetch_one(&a.db)
        .await?;
    let hash = tokio::task::spawn_blocking(move || {
        inframesh_auth::verify_password(&password, &hash).then_some(hash)
    })
    .await
    .map_err(|_| INTERNAL)?
    .ok_or(WRONG)?;
    let mut tx = a.db.begin().await?;
    sqlx::query("SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE")
        .bind(uid)
        .bind(hash)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AUTH)?;
    sqlx::query("SELECT id FROM sessions WHERE id=$1 AND user_id=$2 AND expires>now() FOR SHARE")
        .bind(session_id(a, h)?)
        .bind(uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AUTH)?;
    Ok((tx, uid))
}
async fn factor(a: &App, tx: &mut Tx, uid: Uuid, input: &str) -> Api<bool> {
    let (sealed, last): (Option<Vec<u8>>, i64) =
        sqlx::query_as("SELECT mfa_secret,last_step FROM users WHERE id=$1 FOR UPDATE")
            .bind(uid)
            .fetch_one(&mut **tx)
            .await?;
    let Some(secret) = sealed else {
        return Ok(true);
    };
    let code = input.trim();
    if code.len() == 6 {
        if let Some(step) = a
            .vault
            .verify(uid, &secret, code, last)
            .map_err(|_| INTERNAL)?
        {
            sqlx::query("UPDATE users SET last_step=$2 WHERE id=$1")
                .bind(uid)
                .bind(step)
                .execute(&mut **tx)
                .await?;
            return Ok(true);
        }
    } else if code.len() == 20 {
        let used = sqlx::query("DELETE FROM recovery_codes WHERE user_id=$1 AND digest=$2")
            .bind(uid)
            .bind(digest(code))
            .execute(&mut **tx)
            .await?
            .rows_affected();
        if used == 1 {
            event(tx, uid, "Recovery code used").await?;
            return Ok(true);
        }
    }
    Ok(false)
}

pub async fn change(State(a): State<App>, h: HeaderMap, Json(c): Json<Proof>) -> Api {
    let (mut tx, uid) = confirm(&a, &h, c.password).await?;
    if !factor(&a, &mut tx, uid, &c.code).await? {
        return Err(BAD_CODE);
    }
    let hash = password_hash(c.new_password).await?;
    replace_password(tx, uid, hash, "Password changed").await
}

pub async fn enroll(State(a): State<App>, h: HeaderMap, Json(c): Json<Proof>) -> Api {
    let (mut tx, id) = confirm(&a, &h, c.password).await?;
    let (secret, sealed) = a.vault.enroll(id).map_err(|_| INTERNAL)?;
    let updated=sqlx::query("UPDATE users SET pending_secret=$1,pending_until=now()+interval '10 minutes' WHERE id=$2 AND mfa_secret IS NULL").bind(sealed).bind(id).execute(&mut *tx).await?.rows_affected();
    if updated == 0 {
        return Err(Error(409, "MFA already enabled"));
    }
    tx.commit().await?;
    Ok(Json(json!({"secret":secret})))
}

async fn invalidate_others(tx: &mut Tx, id: Uuid, sid: Uuid) -> Api<()> {
    sqlx::query("DELETE FROM sessions WHERE user_id=$1 AND id<>$2")
        .bind(id)
        .bind(sid)
        .execute(&mut **tx)
        .await?;
    sqlx::query("DELETE FROM login_challenges WHERE user_id=$1")
        .bind(id)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub async fn enable(State(a): State<App>, h: HeaderMap, Json(c): Json<Proof>) -> Api {
    let (mut tx, id) = confirm(&a, &h, c.password).await?;
    let secret:Vec<u8>=sqlx::query_scalar("SELECT pending_secret FROM users WHERE id=$1 AND pending_until>now() AND mfa_secret IS NULL").bind(id).fetch_optional(&mut *tx).await?.ok_or(INVALID)?;
    let step = a
        .vault
        .verify(id, &secret, c.code.trim(), -1)
        .map_err(|_| INTERNAL)?
        .ok_or(BAD_CODE)?;
    sqlx::query("UPDATE users SET mfa_secret=pending_secret,last_step=$2,pending_secret=NULL,pending_until=NULL,reset_digest=NULL,reset_until=NULL WHERE id=$1").bind(id).bind(step).execute(&mut *tx).await?;
    let codes: Vec<_> = (0..8).map(|_| token()[..20].to_owned()).collect();
    for code in &codes {
        sqlx::query("INSERT INTO recovery_codes(user_id,digest) VALUES($1,$2)")
            .bind(id)
            .bind(digest(code))
            .execute(&mut *tx)
            .await?;
    }
    invalidate_others(&mut tx, id, session_id(&a, &h)?).await?;
    event(&mut tx, id, "MFA enabled").await?;
    tx.commit().await?;
    Ok(Json(json!({"codes":codes})))
}

pub async fn disable(State(a): State<App>, h: HeaderMap, Json(c): Json<Proof>) -> Api {
    let (mut tx, id) = confirm(&a, &h, c.password).await?;
    if !factor(&a, &mut tx, id, &c.code).await? {
        return Err(BAD_CODE);
    }
    let n=sqlx::query("UPDATE users SET mfa_secret=NULL,last_step=-1,pending_secret=NULL,pending_until=NULL WHERE id=$1 AND mfa_secret IS NOT NULL").bind(id).execute(&mut *tx).await?.rows_affected();
    sqlx::query("DELETE FROM recovery_codes WHERE user_id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    invalidate_others(&mut tx, id, session_id(&a, &h)?).await?;
    event(&mut tx, id, "MFA disabled").await?;
    done(tx, n).await
}

pub(super) async fn begin_login(
    a: &App,
    h: &HeaderMap,
    mut tx: Tx,
    id: Uuid,
    method: &str,
) -> Api<Response> {
    let mfa: bool =
        sqlx::query_scalar("SELECT mfa_secret IS NOT NULL FROM users WHERE id=$1 FOR UPDATE")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    if mfa {
        let challenge = token();
        sqlx::query("DELETE FROM login_challenges WHERE expires<=now()")
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO login_challenges(digest,user_id,method) VALUES($1,$2,$3)")
            .bind(digest(&challenge))
            .bind(id)
            .bind(method)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(Json(json!({"challenge":challenge})).into_response());
    }
    finish(a, h, tx, id, method).await
}

async fn finish(a: &App, h: &HeaderMap, mut tx: Tx, id: Uuid, method: &str) -> Api<Response> {
    let device: String = h
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("Unknown browser")
        .chars()
        .take(200)
        .collect();
    let code = token();
    let sid=sqlx::query_scalar("INSERT INTO sessions(user_id,refresh_hash,expires,device,method) VALUES($1,$2,now()+interval '7 days',$3,$4) RETURNING id").bind(id).bind(digest(&code)).bind(device).bind(method).fetch_one(&mut *tx).await?;
    event(&mut tx, id, &format!("Signed in ({method})")).await?;
    let response = issue(a, id, sid, &code)?;
    tx.commit().await?;
    Ok(response)
}

#[derive(Deserialize)]
pub struct Challenge {
    challenge: String,
    code: String,
}
pub async fn complete(
    State(a): State<App>,
    h: HeaderMap,
    Json(c): Json<Challenge>,
) -> Api<Response> {
    let key = digest(&c.challenge);
    let mut tx = a.db.begin().await?;
    let uid:Uuid=sqlx::query_scalar("SELECT u.id FROM users u JOIN login_challenges c ON c.user_id=u.id WHERE c.digest=$1 AND u.mfa_secret IS NOT NULL FOR UPDATE OF u").bind(&key).fetch_optional(&mut *tx).await?.ok_or(INVALID)?;
    let method:String=sqlx::query_scalar("UPDATE login_challenges SET attempts=attempts+1 WHERE digest=$1 AND expires>clock_timestamp() AND attempts<5 RETURNING method").bind(&key).fetch_optional(&mut *tx).await?.ok_or(INVALID)?;
    if !factor(&a, &mut tx, uid, &c.code).await? {
        event(&mut tx, uid, "MFA challenge failed").await?;
        tx.commit().await?;
        return Err(BAD_CODE);
    }
    sqlx::query("DELETE FROM login_challenges WHERE digest=$1")
        .bind(key)
        .execute(&mut *tx)
        .await?;
    finish(&a, &h, tx, uid, &format!("{method} + MFA")).await
}

pub async fn overview(State(a): State<App>, h: HeaderMap) -> Api {
    let id = user(&a, &h).await?;
    let sid = session_id(&a, &h)?;
    let value:Value=sqlx::query_scalar("SELECT jsonb_build_object(
 'enabled',mfa_secret IS NOT NULL,
 'remaining',(SELECT count(*) FROM recovery_codes WHERE user_id=$1),
 'sessions',(SELECT jsonb_agg(jsonb_build_object('id',id,'current',id=$2,'device',device,'created',created_at,'last',last_used,'method',method) ORDER BY last_used DESC) FROM sessions WHERE user_id=$1 AND expires>now()),
 'sso',coalesce((SELECT jsonb_agg(jsonb_build_object('issuer',issuer,'subject',subject)) FROM oidc_identities WHERE user_id=$1),'[]'),
 'events',coalesce((SELECT jsonb_agg(e) FROM (SELECT event,created_at FROM account_activity WHERE user_id=$1 ORDER BY id DESC LIMIT 50)e),'[]')
 ) FROM users WHERE id=$1").bind(id).bind(sid).fetch_one(&a.db).await?;
    Ok(Json(value))
}

pub fn start_cleanup(db: PgPool) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(900));
        loop {
            interval.tick().await;
            if let Err(e) = sqlx::query_scalar::<_, i32>("SELECT cleanup_expired_auth()")
                .fetch_one(&db)
                .await
            {
                eprintln!("Auth cleanup failed: {e}");
            }
        }
    });
}

pub async fn revoke_session(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let uid = user(&a, &h).await?;
    let mut tx = a.db.begin().await?;
    let n = sqlx::query("DELETE FROM sessions WHERE user_id=$1 AND id=$2")
        .bind(uid)
        .bind(id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if n > 0 {
        event(&mut tx, uid, "Session revoked").await?;
    }
    done(tx, n).await
}
pub async fn revoke_others(State(a): State<App>, h: HeaderMap) -> Api {
    let id = user(&a, &h).await?;
    let mut tx = a.db.begin().await?;
    sqlx::query("SELECT id FROM users WHERE id=$1 FOR UPDATE")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    invalidate_others(&mut tx, id, session_id(&a, &h)?).await?;
    event(&mut tx, id, "Signed out other devices").await?;
    done(tx, 1).await
}

pub async fn unlink_sso(State(a): State<App>, h: HeaderMap, Json(c): Json<Proof>) -> Api {
    let (mut tx, uid) = confirm(&a, &h, c.password).await?;
    if !factor(&a, &mut tx, uid, &c.code).await? {
        return Err(BAD_CODE);
    }
    let n = sqlx::query("DELETE FROM oidc_identities WHERE user_id=$1")
        .bind(uid)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if n > 0 {
        event(&mut tx, uid, "SSO identity unlinked").await?;
    }
    done(tx, n).await
}

pub async fn export_data(State(a): State<App>, h: HeaderMap) -> Api<Response> {
    let uid = user(&a, &h).await?;
    let payload: Value = sqlx::query_scalar("SELECT export_user_data($1)")
        .bind(uid)
        .fetch_one(&a.db)
        .await?;
    let body = serde_json::to_string_pretty(&payload).map_err(|_| INTERNAL)?;
    let mut res = (StatusCode::OK, body).into_response();
    res.headers_mut().insert(
        header::CONTENT_TYPE,
        "application/json; charset=utf-8".parse().unwrap(),
    );
    res.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        "attachment; filename=\"inframesh-account-export.json\""
            .parse()
            .unwrap(),
    );
    Ok(res)
}

pub async fn delete_account(
    State(a): State<App>,
    h: HeaderMap,
    Json(c): Json<Proof>,
) -> Api<Response> {
    let (mut tx, uid) = confirm(&a, &h, c.password).await?;
    if !factor(&a, &mut tx, uid, &c.code).await? {
        return Err(BAD_CODE);
    }
    let owns: bool = sqlx::query_scalar("SELECT owns_any_workspace($1)")
        .bind(uid)
        .fetch_one(&mut *tx)
        .await?;
    if owns {
        return Err(Error(
            409,
            "Delete your owned organizations before deleting your account.",
        ));
    }
    let removed: bool = sqlx::query_scalar("SELECT anonymize_user_account($1)")
        .bind(uid)
        .fetch_one(&mut *tx)
        .await?;
    if !removed {
        return Err(Error(409, "Unable to delete account."));
    }
    tx.commit().await?;
    Ok(cookies(&a, "", ""))
}
