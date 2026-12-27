CREATE TABLE cloud_onboarding (
  hash bytea PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  actor uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('Azure','AWS')),
  verifier text,
  external_id uuid NOT NULL,
  choices jsonb,
  expires timestamptz NOT NULL DEFAULT now()+interval '30 minutes'
);
ALTER TABLE cloud_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE cloud_onboarding FORCE ROW LEVEL SECURITY;
CREATE POLICY own_flow ON cloud_onboarding TO inframesh_api
  USING (org_id=(SELECT tenant_scope()) AND actor=nullif(current_setting('inframesh.actor',true),'')::uuid);
GRANT SELECT, INSERT, DELETE ON cloud_onboarding TO inframesh_api;
CREATE INDEX cloud_onboarding_expiry ON cloud_onboarding(expires);
CREATE POLICY expired_flows ON cloud_onboarding TO inframesh_sync USING (expires<=now());
GRANT SELECT(expires), DELETE ON cloud_onboarding TO inframesh_sync;
ALTER TABLE cloud_connections ADD COLUMN azure_onboarded boolean NOT NULL DEFAULT false;
