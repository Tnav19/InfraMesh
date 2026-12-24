-- Identity is global. Organization activity remains subject to the existing audit RLS policy.
ALTER TABLE users
 ADD COLUMN reset_digest bytea UNIQUE,
 ADD COLUMN reset_until timestamptz,
 ADD COLUMN mfa_secret bytea,
 ADD COLUMN pending_secret bytea,
 ADD COLUMN pending_until timestamptz,
 ADD COLUMN last_step bigint NOT NULL DEFAULT -1;
ALTER TABLE sessions
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN last_used timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN device text NOT NULL DEFAULT 'Unknown browser',
 ADD COLUMN method text NOT NULL DEFAULT 'password';

CREATE TABLE recovery_codes (
 user_id uuid REFERENCES users ON DELETE CASCADE,
 digest bytea NOT NULL,
 PRIMARY KEY(user_id,digest)
);
CREATE TABLE login_challenges (
 digest bytea PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 method text NOT NULL,
 expires timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
 attempts smallint NOT NULL DEFAULT 0
);
CREATE INDEX login_challenges_user ON login_challenges(user_id);
CREATE INDEX login_challenges_expiry ON login_challenges(expires);
CREATE TABLE account_activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 event text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_activity_history ON account_activity(user_id,id DESC);
CREATE TABLE oidc_identities (
 issuer text NOT NULL, subject text NOT NULL,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 PRIMARY KEY(issuer,subject), UNIQUE(issuer,user_id)
);
CREATE TABLE oidc_flows (
 digest bytea PRIMARY KEY, binding bytea NOT NULL, nonce text NOT NULL,
 verifier text NOT NULL, expires timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE INDEX oidc_flows_expiry ON oidc_flows(expires);
GRANT SELECT ON oidc_identities TO inframesh_api;
GRANT SELECT,INSERT ON account_activity TO inframesh_api;
GRANT SELECT,INSERT,DELETE ON recovery_codes,oidc_flows TO inframesh_api;
GRANT SELECT,INSERT,UPDATE,DELETE ON login_challenges TO inframesh_api;

-- Capture changes within the transaction that authorized them. Never log row payloads.
ALTER TABLE agent_audit ADD COLUMN target uuid;
CREATE FUNCTION audit_workspace_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
 actor_id uuid := nullif(current_setting('inframesh.actor',true),'')::uuid;
 tenant uuid;
 target_id uuid;
 action text := lower(TG_OP);
BEGIN
 IF TG_TABLE_NAME='organizations' THEN
    tenant := NEW.id;
    target_id := NEW.id;
 ELSE
    tenant := CASE WHEN TG_OP='DELETE' THEN OLD.org_id ELSE NEW.org_id END;
    IF TG_TABLE_NAME='memberships' THEN
       target_id := CASE WHEN TG_OP='DELETE' THEN OLD.user_id ELSE NEW.user_id END;
       IF TG_OP='INSERT' THEN actor_id:=coalesce(actor_id,target_id); END IF;
       IF TG_OP='UPDATE' THEN
         IF NEW.role IS DISTINCT FROM OLD.role THEN
           action:=format('role %s to %s',OLD.role,NEW.role);
         ELSIF NEW.weekly IS DISTINCT FROM OLD.weekly THEN action:='report subscription';
         ELSE RETURN NULL; END IF;
       END IF;
    ELSIF TG_TABLE_NAME<>'invitations' THEN
       target_id := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
    END IF;
 END IF;
 IF NOT EXISTS(SELECT FROM organizations WHERE id=tenant) THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='cloud_connections' AND TG_OP='UPDATE' AND actor_id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO agent_audit(org_id,actor,event,tool,target)
 VALUES(tenant,actor_id,action,TG_TABLE_NAME,target_id);
 RETURN NULL;
END $$;
CREATE TRIGGER org_activity AFTER UPDATE OF name ON organizations FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
CREATE TRIGGER membership_activity AFTER INSERT OR UPDATE OR DELETE ON memberships FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
CREATE TRIGGER invite_activity AFTER INSERT OR UPDATE OR DELETE ON invitations FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
CREATE TRIGGER project_activity AFTER INSERT OR UPDATE OR DELETE ON projects FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
CREATE TRIGGER budget_activity AFTER INSERT OR UPDATE OR DELETE ON budgets FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
CREATE TRIGGER cloud_activity AFTER INSERT OR UPDATE OR DELETE ON cloud_connections FOR EACH ROW EXECUTE FUNCTION audit_workspace_change();
