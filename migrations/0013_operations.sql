CREATE TABLE automation_rules(
 org_id uuid NOT NULL, resource_id uuid PRIMARY KEY, author uuid NOT NULL REFERENCES users,
 threshold int NOT NULL CHECK(threshold BETWEEN 1 AND 100),
 interval_hours int NOT NULL CHECK(interval_hours IN (0,1,6,24)),
 protect boolean NOT NULL, due timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE TABLE recovery_points(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL,resource_id uuid NOT NULL,
 captured timestamptz NOT NULL DEFAULT now(), snapshot jsonb NOT NULL,
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
CREATE INDEX recovery_recent ON recovery_points(org_id,captured DESC);
CREATE TABLE infrastructure_stacks(
 org_id uuid NOT NULL, operation_id uuid PRIMARY KEY, document jsonb NOT NULL,
 FOREIGN KEY(org_id,operation_id) REFERENCES cloud_operations(org_id,id) ON DELETE CASCADE
);
CREATE TABLE security_findings(
 org_id uuid NOT NULL, resource_id uuid NOT NULL, reason text NOT NULL,
 opened timestamptz NOT NULL DEFAULT now(),resolved timestamptz,
 PRIMARY KEY(resource_id,reason),
 FOREIGN KEY(org_id,resource_id) REFERENCES managed_resources(org_id,id) ON DELETE CASCADE
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['automation_rules','recovery_points','infrastructure_stacks','security_findings'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I TO inframesh_api USING(org_id=(SELECT tenant_scope())) WITH CHECK(org_id=(SELECT tenant_scope()))',t);
 EXECUTE format('GRANT SELECT ON %I TO inframesh_api',t);
 END LOOP;
END $$;
GRANT INSERT,UPDATE ON automation_rules TO inframesh_api;
GRANT INSERT ON infrastructure_stacks TO inframesh_api;
CREATE INDEX operations_refresh ON operation_steps(org_id,id DESC);
CREATE INDEX recent_metrics ON resource_metrics(org_id,observed_at DESC);

-- Collect inventory observations separately from synthetic sandbox utilization.
CREATE FUNCTION sample_control(env text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE x record; load int; issue record; tick timestamptz:=date_bin('30 seconds',now(),'2000-01-01'::timestamptz);
BEGIN
 IF NOT EXISTS(SELECT FROM runtime_environment WHERE name=env) OR NOT pg_try_advisory_xact_lock(1893013) THEN RETURN; END IF;
 FOR x IN SELECT r.*,c.provider,c.mock,c.status,c.inventory_at,a.threshold,a.interval_hours,a.due,a.author,
     d.state observed,p.mode,p.granted_by
   FROM managed_resources r JOIN cloud_connections c ON c.id=r.connection_id
   LEFT JOIN automation_rules a ON a.resource_id=r.id
   LEFT JOIN governance_policies p ON p.connection_id=c.id
   LEFT JOIN cloud_resources d ON d.connection_id=c.id AND d.region=r.region AND d.resource_id=r.native_id
   WHERE r.state NOT IN ('requested','deleted')
 LOOP
  load:=CASE WHEN x.mock AND x.kind='vm' THEN CASE WHEN x.state='running' THEN 10+floor(random()*80)::int ELSE 0 END END;
  INSERT INTO resource_metrics(org_id,resource_id,observed_at,metric,value)
   VALUES(x.org_id,x.id,tick,'inventory_visible',CASE WHEN x.mock OR x.observed IS NOT NULL THEN 1 ELSE 0 END)
   ON CONFLICT DO NOTHING;
  IF load IS NOT NULL THEN
    INSERT INTO resource_metrics(org_id,resource_id,observed_at,metric,value)
     VALUES(x.org_id,x.id,tick,'simulated_cpu_percent',load) ON CONFLICT DO NOTHING;
    SELECT value INTO load FROM resource_metrics WHERE resource_id=x.id AND metric='simulated_cpu_percent' AND observed_at=tick;
  ELSIF NOT x.mock AND x.kind='vm' THEN
    SELECT value INTO load FROM resource_metrics WHERE resource_id=x.id AND metric='cpu_percent' AND observed_at>now()-interval '15 minutes' ORDER BY observed_at DESC LIMIT 1;
  END IF;
  IF x.interval_hours>0 AND x.due<=now() AND EXISTS(SELECT FROM memberships WHERE org_id=x.org_id AND user_id=x.author AND role IN ('Owner','Admin')) THEN
   UPDATE automation_rules SET due=now()+make_interval(hours=>interval_hours) WHERE resource_id=x.id AND due=x.due AND interval_hours>0;
   IF FOUND THEN
    INSERT INTO recovery_points(org_id,resource_id,snapshot)
    VALUES(x.org_id,x.id,jsonb_build_object('name',x.name,'provider',x.provider,'kind',x.kind,'region',x.region,'profile',x.profile,'tags',x.tags,'version',x.version));
   END IF;
  END IF;
  FOR issue IN SELECT * FROM (VALUES
    ('Simulated CPU threshold exceeded',x.mock AND load>=x.threshold),
    ('CPU threshold exceeded',NOT x.mock AND load>=x.threshold),
    ('No recent CPU telemetry',NOT x.mock AND x.kind='vm' AND x.state='running' AND load IS NULL AND x.threshold IS NOT NULL),
    ('Inventory stale or resource missing',NOT x.mock AND (x.observed IS NULL OR x.inventory_at IS NULL OR x.inventory_at<now()-interval '24 hours')),
    ('Missing owner tag',NOT (x.tags ? 'owner') OR coalesce(x.tags->>'owner','')=''),
    ('No scheduled configuration backup',coalesce(x.interval_hours,0)=0),
    ('Grant administrator no longer authorized',x.mode<>'read-only' AND NOT EXISTS(SELECT FROM memberships WHERE org_id=x.org_id AND user_id=x.granted_by AND role IN ('Owner','Admin')))
  ) checks(reason,active)
  LOOP
   IF issue.active THEN
    INSERT INTO security_findings(org_id,resource_id,reason) VALUES(x.org_id,x.id,issue.reason)
    ON CONFLICT(resource_id,reason) DO UPDATE SET resolved=NULL,opened=now() WHERE security_findings.resolved IS NOT NULL;
   ELSE
    UPDATE security_findings SET resolved=now() WHERE resource_id=x.id AND reason=issue.reason AND resolved IS NULL;
   END IF;
  END LOOP;
 END LOOP;
 UPDATE security_findings f SET resolved=now() FROM managed_resources r WHERE r.id=f.resource_id AND r.state='deleted' AND f.resolved IS NULL;
 DELETE FROM resource_metrics WHERE observed_at<now()-interval '7 days' AND metric IN ('inventory_visible','simulated_cpu_percent','cpu_percent');
 DELETE FROM recovery_points WHERE captured<now()-interval '30 days';
END $$;
REVOKE EXECUTE ON FUNCTION sample_control(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sample_control(text) TO inframesh_sync;
