-- Adoption records local ownership. It never issues provider writes.
ALTER TABLE managed_resources ADD COLUMN imported jsonb, ADD COLUMN adopted_by uuid REFERENCES users;
ALTER TABLE managed_resources ADD CHECK ((imported IS NULL)=(adopted_by IS NULL));
INSERT INTO resource_types VALUES ('inventory','Inventory','{}','{}');
CREATE UNIQUE INDEX adopted_identity ON managed_resources(connection_id,region,(imported->>'service'),native_id) WHERE imported IS NOT NULL;
CREATE INDEX adopted_list ON managed_resources(org_id,connection_id,id) WHERE imported IS NOT NULL;
GRANT UPDATE(imported,profile,version) ON managed_resources TO inframesh_api;

CREATE TABLE deployment_revisions(
 org_id uuid NOT NULL,connection_id uuid PRIMARY KEY,revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{64}$'),
 FOREIGN KEY(org_id,connection_id) REFERENCES cloud_connections(org_id,id) ON DELETE CASCADE
);
ALTER TABLE deployment_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON deployment_revisions TO inframesh_api USING(org_id=(SELECT tenant_scope()));
CREATE POLICY publication ON deployment_revisions TO inframesh_sync USING(true) WITH CHECK(true);
GRANT SELECT ON deployment_revisions TO inframesh_api;
GRANT SELECT,INSERT,UPDATE,DELETE ON deployment_revisions TO inframesh_sync;

CREATE VIEW adoption_status WITH (security_invoker=true) AS
 SELECT m.org_id,m.id,m.connection_id,m.adopted_by,m.created_at,m.native_id,m.region,m.kind,m.state,m.imported,
   c.provider,c.account,c.mock,c.inventory_at, d.name,d.kind observed_kind,d.state observed_state,
   CASE WHEN d.resource_id IS NULL THEN 'missing'
        WHEN d.kind<>m.imported->>'kind' OR d.name<>m.imported->>'name' OR d.state<>m.imported->>'state' THEN 'changed'
        ELSE 'matched' END drift
 FROM managed_resources m JOIN cloud_connections c ON c.id=m.connection_id
 LEFT JOIN cloud_resources d ON d.connection_id=m.connection_id AND d.region=m.region AND d.resource_id=m.native_id AND d.service=m.imported->>'service'
 WHERE m.imported IS NOT NULL;
GRANT SELECT ON adoption_status TO inframesh_api,inframesh_sync;

CREATE OR REPLACE VIEW control_inventory WITH (security_invoker=true) AS
 SELECT r.*,m.id AS control_id FROM cloud_resources r
 LEFT JOIN managed_resources m ON m.connection_id=r.connection_id AND m.region=r.region AND m.native_id=r.resource_id
 AND m.state NOT IN ('deleted','requested') AND (m.imported IS NULL OR m.imported->>'service'=r.service)
 UNION ALL
 SELECT m.org_id,m.connection_id,c.provider,c.account,m.region,t.services->>c.provider,t.category,
 coalesce(m.native_id,m.id::text),m.name,m.profile,m.state,m.id
 FROM managed_resources m JOIN cloud_connections c ON c.id=m.connection_id JOIN resource_types t ON t.kind=m.kind
 WHERE m.imported IS NULL AND m.state NOT IN ('deleted','requested') AND NOT EXISTS(SELECT FROM cloud_resources d
 WHERE d.connection_id=m.connection_id AND d.resource_id=m.native_id AND d.region=m.region);

CREATE FUNCTION pin_deployment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE target record;
BEGIN
 SELECT m.imported,m.native_id,m.kind,c.mock,d.revision INTO STRICT target FROM managed_resources m
 JOIN cloud_connections c ON c.id=m.connection_id LEFT JOIN deployment_revisions d ON d.connection_id=c.id
 WHERE m.id=NEW.resource_id AND m.org_id=NEW.org_id;
 IF target.imported IS NOT NULL THEN
  IF target.kind<>'vm' OR NEW.action NOT IN ('start','stop') OR NOT EXISTS(SELECT FROM adoption_status WHERE id=NEW.resource_id AND drift='matched') THEN
    RAISE EXCEPTION 'Unsupported import operation or stale inventory' USING ERRCODE='23505';
  END IF;
  NEW.plan:=NEW.plan||jsonb_build_object('adopted',target.native_id,'inventory',target.imported);
 END IF;
 IF NOT target.mock AND NOT NEW.plan ? 'service' THEN
  IF target.revision IS NULL THEN RAISE EXCEPTION 'No deployment revision' USING ERRCODE='23505'; END IF;
  NEW.plan:=NEW.plan||jsonb_build_object('deployment_revision',target.revision);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER deployment_pin BEFORE INSERT ON cloud_operations FOR EACH ROW EXECUTE FUNCTION pin_deployment();

ALTER FUNCTION operation_authorized(uuid) RENAME TO service_authorized;
REVOKE EXECUTE ON FUNCTION service_authorized(uuid) FROM inframesh_sync;
CREATE FUNCTION operation_authorized(op uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT service_authorized(op) AND EXISTS(SELECT FROM cloud_operations o JOIN managed_resources r ON r.id=o.resource_id
 JOIN cloud_connections c ON c.id=r.connection_id LEFT JOIN deployment_revisions d ON d.connection_id=c.id
 WHERE o.id=op AND (c.mock OR o.plan ? 'service' OR o.plan->>'deployment_revision'=d.revision)
 AND (r.imported IS NULL OR (o.plan->>'adopted'=r.native_id AND o.action IN ('start','stop')
 AND EXISTS(SELECT FROM adoption_status s WHERE s.id=r.id AND s.drift='matched'))))
$$;
REVOKE EXECUTE ON FUNCTION operation_authorized(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION operation_authorized(uuid) TO inframesh_sync;
