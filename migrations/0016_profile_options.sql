ALTER TABLE deployment_revisions ADD COLUMN choices jsonb NOT NULL DEFAULT '[]';
GRANT UPDATE(choices) ON deployment_revisions TO inframesh_api;
-- No API update policy. Only the worker publishes configurations.
ALTER POLICY tenant ON deployment_revisions WITH CHECK(false);
-- Release must not remove the actual provider object or any historical operations.
CREATE FUNCTION release_import(tenant uuid,asset uuid,actor uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE previous text;
BEGIN
 IF tenant IS DISTINCT FROM tenant_scope() OR actor IS DISTINCT FROM nullif(current_setting('inframesh.actor',true),'')::uuid OR NOT EXISTS(SELECT FROM memberships WHERE org_id=tenant AND user_id=actor AND role IN ('Owner','Admin')) THEN RETURN false; END IF;
 SELECT native_id INTO previous FROM managed_resources WHERE org_id=tenant AND id=asset AND imported IS NOT NULL FOR UPDATE;
 IF previous IS NULL OR EXISTS(SELECT FROM cloud_operations WHERE resource_id=asset AND status IN ('pending','queued','running','reconcile'))
 OR EXISTS(SELECT FROM resource_dependencies WHERE depends_on=asset)
 OR EXISTS(SELECT FROM automation_rules WHERE resource_id=asset AND protect) THEN RETURN false; END IF;
 UPDATE managed_resources SET state='deleted',adopted_by=NULL,imported=NULL,version=version+1 WHERE id=asset;
 INSERT INTO agent_audit(org_id,actor,event,tool,target) VALUES(tenant,actor,'released','inventory',asset);
 RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION release_import(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION release_import(uuid,uuid,uuid) TO inframesh_api;

-- Importing hundreds of read-only records must not start per-resource billing,
-- configuration snapshots or an alert storm. Discovery supplies their health.
CREATE OR REPLACE FUNCTION sample_control(env text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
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
   WHERE r.imported IS NULL AND r.state NOT IN ('requested','deleted')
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
