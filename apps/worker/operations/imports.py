"""Read the exact bytes fingerprinted for approval. No provider calls during publication."""
from hashlib import sha256
import json
import os
import re

from providers import ROOT
from psycopg.types.json import Jsonb


def choices(scope):
    # Only non-secret, human-readable dimensions may leave the worker.
    allowed={"zone","os","subnet","security_group","disk_gib","encrypted","engine",
             "engine_version","replicas","backup_days","cidr","storage_class","network"}
    rows=[]
    for region,kinds in scope.get("profiles",{}).items():
        for kind,profiles in kinds.items():
            for name,base in profiles.items():
                for label,variant in base.get("variants",{}).items():
                    fields=variant["parameters"]
                    if (not re.fullmatch("[a-z][a-z0-9-]{0,46}[a-z0-9]",label)
                            or not fields or not set(fields)<=allowed
                            or variant["monthly_cents"]!=base["monthly_cents"]
                            or any(type(v) not in (str,bool,int) or not re.fullmatch(r"[\w .:/-]{1,90}",str(v)) for v in fields.values())):
                        raise ValueError("Invalid public deployment dimensions")
                    rows.append(dict(region=region,kind=kind,profile=name,variant=label,parameters=fields))
    return rows


def read_profile(job, expected=None):
    raw=(ROOT/str(job["link_id"])/"management.json").read_bytes()
    revision=sha256(raw).hexdigest()
    if expected is not None and revision!=expected:
        raise ValueError("Deployment profile changed")
    config=json.loads(raw.decode("utf-8-sig"))
    if (config["provider"]!=job["provider"] or str(job["org_id"])!=config["org_id"]
            or job["account"] not in config["accounts"]):
        raise ValueError("Deployment scope mismatch")
    return config, revision


def publish(db):
    if (os.getenv("APP_ENV")=="testing" or os.getenv("ALLOW_LIVE_WRITES")!="true"
            or os.getenv("ALLOW_LIVE_CLOUDS")!="true"):
        return
    from psycopg.rows import dict_row
    with db.cursor(row_factory=dict_row) as cur:
        jobs=cur.execute("""SELECT id,org_id,link_id,account,provider FROM cloud_connections
            WHERE NOT mock AND authorized_at IS NOT NULL AND authorized_by IS NOT NULL
            AND (SELECT name FROM runtime_environment)=%s""",(os.environ["APP_ENV"],)).fetchall()
        for job in jobs:
            try:
                config,revision=read_profile(job)
                options=choices(config["accounts"][job["account"]])
            except (OSError,ValueError,KeyError,TypeError):
                cur.execute("DELETE FROM deployment_revisions WHERE connection_id=%s",(job["id"],))
                continue
            cur.execute("""INSERT INTO deployment_revisions(org_id,connection_id,revision,choices) VALUES(%s,%s,%s,%s)
                ON CONFLICT(connection_id) DO UPDATE SET revision=excluded.revision,choices=excluded.choices
                WHERE deployment_revisions.revision<>excluded.revision OR deployment_revisions.choices<>excluded.choices""",
                (job["org_id"],job["id"],revision,Jsonb(options)))


def bound_id(job,scope):
    native=job["native_id"]
    binding=scope["imports"][native]
    if (job["plan"]["adopted"]!=native or job["action"] not in ("start","stop")
            or binding["region"]!=job["plan"]["region"] or job["action"] not in binding["actions"]):
        raise ValueError("Import binding mismatch")
    if not binding["identity"]:
        raise ValueError("Immutable identity required")
    return str(binding["identity"])


def address(job,reader):
    native=job["native_id"]
    if job["provider"]=="Azure":
        path="/subscriptions/"+job["account"]+"/resourceGroups/"
        if re.fullmatch(re.escape(path)+r"[\w.-]+/providers/Microsoft\.Compute/virtualMachines/[\w.-]+",native,re.I):
            return reader.base+native[len("/subscriptions/"+job["account"]):],"?api-version=2024-07-01"
    elif job["provider"]=="GCP":
        prefix="//compute.googleapis.com/projects/"+job["account"]
        match=re.fullmatch(re.escape(prefix)+r"/zones/([a-z0-9-]+)/instances/[a-z0-9-]+",native)
        if match and job["plan"]["region"] in (match[1],match[1].rsplit("-",1)[0]):
            return "https://compute.googleapis.com/compute/v1"+native[len("//compute.googleapis.com"):],""
    raise ValueError("Imported VM outside connection")


def verify_rest(job,identity,resource):
    if job["provider"]=="Azure":
        rid=resource["properties"]["vmId"]
        region=resource["location"]
    else:
        rid=resource["id"]
        region=resource["zone"].split("/")[-1]
    if str(rid)!=identity or (job["plan"]["region"]!=region and not (
            job["provider"]=="GCP" and job["plan"]["region"]==region.rsplit("-",1)[0])):
        raise ValueError("VM identity changed")
