ALTER TABLE projects ADD UNIQUE(org_id,id);
ALTER TABLE aws_connections
 ADD COLUMN default_project uuid,
 ADD COLUMN findings jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN scanned_at timestamptz,
 ADD FOREIGN KEY(org_id,default_project) REFERENCES projects(org_id,id) ON DELETE SET NULL (default_project);

CREATE TABLE budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 project_id uuid,
 cents bigint NOT NULL CHECK(cents BETWEEN 1 AND 1000000000000),
 threshold int NOT NULL CHECK(threshold BETWEEN 1 AND 100),
 UNIQUE NULLS NOT DISTINCT(org_id,project_id),
 FOREIGN KEY(org_id,project_id) REFERENCES projects(org_id,id) ON DELETE CASCADE
);
ALTER TABLE memberships ADD COLUMN weekly boolean NOT NULL DEFAULT false;
CREATE TABLE finops_deliveries (
 org_id uuid NOT NULL, user_id uuid NOT NULL,
 event text NOT NULL, period date NOT NULL, queued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,user_id,event,period),
 FOREIGN KEY(org_id,user_id) REFERENCES memberships ON DELETE CASCADE
);
ALTER TABLE mail_queue ADD COLUMN org_id uuid, ADD COLUMN user_id uuid,
 ADD FOREIGN KEY(org_id,user_id) REFERENCES memberships ON DELETE CASCADE;
CREATE FUNCTION revoke_finops() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.role NOT IN ('Owner','Admin','FinOps Analyst') THEN
   NEW.weekly := false;
   DELETE FROM mail_queue WHERE org_id=NEW.org_id AND user_id=NEW.user_id;
 END IF;
 IF OLD.weekly AND NOT NEW.weekly THEN
   DELETE FROM mail_queue WHERE org_id=NEW.org_id AND user_id=NEW.user_id AND subject='InfraMesh weekly AWS report';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER revoke_finops_before BEFORE UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION revoke_finops();

CREATE VIEW allocated_costs AS
 SELECT a.org_id,a.account,a.id connection_id,p.id project_id,p.name project,
 (d->>'date')::date AS day,d->>'service' AS service,(d->>'amount')::numeric AS amount,
 (d->>'estimated')::boolean estimated, d->>'tag' tag
 FROM aws_connections a CROSS JOIN LATERAL jsonb_array_elements(a.costs) d
 LEFT JOIN projects p ON p.org_id=a.org_id AND p.id::text=coalesce(nullif(d->>'tag',''),a.default_project::text);

CREATE VIEW budget_status AS
 SELECT b.*,p.name project,coalesce(sum(c.amount),0) spent
 FROM budgets b LEFT JOIN projects p ON p.id=b.project_id
 LEFT JOIN allocated_costs c ON c.org_id=b.org_id AND (b.project_id IS NULL OR c.project_id=b.project_id)
 AND c.day>=date_trunc('month',now() AT TIME ZONE 'UTC')::date AND c.day<(now() AT TIME ZONE 'UTC')::date
 GROUP BY b.id,p.name;

CREATE FUNCTION schedule_finops(moment timestamptz) RETURNS void LANGUAGE plpgsql AS $$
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
     SELECT email,'InfraMesh AWS budget alert',
       format('%s · %s reached %s%% of its monthly AWS budget. USD %s spent of USD %s since %s. Based on synced unblended costs including estimates. Check AWS costs for freshness.',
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
   SELECT concat_ws(E'\n',r.name||' · AWS weekly report', (monday-7)||' to '||(monday-1)||' UTC',
     'Unblended USD including estimates: '||coalesce(round(sum(amount),2)::text,'No charges recorded'),
     'By project:', (SELECT string_agg(label||': '||round(total,2),E'\n' ORDER BY total DESC) FROM
       (SELECT coalesce(project,'Unallocated') label,sum(amount) total FROM week_cost GROUP BY project) x),
     'Top services:',(SELECT string_agg(service||': '||round(total,2),E'\n' ORDER BY total DESC) FROM
       (SELECT service,sum(amount) total FROM week_cost GROUP BY service ORDER BY total DESC LIMIT 5) x),
     (SELECT format('Current review candidates: %s. Accounts synced since week end: %s of %s.',
       coalesce(sum(jsonb_array_length(findings)),0),count(*) FILTER(WHERE costs_at>=monday::timestamp AT TIME ZONE 'UTC' AND NOT errors ? 'cost'),count(*))
       FROM aws_connections WHERE org_id=r.org_id),
     'AWS billing may be delayed. Missing or stale accounts can make totals incomplete.')
     INTO summary FROM week_cost;
   WITH recipients AS (
     INSERT INTO finops_deliveries(org_id,user_id,event,period)
       SELECT org_id,user_id,'weekly',monday FROM memberships WHERE org_id=r.org_id AND weekly AND role IN ('Owner','Admin','FinOps Analyst')
       ON CONFLICT DO NOTHING RETURNING *
   )
   INSERT INTO mail_queue(recipient,subject,body,org_id,user_id)
     SELECT email,'InfraMesh weekly AWS report',summary,org_id,user_id FROM recipients JOIN users ON users.id=user_id WHERE verified;
 END LOOP;
END $$;
