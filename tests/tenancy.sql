-- Run on a single pooled backend. Queries intentionally omit tenant filters.
BEGIN;
INSERT INTO users(name,email,password_hash,verified) VALUES ('Tenant tester','scope@example.test','disabled',true) RETURNING id AS actor \gset
SELECT create_workspace(:'actor','A') AS a,create_workspace(:'actor','B') AS b \gset
INSERT INTO projects(org_id,name,environment) VALUES (:'a','Shared','Development'),(:'b','Shared','Development');
INSERT INTO cloud_connections(org_id,name,account,role_arn,regions,inventory,costs)
SELECT id,'VM','123456789000','mock','{}','[{"id":"vm","service":"EC2"}]','[{"date":"2026-01-01","amount":1}]'
FROM organizations WHERE id IN (:'a',:'b');
SET LOCAL ROLE inframesh_api;
DO $$ BEGIN
 ASSERT NOT EXISTS(SELECT FROM organizations);
 ASSERT NOT EXISTS(SELECT FROM projects);
 ASSERT NOT EXISTS(SELECT FROM cloud_inventory);
 ASSERT NOT EXISTS(SELECT FROM cloud_resources);
 ASSERT NOT EXISTS(SELECT FROM daily_costs);
END $$;
SELECT set_config('inframesh.org',:'a',true),set_config('inframesh.actor',:'actor',true),set_config('test.other',:'b',true);
DO $$ DECLARE other uuid:=current_setting('test.other')::uuid;
BEGIN
 ASSERT (SELECT count(*) FROM organizations)=1;
 ASSERT (SELECT count(*) FROM memberships)=1;
 ASSERT (SELECT count(*) FROM cloud_inventory)=1;
 ASSERT (SELECT count(*) FROM cloud_resources)=1;
 ASSERT (SELECT count(*) FROM daily_costs)=1;
 ASSERT (SELECT count(*) FROM allocated_costs)=1;
 ASSERT (SELECT count(*) FROM projects)=1;
 UPDATE projects SET name='changed' WHERE org_id=other;
 ASSERT NOT FOUND;
 BEGIN
  INSERT INTO projects(org_id,name,environment) VALUES(other,'Invalid','Production');
  RAISE EXCEPTION 'Cross-tenant insert succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  UPDATE projects SET org_id=other;
  RAISE EXCEPTION 'Cross-tenant move succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('inframesh.actor',gen_random_uuid()::text,true);
DO $$ BEGIN ASSERT NOT EXISTS(SELECT FROM projects); END $$;
ROLLBACK;
BEGIN;
SET LOCAL ROLE inframesh_api;
DO $$ BEGIN ASSERT tenant_scope() IS NULL; END $$;
COMMIT;
BEGIN;
SET LOCAL ROLE inframesh_api;
SELECT set_config('inframesh.org',gen_random_uuid()::text,true);
COMMIT;
BEGIN;
SET LOCAL ROLE inframesh_api;
DO $$ BEGIN ASSERT nullif(current_setting('inframesh.org',true),'') IS NULL; END $$;
ROLLBACK;
