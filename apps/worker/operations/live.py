"""Only pre-approved account profiles may supply native configuration or identities."""
import json
import re
import time
from urllib.parse import quote
import boto3
from botocore.config import Config
from providers import ROOT, Azure, Google
from providers.aws import assume
from . import imports

CONFIG = Config(connect_timeout=5, read_timeout=30, retries={"total_max_attempts":1})

def require(condition):
    if not condition:
        raise ValueError("Management configuration or state mismatch")

def wait_until(read):
    deadline=time.monotonic()+480
    while time.monotonic()<deadline:
        if read():
            return
        time.sleep(6)
    raise TimeoutError()

class AWS:
    types={"vm":"AWS::EC2::Instance","network":"AWS::EC2::VPC","storage":"AWS::S3::Bucket","database":"AWS::RDS::DBInstance"}
    def __init__(self,job,config,profile):
        self.job=job
        p=job["plan"]
        self.kind=p["kind"]
        self.body=dict(profile["properties"])
        name="im"+job["resource_id"].hex[:20]
        if self.kind=="vm":
            self.body["InstanceType"]=p["profile"]
        if self.kind=="database":
            self.body.update(DBInstanceClass=p["profile"],DBInstanceIdentifier=name,
                             ManageMasterUserPassword=True,PubliclyAccessible=False)
            require("MasterUserPassword" not in self.body)
        if self.kind=="storage":
            self.body.update(BucketName=name,PublicAccessBlockConfiguration={
                "BlockPublicAcls":True,"BlockPublicPolicy":True,"IgnorePublicAcls":True,"RestrictPublicBuckets":True})
        self.body["Tags"]=[{"Key":"Name","Value":p["name"]},{"Key":"InfraMeshId","Value":str(job["resource_id"])}]
        role=config["role_arn"]
        require(role.startswith("arn:aws:iam::"+job["account"]+":role/"))
        statements=config["session_policy"]["Statement"]
        require(statements and all(isinstance(s["Action"],list) and s["Action"] and
            all("*" not in action for action in s["Action"]) and "NotAction" not in s for s in statements))
        self.session=assume({**job,"role_arn":role},boto3.Session(),json.dumps(config["session_policy"]))
        self.cc=self.session.client("cloudcontrol",region_name=p["region"],config=CONFIG)
        self.ec2=self.session.client("ec2",region_name=p["region"],config=CONFIG)

    def execute(self,observe_only):
        action=self.job["action"]
        rid=self.job["native_id"]
        typename=self.types[self.kind]
        def identified():
            if self.job["plan"].get("adopted"):
                require(self.identity==rid and re.fullmatch("i-[0-9a-f]{8,17}",rid))
                vm=self.ec2.describe_instances(InstanceIds=[rid])["Reservations"][0]["Instances"][0]
                require(vm["InstanceId"]==rid and vm["InstanceType"]==self.job["plan"]["inventory"]["kind"])
                require(observe_only or vm["State"]["Name"]==self.job["plan"]["before"])
                return True
            result=self.cc.get_resource(TypeName=typename,Identifier=rid)["ResourceDescription"]
            props=json.loads(result["Properties"])
            require(any(t.get("Key")=="InfraMeshId" and t.get("Value")==str(self.job["resource_id"]) for t in props.get("Tags",[])))
            return True
        if action=="create":
            require(not observe_only)
            args={"TypeName":typename,"ClientToken":str(self.job["id"]),"DesiredState":json.dumps(self.body)}
            progress=self.cc.create_resource(**args)["ProgressEvent"]
        elif action=="delete":
            if observe_only:
                try:
                    identified()
                except self.cc.exceptions.ResourceNotFoundException:
                    return rid
                raise ValueError()
            identified()
            progress=self.cc.delete_resource(TypeName=typename,Identifier=rid,ClientToken=str(self.job["id"]))["ProgressEvent"]
        else:
            require(self.kind=="vm")
            identified()
            if action in ("resize","configure"):
                plan=self.job["plan"]
                require(not plan.get("adopted"))
                def current():
                    row=self.ec2.describe_instances(InstanceIds=[rid])["Reservations"][0]["Instances"][0]
                    labels={t["Key"]:t["Value"] for t in row.get("Tags",[])}
                    require(labels.get("InfraMeshId")==str(self.job["resource_id"]))
                    return row,labels
                row,_=current()
                if not observe_only:
                    if action=="resize":
                        require(row["State"]["Name"]=="stopped")
                        self.ec2.modify_instance_attribute(InstanceId=rid,InstanceType={"Value":plan["profile"]})
                    else:
                        require(plan["tags"] and all(k.startswith("im-") for k in plan["tags"]))
                        self.ec2.create_tags(Resources=[rid],Tags=[{"Key":k,"Value":v} for k,v in plan["tags"].items()])
                def changed():
                    vm,tags=current()
                    return vm["InstanceType"]==plan["profile"] if action=="resize" else plan["tags"].items()<=tags.items()
                wait_until(changed)
                return rid
            if not observe_only:
                {"start":self.ec2.start_instances,"stop":self.ec2.stop_instances,
                 "restart":self.ec2.reboot_instances}[action](InstanceIds=[rid])
            else:
                require(action!="restart")
            waiter="instance_stopped" if action=="stop" else "instance_running"
            self.ec2.get_waiter(waiter).wait(InstanceIds=[rid],WaiterConfig={"Delay":6,"MaxAttempts":60})
            return rid
        def completed():
            nonlocal progress
            if progress["OperationStatus"]=="SUCCESS":
                return True
            require(progress["OperationStatus"] in ("PENDING","IN_PROGRESS"))
            progress=self.cc.get_resource_request_status(RequestToken=progress["RequestToken"])["ProgressEvent"]
            return False
        wait_until(completed)
        if action=="create":
            rid=progress["Identifier"]
            identified()
        return rid

class Rest:
    def __init__(self,job,reader,profile):
        self.job=job
        self.reader=reader
        self.azure=job["provider"]=="Azure"
        self.body=dict(profile["properties"])
        self.name="im"+job["resource_id"].hex[:20]
        p=job["plan"]
        kind,region=p["kind"],p["region"]
        if p.get("adopted"):
            self.url,self.query=imports.address(job,reader)
            return
        if self.azure:
            group=quote(profile["resource_group"],safe="")
            require(re.fullmatch("[a-zA-Z0-9_-]+",group))
            if kind=="database":
                require(re.fullmatch("[a-z0-9-]+",profile["sql_server"]))
            path,version={
                "vm":("Microsoft.Compute/virtualMachines","2024-07-01"),
                "storage":("Microsoft.Storage/storageAccounts","2023-05-01"),
                "database":("Microsoft.Sql/servers/"+profile.get("sql_server","")+"/databases","2023-08-01"),
                "network":("Microsoft.Network/virtualNetworks","2023-09-01")}[kind]
            self.collection=reader.base+"/resourceGroups/"+group+"/providers/"+path
            self.query="?api-version="+version
            self.body.update(location=region,tags={"InfraMeshId":job["resource_id"].hex})
            prop=self.body.setdefault("properties",{})
            if kind=="vm":
                prop["hardwareProfile"]={"vmSize":p["profile"]}
            if kind=="storage":
                prop.update(allowBlobPublicAccess=False,allowSharedKeyAccess=False,supportsHttpsTrafficOnly=True)
                self.body.update(kind="StorageV2",sku={"name":"Standard_LRS"})
            if kind=="database":
                self.body["sku"]={"name":p["profile"]}
        else:
            project=job["account"]
            zone=profile.get("zone",region+"-a")
            require(re.fullmatch(re.escape(region)+"-[a-z]",zone))
            compute="https://compute.googleapis.com/compute/v1/projects/"+project
            self.collection={"vm":compute+"/zones/"+zone+"/instances",
                "network":compute+"/global/networks",
                "storage":"https://storage.googleapis.com/storage/v1/b",
                "database":"https://sqladmin.googleapis.com/sql/v1beta4/projects/"+project+"/instances"}[kind]
            self.query=""
            self.body["name"]=self.name
            marker=job["resource_id"].hex
            if kind=="network":
                self.body["description"]="InfraMeshId="+marker
            elif kind=="database":
                self.body.setdefault("settings",{}).setdefault("userLabels",{})["inframesh_id"]=marker
            else:
                self.body.setdefault("labels",{})["inframesh_id"]=marker
            if kind=="vm":
                self.body.update(machineType="zones/"+zone+"/machineTypes/"+p["profile"])
            if kind=="storage":
                self.body.update(location=region,storageClass="STANDARD",iamConfiguration={"publicAccessPrevention":"enforced","uniformBucketLevelAccess":{"enabled":True}})
            if kind=="network":
                self.body.update(autoCreateSubnetworks=False)
            if kind=="database":
                self.body["region"]=region
                settings=self.body.setdefault("settings",{})
                settings["tier"]=p["profile"]
                settings.setdefault("ipConfiguration",{})["ipv4Enabled"]=False
        self.url=self.collection+"/"+self.name
        require(job["action"]=="create" or job["native_id"]==self.url)

    def call(self,method,url,payload=None,missing=False):
        token=self.reader.token()
        # Never retry an ambiguous POST through the discovery transport.
        import requests
        r=requests.request(method,url,json=payload,headers={"Authorization":"Bearer "+token},
                           timeout=(5,25),allow_redirects=False)
        if missing and r.status_code==404:
            return None
        require(200<=r.status_code<300)
        return r.json() if r.content else {}

    def verify_owner(self,resource):
        if self.job["plan"].get("adopted"):
            return imports.verify_rest(self.job,self.identity,resource)
        marker=self.job["resource_id"].hex
        kind=self.job["plan"]["kind"]
        if self.azure:
            require(resource.get("tags",{}).get("InfraMeshId")==marker)
        elif kind=="network":
            require(resource.get("description")=="InfraMeshId="+marker)
        elif kind=="database":
            require(resource.get("settings",{}).get("userLabels",{}).get("inframesh_id")==marker)
        else:
            require(resource.get("labels",{}).get("inframesh_id")==marker)

    def execute(self,observe_only):
        action=self.job["action"]
        kind=self.job["plan"]["kind"]
        if not observe_only:
            before=self.call("GET",self.url+self.query,missing=True)
            require((before is None)==(action=="create"))
            if before is not None:
                self.verify_owner(before)
            if action=="create":
                if self.azure:
                    self.call("PUT",self.url+self.query,self.body)
                else:
                    param="?project="+self.job["account"] if kind=="storage" else ""
                    self.call("POST",self.collection+param,self.body)
            elif action=="delete":
                self.call("DELETE",self.url+self.query)
            elif action in ("resize","configure"):
                require(kind=="vm" and not self.job["plan"].get("adopted"))
                plan=self.job["plan"]
                if action=="resize":
                    if self.azure:
                        power=self.call("GET",self.url+"/instanceView"+self.query)
                        require(any(s["code"]=="PowerState/deallocated" for s in power["statuses"]))
                        self.call("PATCH",self.url+self.query,{"properties":{"hardwareProfile":{"vmSize":plan["profile"]}}})
                    else:
                        require(before["status"]=="TERMINATED")
                        zone=before["zone"].split("/")[-1]
                        self.call("POST",self.url+"/setMachineType",{"machineType":"zones/"+zone+"/machineTypes/"+plan["profile"]})
                else:
                    require(plan["tags"] and all(k.startswith("im-") for k in plan["tags"]))
                    if self.azure:
                        self.call("PATCH",self.url+self.query,{"tags":{**before["tags"],**plan["tags"]}})
                    else:
                        self.call("POST",self.url+"/setLabels",{"labels":{**before["labels"],**plan["tags"]},"labelFingerprint":before["labelFingerprint"]})
            else:
                require(kind=="vm")
                verb={"start":"start","stop":"deallocate" if self.azure else "stop","restart":"restart" if self.azure else "reset"}[action]
                self.call("POST",self.url+"/"+verb+self.query)
        else:
            require(action!="restart")
        def completed():
            resource=self.call("GET",self.url+self.query,missing=True)
            if action=="delete":
                return resource is None
            if resource is None:
                return False
            self.verify_owner(resource)
            if action=="configure":
                return self.job["plan"]["tags"].items()<=resource.get("tags" if self.azure else "labels",{}).items()
            if action=="resize":
                if self.azure:
                    props=resource["properties"]
                    return props["hardwareProfile"]["vmSize"]==self.job["plan"]["profile"] and props.get("provisioningState")=="Succeeded"
                return resource["machineType"].split("/")[-1]==self.job["plan"]["profile"] and resource["status"]=="TERMINATED"
            if self.azure:
                prop=resource.get("properties",{})
                if prop.get("provisioningState") in ("Failed","Canceled"):
                    raise ValueError()
                if kind=="vm":
                    vm=self.call("GET",self.url+"/instanceView"+self.query)
                    target="deallocated" if action=="stop" else "running"
                    return any(s["code"]=="PowerState/"+target for s in vm["statuses"])
                return prop.get("provisioningState","Succeeded")=="Succeeded" and (kind!="database" or prop.get("status")=="Online")
            if kind=="vm":
                return resource.get("status")==("TERMINATED" if action=="stop" else "RUNNING")
            if kind=="database":
                return resource.get("state")=="RUNNABLE"
            return resource.get("name")==self.name
        wait_until(completed)
        return self.url

def adapter(job):
    folder=ROOT/str(job["link_id"])
    config,_=imports.read_profile(job,job["plan"]["deployment_revision"])
    require(config["provider"]==job["provider"] and str(job["org_id"])==config["org_id"])
    scope=config["accounts"][job["account"]]
    p=job["plan"]
    require(job["action"] in scope["actions"])
    identity=imports.bound_id(job,scope) if p.get("adopted") else None
    profile={"properties":{}} if identity else scope["profiles"][p["region"]][p["kind"]][p["profile"]]
    if p.get("variant"):
        profile=profile["variants"][p["variant"]]
        require(profile["parameters"]==p["parameters"])
    if not identity and job["action"] != "delete":
        require(profile["monthly_cents"] == p["monthly_cents"])
    if job["provider"]=="AWS":
        client=AWS(job,scope,profile)
        client.identity=identity
        return client
    require("client_secret" not in config)
    reader={"Azure":Azure,"GCP":Google}[job["provider"]](job,config,folder/"subject.jwt")
    reader.verify()
    client=Rest(job,reader,profile)
    client.identity=identity
    return client
