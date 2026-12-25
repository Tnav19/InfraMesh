UPDATE resource_capabilities SET live=true WHERE kind='vm' AND action IN ('resize','configure');

-- Tie native service and workload decisions to the same approved provider revision.
CREATE FUNCTION protect_execution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE target record;
BEGIN
 SELECT r.kind,r.tags,c.mock,d.revision INTO STRICT target FROM managed_resources r
 JOIN cloud_connections c ON c.id=r.connection_id LEFT JOIN deployment_revisions d ON d.connection_id=c.id
 WHERE r.id=NEW.resource_id AND r.org_id=NEW.org_id;
 IF NOT target.mock AND NEW.action='configure' THEN
   IF target.kind<>'vm' OR NOT (NEW.plan->'tags' ?& ARRAY(SELECT jsonb_object_keys(target.tags)))
     OR EXISTS(SELECT FROM jsonb_each_text(NEW.plan->'tags') v WHERE v.key NOT LIKE 'im-%' OR v.value !~ '^[a-z0-9_-]{1,63}$') THEN
    RAISE EXCEPTION 'Live VM changes require im-prefixed labels and portable values' USING ERRCODE='23514';
   END IF;
 END IF;
 IF NOT target.mock AND NEW.plan ? 'service' AND target.revision IS NOT NULL THEN
  NEW.plan:=NEW.plan||jsonb_build_object('service_revision',target.revision);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER restrict_execution BEFORE INSERT ON cloud_operations FOR EACH ROW EXECUTE FUNCTION protect_execution();
CREATE INDEX pending_expiry ON cloud_operations(created_at) WHERE status='pending';
CREATE INDEX application_log_actor_time ON application_logs(org_id,actor,recorded DESC);
CREATE INDEX reservation_lookup ON cloud_operations(org_id,(plan->>'source_id')) WHERE status IN ('pending','queued','running','reconcile');
CREATE INDEX active_managed_account ON managed_resources(org_id,connection_id) WHERE state<>'deleted' AND imported IS NULL;
