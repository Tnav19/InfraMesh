-- Data-plane artifacts stay behind the worker boundary. The API sees receipts only.
CREATE TABLE service_receipts(
 org_id uuid NOT NULL, operation_id uuid PRIMARY KEY,resource_id uuid NOT NULL,
 action text NOT NULL, reference text NOT NULL, completed timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE INDEX recent_receipts ON service_receipts(org_id,completed DESC);
CREATE TABLE sandbox_payloads(
 org_id uuid NOT NULL,resource_id uuid PRIMARY KEY,payload bytea NOT NULL,
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE TABLE sandbox_archives(
 org_id uuid NOT NULL,operation_id uuid PRIMARY KEY,payload bytea NOT NULL,
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE
);
CREATE TABLE sandbox_bindings(
 org_id uuid NOT NULL,resource_id uuid NOT NULL,principal uuid NOT NULL,
 PRIMARY KEY(resource_id,principal),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,principal) REFERENCES memberships(org_id,user_id) ON DELETE CASCADE
);
CREATE TABLE service_routes(
 org_id uuid NOT NULL,source_id uuid PRIMARY KEY,active_id uuid NOT NULL,changed_at timestamptz DEFAULT now(),
 FOREIGN KEY(org_id,source_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,active_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE TABLE application_logs(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,org_id uuid NOT NULL,resource_id uuid NOT NULL,
 recorded timestamptz NOT NULL DEFAULT now(), severity text NOT NULL CHECK(severity IN ('info','warn','error')),
 event text NOT NULL CHECK(length(event) BETWEEN 2 AND 64),duration_ms int CHECK(duration_ms BETWEEN 0 AND 86400000),
 actor uuid REFERENCES users,
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE INDEX log_lookup ON application_logs(org_id,recorded DESC);
CREATE TABLE reseller_statements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 period date NOT NULL,partner text NOT NULL,markup_bps int NOT NULL CHECK(markup_bps BETWEEN 0 AND 5000),
 fixed_cents bigint NOT NULL CHECK(fixed_cents BETWEEN 0 AND 100000000),
 usage_cents bigint NOT NULL, total_cents bigint NOT NULL,items jsonb NOT NULL,
 creator uuid NOT NULL REFERENCES users,reviewer uuid REFERENCES users,created_at timestamptz DEFAULT now(),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','void')),
 CHECK(creator IS DISTINCT FROM reviewer)
);
CREATE UNIQUE INDEX one_statement ON reseller_statements(org_id,period) WHERE status<>'void';
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['service_receipts','service_routes','sandbox_bindings','application_logs','reseller_statements','sandbox_archives','sandbox_payloads'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 IF t NOT IN ('sandbox_archives','sandbox_payloads') THEN
  EXECUTE format('CREATE POLICY scoped ON %I TO inframesh_api USING(org_id=(SELECT tenant_scope())) WITH CHECK(org_id=(SELECT tenant_scope()))',t);
  EXECUTE format('GRANT SELECT ON %I TO inframesh_api',t);
 END IF;
 IF t <> 'reseller_statements' THEN
  EXECUTE format('CREATE POLICY execution ON %I TO inframesh_sync USING(true) WITH CHECK(true)',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO inframesh_sync',t);
 END IF;
 END LOOP;
END $$;
GRANT UPDATE ON sandbox_payloads,service_routes TO inframesh_sync;
GRANT DELETE ON sandbox_bindings,application_logs,sandbox_archives,service_routes TO inframesh_sync;
GRANT INSERT ON application_logs,reseller_statements TO inframesh_api;
GRANT UPDATE(status,reviewer) ON reseller_statements TO inframesh_api;
INSERT INTO resource_capabilities SELECT kind,a,true FROM resource_types CROSS JOIN unnest(ARRAY['backup','restore','failover','failback']) a WHERE kind IN ('vm','storage','database');
INSERT INTO resource_capabilities SELECT kind,a,true FROM resource_types CROSS JOIN unnest(ARRAY['grant-reader','revoke-reader']) a;

ALTER FUNCTION operation_authorized(uuid) RENAME TO lifecycle_authorized;
REVOKE EXECUTE ON FUNCTION lifecycle_authorized(uuid) FROM inframesh_sync;
CREATE FUNCTION operation_authorized(op uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM cloud_operations o JOIN managed_resources r ON r.id=o.resource_id
 JOIN cloud_connections c ON c.id=r.connection_id JOIN governance_policies p ON p.connection_id=c.id
 JOIN memberships a ON a.org_id=o.org_id AND a.user_id=o.requester
 JOIN memberships b ON b.org_id=o.org_id AND b.user_id=o.reviewer
 JOIN memberships g ON g.org_id=o.org_id AND g.user_id=p.granted_by
 WHERE o.id=op AND o.status IN ('queued','running') AND o.baseline=r.version AND o.policy_revision=p.revision
 AND (c.mock OR (c.authorized_at IS NOT NULL AND c.authorized_by IS NOT NULL))
 AND b.role IN ('Owner','Admin') AND g.role IN ('Owner','Admin') AND r.region=ANY(p.regions)
 AND CASE WHEN o.action IN ('grant-reader','revoke-reader') THEN
   a.role IN ('Owner','Admin') AND p.mode='governance' AND EXISTS(SELECT FROM memberships WHERE org_id=o.org_id AND user_id=(o.plan->>'principal')::uuid)
 WHEN o.action IN ('restore','failover','failback') THEN
   lifecycle_authorized(op) AND a.role IN ('Owner','Admin') AND EXISTS(
    SELECT FROM managed_resources s JOIN governance_policies sp ON sp.connection_id=s.connection_id
    JOIN memberships sg ON sg.org_id=s.org_id AND sg.user_id=sp.granted_by AND sg.role IN ('Owner','Admin')
    JOIN cloud_connections sc ON sc.id=s.connection_id
    WHERE s.id=(o.plan->>'source_id')::uuid AND s.org_id=o.org_id AND s.kind=r.kind
    AND s.version=(o.plan->>'source_version')::bigint AND sp.revision=(o.plan->>'source_policy')::bigint
    AND sp.mode='provisioning' AND s.region=ANY(sp.regions) AND (sc.mock OR sc.authorized_by IS NOT NULL AND sc.authorized_at IS NOT NULL)
    AND NOT EXISTS(SELECT FROM cloud_operations other WHERE other.resource_id=s.id AND other.status IN ('pending','queued','running','reconcile')))
 WHEN o.action='delete' THEN lifecycle_authorized(op) AND NOT EXISTS(SELECT FROM service_routes WHERE active_id=r.id OR source_id=r.id)
 ELSE lifecycle_authorized(op) END)
$$;
REVOKE EXECUTE ON FUNCTION operation_authorized(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION operation_authorized(uuid) TO inframesh_sync;

CREATE FUNCTION notify_finding() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.resolved IS NULL AND (TG_OP='INSERT' OR OLD.resolved IS NOT NULL) THEN
  INSERT INTO mail_queue(recipient,subject,body,org_id,user_id)
   SELECT u.email,'InfraMesh operations alert',NEW.reason||' · Resource '||NEW.resource_id::text,NEW.org_id,u.id
   FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.org_id=NEW.org_id AND m.role IN ('Owner','Admin') AND u.verified;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER alert_delivery AFTER INSERT OR UPDATE OF resolved ON security_findings FOR EACH ROW EXECUTE FUNCTION notify_finding();

CREATE FUNCTION service_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM cloud_operations o WHERE o.org_id=NEW.org_id AND o.plan->>'source_id'=NEW.resource_id::text AND o.status IN ('pending','queued','running','reconcile')) OR
 (NEW.action='delete' AND EXISTS(SELECT FROM service_routes WHERE active_id=NEW.resource_id OR source_id=NEW.resource_id)) THEN
  RAISE EXCEPTION 'Resource is reserved by a recovery operation' USING ERRCODE='23505';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reserve_source BEFORE INSERT ON cloud_operations FOR EACH ROW EXECUTE FUNCTION service_guard();
CREATE UNIQUE INDEX one_source_recovery ON cloud_operations((plan->>'source_id')) WHERE plan ? 'source_id' AND status IN ('pending','queued','running','reconcile');
