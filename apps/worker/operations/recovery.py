"""Non-destructive restore and private DNS cutover for pre-approved warm standbys."""
from ipaddress import IPv4Address, IPv4Network
import re
import time
from uuid import UUID

from .live import CONFIG, require, wait_until


def recover(job, bound, scope, client, rest):
    plan = job["plan"]
    source = scope["services"][plan["source_id"]]
    require(source["region"] == bound["region"] and source["native_id"] != job["native_id"])
    require(bound["recovery_source"] == plan["source_id"] and "backup" in source["actions"])
    ref = plan["reference"]
    name = "im-" + job["id"].hex
    if job["action"] in ("failover","failback"):
        return switch(job,bound,client,rest)
    require(job["action"]=="restore" and bound["restore_mode"]=="clone")
    if job["provider"]=="AWS":
        return amazon(job,bound,source,client,name)
    require(plan["kind"]=="vm" and ref=="im-"+UUID(plan["archive"]).hex)
    if job["provider"]=="Azure":
        def disk(group,kind,key):
            require(re.fullmatch(r"[a-zA-Z0-9_-]+",group))
            return (client.base+"/resourceGroups/"+group+"/providers/Microsoft.Compute/"+kind+"/"+key)
        api="?api-version=2023-10-02"
        snapshot=disk(source["snapshot_group"],"snapshots",ref)
        data=rest(client,"GET",snapshot+api)
        require(data["properties"]["provisioningState"]=="Succeeded" and data["location"]==bound["region"])
        require(data["tags"]["InfraMeshId"]==UUID(plan["source_id"]).hex)
        url=disk(bound["snapshot_group"],"disks",name)+api
        require(rest(client,"GET",url,missing=True) is None)
        body={"location":bound["region"],"tags":{"RecoveryTarget":job["resource_id"].hex},
              "properties":{"networkAccessPolicy":"DenyAll","publicNetworkAccess":"Disabled",
                 "creationData":{"createOption":"Copy","sourceResourceId":data["id"]}}}
        rest(client,"PUT",url,body,headers={"If-None-Match":"*"})
        def ready():
            result=rest(client,"GET",url,missing=True) or {}
            return (result.get("properties",{}).get("provisioningState")=="Succeeded"
                    and result["properties"]["creationData"]["sourceResourceId"]==data["id"])
        wait_until(ready)
    else:
        require(job["provider"]=="GCP")
        base="https://compute.googleapis.com/compute/v1/projects/"+job["account"]
        zone=bound["zone"]
        require(re.fullmatch(re.escape(bound["region"])+r"-[a-z]",zone))
        snapshot=base+"/global/snapshots/"+ref
        data=rest(client,"GET",snapshot)
        require(data["status"]=="READY" and data["labels"]["inframesh_id"]==UUID(plan["source_id"]).hex)
        url=base+"/zones/"+zone+"/disks"
        rest(client,"POST",url+"?requestId="+str(job["id"]),{"name":name,"sourceSnapshot":snapshot,
             "labels":{"recovery_target":job["resource_id"].hex}})
        def ready():
            result=rest(client,"GET",url+"/"+name,missing=True) or {}
            return result.get("status")=="READY" and result["sourceSnapshotId"]==data["id"]
        wait_until(ready)
    return name


def amazon(job,bound,source,session,name):
    plan=job["plan"]
    ref=plan["reference"]
    tag=[{"Key":"RecoveryTarget","Value":str(job["resource_id"])}]
    def sdk(service):
        return session.client(service,region_name=bound["region"],config=CONFIG)
    if plan["kind"]=="database":
        rds=sdk("rds")
        snap=rds.describe_db_snapshots(DBSnapshotIdentifier=ref)["DBSnapshots"][0]
        require(snap["DBInstanceIdentifier"]==source["native_id"] and snap["Encrypted"] and snap["Status"]=="available")
        require(ref=="im-"+UUID(plan["archive"]).hex)
        rds.restore_db_instance_from_db_snapshot(DBInstanceIdentifier=name,DBSnapshotIdentifier=ref,
            DBSubnetGroupName=bound["subnet_group"],VpcSecurityGroupIds=[bound["database_sg"]],
            PubliclyAccessible=False,DeletionProtection=True,Tags=tag)
        def ready():
            db=rds.describe_db_instances(DBInstanceIdentifier=name)["DBInstances"][0]
            return db["DBInstanceStatus"]=="available" and db["StorageEncrypted"] and not db["PubliclyAccessible"]
        wait_until(ready)
        return name
    require(plan["kind"]=="vm" and re.fullmatch("ami-[a-f0-9]{8,17}",ref))
    ec2=sdk("ec2")
    image=ec2.describe_images(ImageIds=[ref],Owners=["self"])["Images"][0]
    require(image["State"]=="available" and image["Name"]=="im-"+UUID(plan["archive"]).hex)
    require(any(t["Key"]=="InfraMeshId" and t["Value"]==plan["source_id"] for t in image["Tags"]))
    snapshot=next(m["Ebs"]["SnapshotId"] for m in image["BlockDeviceMappings"] if m["DeviceName"]==image["RootDeviceName"])
    require(re.fullmatch(re.escape(bound["region"])+"[a-z]",bound["zone"]))
    volume=ec2.create_volume(AvailabilityZone=bound["zone"],Encrypted=True,SnapshotId=snapshot,
            ClientToken=str(job["id"]),TagSpecifications=[{"ResourceType":"volume","Tags":tag}])["VolumeId"]
    def ready():
        result=ec2.describe_volumes(VolumeIds=[volume])["Volumes"][0]
        return result["State"]=="available" and result["Encrypted"] and result["SnapshotId"]==snapshot
    wait_until(ready)
    return volume


def switch(job,bound,client,rest):
    route=bound["route"]
    plan=job["plan"]
    require(route["archive"]==plan["archive"] and route["action"]==job["action"])
    require(route["ready"] is True and 0 <= time.time()-route["verified_at"] <= 900)
    old,new=route["primary"],route["standby"]
    require(old!=new and all(any(IPv4Address(ip) in IPv4Network(net) for net in
            ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")) for ip in (old,new)))
    if job["action"]=="failback":
        old,new=new,old
    zone=route["zone"]
    label=route["label"]
    require(re.fullmatch("[a-z0-9-]{1,63}",label) and re.fullmatch("[a-z0-9.-]{3,200}",zone) and ".." not in zone)
    fqdn=label+"."+zone+"."
    ttl=route["ttl"]
    require(30<=ttl<=300)
    zid=route["zone_id"]
    require(re.fullmatch("[A-Za-z0-9_-]+",zid))
    if job["provider"]=="AWS":
        dns=client.client("route53",config=CONFIG)
        info=dns.get_hosted_zone(Id=zid)["HostedZone"]
        require(info["Config"]["PrivateZone"] and info["Name"]==zone+".")
        def record(ip):
            return dict(Name=fqdn,Type="A",TTL=ttl,ResourceRecords=[dict(Value=ip)])
        changes=[dict(Action="DELETE",ResourceRecordSet=record(old)),dict(Action="CREATE",ResourceRecordSet=record(new))]
        op=dns.change_resource_record_sets(HostedZoneId=zid,ChangeBatch={"Changes":changes})["ChangeInfo"]["Id"]
        wait_until(lambda:dns.get_change(Id=op)["ChangeInfo"]["Status"]=="INSYNC")
    elif job["provider"]=="Azure":
        url=client.base+"/resourceGroups/"+zid+"/providers/Microsoft.Network/privateDnsZones/"+zone+"/A/"+label+"?api-version=2020-06-01"
        current=rest(client,"GET",url)
        props=current["properties"]
        require(props["ttl"]==ttl and props["aRecords"]==[{"ipv4Address":old}])
        body={"properties":{"ttl":ttl,"aRecords":[{"ipv4Address":new}],"metadata":props.get("metadata",{})}}
        rest(client,"PUT",url,body,headers={"If-Match":current["etag"]})
        wait_until(lambda:rest(client,"GET",url)["properties"]["aRecords"]==body["properties"]["aRecords"])
    else:
        require(job["provider"]=="GCP")
        url="https://dns.googleapis.com/dns/v1/projects/"+job["account"]+"/managedZones/"+zid
        info=rest(client,"GET",url)
        require(info["visibility"]=="private" and info["dnsName"]==zone+".")
        def record(ip):
            return dict(name=fqdn,type="A",ttl=ttl,rrdatas=[ip])
        change=rest(client,"POST",url+"/changes",{"deletions":[record(old)],"additions":[record(new)]})
        wait_until(lambda:rest(client,"GET",url+"/changes/"+change["id"])["status"]=="done")
    return "dns-"+job["id"].hex
