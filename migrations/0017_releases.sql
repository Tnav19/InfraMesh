INSERT INTO resource_types VALUES
 ('container','Containers','{"AWS":"ECS Fargate","Azure":"Container Apps","GCP":"Cloud Run"}',
 '{"AWS":{"standard":3200},"Azure":{"standard":2900},"GCP":{"standard":2400}}'),
 ('function','Serverless','{"AWS":"Lambda","Azure":"Functions","GCP":"Cloud Functions"}',
 '{"AWS":{"standard":900},"Azure":{"standard":850},"GCP":{"standard":800}}');
INSERT INTO resource_capabilities SELECT kind,action,true FROM resource_types
 CROSS JOIN unnest(ARRAY['create','release','delete']) action WHERE kind IN ('container','function');

-- Raw infrastructure state is append-only and never readable by the API role.
CREATE TABLE stack_checkpoints (
 org_id uuid NOT NULL,resource_id uuid NOT NULL,operation_id uuid PRIMARY KEY,
 sequence bigint NOT NULL, payload bytea NOT NULL,checksum text NOT NULL,
 completed timestamptz NOT NULL DEFAULT now(), UNIQUE(resource_id,sequence),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE
);
ALTER TABLE stack_checkpoints ENABLE ROW LEVEL SECURITY;
CREATE POLICY worker ON stack_checkpoints TO inframesh_sync USING(true) WITH CHECK(true);
GRANT SELECT,INSERT ON stack_checkpoints TO inframesh_sync;
CREATE INDEX tenant_release_history ON cloud_operations(org_id,resource_id,created_at DESC);

CREATE TABLE release_evidence(
 org_id uuid NOT NULL,operation_id uuid PRIMARY KEY, summary jsonb NOT NULL,created_at timestamptz DEFAULT now(),
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE
);
ALTER TABLE release_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY worker ON release_evidence TO inframesh_sync USING(true) WITH CHECK(true);
CREATE POLICY tenant ON release_evidence FOR SELECT TO inframesh_api USING(org_id=(SELECT tenant_scope()));
GRANT INSERT,SELECT ON release_evidence TO inframesh_sync;
GRANT SELECT ON release_evidence TO inframesh_api;

CREATE FUNCTION validate_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.plan->>'kind' IN ('container','function') THEN
  IF NEW.action NOT IN ('create','release','delete') OR (NEW.action<>'delete' AND jsonb_typeof(NEW.plan->'workload') IS DISTINCT FROM 'object') THEN
   RAISE EXCEPTION 'Invalid deployment request' USING ERRCODE='23514';
  END IF;
  IF NEW.action='release' AND EXISTS(SELECT FROM cloud_operations o WHERE o.org_id=NEW.org_id AND o.resource_id=NEW.resource_id AND o.action='create' AND
    (o.plan#>>'{workload,network}' IS DISTINCT FROM NEW.plan#>>'{workload,network}' OR o.plan#>>'{workload,database}' IS DISTINCT FROM NEW.plan#>>'{workload,database}')) THEN
   RAISE EXCEPTION 'Network or database replacement requires a separate deployment' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_release BEFORE INSERT ON cloud_operations FOR EACH ROW EXECUTE FUNCTION validate_release();
