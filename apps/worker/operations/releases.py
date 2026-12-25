"""Multi-resource plans. Only the worker can read checkpoint data."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from psycopg.types.json import Jsonb
from providers import ROOT
from . import plugins


def require(ok):
    if not ok:
        raise ValueError("Deployment verification failed")


def topology(item):
    plan=item["plan"]
    w=plan["workload"]
    if item["action"]=="delete":
        return {}
    number=w["network"]
    resources={
        "network":({"cidr":f"10.{number}.0.0/16"},[]),
        "private_a":({"cidr":f"10.{number}.1.0/24"},["network"]),
        "private_b":({"cidr":f"10.{number}.2.0/24"},["network"]),
        "firewall":({"port":w["port"],"public":False},["network"]),
        "identity":({"scope":"workload","admin":False},[]),
    }
    needs=["private_a","private_b","firewall","identity"]
    if w["database"]!="none":
        resources["database"]=({"engine":w["database"],"encrypted":True,"public":False,
                                "backup_days":w["backup_days"]},needs.copy())
        needs.append("database")
    resources["runtime"]=({"kind":plan["kind"],"artifact":w["artifact"],"port":w["port"]},needs)
    resources["scale"]=({"max":w["replicas"]},["runtime"])
    resources["private_dns"]=({"name":plan["name"]},["runtime"])
    resources["monitor"]=({"health":"readiness"},["runtime"])
    return {name:{"input":spec,"depends_on":["terraform_data."+dep for dep in deps]} for name,(spec,deps) in resources.items()}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def crypt(item,raw,decrypt=False,key=None):
    if item["mock"]:
        return raw
    if key is None:
        key=(ROOT/str(item["link_id"])/"state.key").read_bytes()
    require(len(key)==32)
    cipher=AESGCM(key)
    aad=(str(item["org_id"])+"/"+str(item["resource_id"])).encode()
    if decrypt:
        return cipher.decrypt(raw[:12],raw[12:],aad)
    nonce=os.urandom(12)
    return nonce+cipher.encrypt(nonce,raw,aad)


def verify_changes(changes,action,allowed):
    summary=[]
    for entry in changes:
        address=entry["address"]
        require(address in allowed)
        ops=entry["change"]["actions"]
        if ops==["no-op"]:
            continue
        if action=="delete":
            require(ops==["delete"])
        elif action=="create":
            require(ops==["create"])
        else:
            require(ops in (["update"],["create"]))
        summary.append({"address":address,"actions":ops})
    if action=="create":
        require(set(x["address"] for x in summary)==allowed)
    return summary


def run_cli(item,root,before,authorize):
    mock=item["mock"]
    action=item["action"]
    env={"PATH":os.environ["PATH"],"HOME":str(root),"TF_IN_AUTOMATION":"1","CHECKPOINT_DISABLE":"1"}
    if mock:
        components=topology(item)
        document={"resource":{"terraform_data":components}} if components else {}
        allowed={"terraform_data."+name for name in components}
        if action=="delete":
            allowed={"terraform_data."+row["name"] for row in json.loads(before)["resources"]}
    else:
        document,allowed=plugins.configure(item,root,env)
    if before:
        (root/"terraform.tfstate").write_bytes(before)
    (root/"main.tf.json").write_text(json.dumps(document),encoding="utf8")

    def cli(*args):
        return subprocess.run(["tofu",*args],env=env,cwd=root,timeout=180,check=True,
                 stdin=subprocess.DEVNULL,capture_output=True).stdout

    cli("init","-backend=false","-input=false","-lockfile=readonly")
    cli("validate")
    cli("plan","-out=approved","-input=false",*(["-destroy"] if action=="delete" else []))
    preview=json.loads(cli("show","-json","approved"))
    changes=verify_changes(preview.get("resource_changes",[]),action,allowed)
    require(not preview.get("resource_drift"))
    require(authorize())
    cli("apply","-input=false","approved")
    current=json.loads(cli("show","-json")).get("values",{}).get("root_module",{}).get("resources",[])
    if action=="delete":
        require(not current)
    else:
        require({row["address"] for row in current}==allowed)
        if mock:
            for row in current:
                require(row["values"]["output"]==components[row["name"]]["input"])
    state=(root/"terraform.tfstate").read_bytes()
    require(json.loads(state)["lineage"])
    return state,{"changes":changes,"count":len(current),"engine":"OpenTofu",
                  "mode":"sandbox" if mock else "provider","verified":True}


def deployment_inputs(db,item):
    if item["mock"] or item["action"]!="delete":
        return item
    # A delete request has no workload body. Rehydrate only from a verified checkpoint.
    row=db.execute("""SELECT o.plan FROM stack_checkpoints s
        JOIN cloud_operations o ON o.org_id=s.org_id AND o.id=s.operation_id AND o.resource_id=s.resource_id
        WHERE s.org_id=%s AND s.resource_id=%s AND o.status='succeeded'
          AND o.action IN ('create','release') ORDER BY s.sequence DESC LIMIT 1""",
        (item["org_id"],item["resource_id"])).fetchone()
    require(row and all(row["plan"][k]==item["plan"][k] for k in
            ("kind","connection_id","region","profile","name")))
    return {**item,"plan":{**item["plan"],"workload":row["plan"]["workload"]}}


def execute(db,item,permitted,finish):
    mock=item["mock"]
    if not mock and item["status"]=="running":
        return finish(db,item,"reconcile","Inspect the previous provider apply before retrying")
    if mock and os.environ["APP_ENV"]=="production":
        return finish(db,item,"failed","Simulation disabled")
    if not mock and (os.environ["APP_ENV"]=="testing" or any(os.getenv(k)!="true" for k in
            ("ALLOW_LIVE_CLOUDS","ALLOW_LIVE_WRITES","ALLOW_PROVIDER_STACKS"))):
        return finish(db,item,"failed","Live stacks disabled")
    rid=item["resource_id"]
    if not db.execute("SELECT pg_try_advisory_lock(hashtextextended(%s,17)) held",(str(rid),)).fetchone()["held"]:
        return finish(db,item,"reconcile","Stack already locked")
    try:
        key=None if mock else (ROOT/str(item["link_id"])/"state.key").read_bytes()
        require(mock or len(key)==32)
        previous=db.execute("""SELECT sequence,payload,checksum FROM stack_checkpoints
                    WHERE org_id=%s AND resource_id=%s ORDER BY sequence DESC LIMIT 1""",(item["org_id"],rid)).fetchone()
        require(bool(previous)==(item["action"]!="create"))
        before=None
        if previous:
            require(digest(previous["payload"])==previous["checksum"])
            before=crypt(item,previous["payload"],True,key)
        def authorized():
            return permitted(db,item) and db.execute("SELECT id FROM cloud_operations WHERE id=%s AND lease=%s AND due>now()",
                (item["id"],item["lease"])).fetchone() is not None
        inputs=deployment_inputs(db,item)
        with TemporaryDirectory() as path:
            root=Path(path)
            try:
                state,summary=run_cli(inputs,root,before,authorized)
            except Exception:
                # Keep failed apply output for reconciliation, never as successful release evidence.
                if not mock:
                    for candidate in ("errored.tfstate","terraform.tfstate"):
                        file=root/candidate
                        if file.is_file() and (raw:=file.read_bytes()) and raw!=before:
                            partial=crypt(item,raw,key=key)
                            db.execute("""INSERT INTO stack_checkpoints(org_id,resource_id,operation_id,sequence,payload,checksum)
                                SELECT org_id,resource_id,id,%s,%s,%s FROM cloud_operations WHERE id=%s AND lease=%s""",
                                (previous["sequence"]+1 if previous else 1,partial,digest(partial),item["id"],item["lease"]))
                            break
                raise
        blob=crypt(item,state,key=key)
        with db.transaction():
            require(db.execute("SELECT id FROM cloud_operations WHERE id=%s AND lease=%s FOR UPDATE",
                               (item["id"],item["lease"])).fetchone())
            sequence=previous["sequence"]+1 if previous else 1
            db.execute("""INSERT INTO stack_checkpoints(org_id,resource_id,operation_id,sequence,payload,checksum)
               VALUES(%s,%s,%s,%s,%s,%s)""",(item["org_id"],rid,item["id"],sequence,blob,digest(blob)))
            db.execute("INSERT INTO release_evidence(org_id,operation_id,summary) VALUES(%s,%s,%s)",
                       (item["org_id"],item["id"],Jsonb({**summary,"revision":sequence})))
            if not authorized():
                return finish(db,item,"reconcile","Authorization changed during apply")
            plan=item["plan"]
            require(db.execute("""UPDATE managed_resources SET state=%s,native_id=%s,cents=%s,version=version+1
                 WHERE id=%s AND version=%s""",("deleted" if item["action"]=="delete" else "available",
                 "stack-"+rid.hex,plan["monthly_cents"],rid,item["baseline"])).rowcount==1)
            finish(db,item,"succeeded","Stack applied and checkpoint verified")
    except Exception as exc:
        print("Stack verification failed",item["id"],type(exc).__name__)
        finish(db,item,"failed" if mock else "reconcile","Check state, provider locks, authorization and requested changes")
    finally:
        db.execute("SELECT pg_advisory_unlock(hashtextextended(%s,17))",(str(rid),))
