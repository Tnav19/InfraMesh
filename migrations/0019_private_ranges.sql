-- Reserve a private /16 while approval or cleanup is outstanding.
ALTER TABLE managed_resources ADD COLUMN private_range smallint CHECK(private_range BETWEEN 0 AND 255);
UPDATE managed_resources r SET private_range=(o.plan#>>'{workload,network}')::smallint
FROM cloud_operations o WHERE o.resource_id=r.id AND o.org_id=r.org_id AND o.action='create'
 AND r.kind IN ('container','function') AND r.state<>'deleted';
CREATE UNIQUE INDEX active_private_ranges ON managed_resources(org_id,connection_id,private_range)
 WHERE private_range IS NOT NULL AND state<>'deleted';

CREATE FUNCTION reserve_private_range() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.action='create' AND NEW.plan->>'kind' IN ('container','function') THEN
  UPDATE managed_resources SET private_range=(NEW.plan#>>'{workload,network}')::smallint
  WHERE id=NEW.resource_id AND org_id=NEW.org_id AND private_range IS NULL
   AND NEW.plan#>>'{workload,network}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing or conflicting private range' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reserve_network AFTER INSERT ON cloud_operations FOR EACH ROW EXECUTE FUNCTION reserve_private_range();
