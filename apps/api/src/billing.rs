//! Subscription plans, usage quotas, onboarding status and Stripe billing integration.
use super::*;
use axum::body::Bytes;
use std::time::{SystemTime, UNIX_EPOCH};

const QUOTA_EXCEEDED: Error = Error(402, "Plan quota reached. Upgrade your plan in Billing.");

#[derive(Clone)]
pub struct StripeConfig {
    secret_key: String,
    webhook_secret: String,
    price_pro: String,
    price_business: String,
    http: reqwest::Client,
}

impl StripeConfig {
    pub fn load() -> anyhow::Result<Option<Self>> {
        let Ok(secret_key) = var("STRIPE_SECRET_KEY") else {
            return Ok(None);
        };
        if secret_key.is_empty() {
            return Ok(None);
        }
        let webhook_secret = var("STRIPE_WEBHOOK_SECRET").unwrap_or_default();
        let price_pro = var("STRIPE_PRICE_PRO").unwrap_or_default();
        let price_business = var("STRIPE_PRICE_BUSINESS").unwrap_or_default();
        anyhow::ensure!(
            !webhook_secret.is_empty() && !price_pro.is_empty() && !price_business.is_empty(),
            "STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO and STRIPE_PRICE_BUSINESS are required when STRIPE_SECRET_KEY is set"
        );
        Ok(Some(Self {
            secret_key,
            webhook_secret,
            price_pro,
            price_business,
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()?,
        }))
    }

    fn price_for(&self, plan: &str) -> Option<&str> {
        match plan {
            "pro" => Some(&self.price_pro),
            "business" => Some(&self.price_business),
            _ => None,
        }
    }

    fn plan_for_price(&self, price: &str) -> Option<&'static str> {
        if price == self.price_pro {
            Some("pro")
        } else if price == self.price_business {
            Some("business")
        } else {
            None
        }
    }
}

pub async fn check_account_quota(tx: &mut Tx, org: Uuid) -> Api<()> {
    let (used, limit): (i64, i32) = sqlx::query_as(
        r#"
        SELECT (SELECT count(*) FROM cloud_connections WHERE org_id = $1),
               p.max_accounts
        FROM org_subscriptions s
        JOIN plan_tier p ON p.id = s.plan_id
        WHERE s.org_id = $1
        "#,
    )
    .bind(org)
    .fetch_one(&mut **tx)
    .await?;
    if used >= limit as i64 {
        return Err(QUOTA_EXCEEDED);
    }
    Ok(())
}

pub async fn check_member_quota(tx: &mut Tx, org: Uuid) -> Api<()> {
    let (members, pending, limit): (i64, i64, i32) = sqlx::query_as(
        r#"
        SELECT (SELECT count(*) FROM memberships WHERE org_id = $1),
               (SELECT count(*) FROM invitations WHERE org_id = $1 AND expires > now()),
               p.max_members
        FROM org_subscriptions s
        JOIN plan_tier p ON p.id = s.plan_id
        WHERE s.org_id = $1
        "#,
    )
    .bind(org)
    .fetch_one(&mut **tx)
    .await?;
    if members + pending >= limit as i64 {
        return Err(QUOTA_EXCEEDED);
    }
    Ok(())
}

pub async fn consume_ai_quota(tx: &mut Tx, org: Uuid) -> Api<()> {
    let (used, limit): (i32, i32) = sqlx::query_as(
        r#"
        WITH inc AS (
            INSERT INTO ai_usage_daily(org_id, day, prompts)
            VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
            ON CONFLICT (org_id, day) DO UPDATE SET prompts = ai_usage_daily.prompts + 1
            RETURNING prompts
        )
        SELECT inc.prompts, p.max_ai_prompts_daily
        FROM inc
        JOIN org_subscriptions s ON s.org_id = $1
        JOIN plan_tier p ON p.id = s.plan_id
        "#,
    )
    .bind(org)
    .fetch_one(&mut **tx)
    .await?;
    if used > limit {
        return Err(Error(
            429,
            "Daily AI prompt quota reached for your plan. Upgrade in Billing.",
        ));
    }
    Ok(())
}

pub async fn overview(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let value: Value = sqlx::query_scalar(
        r#"
        SELECT jsonb_build_object(
            'subscription', (
                SELECT jsonb_build_object(
                    'plan_id', s.plan_id,
                    'plan_name', p.name,
                    'monthly_cents', p.monthly_cents,
                    'status', s.status,
                    'current_period_end', s.current_period_end,
                    'has_customer', s.stripe_customer_id IS NOT NULL,
                    'limits', jsonb_build_object(
                        'accounts', p.max_accounts,
                        'members', p.max_members,
                        'ai_prompts_daily', p.max_ai_prompts_daily
                    )
                )
                FROM org_subscriptions s
                JOIN plan_tier p ON p.id = s.plan_id
                WHERE s.org_id = $1
            ),
            'plans', (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', id,
                        'name', name,
                        'monthly_cents', monthly_cents,
                        'max_accounts', max_accounts,
                        'max_members', max_members,
                        'max_ai_prompts_daily', max_ai_prompts_daily
                    ) ORDER BY monthly_cents
                ) FROM plan_tier
            ),
            'usage', jsonb_build_object(
                'accounts', (SELECT count(*) FROM cloud_connections WHERE org_id = $1),
                'members', (SELECT count(*) FROM memberships WHERE org_id = $1),
                'pending_invites', (SELECT count(*) FROM invitations WHERE org_id = $1 AND expires > now()),
                'ai_prompts_today', coalesce((SELECT prompts FROM ai_usage_daily WHERE org_id = $1 AND day = (now() AT TIME ZONE 'UTC')::date), 0)
            ),
            'onboarding', jsonb_build_object(
                'has_project', EXISTS(SELECT FROM projects WHERE org_id = $1),
                'has_cloud', EXISTS(SELECT FROM cloud_connections WHERE org_id = $1),
                'has_budget', EXISTS(SELECT FROM budgets WHERE org_id = $1),
                'has_team', (SELECT count(*) FROM memberships WHERE org_id = $1) > 1
                    OR EXISTS(SELECT FROM invitations WHERE org_id = $1 AND expires > now()),
                'has_mfa', (SELECT mfa_secret IS NOT NULL FROM users WHERE id = $2)
            ),
            'stripe_enabled', $3
        )
        "#,
    )
    .bind(org)
    .bind(uid)
    .bind(a.stripe.is_some())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(value))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Checkout {
    plan_id: String,
}

pub async fn checkout(
    State(a): State<App>,
    h: HeaderMap,
    Path(org): Path<Uuid>,
    Json(req): Json<Checkout>,
) -> Api {
    let (_tx, _) = access(&a, &h, org, OWNER).await?;
    let Some(stripe) = a.stripe.as_ref() else {
        return Err(Error(
            503,
            "Stripe billing is not configured for this deployment.",
        ));
    };
    let price = stripe
        .price_for(&req.plan_id)
        .ok_or(Error(400, "Select a paid plan (pro or business)"))?;
    let return_url = format!("{}/", a.web.trim_end_matches('/'));
    let payload = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("mode", "subscription"),
            ("line_items[0][price]", price),
            ("line_items[0][quantity]", "1"),
            ("success_url", &return_url),
            ("cancel_url", &return_url),
            ("client_reference_id", &org.to_string()),
            ("metadata[org_id]", &org.to_string()),
            ("metadata[plan_id]", &req.plan_id),
            ("subscription_data[metadata][org_id]", &org.to_string()),
            ("subscription_data[metadata][plan_id]", &req.plan_id),
        ])
        .finish();
    let resp: Value = stripe
        .http
        .post("https://api.stripe.com/v1/checkout/sessions")
        .basic_auth(&stripe.secret_key, None::<&str>)
        .header("content-type", "application/x-www-form-urlencoded")
        .body(payload)
        .send()
        .await
        .map_err(|_| Error(502, "Stripe unavailable"))?
        .error_for_status()
        .map_err(|_| Error(502, "Unable to start checkout session"))?
        .json()
        .await
        .map_err(|_| Error(502, "Invalid response from Stripe"))?;
    let url = resp["url"].as_str().ok_or(INTERNAL)?;
    Ok(Json(json!({"url": url})))
}

pub async fn portal(State(a): State<App>, h: HeaderMap, Path(org): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, org, OWNER).await?;
    let Some(stripe) = a.stripe.as_ref() else {
        return Err(Error(
            503,
            "Stripe billing is not configured for this deployment.",
        ));
    };
    let customer: Option<String> =
        sqlx::query_scalar("SELECT stripe_customer_id FROM org_subscriptions WHERE org_id = $1")
            .bind(org)
            .fetch_one(&mut *tx)
            .await?;
    tx.commit().await?;
    let customer = customer.ok_or(Error(
        400,
        "No active Stripe customer for this organization",
    ))?;
    let return_url = format!("{}/", a.web.trim_end_matches('/'));
    let payload = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([("customer", customer.as_str()), ("return_url", &return_url)])
        .finish();
    let resp: Value = stripe
        .http
        .post("https://api.stripe.com/v1/billing_portal/sessions")
        .basic_auth(&stripe.secret_key, None::<&str>)
        .header("content-type", "application/x-www-form-urlencoded")
        .body(payload)
        .send()
        .await
        .map_err(|_| Error(502, "Stripe unavailable"))?
        .error_for_status()
        .map_err(|_| Error(502, "Unable to open billing portal"))?
        .json()
        .await
        .map_err(|_| Error(502, "Invalid response from Stripe"))?;
    let url = resp["url"].as_str().ok_or(INTERNAL)?;
    Ok(Json(json!({"url": url})))
}

pub async fn webhook(State(a): State<App>, h: HeaderMap, body: Bytes) -> Api {
    let Some(stripe) = a.stripe.as_ref() else {
        return Err(Error(404, "Webhooks disabled"));
    };
    let sig = h
        .get("stripe-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or(Error(400, "Missing signature"))?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    if !inframesh_auth::verify_stripe_signature(&stripe.webhook_secret, sig, &body, now) {
        return Err(Error(400, "Invalid signature"));
    }
    let event: Value = serde_json::from_slice(&body).map_err(|_| Error(400, "Invalid payload"))?;
    let event_id = event["id"].as_str().ok_or(Error(400, "Missing event id"))?;
    let kind = event["type"]
        .as_str()
        .ok_or(Error(400, "Missing event type"))?;
    let obj = &event["data"]["object"];
    let org_id = obj["metadata"]["org_id"]
        .as_str()
        .or_else(|| obj["client_reference_id"].as_str())
        .and_then(|s| Uuid::parse_str(s).ok());

    let mut tx = a.jobs.begin().await?;
    let inserted = sqlx::query(
        "INSERT INTO billing_events(event_id, org_id, kind) VALUES($1, $2, $3) ON CONFLICT DO NOTHING",
    )
    .bind(event_id)
    .bind(org_id)
    .bind(kind)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if inserted == 0 {
        tx.commit().await?;
        return Ok(Json(json!({"duplicate": true})));
    }

    match kind {
        "checkout.session.completed" => {
            if let Some(org) = org_id {
                let plan = match obj["metadata"]["plan_id"].as_str() {
                    Some("pro") => "pro",
                    Some("business") => "business",
                    _ => "free",
                };
                sqlx::query(
                    r#"
                    UPDATE org_subscriptions
                    SET plan_id = $2,
                        status = 'active',
                        stripe_customer_id = coalesce($3, stripe_customer_id),
                        stripe_subscription_id = coalesce($4, stripe_subscription_id),
                        updated_at = now()
                    WHERE org_id = $1
                    "#,
                )
                .bind(org)
                .bind(plan)
                .bind(obj["customer"].as_str())
                .bind(obj["subscription"].as_str())
                .execute(&mut *tx)
                .await?;
            }
        }
        "customer.subscription.updated" => {
            let sub_id = obj["id"].as_str();
            let status = match obj["status"].as_str() {
                Some("trialing") => "trialing",
                Some("past_due") | Some("unpaid") => "past_due",
                Some("canceled") | Some("incomplete_expired") => "canceled",
                _ => "active",
            };
            let price_id = obj["items"]["data"][0]["price"]["id"].as_str();
            let plan = price_id.and_then(|p| stripe.plan_for_price(p)).or_else(|| {
                match obj["metadata"]["plan_id"].as_str() {
                    Some("pro") => Some("pro"),
                    Some("business") => Some("business"),
                    _ => None,
                }
            });
            let period_end = obj["current_period_end"].as_i64();
            if let Some(sid) = sub_id {
                sqlx::query(
                    r#"
                    UPDATE org_subscriptions
                    SET status = $2,
                        plan_id = CASE WHEN $2 = 'canceled' THEN 'free' ELSE coalesce($3, plan_id) END,
                        current_period_end = CASE WHEN $4::bigint IS NOT NULL THEN to_timestamp($4) ELSE current_period_end END,
                        updated_at = now()
                    WHERE stripe_subscription_id = $1
                    "#,
                )
                .bind(sid)
                .bind(status)
                .bind(plan)
                .bind(period_end)
                .execute(&mut *tx)
                .await?;
            }
        }
        "customer.subscription.deleted" => {
            if let Some(sid) = obj["id"].as_str() {
                sqlx::query(
                    "UPDATE org_subscriptions SET plan_id = 'free', status = 'canceled', updated_at = now() WHERE stripe_subscription_id = $1",
                )
                .bind(sid)
                .execute(&mut *tx)
                .await?;
            }
        }
        _ => {}
    }

    tx.commit().await?;
    Ok(Json(json!({"ok": true})))
}
