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
METRICS_BATCH_SIZE = 100
POLICY = json.dumps({"Version":"2012-10-17","Statement":[{
    "Effect":"Allow","Resource":"*","Action":[
        "ec2:DescribeInstances","ec2:DescribeVolumes","ec2:DescribeAddresses","ec2:DescribeVpcs",
        "s3:ListAllMyBuckets","s3:GetBucketLocation",
        "rds:DescribeDBInstances","dynamodb:ListTables",
        "lambda:ListFunctions","ecs:ListClusters","eks:ListClusters",
        "elasticloadbalancing:DescribeLoadBalancers",
        "ce:GetCostAndUsage","cloudwatch:GetMetricData"
    ]
}]}, separators=(",",":"))


def reason(exc):
    if isinstance(exc, CloudError):
        return str(exc)
    if isinstance(exc, ClientError):
        return exc.operation_name + ": " + exc.response["Error"]["Code"]
    return type(exc).__name__


def assume(job, source, session_policy=POLICY):
    sts = source.client("sts", region_name=os.getenv("AWS_REGION","us-east-1"), config=CONFIG)
    params = dict(RoleArn=job["role_arn"], RoleSessionName="InfraMesh-"+str(job["id"]),
                  DurationSeconds=3600, Policy=session_policy)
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


def _is_access_denied(exc):
    return isinstance(exc, ClientError) and exc.response["Error"]["Code"] in (
        "AccessDenied", "AccessDeniedException", "UnauthorizedOperation"
    )


def _optional_call(fn, key, errors):
    try:
        return list(fn())
    except Exception as exc:
        if errors is not None:
            errors[key] = reason(exc)
        return []


def discover(session, regions, errors=None):
    for region in regions:
        ec2 = session.client("ec2", region_name=region, config=CONFIG)
        for page in ec2.get_paginator("describe_instances").paginate():
            for group in page["Reservations"]:
                for vm in group["Instances"]:
                    if vm["State"]["Name"] == "terminated":
                        continue
                    name = next((t["Value"] for t in vm.get("Tags",[]) if t["Key"]=="Name"), "")
                    yield dict(service="EC2", category="Compute", region=region, id=vm["InstanceId"], name=name,
                               state=vm["State"]["Name"], kind=vm["InstanceType"])
        rds = session.client("rds",region_name=region,config=CONFIG)
        for page in rds.get_paginator("describe_db_instances").paginate():
            for db in page["DBInstances"]:
                yield dict(service="RDS", category="Database", region=region, id=db["DBInstanceIdentifier"],
                           name=db["Engine"], state=db["DBInstanceStatus"], kind=db["DBInstanceClass"])

        # Additional read-only services fail softly per service so older customer IAM roles keep syncing.
        def volumes():
            for page in ec2.get_paginator("describe_volumes").paginate():
                for v in page["Volumes"]:
                    name = next((t["Value"] for t in v.get("Tags",[]) if t["Key"]=="Name"), "")
                    yield dict(service="EBS", category="Storage", region=region, id=v["VolumeId"],
                               name=name, state=v["State"], kind=f"{v.get('VolumeType','volume')} ({v['Size']} GiB)")
        yield from _optional_call(volumes, "ebs", errors)

        def vpcs():
            for page in ec2.get_paginator("describe_vpcs").paginate():
                for vpc in page["Vpcs"]:
                    name = next((t["Value"] for t in vpc.get("Tags",[]) if t["Key"]=="Name"), "")
                    yield dict(service="VPC", category="Network", region=region, id=vpc["VpcId"],
                               name=name, state=vpc["State"], kind=vpc.get("CidrBlock","VPC"))
        yield from _optional_call(vpcs, "vpc", errors)

        def addresses():
            for ip in ec2.describe_addresses()["Addresses"]:
                name = next((t["Value"] for t in ip.get("Tags",[]) if t["Key"]=="Name"), ip.get("PublicIp",""))
                state = "associated" if (ip.get("AssociationId") or ip.get("NetworkInterfaceId") or ip.get("InstanceId")) else "unassociated"
                yield dict(service="Elastic IP", category="Network", region=region,
                           id=ip.get("AllocationId") or ip.get("PublicIp",""), name=name, state=state, kind="Elastic IP")
        yield from _optional_call(addresses, "eip", errors)

        def lambdas():
            client = session.client("lambda", region_name=region, config=CONFIG)
            for page in client.get_paginator("list_functions").paginate():
                for fn in page["Functions"]:
                    yield dict(service="Lambda", category="Compute", region=region, id=fn["FunctionName"],
                               name=fn.get("Runtime",""), state="Active", kind=fn.get("PackageType","Zip"))
        yield from _optional_call(lambdas, "lambda", errors)

        def ecs_clusters():
            client = session.client("ecs", region_name=region, config=CONFIG)
            for page in client.get_paginator("list_clusters").paginate():
                for arn in page["clusterArns"]:
                    name = arn.rsplit("/", 1)[-1]
                    yield dict(service="ECS", category="Compute", region=region, id=arn,
                               name=name, state="Listed", kind="Cluster")
        yield from _optional_call(ecs_clusters, "ecs", errors)

        def eks_clusters():
            client = session.client("eks", region_name=region, config=CONFIG)
            for page in client.get_paginator("list_clusters").paginate():
                for name in page["clusters"]:
                    yield dict(service="EKS", category="Compute", region=region, id=name,
                               name=name, state="Listed", kind="Cluster")
        yield from _optional_call(eks_clusters, "eks", errors)

        def dynamodb_tables():
            client = session.client("dynamodb", region_name=region, config=CONFIG)
            for page in client.get_paginator("list_tables").paginate():
                for table in page["TableNames"]:
                    yield dict(service="DynamoDB", category="Database", region=region, id=table,
                               name=table, state="Listed", kind="Table")
        yield from _optional_call(dynamodb_tables, "dynamodb", errors)

        def load_balancers():
            client = session.client("elbv2", region_name=region, config=CONFIG)
            for page in client.get_paginator("describe_load_balancers").paginate():
                for lb in page["LoadBalancers"]:
                    yield dict(service="ELB", category="Network", region=region, id=lb["LoadBalancerArn"],
                               name=lb.get("LoadBalancerName",""), state=lb.get("State",{}).get("Code","Listed"),
                               kind=lb.get("Type","load_balancer"))
        yield from _optional_call(load_balancers, "elb", errors)

    s3 = session.client("s3",region_name="us-east-1",config=CONFIG)
    for page in s3.get_paginator("list_buckets").paginate(PaginationConfig={"PageSize":1000}):
        for bucket in page["Buckets"]:
            name = bucket["Name"]
            region = bucket.get("BucketRegion")
            if not region:
                region = s3.get_bucket_location(Bucket=name)["LocationConstraint"] or "us-east-1"
            yield dict(service="S3", category="Storage", region="eu-west-1" if region=="EU" else region,
                       id=name, name="", state="Listed", kind="Bucket")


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


# Conservative on-demand monthly USD estimates (730 hrs/month) used only for rough savings guidance.
_EBS_USD_PER_GB_MONTH = 0.08
_EIP_USD_PER_MONTH = 3.65
_EC2_MONTHLY_EST = {
    "nano": 3.80, "micro": 7.60, "small": 15.20, "medium": 30.40, "large": 60.80,
    "xlarge": 121.60, "2xlarge": 243.20, "4xlarge": 486.40, "8xlarge": 972.80,
}
_RDS_MONTHLY_EST = {
    "micro": 12.40, "small": 24.80, "medium": 49.60, "large": 99.20,
    "xlarge": 198.40, "2xlarge": 396.80, "4xlarge": 793.60,
}


def _estimate_compute_monthly(instance_type, table, fallback):
    size = instance_type.rsplit(".", 1)[-1] if instance_type and "." in instance_type else ""
    return round(table.get(size, fallback), 2)


def _review_metrics(cw, region, targets, end, errors):
    def finding(service, identifier, detail, monthly_savings):
        return dict(
            provider="AWS",
            region=region,
            service=service,
            id=identifier,
            detail=detail,
            monthly_savings=round(monthly_savings, 2),
        )

    for offset in range(0, len(targets), METRICS_BATCH_SIZE):
        batch = targets[offset:offset + METRICS_BATCH_SIZE]
        by_query = {}
        queries = []
        for idx, item in enumerate(batch):
            qid = f"m{idx}"
            vm = item["service"] == "EC2"
            by_query[qid] = item
            queries.append({
                "Id": qid,
                "MetricStat": {
                    "Metric": {
                        "Namespace": "AWS/" + item["service"],
                        "MetricName": "CPUUtilization" if vm else "DatabaseConnections",
                        "Dimensions": [{"Name": "InstanceId" if vm else "DBInstanceIdentifier", "Value": item["id"]}],
                    },
                    "Period": 3600,
                    "Stat": "Maximum",
                },
                "ReturnData": True,
            })

        collected = {qid: {} for qid in by_query}
        request = {
            "MetricDataQueries": queries,
            "StartTime": end - timedelta(days=7),
            "EndTime": end,
        }
        try:
            while True:
                page = cw.get_metric_data(**request)
                for result in page.get("MetricDataResults", []):
                    bucket = collected.get(result["Id"])
                    if bucket is None:
                        continue
                    for ts, val in zip(result.get("Timestamps", []), result.get("Values", [])):
                        bucket[ts] = val
                if not page.get("NextToken"):
                    break
                request["NextToken"] = page["NextToken"]
        except Exception as exc:
            errors["metrics"] = reason(exc)
            if _is_access_denied(exc):
                return
            continue

        for qid, item in by_query.items():
            points = collected[qid]
            if len(points) != 168:
                continue
            vm = item["service"] == "EC2"
            peak = max(points.values())
            if (vm and peak < 5) or (not vm and peak == 0):
                yield finding(
                    item["service"],
                    item["id"],
                    f"Peak CPU {peak:.2f}% over 7 days" if vm else "Zero database connections over 7 days",
                    _estimate_compute_monthly(
                        item.get("kind", ""),
                        _EC2_MONTHLY_EST if vm else _RDS_MONTHLY_EST,
                        30.0 if vm else 50.0,
                    ),
                )


def review(session, regions, inventory, errors):
    end = datetime.now(UTC).replace(minute=0, second=0, microsecond=0) - timedelta(hours=1)
    def finding(region, service, identifier, detail, monthly_savings):
        return dict(
            provider="AWS",
            region=region,
            service=service,
            id=identifier,
            detail=detail,
            monthly_savings=round(monthly_savings, 2),
        )
    for region in regions:
        ec2 = session.client("ec2",region_name=region,config=CONFIG)
        try:
            for page in ec2.get_paginator("describe_volumes").paginate(
                    Filters=[{"Name":"status","Values":["available"]}]):
                for v in page["Volumes"]:
                    if v["State"]=="available" and not v.get("Attachments"):
                        yield finding(
                            region,
                            "EBS",
                            v["VolumeId"],
                            f"Unattached {v['Size']} GiB volume",
                            v["Size"] * _EBS_USD_PER_GB_MONTH,
                        )
        except Exception as exc:
            errors["volumes"] = reason(exc)
        try:
            for ip in ec2.describe_addresses()["Addresses"]:
                if not ip.get("AssociationId") and not ip.get("NetworkInterfaceId") and not ip.get("InstanceId"):
                    yield finding(
                        region,
                        "Elastic IP",
                        ip["AllocationId"],
                        "No associated network interface",
                        _EIP_USD_PER_MONTH,
                    )
        except Exception as exc:
            errors["addresses"] = reason(exc)
        targets = [
            item for item in inventory
            if item["region"] == region
            and item["service"] in ("EC2", "RDS")
            and item["state"] == ("running" if item["service"] == "EC2" else "available")
        ]
        if targets:
            cw = session.client("cloudwatch", region_name=region, config=CONFIG)
            yield from _review_metrics(cw, region, targets, end, errors)
