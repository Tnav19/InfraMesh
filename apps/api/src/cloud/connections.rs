use super::*;

async fn validate_link(
    tx: &mut Tx,
    org: Uuid,
    link: Option<Uuid>,
    provider: &str,
    mock: bool,
) -> Api<()> {
    let valid: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT FROM organizations WHERE id=$1 AND sandbox=$2)")
            .bind(org)
            .bind(mock)
            .fetch_one(&mut **tx)
            .await?;
    if !valid || mock && var("APP_ENV").as_deref() == Ok("production") {
        return Err(DENIED);
    }
    if let Some(id) = link {
        sqlx::query_scalar::<_,Uuid>("SELECT id FROM provider_links WHERE org_id=$1 AND id=$2 AND provider=$3 AND mock=$4 FOR SHARE").bind(org).bind(id).bind(provider).bind(mock).fetch_one(&mut **tx).await?;
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Mock {
    provider: String,
    name: String,
    link_id: Option<Uuid>,
}
pub async fn mock(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Mock>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    validate_link(&mut tx, org, c.link_id, &c.provider, true).await?;
    billing::check_account_quota(&mut tx, org).await?;
    let uid = Uuid::new_v4();
    let (account, arn, tenant) = match c.provider.as_str() {
        "AWS" => {
            let id = format!("9{:011}", uid.as_u128() % 100000000000);
            (
                id.clone(),
                Some(format!("arn:aws:iam::{id}:role/Sandbox")),
                None,
            )
        }
        "Azure" => (uid.to_string(), None, Some(uid)),
        "GCP" => (
            format!("mock-{}", &uid.simple().to_string()[..14]),
            None,
            None,
        ),
        _ => return Err(Error(400, "Unknown provider")),
    };
    let id:Uuid=sqlx::query_scalar("INSERT INTO cloud_connections(org_id,provider,name,account,regions,link_id,mock,status,due,role_arn,tenant_id,client_id) VALUES($1,$2,$3,$4,'{}',$5,true,'queued',now(),$6,$7,$7) RETURNING id").bind(org).bind(c.provider).bind(check(&c.name,100)?).bind(account).bind(c.link_id).bind(arn).bind(tenant).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
pub async fn unlink(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let n = sqlx::query("DELETE FROM provider_links WHERE org_id=$1 AND id=$2")
        .bind(org)
        .bind(id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    done(tx, n).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Azure {
    link_id: Option<Uuid>,
    name: String,
    tenant_id: Uuid,
    client_id: Uuid,
    subscription_id: Uuid,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Gcp {
    link_id: Option<Uuid>,
    name: String,
    project_id: String,
    project_number: String,
    service_account: String,
    workload_provider: String,
}
pub async fn azure(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Azure>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    validate_link(&mut tx, org, c.link_id, "Azure", false).await?;
    billing::check_account_quota(&mut tx, org).await?;
    if [c.tenant_id, c.client_id, c.subscription_id]
        .iter()
        .any(Uuid::is_nil)
    {
        return Err(Error(400, "Invalid Azure identifier"));
    }
    let id:Uuid=sqlx::query_scalar("INSERT INTO cloud_connections(org_id,provider,name,account,tenant_id,client_id,regions,link_id) VALUES($1,'Azure',$2,$3,$4,$5,'{}',$6) RETURNING id").bind(org).bind(check(&c.name,100)?).bind(c.subscription_id.to_string()).bind(c.tenant_id).bind(c.client_id).bind(c.link_id).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
pub async fn gcp(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Gcp>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    validate_link(&mut tx, org, c.link_id, "GCP", false).await?;
    billing::check_account_quota(&mut tx, org).await?;
    let number = check(&c.project_number, 20)?;
    let email = check(&c.service_account, 254)?;
    let provider = check(&c.workload_provider, 512)?;
    if !number.bytes().all(|b| b.is_ascii_digit())
        || !email.ends_with(".iam.gserviceaccount.com")
        || !email.contains('@')
        || !provider.starts_with("//iam.googleapis.com/projects/")
        || !provider.contains("/workloadIdentityPools/")
        || !provider.contains("/providers/")
    {
        return Err(Error(400, "Invalid GCP identity"));
    }
    let id:Uuid=sqlx::query_scalar("INSERT INTO cloud_connections(org_id,provider,name,account,regions,link_id,project_number,service_account,workload_provider) VALUES($1,'GCP',$2,$3,'{}',$4,$5,$6,$7) RETURNING id").bind(org).bind(check(&c.name,100)?).bind(check(&c.project_id,30)?).bind(c.link_id).bind(number).bind(email).bind(provider).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Connection {
    link_id: Option<Uuid>,
    name: String,
    role_arn: String,
    regions: Vec<String>,
}
#[derive(Deserialize)]
pub struct Target {
    #[serde(default)]
    authorize: bool,
    id: Uuid,
}
pub async fn create(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(c): Json<Connection>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    validate_link(&mut tx, org, c.link_id, "AWS", false).await?;
    billing::check_account_quota(&mut tx, org).await?;
    let invalid = Error(400, "Enter a commercial AWS role ARN");
    let arn = check(&c.role_arn, 512)?;
    let (account, role) = arn
        .strip_prefix("arn:aws:iam::")
        .and_then(|v| v.split_once(":role/"))
        .ok_or(invalid)?;
    if account.len() != 12
        || !account.bytes().all(|b| b.is_ascii_digit())
        || role.is_empty()
        || role.ends_with('/')
        || !role
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/+=,.@_-".contains(&b))
    {
        return Err(Error(400, "Invalid AWS account or role"));
    }
    let regions = regions(c.regions)?;
    let result=sqlx::query_scalar("INSERT INTO cloud_connections(org_id,name,account,role_arn,regions,link_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING jsonb_build_object('id',id,'external_id',external_id)").bind(org).bind(check(&c.name,100)?).bind(account).bind(&arn).bind(regions).bind(c.link_id).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(result))
}
pub async fn accounts(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let (mut tx, role) = access(&a, &h, org, MEMBER).await?;
    let items:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('id',id,'name',name,'provider',provider,'account',account,'link_id',link_id,'link_name',(SELECT l.name FROM provider_links l WHERE l.id=link_id),'mock',mock,'authorized_at',authorized_at,'regions',regions,'status',status,'attempted',attempted,'sync_history',sync_history,'next_sync',CASE WHEN status IN ('ready','partial','failed') THEN due END,'retrying',sync_failures>0,'authenticated',authenticated,'inventory_at',inventory_at,'costs_at',costs_at,'errors',errors,'count',jsonb_array_length(inventory)) || CASE WHEN $2 THEN jsonb_build_object('external_id',external_id,'project_number',project_number,'service_account',service_account,'workload_provider',workload_provider,'tenant_id',tenant_id,'client_id',client_id,'role_arn',role_arn) ELSE '{}'::jsonb END FROM cloud_connections WHERE org_id=$1 ORDER BY name,id").bind(org).bind(MANAGE.contains(&role.as_str())).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!(items)))
}
pub async fn sync(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(target): Json<Target>,
) -> Api {
    let actor = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let (mock,authorized):(bool,bool)=sqlx::query_as("SELECT mock,authorized_by IS NOT NULL FROM cloud_connections WHERE org_id=$1 AND id=$2 FOR UPDATE").bind(org).bind(target.id).fetch_one(&mut *tx).await?;
    if !mock {
        if var("ALLOW_LIVE_CLOUDS").as_deref() != Ok("true")
            || var("APP_ENV").as_deref() == Ok("testing")
        {
            return Err(Error(403, "Live sync disabled for this deployment"));
        }
        if !authorized && !target.authorize {
            return Err(Error(403, "Explicit administrator approval required"));
        }
        if target.authorize {
            sqlx::query(
                "UPDATE cloud_connections SET authorized_by=$1,authorized_at=now() WHERE id=$2",
            )
            .bind(actor)
            .bind(target.id)
            .execute(&mut *tx)
            .await?;
        }
    }
    let n=sqlx::query("UPDATE cloud_connections SET status='queued',due=now() WHERE org_id=$1 AND id=$2 AND status NOT IN ('queued','syncing') AND (attempted IS NULL OR attempted<now()-interval '60 seconds')").bind(org).bind(target.id).execute(&mut *tx).await?.rows_affected();
    if n == 0 {
        return Err(Error(
            409,
            "Account unavailable or recently queued. Wait one minute.",
        ));
    }
    done(tx, n).await
}
pub async fn disconnect(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MANAGE).await?;
    let n = sqlx::query("DELETE FROM cloud_connections WHERE org_id=$1 AND id=$2")
        .bind(org)
        .bind(id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    done(tx, n).await
}

pub(super) fn regions(mut regions: Vec<String>) -> Api<Vec<String>> {
    regions.sort();
    regions.dedup();
    if regions.is_empty()
        || regions.len() > 40
        || regions.iter().any(|r| {
            r.len() > 32
                || r.split('-').count() < 3
                || !r
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        })
    {
        return Err(Error(400, "Specify valid AWS regions"));
    }
    Ok(regions)
}
