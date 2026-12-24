-- Normalized, indexed resource inventory and daily billing fact tables.
-- Kept in sync from cloud_connections via a SECURITY DEFINER trigger so existing
-- worker/test snapshot writes continue working while reads avoid JSONB expansion.

CREATE TABLE cloud_resources (
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 connection_id uuid NOT NULL REFERENCES cloud_connections ON DELETE CASCADE,
 provider text NOT NULL,
 account text NOT NULL,
 region text NOT NULL,
 service text NOT NULL,
 category text NOT NULL,
 resource_id text NOT NULL,
 name text NOT NULL DEFAULT '',
 kind text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'Listed',
 PRIMARY KEY (connection_id, region, service, resource_id)
);
CREATE INDEX cloud_resources_lookup ON cloud_resources(org_id, provider, category, service, region);
CREATE INDEX cloud_resources_sort ON cloud_resources(org_id, provider, account, service, region, resource_id);

CREATE TABLE daily_costs (
 id bigserial PRIMARY KEY,
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 connection_id uuid NOT NULL REFERENCES cloud_connections ON DELETE CASCADE,
 provider text NOT NULL,
 account text NOT NULL,
 day date NOT NULL,
 service text NOT NULL,
 tag text NOT NULL DEFAULT '',
 amount numeric NOT NULL,
 estimated boolean NOT NULL DEFAULT false,
 UNIQUE (connection_id, day, service, tag)
);
CREATE INDEX daily_costs_org_day ON daily_costs(org_id, day DESC, provider, service);
CREATE INDEX daily_costs_tag ON daily_costs(org_id, tag) WHERE tag <> '';

CREATE FUNCTION sync_cloud_facts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
 min_day date;
 max_day date;
BEGIN
 IF TG_OP = 'UPDATE' AND (NEW.provider IS DISTINCT FROM OLD.provider OR NEW.account IS DISTINCT FROM OLD.account) THEN
   UPDATE cloud_resources SET provider = NEW.provider, account = NEW.account WHERE connection_id = NEW.id;
   UPDATE daily_costs SET provider = NEW.provider, account = NEW.account WHERE connection_id = NEW.id;
 END IF;

 IF (TG_OP = 'INSERT' AND jsonb_array_length(NEW.inventory) > 0)
    OR (TG_OP = 'UPDATE' AND NEW.inventory IS DISTINCT FROM OLD.inventory) THEN
   DELETE FROM cloud_resources WHERE connection_id = NEW.id;
   INSERT INTO cloud_resources(org_id, connection_id, provider, account, region, service, category, resource_id, name, kind, state)
   SELECT NEW.org_id, NEW.id, NEW.provider, NEW.account,
          coalesce(item->>'region', 'global'),
          coalesce(item->>'service', 'Other'),
          CASE item->>'service'
            WHEN 'EC2' THEN 'Compute'
            WHEN 'RDS' THEN 'Database'
            WHEN 'S3' THEN 'Storage'
            ELSE coalesce(item->>'category', 'Other')
          END,
          coalesce(item->>'id', ''),
          coalesce(item->>'name', ''),
          coalesce(item->>'kind', ''),
          coalesce(item->>'state', 'Listed')
   FROM jsonb_array_elements(NEW.inventory) item
   ON CONFLICT (connection_id, region, service, resource_id) DO UPDATE SET
     name = EXCLUDED.name,
     kind = EXCLUDED.kind,
     category = EXCLUDED.category,
     state = EXCLUDED.state;
 END IF;

 IF (TG_OP = 'INSERT' AND jsonb_array_length(NEW.costs) > 0)
    OR (TG_OP = 'UPDATE' AND NEW.costs IS DISTINCT FROM OLD.costs AND jsonb_array_length(NEW.costs) > 0) THEN
   -- Replace only the date span contained in the incoming snapshot so older history is retained.
   SELECT min((d->>'date')::date), max((d->>'date')::date)
     INTO min_day, max_day
     FROM jsonb_array_elements(NEW.costs) d;
   IF min_day IS NOT NULL THEN
     DELETE FROM daily_costs WHERE connection_id = NEW.id AND day BETWEEN min_day AND max_day;
     INSERT INTO daily_costs(org_id, connection_id, provider, account, day, service, tag, amount, estimated)
     SELECT NEW.org_id, NEW.id, NEW.provider, NEW.account,
            (d->>'date')::date,
            coalesce(d->>'service', 'Other'),
            coalesce(d->>'tag', ''),
            sum((d->>'amount')::numeric),
            coalesce(bool_or((d->>'estimated')::boolean), false)
     FROM jsonb_array_elements(NEW.costs) d
     GROUP BY (d->>'date')::date, coalesce(d->>'service', 'Other'), coalesce(d->>'tag', '');
   END IF;
 END IF;

 RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION sync_cloud_facts() FROM PUBLIC;

CREATE TRIGGER cloud_facts_sync
 AFTER INSERT OR UPDATE OF inventory, costs, provider, account ON cloud_connections
 FOR EACH ROW EXECUTE FUNCTION sync_cloud_facts();

-- Backfill existing snapshots.
INSERT INTO cloud_resources(org_id, connection_id, provider, account, region, service, category, resource_id, name, kind, state)
SELECT c.org_id, c.id, c.provider, c.account,
       coalesce(item->>'region', 'global'),
       coalesce(item->>'service', 'Other'),
       CASE item->>'service'
         WHEN 'EC2' THEN 'Compute'
         WHEN 'RDS' THEN 'Database'
         WHEN 'S3' THEN 'Storage'
         ELSE coalesce(item->>'category', 'Other')
       END,
       coalesce(item->>'id', ''),
       coalesce(item->>'name', ''),
       coalesce(item->>'kind', ''),
       coalesce(item->>'state', 'Listed')
FROM cloud_connections c
CROSS JOIN LATERAL jsonb_array_elements(c.inventory) item
ON CONFLICT (connection_id, region, service, resource_id) DO NOTHING;

INSERT INTO daily_costs(org_id, connection_id, provider, account, day, service, tag, amount, estimated)
SELECT c.org_id, c.id, c.provider, c.account,
       (d->>'date')::date,
       coalesce(d->>'service', 'Other'),
       coalesce(d->>'tag', ''),
       sum((d->>'amount')::numeric),
       coalesce(bool_or((d->>'estimated')::boolean), false)
FROM cloud_connections c
CROSS JOIN LATERAL jsonb_array_elements(c.costs) d
GROUP BY c.org_id, c.id, c.provider, c.account,
         (d->>'date')::date, coalesce(d->>'service', 'Other'), coalesce(d->>'tag', '')
ON CONFLICT (connection_id, day, service, tag) DO NOTHING;

-- Enforce tenant isolation on both fact tables. Writes flow exclusively through sync_cloud_facts().
ALTER TABLE cloud_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON cloud_resources TO inframesh_api
 USING (org_id = (SELECT tenant_scope())) WITH CHECK (org_id = (SELECT tenant_scope()));
CREATE POLICY scheduler ON cloud_resources TO inframesh_jobs USING (true) WITH CHECK (true);
CREATE POLICY tenant ON daily_costs TO inframesh_api
 USING (org_id = (SELECT tenant_scope())) WITH CHECK (org_id = (SELECT tenant_scope()));
CREATE POLICY scheduler ON daily_costs TO inframesh_jobs USING (true) WITH CHECK (true);

GRANT SELECT ON cloud_resources, daily_costs TO inframesh_api, inframesh_jobs;

-- Switch existing views from JSONB expansion to indexed relational fact tables.
CREATE OR REPLACE VIEW allocated_costs WITH (security_invoker = true) AS
 SELECT d.org_id, d.account, d.connection_id, p.id AS project_id, p.name AS project,
        d.day, d.service, d.amount, d.estimated, d.tag, d.provider
 FROM daily_costs d
 JOIN cloud_connections a ON a.id = d.connection_id
 LEFT JOIN projects p ON p.org_id = d.org_id
  AND p.id::text = coalesce(nullif(d.tag, ''), a.default_project::text);

CREATE OR REPLACE VIEW discovered_inventory WITH (security_invoker = true) AS
 SELECT r.org_id, r.connection_id, r.provider, r.account,
        jsonb_build_object(
          'id', r.resource_id,
          'name', r.name,
          'region', r.region,
          'service', r.service,
          'category', r.category,
          'kind', r.kind,
          'state', r.state,
          'account', r.account,
          'connection', r.connection_id,
          'provider', r.provider
        ) AS resource
 FROM cloud_resources r;
