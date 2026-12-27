use super::*;
use data_encoding::BASE64URL_NOPAD;
use url::Url;

const SETUP: Error = Error(
    503,
    "Configure the organization's Entra application and allowed subscriptions on the API and worker.",
);
const AWS_SETUP: Error = Error(
    503,
    "Configure the worker role ARN and CloudFormation template URL on the API.",
);
const AZ_ERROR: Error = Error(
    502,
    "Microsoft discovery failed. Check consent, redirect URI and app configuration, then restart.",
);
const EXPIRED: Error = Error(
    400,
    "Onboarding expired or already used. Start again in Cloud accounts.",
);

#[derive(Deserialize)]
struct Profile {
    tenant_id: Uuid,
    client_id: Uuid,
    client_secret: String,
    accounts: Vec<Uuid>,
    provider: String,
}
fn profile(org: Uuid) -> Api<Profile> {
    let data =
        std::fs::read(format!("/run/inframesh-azure/{org}/identity.json")).map_err(|_| SETUP)?;
    let p: Profile = serde_json::from_slice(&data).map_err(|_| SETUP)?;
    if p.provider != "Azure" || p.client_secret.is_empty() || p.accounts.is_empty() {
        return Err(SETUP);
    }
    Ok(p)
}
async fn scope(a: &App, h: &HeaderMap, org: Uuid) -> Api<(Tx, Uuid)> {
    let (mut tx, _) = access(a, h, org, MANAGE).await?;
    if var("ALLOW_LIVE_CLOUDS").as_deref() != Ok("true")
        || var("APP_ENV").as_deref() == Ok("testing")
    {
        return Err(Error(
            403,
            "Live onboarding is disabled on this deployment.",
        ));
    }
    if sqlx::query_scalar::<_, bool>("SELECT sandbox FROM organizations WHERE id=$1")
        .bind(org)
        .fetch_one(&mut *tx)
        .await?
    {
        return Err(DENIED);
    }
    Ok((tx, user(a, h).await?))
}
fn callback(a: &App) -> String {
    format!("{}/cloud-return", a.web.trim_end_matches('/'))
}

#[derive(Deserialize)]
pub struct Start {
    provider: String,
}
pub async fn start(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Start>,
) -> Api {
    let (mut tx, actor) = scope(&a, &h, org).await?;
    billing::check_account_quota(&mut tx, org).await?;
    let state = format!("{org}.{}", token());
    let verifier = token();
    let ext = Uuid::new_v4();
    let redirect = callback(&a);
    let mut url;
    match c.provider.as_str() {
        "Azure" => {
            let p = profile(org)?;
            url = Url::parse(&format!(
                "https://login.microsoftonline.com/{}/oauth2/v2.0/authorize",
                p.tenant_id
            ))
            .map_err(|_| SETUP)?;
            url.query_pairs_mut().extend_pairs([
                ("client_id", p.client_id.to_string().as_str()),
                ("response_type", "code"),
                ("response_mode", "fragment"),
                ("redirect_uri", &redirect),
                ("scope", "https://management.azure.com/user_impersonation"),
                ("state", &state),
                ("prompt", "consent"),
                ("code_challenge_method", "S256"),
                (
                    "code_challenge",
                    &BASE64URL_NOPAD.encode(&digest(&verifier)),
                ),
            ]);
        }
        "AWS" => {
            let template = var("AWS_ONBOARDING_TEMPLATE_URL").map_err(|_| AWS_SETUP)?;
            let principal = var("AWS_ONBOARDING_PRINCIPAL").map_err(|_| AWS_SETUP)?;
            if !template.starts_with("https://")
                || !principal.starts_with("arn:aws:iam::")
                || !principal.contains(":role/")
            {
                return Err(AWS_SETUP);
            }
            url = Url::parse(
                "https://us-east-1.console.aws.amazon.com/cloudformation/home?region=us-east-1",
            )
            .map_err(|_| AWS_SETUP)?;
            let params = url::form_urlencoded::Serializer::new(String::new())
                .extend_pairs([
                    ("templateURL", template.as_str()),
                    ("stackName", &format!("InfraMesh-{ext}")),
                    ("param_Principal", &principal),
                    ("param_ExternalId", &ext.to_string()),
                    ("param_ReturnUrl", &redirect),
                    ("param_State", &state),
                ])
                .finish();
            url.set_fragment(Some(&format!("/stacks/quickcreate?{params}")));
        }
        _ => return Err(INVALID),
    }
    sqlx::query("INSERT INTO cloud_onboarding(hash,org_id,actor,provider,verifier,external_id) VALUES($1,$2,$3,$4,$5,$6)")
        .bind(digest(&state)).bind(org).bind(actor).bind(c.provider).bind(verifier).bind(ext).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"url":url.as_str()})))
}

#[derive(Deserialize)]
pub struct Return {
    state: String,
    code: Option<String>,
    account: Option<String>,
}
pub async fn discover(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Return>,
) -> Api {
    let (mut tx, actor) = scope(&a, &h, org).await?;
    let (provider,verifier,ext):(String,String,Uuid)=sqlx::query_as("DELETE FROM cloud_onboarding WHERE hash=$1 AND org_id=$2 AND actor=$3 AND expires>now() AND choices IS NULL RETURNING provider,verifier,external_id")
        .bind(digest(&c.state)).bind(org).bind(actor).fetch_optional(&mut *tx).await?.ok_or(EXPIRED)?;
    tx.commit().await?;
    let choices = if provider == "AWS" {
        let id = c.account.ok_or(INVALID)?;
        if id.len() != 12 || !id.bytes().all(|b| b.is_ascii_digit()) {
            return Err(INVALID);
        }
        json!([{"id":id,"name":format!("AWS {id}")}])
    } else {
        let p = profile(org)?;
        azure_choices(&p, &callback(&a), &verifier, &c.code.ok_or(INVALID)?).await?
    };
    let ticket = token();
    let (mut tx, _) = scope(&a, &h, org).await?;
    sqlx::query("INSERT INTO cloud_onboarding(hash,org_id,actor,provider,choices,external_id,expires) VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')")
        .bind(digest(&ticket)).bind(org).bind(actor).bind(&provider).bind(&choices).bind(ext).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"provider":provider,"ticket":ticket,"choices":choices}),
    ))
}

fn subscriptions(p: &Profile, page: &Value) -> Api<Vec<Value>> {
    let mut result = vec![];
    for item in page["value"].as_array().ok_or(AZ_ERROR)? {
        let Some(id) = item["subscriptionId"]
            .as_str()
            .and_then(|s| Uuid::parse_str(s).ok())
        else {
            continue;
        };
        if item["state"] == "Enabled"
            && item["tenantId"]
                .as_str()
                .and_then(|s| Uuid::parse_str(s).ok())
                == Some(p.tenant_id)
            && p.accounts.contains(&id)
        {
            result.push(json!({"id":id,"name":item["displayName"].as_str().unwrap_or("Azure"),"tenant":p.tenant_id,"client":p.client_id}));
        }
    }
    Ok(result)
}
async fn azure_choices(p: &Profile, redirect: &str, verifier: &str, code: &str) -> Api<Value> {
    let http = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| INTERNAL)?;
    let body = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("client_id", p.client_id.to_string().as_str()),
            ("client_secret", &p.client_secret),
            ("grant_type", "authorization_code"),
            ("code", code),
            ("code_verifier", verifier),
            ("redirect_uri", redirect),
        ])
        .finish();
    let auth: Value = http
        .post(format!(
            "https://login.microsoftonline.com/{}/oauth2/v2.0/token",
            p.tenant_id
        ))
        .header("content-type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| AZ_ERROR)?
        .json()
        .await
        .map_err(|_| AZ_ERROR)?;
    let bearer = auth["access_token"].as_str().ok_or(AZ_ERROR)?;
    let mut next = "https://management.azure.com/subscriptions?api-version=2022-12-01".to_string();
    let mut choices = vec![];
    for _ in 0..50 {
        let url = Url::parse(&next).map_err(|_| AZ_ERROR)?;
        if url.origin().ascii_serialization() != "https://management.azure.com"
            || url.path() != "/subscriptions"
        {
            return Err(AZ_ERROR);
        }
        let page: Value = http
            .get(url)
            .bearer_auth(bearer)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|_| AZ_ERROR)?
            .json()
            .await
            .map_err(|_| AZ_ERROR)?;
        choices.extend(subscriptions(p, &page)?);
        match page["nextLink"].as_str() {
            Some(link) if !link.is_empty() => next = link.to_owned(),
            _ => return Ok(Value::Array(choices)),
        }
    }
    Err(AZ_ERROR)
}

#[derive(Deserialize)]
pub struct Finish {
    ticket: String,
    account: String,
    #[serde(default)]
    regions: Vec<String>,
}
pub async fn finish(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Finish>,
) -> Api {
    let (mut tx, actor) = scope(&a, &h, org).await?;
    let (provider,choices,ext):(String,Value,Uuid)=sqlx::query_as("DELETE FROM cloud_onboarding WHERE hash=$1 AND org_id=$2 AND actor=$3 AND expires>now() AND choices IS NOT NULL RETURNING provider,choices,external_id")
        .bind(digest(&c.ticket)).bind(org).bind(actor).fetch_optional(&mut *tx).await?.ok_or(EXPIRED)?;
    let choice = choices
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .find(|x| x["id"] == c.account)
        .ok_or(DENIED)?;
    let name = choice["name"].as_str().ok_or(INVALID)?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))")
        .bind(org.to_string())
        .execute(&mut *tx)
        .await?;
    billing::check_account_quota(&mut tx, org).await?;
    if provider == "AWS" {
        let regions = super::connections::regions(c.regions)?;
        sqlx::query("INSERT INTO cloud_connections(org_id,name,account,role_arn,external_id,regions) VALUES($1,$2,$3,$4,$5,$6)")
          .bind(org).bind(name).bind(&c.account).bind(format!("arn:aws:iam::{}:role/InfraMesh-{ext}",c.account)).bind(ext).bind(regions).execute(&mut *tx).await?;
    } else {
        let p = profile(org)?;
        if choice["tenant"] != json!(p.tenant_id)
            || choice["client"] != json!(p.client_id)
            || !p
                .accounts
                .contains(&Uuid::parse_str(&c.account).map_err(|_| INVALID)?)
        {
            return Err(DENIED);
        }
        sqlx::query("INSERT INTO cloud_connections(org_id,name,provider,account,tenant_id,client_id,regions,azure_onboarded) VALUES($1,left($2,100),'Azure',$3,$4,$5,'{}',true)")
          .bind(org).bind(name).bind(c.account).bind(p.tenant_id).bind(p.client_id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"status":"pending"})))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_enabled_allowed_subscriptions_in_configured_tenant() {
        let id = Uuid::new_v4();
        let p = Profile {
            tenant_id: Uuid::new_v4(),
            client_id: Uuid::new_v4(),
            client_secret: String::new(),
            accounts: vec![id],
            provider: "Azure".into(),
        };
        let page = json!({"value":[
          {"tenantId":p.tenant_id,"subscriptionId":id,"state":"Enabled","displayName":"allowed"},
          {"tenantId":p.tenant_id,"subscriptionId":id,"state":"Disabled"},
          {"tenantId":Uuid::new_v4(),"subscriptionId":id,"state":"Enabled"},
          {"tenantId":p.tenant_id,"subscriptionId":Uuid::new_v4(),"state":"Enabled"}
        ]});
        let Ok(choices) = subscriptions(&p, &page) else {
            panic!("subscription decode failed")
        };
        assert_eq!(choices.len(), 1);
        assert_eq!(choices[0]["name"], "allowed");
        assert!(subscriptions(&p, &json!({})).is_err());
    }
}
