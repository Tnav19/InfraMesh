import json
from .common import CloudError
import os
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

CONFIG = Config(connect_timeout=5, read_timeout=30, retries={"mode":"standard","total_max_attempts":4})
POLICY = json.dumps({"Version":"2012-10-17","Statement":[{
    "Effect":"Allow","Resource":"*","Action":["ec2:DescribeInstances","s3:ListAllMyBuckets",
    "s3:GetBucketLocation","rds:DescribeDBInstances","ce:GetCostAndUsage",
    "ec2:DescribeVolumes","ec2:DescribeAddresses","cloudwatch:GetMetricStatistics"]
}]}, separators=(",",":"))


def reason(exc):
    if isinstance(exc, CloudError):
        return str(exc)
    if isinstance(exc, ClientError):
        return exc.operation_name + ": " + exc.response["Error"]["Code"]
    return type(exc).__name__


def assume(job, source):
    sts = source.client("sts", region_name=os.getenv("AWS_REGION","us-east-1"), config=CONFIG)
    params = dict(RoleArn=job["role_arn"], RoleSessionName="InfraMesh-"+str(job["id"]),
                  DurationSeconds=3600, Policy=POLICY)
    # Refuse a role that trusts our principal without binding the tenant.
    for extra in ({}, {"ExternalId":str(uuid.uuid4())}):
        try:
            sts.assume_role(**params, **extra)
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "AccessDenied":
                raise
        else:
            raise UnsafeTrust()
    keys = sts.assume_role(**params, ExternalId=str(job["external_id"]))["Credentials"]
    session = boto3.Session(aws_access_key_id=keys["AccessKeyId"],
                            aws_secret_access_key=keys["SecretAccessKey"],
                            aws_session_token=keys["SessionToken"])
    identity = session.client("sts",region_name="us-east-1",config=CONFIG).get_caller_identity()
    if identity["Account"] != job["account"]:
        raise WrongAccount()
    return session


class UnsafeTrust(Exception):
    pass


class WrongAccount(Exception):
    pass


def discover(session, regions):
    for region in regions:
        ec2 = session.client("ec2", region_name=region, config=CONFIG)
        for page in ec2.get_paginator("describe_instances").paginate():
            for group in page["Reservations"]:
                for vm in group["Instances"]:
                    if vm["State"]["Name"] == "terminated":
                        continue
                    name = next((t["Value"] for t in vm.get("Tags",[]) if t["Key"]=="Name"), "")
                    yield dict(service="EC2", region=region, id=vm["InstanceId"], name=name,
                               state=vm["State"]["Name"], kind=vm["InstanceType"])
        rds = session.client("rds",region_name=region,config=CONFIG)
        for page in rds.get_paginator("describe_db_instances").paginate():
            for db in page["DBInstances"]:
                yield dict(service="RDS",region=region,id=db["DBInstanceIdentifier"],
                           name=db["Engine"],state=db["DBInstanceStatus"],kind=db["DBInstanceClass"])
    s3 = session.client("s3",region_name="us-east-1",config=CONFIG)
    for page in s3.get_paginator("list_buckets").paginate(PaginationConfig={"PageSize":1000}):
        for bucket in page["Buckets"]:
            name = bucket["Name"]
            region = bucket.get("BucketRegion")
            if not region:
                region = s3.get_bucket_location(Bucket=name)["LocationConstraint"] or "us-east-1"
            yield dict(service="S3",region="eu-west-1" if region=="EU" else region,
                       id=name,name="",state="Listed",kind="Bucket")


def costs(session, account):
    ce = session.client("ce",region_name="us-east-1",config=CONFIG)
    end = datetime.now(UTC).date()
    request = dict(TimePeriod={"Start":str(end-timedelta(days=60)), "End":str(end)},
                   Granularity="DAILY", Metrics=["UnblendedCost"],
                   Filter={"Dimensions":{"Key":"LINKED_ACCOUNT","Values":[account]}},
                   GroupBy=[{"Type":"DIMENSION","Key":"SERVICE"},{"Type":"TAG","Key":"InfraMeshProject"}])
    while True:
        page = ce.get_cost_and_usage(**request)
        for day in page["ResultsByTime"]:
            for group in day["Groups"]:
                metric = group["Metrics"]["UnblendedCost"]
                if metric["Unit"] != "USD" or not Decimal(metric["Amount"]).is_finite():
                    raise ValueError("Unexpected cost unit or amount")
                keys = group["Keys"]
                tag = keys[1].removeprefix("InfraMeshProject$") if len(keys)>1 else ""
                yield dict(date=day["TimePeriod"]["Start"],service=keys[0],tag=tag,
                           amount=metric["Amount"],estimated=day.get("Estimated",False))
        if not page.get("NextPageToken"):
            return
        request["NextPageToken"] = page["NextPageToken"]


def review(session, regions, inventory, errors):
    end = datetime.now(UTC).replace(minute=0, second=0, microsecond=0) - timedelta(hours=1)
    def finding(region, service, identifier, detail):
        return dict(region=region,service=service,id=identifier,detail=detail)
    for region in regions:
        ec2 = session.client("ec2",region_name=region,config=CONFIG)
        try:
            for page in ec2.get_paginator("describe_volumes").paginate(
                    Filters=[{"Name":"status","Values":["available"]}]):
                for v in page["Volumes"]:
                    if v["State"]=="available" and not v.get("Attachments"):
                        yield finding(region,"EBS",v["VolumeId"],f"Unattached {v['Size']} GiB volume")
        except Exception as exc:
            errors["volumes"] = reason(exc)
        try:
            for ip in ec2.describe_addresses()["Addresses"]:
                if not ip.get("AssociationId") and not ip.get("NetworkInterfaceId") and not ip.get("InstanceId"):
                    yield finding(region,"Elastic IP",ip["AllocationId"],"No associated network interface")
        except Exception as exc:
            errors["addresses"] = reason(exc)
        cw = session.client("cloudwatch",region_name=region,config=CONFIG)
        for item in inventory:
            if item["region"]!=region or item["service"] not in ("EC2","RDS"):
                continue
            vm = item["service"]=="EC2"
            if item["state"] != ("running" if vm else "available"):
                continue
            try:
                points = cw.get_metric_statistics(
                    Namespace="AWS/"+item["service"],
                    MetricName="CPUUtilization" if vm else "DatabaseConnections",
                    Dimensions=[{"Name":"InstanceId" if vm else "DBInstanceIdentifier","Value":item["id"]}],
                    StartTime=end-timedelta(days=7),EndTime=end,Period=3600,Statistics=["Maximum"]
                )["Datapoints"]
                if len({p["Timestamp"] for p in points}) != 168:
                    continue
                peak=max(p["Maximum"] for p in points)
                if (vm and peak<5) or (not vm and peak==0):
                    yield finding(region,item["service"],item["id"],
                        f"Peak CPU {peak:.2f}% over 7 days" if vm else "Zero database connections over 7 days")
            except Exception as exc:
                errors["metrics"] = reason(exc)
                break
