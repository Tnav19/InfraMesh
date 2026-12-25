"""Schema-only check in a disposable worker. No plan, provider authentication or apply."""
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from operations.blueprints import build, network

VERSIONS={"aws":"5.100.0","azurerm":"4.30.0","google":"6.40.0"}


def validate(provider,version):
    with TemporaryDirectory() as path:
        root=Path(path)
        doc={"terraform":{"required_providers":{provider:{"source":"hashicorp/"+provider,"version":"= "+version}}}}
        if provider=="azurerm":
            doc["provider"]={provider:{"features":[{}],"subscription_id":"00000000-0000-0000-0000-000000000000"}}
        def write():
            (root/"main.tf.json").write_text(json.dumps(doc))
        write()
        subprocess.run(["tofu","init","-backend=false","-input=false","-no-color"],cwd=root,check=True)
        for kind in ("container","function"):
            for db in ("postgres","none"):
                p=dict(id="1"*32,region={"google":"us-central1","aws":"us-east-1","azurerm":"eastus"}[provider],
                       artifact="registry.invalid/app@sha256:"+"a"*64,port=8080,replicas=2,database=db,backup_days=14,**network(22))
                role="arn:aws:iam::123456789012:role/example"
                b=dict(zones=["us-east-1a","us-east-1b"],runtime_role=role,execution_role=role,
                       service_account="worker@demo-project.iam.gserviceaccount.com",resource_group="demo",
                       database_class={"aws":"db.t3.micro","google":"db-custom-1-3840","azurerm":"B_Standard_B1ms"}[provider],
                       registry="registry.invalid",tenant_id="11111111-1111-1111-1111-111111111111",
                       identity="/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/demo/providers/Microsoft.ManagedIdentity/userAssignedIdentities/runtime")
                doc["resource"]=build(provider,kind,p,b)
                write()
                subprocess.run(["tofu","validate","-no-color"],cwd=root,check=True)
                print(provider,kind,db,"validated",flush=True)


if __name__=="__main__":
    failures=[]
    for provider,version in VERSIONS.items():
        try:
            validate(provider,version)
        except subprocess.CalledProcessError:
            failures.append(provider)
    if failures:
        raise SystemExit("Schema validation failed for "+", ".join(failures))
