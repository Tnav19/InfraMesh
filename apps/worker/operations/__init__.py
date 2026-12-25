"""Process a bounded number of queue entries without holding locks during provider calls."""
import os
import time
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from . import live, services, releases
from .stack import materialize

def claim(db):
    with db.transaction():
        db.execute("""UPDATE cloud_operations SET status='expired',updated_at=now(),result='Review expired'
                    WHERE status='pending' AND created_at<=now()-interval '24 hours'""")
        item = db.execute("""
            SELECT o.*,m.native_id,m.state,c.account,c.link_id,c.external_id,c.mock,c.provider,
                   c.tenant_id,c.client_id,c.service_account,c.project_number,c.workload_provider,c.id connection_id
              FROM cloud_operations o JOIN managed_resources m ON m.id=o.resource_id
              JOIN cloud_connections c ON c.id=m.connection_id
             WHERE o.status IN ('queued','running') AND o.due<=now()
               AND (SELECT name FROM runtime_environment)=%s
             ORDER BY o.due LIMIT 1 FOR UPDATE OF o SKIP LOCKED
        """,(os.environ["APP_ENV"],)).fetchone()
        if not item:
            return None
        job = db.execute("""UPDATE cloud_operations SET status='running',updated_at=now(),
             attempts=attempts+1,lease=gen_random_uuid(),due=now()+interval '15 minutes'
             WHERE id=%s RETURNING lease,attempts""",(item["id"],)).fetchone()
        return {**item,**job}

def permitted(db,item):
    return db.execute("SELECT operation_authorized(%s) ok",(item["id"],)).fetchone()["ok"]

def finish(db,item,status,message):
    db.execute("""UPDATE cloud_operations SET status=%s,result=%s,lease=NULL,updated_at=now(),
              due=now()+interval '10 seconds' WHERE id=%s AND lease=%s""",
               (status,message,item["id"],item["lease"]))

def apply(db,item):
    mock = item["mock"]
    retry = item["status"]=="running"
    if not permitted(db,item):
        finish(db,item,"reconcile" if retry and not mock else "failed","Authorization, policy or dependencies changed")
        return
    plan,action = item["plan"],item["action"]
    if plan.get("service"):
        return services.execute(db,item,permitted,finish)
    if plan["kind"] in ("container","function"):
        if action=="delete":
            row=db.execute("""SELECT plan FROM cloud_operations WHERE resource_id=%s AND status='succeeded'
                 AND action IN ('create','release') ORDER BY created_at DESC LIMIT 1""",(item["resource_id"],)).fetchone()
            if not row:
                return finish(db,item,"failed","No verified release to destroy")
            plan["workload"]=row["plan"]["workload"]
        return releases.execute(db,item,permitted,finish)
    if plan.get("stack") and not retry:
        try:
            materialize(plan)
        except Exception:
            finish(db,item,"failed","Stack validation or apply failed before provisioning")
            return
        if not permitted(db,item):
            finish(db,item,"failed","Approval changed during planning")
            return
    if mock:
        if os.environ["APP_ENV"]=="production":
            finish(db,item,"failed","Simulation prohibited")
            return
        native=plan.get("adopted") or "mock-"+item["resource_id"].hex
    else:
        if (os.environ["APP_ENV"]=="testing" or os.getenv("ALLOW_LIVE_CLOUDS")!="true"
                or os.getenv("ALLOW_LIVE_WRITES")!="true"):
            finish(db,item,"reconcile" if retry else "failed","Live execution disabled")
            return
        # Never repeat an uncertain provider write, including after process death.
        try:
            adapter=live.adapter(item)
        except Exception:
            finish(db,item,"reconcile" if retry else ("queued" if item["attempts"]<3 else "failed"),
                   "Delegated identity or approved deployment profile unavailable")
            return
        if not permitted(db,item):
            finish(db,item,"reconcile" if retry else "failed","Authorization changed")
            return
        try:
            native=adapter.execute(observe_only=retry)
        except Exception as exc:
            print("Provider outcome uncertain",item["id"],type(exc).__name__)
            finish(db,item,"reconcile","Inspect provider state before any further change")
            return
    state={"start":"running","restart":"running","stop":"stopped","delete":"deleted",
           "create":"running" if plan["kind"]=="vm" else "available"}.get(action,item["state"])
    with db.transaction():
        if not db.execute("SELECT id FROM cloud_operations WHERE id=%s AND lease=%s FOR UPDATE",
                          (item["id"],item["lease"])).fetchone():
            return
        if not permitted(db,item):
            finish(db,item,"failed" if mock else "reconcile","Authorization changed during execution")
            return
        row=db.execute("""UPDATE managed_resources SET native_id=%s,state=%s,version=version+1,
            profile=%s,cents=%s,tags=CASE WHEN %s THEN %s ELSE tags END
            WHERE id=%s AND version=%s RETURNING id""",
            (native,state,plan["profile"],plan["monthly_cents"],action in ("configure","create"),
             Jsonb(plan["tags"]),item["resource_id"],item["baseline"])).fetchone()
        if not row:
            finish(db,item,"reconcile","Concurrent resource change")
            return
        db.execute("""INSERT INTO resource_metrics(org_id,resource_id,metric,value)
                      VALUES(%s,%s,'estimated_monthly_usd',%s::numeric/100)""",
                   (item["org_id"],item["resource_id"],plan["monthly_cents"]))
        if not mock:
            db.execute("""UPDATE cloud_connections SET due=now()
                          WHERE id=%s AND status<>'syncing'""",(item["connection_id"],))
        finish(db,item,"succeeded","Sandbox simulation applied" if mock else "Verified with provider")

def run():
    while True:
        try:
            with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True,row_factory=dict_row) as db:
                db.execute("SET ROLE inframesh_sync")
                while True:
                    job=claim(db)
                    if job:
                        apply(db,job)
                    else:
                        time.sleep(2)
        except Exception as exc:
            print("Operations retry",type(exc).__name__)
            time.sleep(5)
