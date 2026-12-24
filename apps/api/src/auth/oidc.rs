//! A deployment trusts one configured issuer. Operators provision exact (issuer, sub) bindings.
use super::*;
use data_encoding::BASE64URL_NOPAD;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use url::Url;

#[derive(Clone)]
pub struct Config {
    issuer: String,
    client_id: String,
    secret: String,
    authorization: Url,
    token: Url,
    keys: Url,
    http: reqwest::Client,
}
impl Config {
    pub fn load() -> anyhow::Result<Option<Self>> {
        let Ok(issuer) = var("OIDC_ISSUER") else {
            return Ok(None);
        };
        if issuer.is_empty() {
            return Ok(None);
        }
        fn endpoint(value: &str) -> anyhow::Result<Url> {
            let url = Url::parse(value)?;
            let fixture = var("APP_ENV").as_deref() == Ok("testing")
                && url.scheme() == "http"
                && url.host_str() == Some("idp");
            anyhow::ensure!(
                (url.scheme() == "https" || fixture)
                    && url.host().is_some()
                    && url.username().is_empty()
                    && url.password().is_none()
                    && url.fragment().is_none()
                    && url.query().is_none(),
                "Invalid OIDC endpoint"
            );
            Ok(url)
        }
        endpoint(&issuer)?;
        let client_id = var("OIDC_CLIENT_ID")?;
        let secret = var("OIDC_CLIENT_SECRET")?;
        anyhow::ensure!(
            !client_id.is_empty() && !secret.is_empty(),
            "Missing OIDC credentials"
        );
        Ok(Some(Self {
            issuer,
            client_id,
            secret,
            authorization: endpoint(&var("OIDC_AUTHORIZATION_URL")?)?,
            token: endpoint(&var("OIDC_TOKEN_URL")?)?,
            keys: endpoint(&var("OIDC_JWKS_URL")?)?,
            http: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(std::time::Duration::from_secs(10))
                .build()?,
        }))
    }
}
pub async fn available(State(a): State<App>) -> Json<Value> {
    Json(json!({"enabled":a.oidc.is_some()}))
}

pub async fn start(State(a): State<App>) -> Api<Response> {
    let config = a.oidc.as_ref().ok_or(DENIED)?;
    let state = token();
    let binding = token();
    let verifier = token();
    let nonce = token();
    sqlx::query("DELETE FROM oidc_flows WHERE expires<=now()")
        .execute(&a.db)
        .await?;
    sqlx::query("INSERT INTO oidc_flows(digest,binding,nonce,verifier) VALUES($1,$2,$3,$4)")
        .bind(digest(&state))
        .bind(digest(&binding))
        .bind(&nonce)
        .bind(&verifier)
        .execute(&a.db)
        .await?;
    let mut url = config.authorization.clone();
    url.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("scope", "openid"),
        ("client_id", &config.client_id),
        ("state", &state),
        ("nonce", &nonce),
        ("redirect_uri", &format!("{}/", a.web.trim_end_matches('/'))),
        ("code_challenge_method", "S256"),
        (
            "code_challenge",
            &BASE64URL_NOPAD.encode(&digest(&verifier)),
        ),
    ]);
    let mut r = Json(json!({"url":url.as_str()})).into_response();
    let suffix = if a.secure { "; Secure" } else { "" };
    r.headers_mut().append(
        header::SET_COOKIE,
        format!(
            "im_flow={binding}; HttpOnly; SameSite=Lax; Path=/api/v1/auth/sso; Max-Age=300{suffix}"
        )
        .parse()
        .map_err(|_| INTERNAL)?,
    );
    Ok(r)
}

#[derive(Deserialize)]
pub struct Exchange {
    code: String,
    state: String,
}
#[derive(Deserialize)]
struct Tokens {
    id_token: String,
}
#[derive(Deserialize)]
struct Identity {
    sub: String,
    nonce: String,
    iat: u64,
    azp: Option<String>,
    aud: Value,
}

pub async fn exchange(
    State(a): State<App>,
    h: HeaderMap,
    Json(c): Json<Exchange>,
) -> Api<Response> {
    let config = a.oidc.as_ref().ok_or(DENIED)?;
    let (nonce,verifier):(String,String)=sqlx::query_as("DELETE FROM oidc_flows WHERE digest=$1 AND binding=$2 AND expires>now() RETURNING nonce,verifier").bind(digest(&c.state)).bind(digest(cookie(&h,"im_flow")?)).fetch_optional(&a.db).await?.ok_or(INVALID)?;
    let payload = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("grant_type", "authorization_code"),
            ("client_id", &config.client_id),
            ("client_secret", &config.secret),
            ("code", &c.code),
            ("code_verifier", &verifier),
            ("redirect_uri", &format!("{}/", a.web.trim_end_matches('/'))),
        ])
        .finish();
    let unavailable = || Error(502, "Identity provider unavailable");
    let tokens: Tokens = config
        .http
        .post(config.token.clone())
        .header("content-type", "application/x-www-form-urlencoded")
        .body(payload)
        .send()
        .await
        .map_err(|_| unavailable())?
        .error_for_status()
        .map_err(|_| INVALID)?
        .json()
        .await
        .map_err(|_| INVALID)?;
    let hdr = decode_header(&tokens.id_token).map_err(|_| INVALID)?;
    if hdr.alg != Algorithm::RS256 {
        return Err(INVALID);
    }
    let keys: JwkSet = config
        .http
        .get(config.keys.clone())
        .send()
        .await
        .map_err(|_| unavailable())?
        .error_for_status()
        .map_err(|_| unavailable())?
        .json()
        .await
        .map_err(|_| INVALID)?;
    let jwk = keys.find(&hdr.kid.ok_or(INVALID)?).ok_or(INVALID)?;
    let key = DecodingKey::from_jwk(jwk).map_err(|_| INVALID)?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_audience(&[&config.client_id]);
    validation.set_issuer(&[&config.issuer]);
    validation.set_required_spec_claims(&["exp", "sub", "iss", "aud"]);
    validation.validate_nbf = true;
    validation.leeway = 15;
    let claims = decode::<Identity>(&tokens.id_token, &key, &validation)
        .map_err(|_| INVALID)?
        .claims;
    let now = jsonwebtoken::get_current_timestamp();
    if claims.nonce != nonce
        || claims.sub.is_empty()
        || claims.iat > now + 15
        || claims.iat.saturating_add(300) < now
        || claims.azp.as_ref().is_some_and(|s| s != &config.client_id)
        || claims.aud.as_array().is_some_and(|ids| ids.len() != 1)
    {
        return Err(INVALID);
    }
    let mut tx = a.db.begin().await?;
    let id:Uuid=sqlx::query_scalar("SELECT u.id FROM users u JOIN oidc_identities i ON i.user_id=u.id WHERE i.issuer=$1 AND i.subject=$2 AND u.verified FOR UPDATE OF u").bind(&config.issuer).bind(claims.sub).fetch_optional(&mut *tx).await?.ok_or(DENIED)?;
    security::begin_login(&a, &h, tx, id, "SSO").await
}
