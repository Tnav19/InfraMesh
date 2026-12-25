"""Offline provider mirror and operator-reviewed resource templates. No arbitrary user HCL."""
import hashlib
import json
import re

import boto3

from providers import ROOT, Azure, Google
from providers.aws import assume
from .imports import read_profile
from . import blueprints

NAMES={"AWS":"aws","Azure":"azurerm","GCP":"google"}
RUNTIMES={
    "aws":{"container":"aws_ecs_service","function":"aws_lambda_function"},
    "google":{"container":"google_cloud_run_v2_service","function":"google_cloudfunctions2_function"},
    "azurerm":{"container":"azurerm_container_app","function":"azurerm_linux_function_app"}}
NETWORKS={"aws":"aws_vpc","google":"google_compute_network","azurerm":"azurerm_virtual_network"}
DATABASES={"aws":"aws_db_instance","google":"google_sql_database_instance","azurerm":"azurerm_postgresql_flexible_server"}


def check(condition):
    if not condition:
        raise ValueError("Invalid provider bundle")


def render(value,params):
    if isinstance(value,dict):
        check(not set(value).intersection({"provisioner","connection","provider","count","for_each","lifecycle","__dynamic__"}))
        return {k:render(v,params) for k,v in value.items()}
    if isinstance(value,list):
        return [render(x,params) for x in value]
    if isinstance(value,str):
        if value.startswith("@input."):
            return params[value[7:]]
        check("%{" not in value and ("${" not in value or
              re.fullmatch(r"\$\{[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+\}",value)))
    return value


def credentials(job,config,scope,folder,env):
    account=job["account"]
    region=job["plan"]["region"]
    if job["provider"]=="AWS":
        role=scope["role_arn"]
        check(role.startswith("arn:aws:iam::"+account+":role/"))
        statements=scope["session_policy"]["Statement"]
        check(statements and all(isinstance(s["Action"],list) and s["Action"] and
              all("*" not in a for a in s["Action"]) and "NotAction" not in s for s in statements))
        session=assume({**job,"role_arn":role},boto3.Session(),json.dumps(scope["session_policy"]))
        keys=session.get_credentials().get_frozen_credentials()
        env.update(AWS_ACCESS_KEY_ID=keys.access_key,AWS_SECRET_ACCESS_KEY=keys.secret_key,
                   AWS_SESSION_TOKEN=keys.token,AWS_EC2_METADATA_DISABLED="true")
        return {"region":region,"allowed_account_ids":[account]}
    check("client_secret" not in config)
    if job["provider"]=="Azure":
        reader=Azure(job,config,folder/"subject.jwt")
        reader.verify()
        env.update(ARM_USE_OIDC="true",ARM_USE_CLI="false",ARM_OIDC_TOKEN_FILE_PATH=str(folder/"subject.jwt"),
                   ARM_CLIENT_ID=str(job["client_id"]),ARM_TENANT_ID=str(job["tenant_id"]),ARM_SUBSCRIPTION_ID=account)
        return {"features":[{}],"subscription_id":account}
    reader=Google(job,config,folder/"subject.jwt")
    reader.verify()
    env["GOOGLE_OAUTH_ACCESS_TOKEN"]=reader.token()
    return {"project":account,"region":region}


def configure(item,root,env):
    plan=item["plan"]
    config,_=read_profile(item,plan["deployment_revision"])
    scope=config["accounts"][item["account"]]
    check(item["action"] in scope["actions"])
    folder=ROOT/str(item["link_id"])
    provider=NAMES[item["provider"]]
    bundle=scope["stacks"][plan["region"]][plan["kind"]][plan["profile"]]
    w=plan["workload"]
    check(w["artifact"] in bundle["images"] and w["replicas"]<=bundle["max_replicas"])
    check(w["network"] in bundle["networks"] and w["port"] in bundle["ports"])
    check(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",bundle["version"]))
    lock=(folder/"providers.lock.hcl").read_bytes()
    check(hashlib.sha256(lock).hexdigest()==bundle["lock_sha256"])
    (root/".terraform.lock.hcl").write_bytes(lock)
    mirror=root/"tofu.rc"
    mirror.write_text('provider_installation {\n filesystem_mirror {\n path = "/run/inframesh/plugins"\n }\n}\n')
    env["TF_CLI_CONFIG_FILE"]=str(mirror)
    params={**w,"name":plan["name"],"region":plan["region"],"account":item["account"],
            "id":item["resource_id"].hex,"cidr":f"10.{w['network']}.0.0/16",
            "subnet_a":f"10.{w['network']}.1.0/24","subnet_b":f"10.{w['network']}.2.0/24"}
    if "blueprint_sha256" in bundle:
        check(bundle["blueprint_sha256"]==blueprints.REVISION and "resources" not in bundle)
        params.update(blueprints.network(w["network"]))
        raw=blueprints.build(provider,plan["kind"],params,bundle["bindings"])
        runtime=RUNTIMES[provider][plan["kind"] if provider=="aws" else "container"]
    else:
        raw=bundle["resources"][w["database"]]
        runtime=RUNTIMES[provider][plan["kind"]]
        check(all('"@input.'+field+'"' in json.dumps(raw) for field in ("artifact","port","replicas","id")))
    check(runtime in raw and NETWORKS[provider] in raw)
    check((DATABASES[provider] in raw)==(w["database"]=="postgres"))
    allowed=set()
    for kind,resources in raw.items():
        check(kind.startswith(provider+"_") and re.fullmatch("[a-z0-9_]+",kind) and resources)
        for name in resources:
            check(re.fullmatch("[a-z][a-z0-9_]*",name))
            allowed.add(kind+"."+name)
    check(len(allowed)<=64)
    document={"terraform":{"required_providers":{provider:{"source":"hashicorp/"+provider,
                    "version":"= "+bundle["version"]}}},
              "provider":{provider:credentials(item,config,scope,folder,env)},
              "resource":render(raw,params)}
    return document,allowed
