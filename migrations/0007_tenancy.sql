-- Dedicated NOLOGIN roles. The deployment login must be allowed to SET ROLE.
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['inframesh_api','inframesh_jobs','inframesh_sync'] LOOP
   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
     EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOBYPASSRLS',r);
   ELSIF EXISTS (SELECT FROM pg_roles WHERE rolname=r AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
     RAISE EXCEPTION 'Unsafe existing runtime role %',r;
   END IF;
 END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO inframesh_api,inframesh_jobs,inframesh_sync;
CREATE INDEX memberships_by_user ON memberships(user_id,org_id);
CREATE INDEX projects_by_creation ON projects(org_id,created_at,id);
CREATE INDEX team_directory ON memberships(org_id,role,user_id);
CREATE INDEX mail_ready ON mail_queue(due,id);
CREATE INDEX active_sessions ON sessions(user_id,expires);
CREATE INDEX cloud_by_tenant ON cloud_connections(org_id,provider,account);
CREATE INDEX agent_rate ON agent_audit(org_id,actor,created_at DESC) WHERE event='planning';
CREATE INDEX cloud_active ON cloud_connections(org_id,due) WHERE status='syncing';
ALTER TABLE mail_queue ADD COLUMN lease uuid;

-- These three entry points are the only membership bootstrap operations.
CREATE FUNCTION my_organizations(person uuid) RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('id',o.id,'name',o.name,'sandbox',o.sandbox,'slug',o.slug,'role',m.role)
 FROM organizations o JOIN memberships m ON m.org_id=o.id
 WHERE m.user_id=person ORDER BY o.name,o.id
$$;
CREATE FUNCTION create_workspace(person uuid,label text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE tenant uuid;
BEGIN
 INSERT INTO organizations(name) VALUES(label) RETURNING id INTO tenant;
 INSERT INTO memberships(org_id,user_id,role) VALUES(tenant,person,'Owner');
 RETURN tenant;
END $$;
CREATE FUNCTION join_workspace(person uuid,proof bytea) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH accepted AS (
 DELETE FROM invitations WHERE token=proof AND expires>now()
 AND email=(SELECT email FROM users WHERE id=person AND verified) RETURNING org_id,role)
 INSERT INTO memberships(org_id,user_id,role) SELECT org_id,person,role FROM accepted RETURNING org_id
$$;
CREATE FUNCTION tenant_scope() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT org_id FROM memberships
 WHERE org_id=nullif(current_setting('inframesh.org',true),'')::uuid
 AND user_id=nullif(current_setting('inframesh.actor',true),'')::uuid
$$;
REVOKE EXECUTE ON FUNCTION my_organizations(uuid),create_workspace(uuid,text),join_workspace(uuid,bytea),tenant_scope(),execute_agent_change(),schedule_finops(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_organizations(uuid),create_workspace(uuid,text),join_workspace(uuid,bytea),tenant_scope() TO inframesh_api;
GRANT EXECUTE ON FUNCTION execute_agent_change(),schedule_finops(timestamptz) TO inframesh_jobs;

DO $$
DECLARE t text; predicate text;
BEGIN
 FOREACH t IN ARRAY ARRAY['organizations','memberships','projects','invitations','provider_links',
 'cloud_connections','budgets','finops_deliveries','agent_turns','agent_audit','change_requests','sandbox_power','mail_queue'] LOOP
   predicate := CASE t
     WHEN 'organizations' THEN 'id=(SELECT tenant_scope())'
     WHEN 'sandbox_power' THEN 'connection_id IN (SELECT id FROM cloud_connections)'
     WHEN 'agent_turns' THEN 'org_id=(SELECT tenant_scope()) AND user_id=nullif(current_setting(''inframesh.actor'',true),'''')::uuid'
     ELSE 'org_id=(SELECT tenant_scope())' END;
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY tenant ON %I TO inframesh_api USING (%s) WITH CHECK (%s)',t,predicate,predicate);
   EXECUTE format('CREATE POLICY scheduler ON %I TO inframesh_jobs USING (true) WITH CHECK (true)',t);
 END LOOP;
END $$;
CREATE POLICY enqueue ON mail_queue FOR INSERT TO inframesh_api WITH CHECK (org_id IS NULL AND user_id IS NULL);
CREATE POLICY discovery ON cloud_connections TO inframesh_sync USING (true) WITH CHECK (true);
CREATE POLICY discovery ON projects FOR SELECT TO inframesh_sync USING (true);
ALTER VIEW allocated_costs SET (security_invoker=true);
ALTER VIEW budget_status SET (security_invoker=true);
ALTER VIEW cloud_inventory SET (security_invoker=true);
ALTER VIEW discovered_inventory SET (security_invoker=true);
GRANT SELECT ON discovered_inventory TO inframesh_api,inframesh_jobs;
-- PostgreSQL row locks require UPDATE privilege. Policies deny actual changes.
GRANT UPDATE (id) ON projects,cloud_connections TO inframesh_jobs;
GRANT UPDATE (user_id) ON memberships TO inframesh_jobs;
CREATE POLICY lock_only ON memberships AS RESTRICTIVE FOR UPDATE TO inframesh_jobs WITH CHECK (false);
CREATE POLICY lock_only ON projects AS RESTRICTIVE FOR UPDATE TO inframesh_jobs WITH CHECK (false);
CREATE POLICY lock_only ON cloud_connections AS RESTRICTIVE FOR UPDATE TO inframesh_jobs WITH CHECK (false);

GRANT SELECT,INSERT,UPDATE,DELETE ON sessions,auth_limits,memberships,projects,invitations,
 provider_links,cloud_connections,budgets TO inframesh_api;
GRANT SELECT,INSERT,UPDATE ON users,change_requests TO inframesh_api;
GRANT SELECT,UPDATE,DELETE ON organizations TO inframesh_api;
GRANT SELECT,INSERT,DELETE ON agent_turns,mail_queue TO inframesh_api;
GRANT SELECT,INSERT ON agent_audit TO inframesh_api;
GRANT SELECT ON sandbox_power,finops_deliveries,allocated_costs,budget_status,cloud_inventory,runtime_environment TO inframesh_api;
GRANT USAGE ON SEQUENCE mail_queue_id_seq TO inframesh_api,inframesh_jobs;
GRANT SELECT ON organizations,memberships,projects,cloud_connections,allocated_costs,budget_status,cloud_inventory,users TO inframesh_jobs;
GRANT SELECT,INSERT,UPDATE,DELETE ON budgets,sandbox_power,finops_deliveries,mail_queue TO inframesh_jobs;
GRANT SELECT,UPDATE ON change_requests TO inframesh_jobs;
GRANT INSERT ON agent_audit TO inframesh_jobs;
GRANT SELECT ON projects,runtime_environment,cloud_connections TO inframesh_sync;
GRANT UPDATE ON cloud_connections TO inframesh_sync;

