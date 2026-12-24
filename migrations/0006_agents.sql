CREATE TABLE agent_turns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL, user_id uuid NOT NULL,
 agent text NOT NULL CHECK(agent IN ('cloud','finops')),
 question text NOT NULL, tool text NOT NULL, scope jsonb NOT NULL,
 financial boolean NOT NULL, response jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,user_id) REFERENCES memberships ON DELETE CASCADE
);
CREATE INDEX agent_history ON agent_turns(org_id,user_id,agent,created_at DESC);

CREATE TABLE change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 requester uuid NOT NULL REFERENCES users,
 reviewer uuid REFERENCES users,
 action text NOT NULL CHECK(action IN ('budget','stop','start')),
 proposal jsonb NOT NULL,
 reason text NOT NULL, decision_note text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled','applied','expired','failed')),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 decided_at timestamptz, finished_at timestamptz, result text,
 CHECK(reviewer IS DISTINCT FROM requester)
);
CREATE INDEX review_queue ON change_requests(org_id,created_at DESC);
CREATE INDEX execution_queue ON change_requests(status,expires_at) WHERE status IN ('approved','pending');

CREATE TABLE agent_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 actor uuid REFERENCES users, request_id uuid REFERENCES change_requests ON DELETE CASCADE,
 event text NOT NULL, tool text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_audit_org ON agent_audit(org_id,id DESC);

CREATE FUNCTION record_change_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO agent_audit(org_id,actor,request_id,event,tool)
 VALUES(NEW.org_id, CASE WHEN NEW.status IN ('pending','cancelled') THEN NEW.requester
  WHEN NEW.status IN ('approved','rejected') THEN NEW.reviewer END,NEW.id,NEW.status,NEW.action);
 RETURN NEW;
END $$;
CREATE TRIGGER record_change AFTER INSERT OR UPDATE OF status ON change_requests FOR EACH ROW EXECUTE FUNCTION record_change_event();

-- A simulated state overlay survives the next mock inventory refresh.
CREATE TABLE sandbox_power (
 connection_id uuid NOT NULL REFERENCES cloud_connections ON DELETE CASCADE,
 region text NOT NULL, resource_id text NOT NULL, state text NOT NULL CHECK(state IN ('running','stopped')),
 PRIMARY KEY(connection_id,region,resource_id)
);
ALTER VIEW cloud_inventory RENAME TO discovered_inventory;
CREATE VIEW cloud_inventory AS
 SELECT i.org_id,i.connection_id,i.provider,i.account,
 CASE WHEN p.state IS NULL THEN i.resource ELSE i.resource||jsonb_build_object('state',p.state) END AS resource
 FROM discovered_inventory i LEFT JOIN sandbox_power p ON p.connection_id=i.connection_id
 AND p.region=i.resource->>'region' AND p.resource_id=i.resource->>'id';

CREATE FUNCTION permitted_request(person uuid,tenant uuid,kind text) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM memberships WHERE user_id=person AND org_id=tenant AND
 (role IN ('Owner','Admin') OR (kind='budget' AND role='FinOps Analyst')
  OR (kind IN ('stop','start') AND role='Cloud Engineer')) FOR SHARE)
$$;

CREATE FUNCTION request_baseline(tenant uuid,kind text,p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE previous jsonb;
BEGIN
 IF kind='budget' THEN
   IF p->>'project_id' IS NOT NULL AND NOT EXISTS(SELECT FROM projects WHERE org_id=tenant AND id=(p->>'project_id')::uuid FOR SHARE) THEN RETURN NULL; END IF;
   SELECT jsonb_build_object('id',id,'cents',cents,'threshold',threshold) INTO previous
   FROM budgets WHERE org_id=tenant AND project_id IS NOT DISTINCT FROM (p->>'project_id')::uuid FOR UPDATE;
   RETURN coalesce(previous,'{}'::jsonb);
 END IF;
 PERFORM 1 FROM cloud_connections WHERE org_id=tenant AND id=(p->>'connection_id')::uuid AND mock FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('provider',provider,'account',account,'name',resource->>'name','state',resource->>'state')
 INTO previous FROM cloud_inventory WHERE org_id=tenant AND connection_id=(p->>'connection_id')::uuid
 AND resource->>'region'=p->>'region' AND resource->>'id'=p->>'resource_id'
 AND resource->>'category'='Compute' AND (CASE WHEN kind='start' THEN resource->>'state'='stopped'
 ELSE resource->>'state' IN ('running','RUNNING','Succeeded') END);
 RETURN previous;
END $$;

-- Lock one decision, revalidate and apply its exact payload in a single transaction.
CREATE FUNCTION execute_agent_change() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE item change_requests%ROWTYPE; p jsonb; outcome text; affected int;
BEGIN
 SELECT * INTO item FROM change_requests WHERE status IN ('pending','approved')
 AND (expires_at<=now() OR status='approved') ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN false; END IF;
 p:=item.proposal;
 IF item.expires_at<=now() THEN
  UPDATE change_requests SET status='expired',finished_at=now(),result='Review window elapsed' WHERE id=item.id;
  RETURN true;
 END IF;
 IF NOT permitted_request(item.requester,item.org_id,item.action)
 OR NOT EXISTS(SELECT FROM memberships WHERE org_id=item.org_id AND user_id=item.reviewer AND role IN ('Owner','Admin') FOR SHARE)
 THEN outcome:='Membership or permission changed';
 ELSIF request_baseline(item.org_id,item.action,p) IS DISTINCT FROM p->'before' THEN outcome:='Target changed after submission';
 ELSIF item.action='budget' THEN
   INSERT INTO budgets(org_id,project_id,cents,threshold)
   VALUES(item.org_id,(p->>'project_id')::uuid,(p->>'cents')::bigint,(p->>'threshold')::int)
   ON CONFLICT(org_id,project_id) DO UPDATE SET cents=excluded.cents,threshold=excluded.threshold
   WHERE budgets.id=(p->'before'->>'id')::uuid;
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected=0 THEN outcome:='Budget changed after submission'; END IF;
 ELSE
   INSERT INTO sandbox_power VALUES((p->>'connection_id')::uuid,p->>'region',p->>'resource_id',
    CASE WHEN item.action='stop' THEN 'stopped' ELSE 'running' END)
   ON CONFLICT(connection_id,region,resource_id) DO UPDATE SET state=excluded.state;
 END IF;
 UPDATE change_requests SET status=CASE WHEN outcome IS NULL THEN 'applied' ELSE 'failed' END,
 result=coalesce(outcome,CASE WHEN item.action='budget' THEN 'Budget updated' ELSE 'Sandbox inventory updated' END),
 finished_at=now() WHERE id=item.id;
 RETURN true;
END $$;
