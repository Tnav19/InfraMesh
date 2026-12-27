"""Multi-cloud snapshot processing. Lease tokens fence late writes."""
import os
import time

import boto3
import psycopg
from providers import CloudError, connect
from providers.sandbox import Sandbox
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from providers.aws import assume, discover, costs, review, reason


def process(db, job, source):
    aws = job["provider"] == "AWS" and not job["mock"]
    errors = {}
    inventory = billing = findings = None
    authenticated = False
    try:
        if job["mock"]:
            session = Sandbox(job)
        elif aws:
            if not set(job["regions"]) <= set(source.get_available_regions("ec2")):
                raise CloudError("Unsupported region")
            session = assume(job, source)
        else:
            session = connect(job)
        authenticated = True
    except Exception as exc:
        errors["connection"] = reason(exc)
    if authenticated:
        try:
            inventory = list(discover(session, job["regions"], errors) if aws else session.discover())
        except Exception as exc:
            errors["inventory"] = reason(exc)
        try:
            billing = list(costs(session, job["account"]) if aws else session.costs())
        except Exception as exc:
            errors["cost"] = reason(exc)
        if inventory is not None and (aws or (not job["mock"] and hasattr(session, "review"))):
            try:
                findings = list(review(session, job["regions"], inventory, errors) if aws else session.review(inventory))
            except Exception as exc:
                errors["review"] = reason(exc)
    status = "ready" if not errors else ("failed" if inventory is None and billing is None else "partial")
    # Never erase a previously complete snapshot on an AWS or pagination error.
    outcome = {
        "status": status,
        "issues": sorted(errors),
        "resources": len(inventory) if inventory is not None else None,
        "billing_updated": billing is not None,
    }
    incomplete = inventory is None or billing is None
    result = db.execute("""
        UPDATE cloud_connections SET status=%s,errors=%s,lease=NULL,
          authenticated=CASE WHEN %s THEN now() ELSE authenticated END,
          inventory=coalesce(%s,inventory), costs=coalesce(%s,costs),
          inventory_at=CASE WHEN %s THEN now() ELSE inventory_at END,
          costs_at=CASE WHEN %s THEN now() ELSE costs_at END,
          findings=coalesce(%s,findings),scanned_at=CASE WHEN %s THEN now() ELSE scanned_at END,
          sync_history=jsonb_build_array(%s::jsonb || jsonb_build_object(
              'started',attempted,'finished',now())) || (sync_history - 11),
          sync_failures=CASE WHEN %s THEN least(sync_failures+1, 4) ELSE 0 END,
          due=now()+CASE WHEN %s THEN
              CASE sync_failures WHEN 0 THEN interval '5 minutes'
                  WHEN 1 THEN interval '15 minutes' WHEN 2 THEN interval '1 hour'
                  ELSE interval '6 hours' END
              ELSE interval '6 hours' END
        WHERE id=%s AND lease=%s
        """,(status,Jsonb(errors),authenticated,
             Jsonb(inventory) if inventory is not None else None,
             Jsonb(billing) if billing is not None else None,
             inventory is not None,billing is not None,
             Jsonb(findings) if findings is not None else None, findings is not None,
             Jsonb(outcome), incomplete, incomplete, job["id"],job["lease"]))
    if not result.rowcount:
        return
    print(job["provider"],"sync", job["id"], status, errors)


def claim(db):
    # Serialize only the short claim transaction across replicas. Cloud calls run outside it.
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(437996313)")
        return _claim_due(db)


def _claim_due(db):
    return db.execute("""
        UPDATE cloud_connections SET lease=gen_random_uuid(),status='syncing',
            attempted=now(),due=now()+interval '65 minutes'
        WHERE id=(SELECT id FROM cloud_connections c WHERE due<=now()
                  AND NOT EXISTS (SELECT FROM cloud_connections busy
                      WHERE busy.org_id=c.org_id AND busy.status='syncing' AND busy.due>now())
                  AND (SELECT name FROM runtime_environment)=%s
                  AND ((mock AND %s) OR (NOT mock AND %s AND authorized_by IS NOT NULL
                       AND authorized_at IS NOT NULL))
                  ORDER BY (SELECT max(prev.attempted) FROM cloud_connections prev WHERE prev.org_id=c.org_id) NULLS FIRST, due, id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id,org_id,azure_onboarded,lease,role_arn,account,regions,external_id,provider,tenant_id,client_id,
          link_id,mock,project_number,service_account,workload_provider,
          ARRAY(SELECT p.id::text FROM projects p WHERE p.org_id=cloud_connections.org_id ORDER BY p.created_at,p.id) projects
        """,(os.environ["APP_ENV"],os.environ["APP_ENV"]!="production",
             os.environ["APP_ENV"]!="testing" and os.getenv("ALLOW_LIVE_CLOUDS")=="true")).fetchone()




def run_worker():
    while True:
        try:
            with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True,row_factory=dict_row) as db:
                db.execute("SET ROLE inframesh_sync")
                while True:
                    job = claim(db)
                    if job:
                        process(db,job,boto3.Session() if job["provider"]=="AWS" and not job["mock"] else None)
                    else:
                        time.sleep(4)
        except Exception as exc:
            print("Worker retry:",type(exc).__name__)
            time.sleep(10)



def monitor():
    from operations.imports import publish
    while True:
        try:
            with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
                db.execute("SET ROLE inframesh_sync")
                db.execute("SELECT sample_control(%s)", (os.environ["APP_ENV"],))
                db.execute("DELETE FROM cloud_onboarding WHERE expires<=now()")
                if db.execute("SELECT name=%s FROM runtime_environment", (os.environ["APP_ENV"],)).fetchone()[0]:
                    db.execute("DELETE FROM application_logs WHERE recorded < now()-interval '30 days'")
                    publish(db)
                    db.execute("""DELETE FROM sandbox_archives a USING service_receipts s
                        WHERE a.operation_id=s.operation_id AND s.completed < now()-interval '30 days'""")
        except Exception as exc:
            print("Monitoring retry", type(exc).__name__)
        time.sleep(30)


def collect_metrics():
    from operations.monitoring import collect
    while True:
        try:
            collect()
        except Exception as exc:
            print("Metrics retry", type(exc).__name__)
        time.sleep(180)


if __name__ == "__main__":
    from concurrent.futures import ThreadPoolExecutor
    from operations import run

    concurrency = max(1, min(16, int(os.getenv("SYNC_CONCURRENCY", "3"))))
    with ThreadPoolExecutor(max_workers=concurrency+3) as pool:
        pool.submit(collect_metrics)
        pool.submit(monitor)
        pool.submit(run)
        list(pool.map(lambda _: run_worker(), range(concurrency)))
