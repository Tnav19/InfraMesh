-- Phase 9: Subscription plans, organization quotas, Stripe webhook idempotency, and AI usage tracking.

CREATE TABLE plan_tier (
 id text PRIMARY KEY,
 name text NOT NULL,
 monthly_cents int NOT NULL CHECK (monthly_cents >= 0),
 max_accounts int NOT NULL CHECK (max_accounts > 0),
 max_members int NOT NULL CHECK (max_members > 0),
 max_ai_prompts_daily int NOT NULL CHECK (max_ai_prompts_daily > 0)
);

INSERT INTO plan_tier(id, name, monthly_cents, max_accounts, max_members, max_ai_prompts_daily) VALUES
 ('free', 'Free', 0, 5, 10, 50),
 ('pro', 'Pro', 4900, 15, 25, 500),
 ('business', 'Business', 19900, 100, 200, 5000);

CREATE TABLE org_subscriptions (
 org_id uuid PRIMARY KEY REFERENCES organizations ON DELETE CASCADE,
 plan_id text NOT NULL REFERENCES plan_tier(id) DEFAULT 'free',
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')),
 stripe_customer_id text UNIQUE,
 stripe_subscription_id text UNIQUE,
 current_period_end timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE billing_events (
 event_id text PRIMARY KEY,
 org_id uuid REFERENCES organizations ON DELETE SET NULL,
 kind text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_usage_daily (
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
 prompts int NOT NULL DEFAULT 0 CHECK (prompts >= 0),
 PRIMARY KEY (org_id, day)
);

-- Automatically provision a Free subscription for every new organization.
CREATE FUNCTION init_org_subscription() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
 INSERT INTO org_subscriptions(org_id, plan_id, status)
 VALUES (NEW.id, 'free', 'active')
 ON CONFLICT (org_id) DO NOTHING;
 RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION init_org_subscription() FROM PUBLIC;

CREATE TRIGGER org_subscription_init
 AFTER INSERT ON organizations
 FOR EACH ROW EXECUTE FUNCTION init_org_subscription();

-- Backfill existing organizations.
INSERT INTO org_subscriptions(org_id, plan_id, status)
SELECT id, 'free', 'active' FROM organizations
ON CONFLICT (org_id) DO NOTHING;

-- RLS and least-privilege grants. Tenants can read their subscription but cannot self-upgrade.
ALTER TABLE org_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant ON org_subscriptions FOR SELECT TO inframesh_api
 USING (org_id = (SELECT tenant_scope()));
CREATE POLICY scheduler ON org_subscriptions TO inframesh_jobs USING (true) WITH CHECK (true);

CREATE POLICY tenant ON ai_usage_daily TO inframesh_api
 USING (org_id = (SELECT tenant_scope())) WITH CHECK (org_id = (SELECT tenant_scope()));
CREATE POLICY scheduler ON ai_usage_daily TO inframesh_jobs USING (true) WITH CHECK (true);

GRANT SELECT ON plan_tier TO inframesh_api, inframesh_jobs;
GRANT SELECT ON org_subscriptions TO inframesh_api;
GRANT SELECT, INSERT, UPDATE ON org_subscriptions, billing_events TO inframesh_jobs;
GRANT SELECT, INSERT, UPDATE ON ai_usage_daily TO inframesh_api, inframesh_jobs;
