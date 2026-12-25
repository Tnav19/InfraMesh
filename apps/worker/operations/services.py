"""Data services use immutable approval inputs and never expose payloads to the dashboard."""
import hashlib
import json
import os
import re
from uuid import UUID

import requests
from providers import ROOT


def check(ok):
    if not ok:
        raise ValueError("Invalid service state")


def sandbox(db, item):
    action, plan = item["action"], item["plan"]
    org, rid = item["org_id"], item["resource_id"]
    if action in ("grant-reader", "revoke-reader"):
        args = (org, rid, UUID(plan["principal"]))
        if action == "grant-reader":
            db.execute("INSERT INTO sandbox_bindings VALUES(%s,%s,%s) ON CONFLICT DO NOTHING", args)
        else:
            db.execute("DELETE FROM sandbox_bindings WHERE org_id=%s AND resource_id=%s AND principal=%s", args)
        return str(item["id"])
    if action == "backup":
        # Legacy sandbox resources have no payload until their first simulated write.
        db.execute("""INSERT INTO sandbox_payloads(org_id,resource_id,payload)
            VALUES(%s,%s,%s) ON CONFLICT DO NOTHING""",
            (org, rid, json.dumps({"kind":plan["kind"],"records":[str(rid)]}).encode()))
        data = db.execute("SELECT payload FROM sandbox_payloads WHERE resource_id=%s AND org_id=%s FOR SHARE",
                          (rid,org)).fetchone()["payload"]
        db.execute("INSERT INTO sandbox_archives VALUES(%s,%s,%s)",(org,item["id"],data))
    elif action == "failback":
        data = db.execute("SELECT payload FROM sandbox_payloads WHERE resource_id=%s AND org_id=%s FOR SHARE",
                          (rid,org)).fetchone()["payload"]
        save(db,org,UUID(plan["source_id"]),data)
    else:
        check(action in ("restore","failover"))
        row = db.execute("""SELECT payload FROM sandbox_archives a JOIN service_receipts b USING(operation_id,org_id)
              WHERE a.org_id=%s AND operation_id=%s AND b.completed>now()-interval '30 days'""",
              (org,UUID(plan["archive"]))).fetchone()
        check(row and hashlib.sha256(row["payload"]).hexdigest()==plan["reference"])
        data = row["payload"]
        save(db,org,rid,data)
    return hashlib.sha256(data).hexdigest()


def save(db, org, rid, data):
    row = db.execute("""INSERT INTO sandbox_payloads VALUES(%s,%s,%s)
          ON CONFLICT(resource_id) DO UPDATE SET payload=excluded.payload
          WHERE sandbox_payloads.org_id=excluded.org_id RETURNING payload""",(org,rid,data)).fetchone()
    check(row and row["payload"] == data)


def delegated(item):
    # Per-tenant, operator-mounted mutual TLS. No destinations, roles or tokens from user input.
    folder = ROOT / str(item["link_id"]) / "services"
    settings = json.loads((folder/"config.json").read_text())
    check(settings["org_id"]==str(item["org_id"]) and settings["provider"]==item["provider"])
    scope = settings["accounts"][item["account"]]
    check(item["action"] in scope["actions"])
    host = settings["host"]
    check(re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]",host))
    payload = {k:str(item[k]) for k in ("org_id","resource_id","native_id","account","action","provider","id")}
    plan = item["plan"]
    if "principal" in plan:
        payload["principal"]=scope["readers"][plan["principal"]]
        payload["permission"]="reader"
    if "archive" in plan:
        payload.update(archive=plan["archive"],reference=plan["reference"],source_id=plan["source_id"])
    with requests.Session() as session:
        session.trust_env=False
        response = session.post("https://"+host+"/v1/operations",json=payload,
            headers={"Idempotency-Key":str(item["id"])},timeout=(5,300),
            verify=str(folder/"ca.pem"),cert=(str(folder/"client.pem"),str(folder/"client.key")),
            allow_redirects=False)
    check(response.status_code==200)
    result=response.json()
    check(result.get("id")==str(item["id"]) and result.get("verified") is True)
    reference=result["reference"]
    check(re.fullmatch(r"[a-zA-Z0-9_-]{8,128}",reference))
    return reference


def execute(db,item,permitted,finish):
    mock=item["mock"]
    if mock and os.environ["APP_ENV"]=="production":
        return finish(db,item,"failed","Simulation disabled")
    if not mock and item["status"]=="running":
        return finish(db,item,"reconcile","Verify the previous provider receipt before resuming")
    if not mock and (os.environ["APP_ENV"]=="testing" or any(os.getenv(k)!="true" for k in
            ("ALLOW_LIVE_CLOUDS","ALLOW_LIVE_WRITES","ALLOW_SERVICE_OPERATIONS"))):
        return finish(db,item,"failed","Service execution is disabled")
    try:
        if not mock:
            recovery=item["action"] in ("restore","failover","failback")
            if os.getenv("ALLOW_NATIVE_SERVICES")=="true" and (not recovery or os.getenv("ALLOW_NATIVE_RECOVERY")=="true"):
                from . import native
                check(item["plan"].get("service_revision"))
                if recovery:
                    check(db.execute("""SELECT 1 FROM managed_resources s JOIN service_receipts r
                        ON r.resource_id=s.id AND r.org_id=s.org_id
                        WHERE s.org_id=%s AND s.id=%s AND s.connection_id=%s AND s.region=%s
                        AND r.operation_id=%s AND r.action='backup' AND r.reference=%s""",
                        (item["org_id"],item["plan"]["source_id"],item["connection_id"],item["plan"]["region"],
                         item["plan"]["archive"],item["plan"]["reference"])).fetchone())
                reference=native.execute(item)
            else:
                reference=delegated(item)
        with db.transaction():
            if not db.execute("SELECT id FROM cloud_operations WHERE id=%s AND lease=%s FOR UPDATE",
                              (item["id"],item["lease"])).fetchone():
                return
            check(permitted(db,item))
            if mock:
                reference=sandbox(db,item)
            org,rid,action=item["org_id"],item["resource_id"],item["action"]
            if action in ("failover","failback"):
                args=(org,UUID(item["plan"]["source_id"]),rid)
                if action=="failover":
                    db.execute("INSERT INTO service_routes(org_id,source_id,active_id) VALUES(%s,%s,%s)",args)
                else:
                    check(db.execute("DELETE FROM service_routes WHERE org_id=%s AND source_id=%s AND active_id=%s",args).rowcount==1)
            check(db.execute("UPDATE managed_resources SET version=version+1 WHERE id=%s AND org_id=%s AND version=%s",
                             (rid,org,item["baseline"])).rowcount==1)
            db.execute("""INSERT INTO service_receipts(org_id,operation_id,resource_id,action,reference)
                VALUES(%s,%s,%s,%s,%s)""",(org,item["id"],rid,action,reference))
            finish(db,item,"succeeded","Verified sandbox operation" if mock else "Verified service operation")
    except Exception as exc:
        print("Service operation",item["id"],type(exc).__name__)
        finish(db,item,"failed" if mock else "reconcile","Service verification failed. Check the source and target.")
