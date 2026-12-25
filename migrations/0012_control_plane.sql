-- Management is explicitly delegated per account. Discovery credentials alone never authorize writes.
ALTER TABLE cloud_connections ADD UNIQUE(org_id,id);
CREATE TABLE resource_types (
 kind text PRIMARY KEY, category text NOT NULL, services jsonb NOT NULL, profiles jsonb NOT NULL
);
CREATE TABLE resource_capabilities (
 kind text REFERENCES resource_types, action text NOT NULL, live boolean NOT NULL, PRIMARY KEY(kind,action)
);
INSERT INTO resource_types VALUES
 ('vm','Compute','{"AWS":"EC2","Azure":"Virtual Machines","GCP":"Compute Engine"}',
 '{"AWS":{"t3.micro":800,"t3.medium":3100,"t3.large":6200},"Azure":{"Standard_B1s":1000,"Standard_B2s":3400},"GCP":{"e2-micro":700,"e2-medium":2600}}'),
 ('storage','Storage','{"AWS":"S3","Azure":"Blob Storage","GCP":"Cloud Storage"}',
 '{"AWS":{"standard":240},"Azure":{"standard":200},"GCP":{"standard":210}}'),
 ('database','Database','{"AWS":"RDS","Azure":"Azure SQL","GCP":"Cloud SQL"}',
 '{"AWS":{"db.t3.micro":1800},"Azure":{"Basic":500},"GCP":{"db-f1-micro":1200}}'),
 ('network','Networking','{"AWS":"VPC","Azure":"VNet","GCP":"VPC"}',
 '{"AWS":{"private":0},"Azure":{"private":0},"GCP":{"private":0}}');
INSERT INTO resource_capabilities
 SELECT kind,action,true FROM resource_types CROSS JOIN unnest(ARRAY['create','delete']) action;
INSERT INTO resource_capabilities VALUES ('vm','start',true),('vm','stop',true),('vm','restart',true),('vm','resize',false);
INSERT INTO resource_capabilities SELECT kind,'configure',false FROM resource_types;
CREATE TABLE governance_policies(
 org_id uuid NOT NULL,connection_id uuid NOT NULL,
 mode text NOT NULL CHECK(mode IN ('read-only','operations','provisioning','governance')),
 regions text[] NOT NULL, max_resources int NOT NULL CHECK(max_resources BETWEEN 1 AND 1000),
 max_cents bigint NOT NULL CHECK(max_cents BETWEEN 0 AND 100000000),
 revision bigint NOT NULL DEFAULT 1, granted_by uuid NOT NULL REFERENCES users,
 PRIMARY KEY(org_id,connection_id), FOREIGN KEY(org_id,connection_id) REFERENCES cloud_connections(org_id,id) ON DELETE CASCADE
);
CREATE TABLE managed_resources(
 org_id uuid NOT NULL, id uuid PRIMARY KEY, connection_id uuid NOT NULL,
 kind text NOT NULL REFERENCES resource_types, name text NOT NULL, region text NOT NULL,
 profile text NOT NULL, tags jsonb NOT NULL DEFAULT '{}', cents bigint NOT NULL,
 state text NOT NULL DEFAULT 'requested', native_id text, version bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(org_id,id),
 FOREIGN KEY(org_id,connection_id) REFERENCES cloud_connections(org_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX managed_names ON managed_resources(connection_id,name) WHERE state<>'deleted';
CREATE TABLE cloud_operations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL, resource_id uuid NOT NULL,
 requester uuid NOT NULL REFERENCES users,reviewer uuid REFERENCES users,
 request_key uuid NOT NULL,request_hash bytea NOT NULL,action text NOT NULL,
 plan jsonb NOT NULL,baseline bigint NOT NULL,policy_revision bigint NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','queued','running','succeeded','failed','rejected','cancelled','expired','reconcile')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 due timestamptz NOT NULL DEFAULT now(),attempts int NOT NULL DEFAULT 0,lease uuid,
 result text, UNIQUE(org_id,id),UNIQUE(org_id,requester,request_key),CHECK(reviewer IS DISTINCT FROM requester),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_active_operation ON cloud_operations(resource_id) WHERE status IN ('pending','queued','running','reconcile');
CREATE INDEX claim_operations ON cloud_operations(due) WHERE status IN ('queued','running');
CREATE INDEX tenant_operations ON cloud_operations(org_id,created_at DESC);
CREATE TABLE operation_steps (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,org_id uuid NOT NULL,operation_id uuid NOT NULL,
 status text NOT NULL,message text,created_at timestamptz DEFAULT now(),
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE
);
CREATE INDEX operation_log ON operation_steps(org_id,operation_id,id);
CREATE TABLE resource_dependencies(
 org_id uuid NOT NULL,resource_id uuid NOT NULL,depends_on uuid NOT NULL,
 PRIMARY KEY(resource_id,depends_on),CHECK(resource_id<>depends_on),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,depends_on) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE TABLE resource_state_history(
 org_id uuid NOT NULL,resource_id uuid NOT NULL,version bigint NOT NULL,
 state text NOT NULL,profile text NOT NULL,recorded_at timestamptz DEFAULT now(),
 PRIMARY KEY(resource_id,version), FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE TABLE resource_metrics(
 org_id uuid NOT NULL,resource_id uuid NOT NULL,observed_at timestamptz DEFAULT now(),
 metric text NOT NULL,value numeric NOT NULL,
 PRIMARY KEY(resource_id,metric,observed_at), FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['governance_policies','managed_resources','cloud_operations','operation_steps','resource_dependencies','resource_state_history','resource_metrics'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I TO inframesh_api USING (org_id=(SELECT tenant_scope())) WITH CHECK (org_id=(SELECT tenant_scope()))',t);
 EXECUTE format('CREATE POLICY worker ON %I TO inframesh_sync USING (true) WITH CHECK (true)',t);
 EXECUTE format('GRANT SELECT ON %I TO inframesh_api,inframesh_sync',t);
 END LOOP;
END $$;
GRANT SELECT ON resource_types,resource_capabilities TO inframesh_api,inframesh_sync;
GRANT INSERT,UPDATE ON governance_policies TO inframesh_api;
GRANT INSERT ON managed_resources,cloud_operations,resource_dependencies TO inframesh_api;
GRANT UPDATE(state) ON managed_resources TO inframesh_api;
GRANT UPDATE(status,reviewer,result,updated_at,due) ON cloud_operations TO inframesh_api;
GRANT UPDATE ON cloud_operations,managed_resources TO inframesh_sync;
GRANT INSERT ON resource_metrics TO inframesh_sync;

CREATE FUNCTION operation_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.status=NEW.status THEN RETURN NULL; END IF;
 INSERT INTO operation_steps(org_id,operation_id,status,message) VALUES(NEW.org_id,NEW.id,NEW.status,NEW.result);
 INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES(NEW.org_id,
  CASE WHEN NEW.status IN ('pending','cancelled') THEN NEW.requester WHEN NEW.status IN ('queued','rejected') THEN NEW.reviewer END,
  NEW.status,NEW.action,NEW.resource_id);
 IF NEW.status IN ('cancelled','rejected','expired','failed') AND NEW.action='create' THEN
  UPDATE managed_resources SET state='deleted' WHERE id=NEW.resource_id AND state='requested';
 END IF;
 IF NEW.status='succeeded' THEN
  INSERT INTO resource_state_history(org_id,resource_id,version,state,profile)
   SELECT org_id,id,version,state,profile FROM managed_resources WHERE id=NEW.resource_id;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER record_operation AFTER INSERT OR UPDATE OF status ON cloud_operations FOR EACH ROW EXECUTE FUNCTION operation_event();

CREATE FUNCTION operation_authorized(op uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM cloud_operations o JOIN managed_resources r ON r.id=o.resource_id
 JOIN governance_policies p ON p.org_id=o.org_id AND p.connection_id=r.connection_id
 JOIN resource_capabilities cap ON cap.kind=r.kind AND cap.action=o.action
 JOIN cloud_connections c ON c.id=r.connection_id AND (c.mock OR (cap.live AND c.authorized_at IS NOT NULL AND c.authorized_by IS NOT NULL))
 JOIN memberships a ON a.org_id=o.org_id AND a.user_id=o.requester
 JOIN memberships b ON b.org_id=o.org_id AND b.user_id=o.reviewer
 JOIN memberships g ON g.org_id=o.org_id AND g.user_id=p.granted_by
 WHERE o.id=op AND o.status IN ('queued','running') AND a.role IN ('Owner','Admin','Cloud Engineer')
 AND b.role IN ('Owner','Admin') AND g.role IN ('Owner','Admin')
 AND o.baseline=r.version AND o.policy_revision=p.revision AND r.region=ANY(p.regions)
 AND (p.mode='provisioning' OR (p.mode='operations' AND o.action IN ('start','stop','restart')))
 AND NOT EXISTS(SELECT FROM resource_dependencies d JOIN managed_resources parent ON parent.id=d.depends_on
  WHERE d.resource_id=r.id AND parent.state IN ('deleted','requested'))
 AND NOT (o.action='delete' AND EXISTS(SELECT FROM resource_dependencies d JOIN managed_resources child ON child.id=d.resource_id
  WHERE d.depends_on=r.id AND child.state<>'deleted')))
$$;
REVOKE EXECUTE ON FUNCTION operation_authorized(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION operation_authorized(uuid) TO inframesh_sync;

-- Managed rows survive provider rediscovery. Prefer the matching discovered row once available.
CREATE VIEW control_inventory WITH (security_invoker=true) AS
 SELECT r.*,NULL::uuid AS control_id FROM cloud_resources r
 UNION ALL
 SELECT m.org_id,m.connection_id,c.provider,c.account,m.region,t.services->>c.provider,t.category,
 coalesce(m.native_id,m.id::text),m.name,m.profile,m.state,m.id
 FROM managed_resources m JOIN cloud_connections c ON c.id=m.connection_id JOIN resource_types t ON t.kind=m.kind
 WHERE m.state NOT IN ('deleted','requested') AND NOT EXISTS(SELECT FROM cloud_resources d
 WHERE d.connection_id=m.connection_id AND d.resource_id=m.native_id AND d.region=m.region);
GRANT SELECT ON control_inventory TO inframesh_api;

CREATE FUNCTION protect_live_resources() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT OLD.mock AND EXISTS(SELECT FROM managed_resources WHERE connection_id=OLD.id AND state<>'deleted') THEN
  RAISE EXCEPTION 'Resolve managed resources before disconnecting' USING ERRCODE='23503';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER protect_live_resources BEFORE DELETE ON cloud_connections
 FOR EACH ROW EXECUTE FUNCTION protect_live_resources();
