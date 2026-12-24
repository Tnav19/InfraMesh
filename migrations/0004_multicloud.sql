ALTER TABLE aws_connections RENAME TO cloud_connections;
ALTER TABLE cloud_connections
 DROP CONSTRAINT aws_connections_account_check,
 ALTER COLUMN role_arn DROP NOT NULL,
 ADD COLUMN provider text NOT NULL DEFAULT 'AWS',
 ADD COLUMN tenant_id uuid,
 ADD COLUMN client_id uuid,
 ADD CONSTRAINT cloud_scope CHECK (
   (provider='AWS' AND account ~ '^[0-9]{12}$' AND role_arn IS NOT NULL)
   OR (provider='Azure' AND account ~ '^[0-9a-f-]{36}$' AND tenant_id IS NOT NULL AND client_id IS NOT NULL AND role_arn IS NULL)
   OR (provider='GCP' AND account ~ '^[a-z][a-z0-9-]{4,28}[a-z0-9]$' AND role_arn IS NULL)
 );

CREATE OR REPLACE VIEW allocated_costs AS
 SELECT a.org_id,a.account,a.id connection_id,p.id project_id,p.name project,
 (d->>'date')::date AS day,d->>'service' AS service,(d->>'amount')::numeric AS amount,
 (d->>'estimated')::boolean estimated, d->>'tag' tag,a.provider
 FROM cloud_connections a CROSS JOIN LATERAL jsonb_array_elements(a.costs) d
 LEFT JOIN projects p ON p.org_id=a.org_id AND p.id::text=coalesce(nullif(d->>'tag',''),a.default_project::text);

CREATE VIEW cloud_inventory AS
 SELECT org_id,id connection_id,provider,account,
 item || jsonb_build_object('account',account,'connection',id,'provider',provider,
 'category',CASE item->>'service'
 WHEN 'EC2' THEN 'Compute' WHEN 'RDS' THEN 'Database' WHEN 'S3' THEN 'Storage'
 ELSE coalesce(item->>'category','Other') END) resource
 FROM cloud_connections CROSS JOIN LATERAL jsonb_array_elements(inventory) item;

CREATE OR REPLACE FUNCTION revoke_finops() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.role NOT IN ('Owner','Admin','FinOps Analyst') THEN
   NEW.weekly := false;
   DELETE FROM mail_queue WHERE org_id=NEW.org_id AND user_id=NEW.user_id;
 END IF;
 IF OLD.weekly AND NOT NEW.weekly THEN
   DELETE FROM mail_queue WHERE org_id=NEW.org_id AND user_id=NEW.user_id AND subject IN ('InfraMesh weekly AWS report','InfraMesh weekly cloud report');
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION schedule_finops(moment timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
 today date := (moment AT TIME ZONE 'UTC')::date;
 monday date := date_trunc('week',moment AT TIME ZONE 'UTC')::date;
 month_start date := date_trunc('month',moment AT TIME ZONE 'UTC')::date;
 r record;
 summary text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(437996312) THEN RETURN; END IF;
 FOR r IN
   SELECT b.*,o.name org,level FROM budget_status b JOIN organizations o ON o.id=b.org_id
   CROSS JOIN LATERAL (SELECT DISTINCT unnest(ARRAY[b.threshold,100]) level) l
   WHERE b.spent*10000>=b.cents*level
 LOOP
   WITH recipients AS (
     INSERT INTO finops_deliveries(org_id,user_id,event,period)
       SELECT org_id,user_id,'budget/'||r.id||'/'||r.level,month_start FROM memberships
       WHERE org_id=r.org_id AND role IN ('Owner','Admin','FinOps Analyst')
       ON CONFLICT DO NOTHING RETURNING *
   )
   INSERT INTO mail_queue(recipient,subject,body,org_id,user_id)
     SELECT email,'InfraMesh cloud budget alert',
       format('%s · %s reached %s%% of its monthly cloud budget. USD %s spent of USD %s since %s. Based on synced unblended costs including estimates. Check cloud costs for freshness.',
       r.org,coalesce(r.project,'Organization'),r.level,round(r.spent,2),round(r.cents/100.0,2),month_start),org_id,user_id
     FROM recipients JOIN users ON users.id=user_id WHERE verified;
 END LOOP;
 IF moment < (monday::timestamp + interval '8 hours') AT TIME ZONE 'UTC' THEN RETURN; END IF;
 FOR r IN
   SELECT DISTINCT m.org_id,o.name FROM memberships m JOIN organizations o ON o.id=m.org_id
   WHERE weekly AND role IN ('Owner','Admin','FinOps Analyst')
   AND NOT EXISTS (SELECT FROM finops_deliveries f WHERE f.org_id=m.org_id AND f.user_id=m.user_id AND f.event='weekly' AND f.period=monday)
 LOOP
   WITH week_cost AS MATERIALIZED (SELECT * FROM allocated_costs WHERE org_id=r.org_id AND day>=monday-7 AND day<monday)
   SELECT concat_ws(E'\n',r.name||' · cloud weekly report', (monday-7)||' to '||(monday-1)||' UTC',
     'Cloud spend in USD including estimates: '||coalesce(round(sum(amount),2)::text,'No charges recorded'),
     'By provider:', (SELECT string_agg(provider||': '||round(total,2),E'\n' ORDER BY total DESC) FROM
       (SELECT provider,sum(amount) total FROM week_cost GROUP BY provider) providers),
     'By project:', (SELECT string_agg(label||': '||round(total,2),E'\n' ORDER BY total DESC) FROM
       (SELECT coalesce(project,'Unallocated') label,sum(amount) total FROM week_cost GROUP BY project) x),
     'Top services:',(SELECT string_agg(service||': '||round(total,2),E'\n' ORDER BY total DESC) FROM
       (SELECT service,sum(amount) total FROM week_cost GROUP BY service ORDER BY total DESC LIMIT 5) x),
     (SELECT format('Current review candidates: %s. Accounts synced since week end: %s of %s.',
       coalesce(sum(jsonb_array_length(findings)),0),count(*) FILTER(WHERE costs_at>=monday::timestamp AT TIME ZONE 'UTC' AND NOT errors ? 'cost'),count(*))
       FROM cloud_connections WHERE org_id=r.org_id),
     'cloud billing may be delayed. Missing or stale accounts can make totals incomplete.')
     INTO summary FROM week_cost;
   WITH recipients AS (
     INSERT INTO finops_deliveries(org_id,user_id,event,period)
       SELECT org_id,user_id,'weekly',monday FROM memberships WHERE org_id=r.org_id AND weekly AND role IN ('Owner','Admin','FinOps Analyst')
       ON CONFLICT DO NOTHING RETURNING *
   )
   INSERT INTO mail_queue(recipient,subject,body,org_id,user_id)
     SELECT email,'InfraMesh weekly cloud report',summary,org_id,user_id FROM recipients JOIN users ON users.id=user_id WHERE verified;
 END LOOP;
END $$;


