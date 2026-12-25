"""Native service actions for prebound resources. Empty bindings never fall back to broader roles."""
import hashlib
import json
from uuid import UUID,uuid5,NAMESPACE_URL
import re
import requests

from providers import ROOT,Azure,Google
from .imports import read_profile
from .live import AWS,require,wait_until


def rest(reader,method,url,body=None,missing=False,headers=None):
    response=requests.request(method,url,json=body,headers={**(headers or {}),"Authorization":"Bearer "+reader.token()},
        timeout=(5,30),allow_redirects=False)
    if missing and response.status_code==404:
        return None
    require(200<=response.status_code<300)
    return response.json() if response.content else {}


def target(item,scope):
    bound=scope["services"][str(item["resource_id"])]
    require(bound["native_id"]==item["native_id"] and item["action"] in bound["actions"])
    require(item["plan"]["region"]==bound["region"])
    return bound


def execute(item):
    from .recovery import recover
    recovery=item["action"] in ("restore","failover","failback")
    config,_=read_profile(item,item["plan"]["service_revision"])
    scope=config["accounts"][item["account"]]
    bound=target(item,scope)
    require(item["action"] in scope["actions"])
    folder=ROOT/str(item["link_id"])
    if item["provider"]=="AWS":
        session=AWS(item,scope,{"properties":{}}).session
        if recovery:
            return recover(item,bound,scope,session,rest)
        return aws(item,bound,session)
    require("client_secret" not in config)
    cls={"Azure":Azure,"GCP":Google}[item["provider"]]
    reader=cls(item,config,folder/"subject.jwt")
    reader.verify()
    if recovery:
        return recover(item,bound,scope,reader,rest)
    if item["provider"]=="Azure":
        return azure(item,bound,reader)
    return google(item,bound,reader)


def aws(item,bound,session):
    from .live import CONFIG
    region=bound["region"]
    action=item["action"]
    native=item["native_id"]
    resource=str(item["resource_id"])
    kind=item["plan"]["kind"]
    name="im-"+item["id"].hex
    def client(service):
        return session.client(service,region_name=region,config=CONFIG)
    if action=="backup" and kind=="database":
        rds=client("rds")
        db=rds.describe_db_instances(DBInstanceIdentifier=native)["DBInstances"][0]
        require(db["StorageEncrypted"] and any(t["Key"]=="InfraMeshId" and t["Value"]==resource for t in db["TagList"]))
        rds.create_db_snapshot(DBSnapshotIdentifier=name,DBInstanceIdentifier=native,Tags=[{"Key":"InfraMeshId","Value":resource}])
        wait_until(lambda:rds.describe_db_snapshots(DBSnapshotIdentifier=name)["DBSnapshots"][0]["Status"]=="available")
        return name
    if action=="backup" and kind=="vm":
        ec2=client("ec2")
        vm=ec2.describe_instances(InstanceIds=[native])["Reservations"][0]["Instances"][0]
        require(any(t["Key"]=="InfraMeshId" and t["Value"]==resource for t in vm["Tags"]))
        image=ec2.create_image(InstanceId=native,Name=name,NoReboot=True,
              TagSpecifications=[{"ResourceType":"image","Tags":[{"Key":"InfraMeshId","Value":resource}]}])["ImageId"]
        wait_until(lambda:ec2.describe_images(ImageIds=[image],Owners=["self"])["Images"][0]["State"]=="available")
        return image
    require(kind=="storage" and action in ("grant-reader","revoke-reader"))
    require(re.fullmatch("[a-z0-9-]{3,63}",native))
    tags=client("s3").get_bucket_tagging(Bucket=native,ExpectedBucketOwner=item["account"])["TagSet"]
    require(any(t["Key"]=="InfraMeshId" and t["Value"]==resource for t in tags))
    iam=client("iam")
    role=bound["readers"][item["plan"]["principal"]]
    require(re.fullmatch("[A-Za-z0-9+=,.@_-]{1,64}",role))
    args={"RoleName":role,"PolicyName":"InfraMeshRead"+item["resource_id"].hex}
    arn="arn:aws:s3:::"+native
    policy={"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"s3:ListBucket","Resource":arn},
                                               {"Effect":"Allow","Action":"s3:GetObject","Resource":arn+"/*"}]}
    def current():
        try:
            return iam.get_role_policy(**args)["PolicyDocument"]
        except iam.exceptions.NoSuchEntityException:
            return None
    previous=current()
    require(previous is None or previous==policy)
    grant=action=="grant-reader"
    if grant and previous is None:
        iam.put_role_policy(**args,PolicyDocument=json.dumps(policy))
    elif not grant and previous:
        iam.delete_role_policy(**args)
    wait_until(lambda:current()==(policy if grant else None))
    return name


def azure(item,bound,reader):
    native=item["native_id"]
    require(native.startswith(reader.base+"/resourceGroups/"))
    name="im-"+item["id"].hex
    action=item["action"]
    if action=="backup":
        require(item["plan"]["kind"]=="vm")
        vm=rest(reader,"GET",native+"?api-version=2024-07-01")
        require(vm["tags"]["InfraMeshId"]==item["resource_id"].hex)
        disk=vm["properties"]["storageProfile"]["osDisk"]["managedDisk"]["id"]
        require(disk.lower().startswith(("/subscriptions/"+item["account"]+"/").lower()))
        group=bound["snapshot_group"]
        require(re.fullmatch("[a-zA-Z0-9_-]+",group))
        url=reader.base+"/resourceGroups/"+group+"/providers/Microsoft.Compute/snapshots/"+name+"?api-version=2023-10-02"
        require(rest(reader,"GET",url,missing=True) is None)
        rest(reader,"PUT",url,{"location":bound["region"],"tags":{"InfraMeshId":item["resource_id"].hex},"properties":{"creationData":{"createOption":"Copy","sourceResourceId":disk}}})
        wait_until(lambda:(rest(reader,"GET",url,missing=True) or {}).get("properties",{}).get("provisioningState")=="Succeeded")
        return name
    require(action in ("grant-reader","revoke-reader"))
    api={"storage":"2023-05-01","database":"2023-08-01","vm":"2024-07-01","network":"2023-09-01"}[item["plan"]["kind"]]
    require(rest(reader,"GET",native+"?api-version="+api)["tags"]["InfraMeshId"]==item["resource_id"].hex)
    principal=str(UUID(bound["readers"][item["plan"]["principal"]]))
    role="/subscriptions/"+item["account"]+"/providers/Microsoft.Authorization/roleDefinitions/acdd72a7-3385-48ef-bd42-f606fba81ae7"
    binding=str(uuid5(NAMESPACE_URL,native+"/inframesh/"+principal))
    url=native+"/providers/Microsoft.Authorization/roleAssignments/"+binding+"?api-version=2022-04-01"
    def exists():
        row=rest(reader,"GET",url,missing=True)
        if row is None:
            return False
        require(row["properties"]["principalId"]==principal and row["properties"]["roleDefinitionId"].lower()==role.lower())
        return True
    grant=action=="grant-reader"
    if exists()!=grant:
        if grant:
            rest(reader,"PUT",url,{"properties":{"roleDefinitionId":role,"principalId":principal}})
        else:
            rest(reader,"DELETE",url)
    wait_until(lambda:exists()==grant)
    return binding


def google(item,bound,reader):
    native=item["native_id"]
    name="im-"+item["id"].hex
    action=item["action"]
    if action=="backup":
        require(item["plan"]["kind"]=="vm")
        base="https://compute.googleapis.com/compute/v1/projects/"+item["account"]
        require(re.fullmatch(re.escape(base)+r"/zones/[a-z0-9-]+/instances/[a-z0-9-]+",native))
        vm=rest(reader,"GET",native)
        require(vm["labels"]["inframesh_id"]==item["resource_id"].hex)
        disk=next(d["source"] for d in vm["disks"] if d["boot"])
        require(re.fullmatch(r"https://(?:www|compute)\.googleapis\.com/compute/v1/projects/"+re.escape(item["account"])+r"/zones/[a-z0-9-]+/disks/[a-z0-9-]+",disk))
        url=base+"/global/snapshots"
        rest(reader,"POST",url,{"name":name,"sourceDisk":disk,"labels":{"inframesh_id":item["resource_id"].hex}})
        wait_until(lambda:(rest(reader,"GET",url+"/"+name,missing=True) or {}).get("status")=="READY")
        return name
    require(item["plan"]["kind"]=="storage" and action in ("grant-reader","revoke-reader"))
    require(re.fullmatch(r"https://storage\.googleapis\.com/storage/v1/b/[a-z0-9-]+",native))
    bucket=rest(reader,"GET",native)
    require(bucket["labels"]["inframesh_id"]==item["resource_id"].hex and str(bucket["projectNumber"])==str(item["project_number"]))
    member=bound["readers"][item["plan"]["principal"]]
    require(re.fullmatch(r"(?:user|serviceAccount|group):[A-Za-z0-9._+-]+@[a-z0-9.-]+",member))
    url=native+"/iam"
    title="im-"+item["resource_id"].hex+"-"+hashlib.sha256(member.encode()).hexdigest()[:12]
    binding={"role":"roles/storage.objectViewer","members":[member],"condition":{"title":title,"expression":"true"}}
    def policy():
        return rest(reader,"GET",url+"?optionsRequestedPolicyVersion=3")
    data=policy()
    require(data.get("etag"))
    bindings=data.setdefault("bindings",[])
    grant=action=="grant-reader"
    if (binding in bindings)!=grant:
        if grant:
            bindings.append(binding)
        else:
            bindings.remove(binding)
        data["version"]=3
        rest(reader,"PUT",url,data)
    wait_until(lambda:(binding in policy().get("bindings",[]))==grant)
    return name
