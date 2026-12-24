"""SDK contract and database tests. No AWS requests or real credentials."""
from contextlib import ExitStack
from unittest.mock import patch, Mock
from botocore.stub import Stubber
from datetime import UTC, datetime, timedelta
import os
import boto3
import psycopg
from psycopg.rows import dict_row
from providers.aws import assume, UnsafeTrust, _review_metrics
from sync import process


def run(db, job):
    session = boto3.Session(aws_access_key_id="A"*20, aws_secret_access_key="x"*40,
                            region_name="us-east-1")
    client_names = ("sts","ec2","s3","rds","ce","cloudwatch","lambda","ecs","eks","dynamodb","elbv2")
    clients = {name:session.client(name) for name in client_names}
    source = Mock()
    source.client.side_effect = lambda name, **kwargs: clients[name]
    source.get_available_regions.return_value = ["us-east-1"]
    now = datetime.now(UTC)
    keys = dict(Credentials=dict(AccessKeyId="A"*20,SecretAccessKey="x"*40,
                SessionToken="temporary",Expiration=now+timedelta(hours=1)))
    with ExitStack() as stack:
        stubs = {k:stack.enter_context(Stubber(c)) for k,c in clients.items()}
        sts = stubs["sts"]
        sts.add_response("assume_role",keys)
        try:
            assume(job,source)
            raise AssertionError("Unsafe role accepted")
        except UnsafeTrust:
            pass
        for _ in range(2):
            sts.add_client_error("assume_role","AccessDenied")
        sts.add_response("assume_role",keys)
        sts.add_response("get_caller_identity",{"Account":job["account"]})
        vm=dict(InstanceId="i-001",InstanceType="t3.small",State={"Name":"running"},
                Tags=[{"Key":"Name","Value":"Frontend"}])
        stubs["ec2"].add_response("describe_instances",dict(NextToken="page2",Reservations=[]))
        stubs["ec2"].add_response("describe_instances",dict(Reservations=[{"Instances":[vm]}]),{"NextToken":"page2"})
        stubs["rds"].add_response("describe_db_instances",{"DBInstances":[dict(
            DBInstanceIdentifier="primary",Engine="postgres",DBInstanceStatus="available",DBInstanceClass="db.t3.small")]})
        stubs["ec2"].add_response("describe_volumes",{"Volumes":[{"VolumeId":"vol-test","Size":20,"State":"available","VolumeType":"gp3"}]})
        stubs["ec2"].add_response("describe_vpcs",{"Vpcs":[{"VpcId":"vpc-test","State":"available","CidrBlock":"10.0.0.0/16"}]})
        stubs["ec2"].add_response("describe_addresses",{"Addresses":[{"AllocationId":"eipalloc-test","PublicIp":"203.0.113.10"}]})
        stubs["lambda"].add_response("list_functions",{"Functions":[{"FunctionName":"billing-sync","Runtime":"python3.13","PackageType":"Zip"}]})
        stubs["ecs"].add_response("list_clusters",{"clusterArns":["arn:aws:ecs:us-east-1:123456789012:cluster/app"]})
        stubs["eks"].add_response("list_clusters",{"clusters":["prod-eks"]})
        stubs["dynamodb"].add_response("list_tables",{"TableNames":["sessions"]})
        stubs["elbv2"].add_response("describe_load_balancers",{"LoadBalancers":[{
            "LoadBalancerArn":"arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/web/123",
            "LoadBalancerName":"web","State":{"Code":"active"},"Type":"application"}]})
        stubs["s3"].add_response("list_buckets",{"Buckets":[{"Name":"test-bucket"}]})
        stubs["s3"].add_response("get_bucket_location",{"LocationConstraint":"eu-west-1"})
        # Review responses
        stubs["ec2"].add_response("describe_volumes",{"Volumes":[{"VolumeId":"vol-test","Size":20,"State":"available"}]})
        stubs["ec2"].add_response("describe_addresses",{"Addresses":[{"AllocationId":"eipalloc-test"}]})
        stubs["cloudwatch"].add_response("get_metric_data",{
            "MetricDataResults":[
                {"Id":"m0","Timestamps":[now-timedelta(hours=i) for i in range(100)],"Values":[0.0]*100},
                {"Id":"m1","Timestamps":[now-timedelta(hours=i) for i in range(4)],"Values":[0.0]*4},
            ],
            "NextToken":"page2",
        })
        stubs["cloudwatch"].add_response("get_metric_data",{
            "MetricDataResults":[
                {"Id":"m0","Timestamps":[now-timedelta(hours=i) for i in range(100,168)],"Values":[1.5]*68},
            ],
        })
        stubs["ce"].add_response("get_cost_and_usage",{"ResultsByTime":[],"NextPageToken":"next"})
        stubs["ce"].add_response("get_cost_and_usage",{"ResultsByTime":[{
            "TimePeriod":{"Start":str(now.date()-timedelta(days=1)),"End":str(now.date())},"Estimated":True,
            "Groups":[{"Keys":["Amazon EC2","InfraMeshProject$"],"Metrics":{"UnblendedCost":{"Amount":"42.25","Unit":"USD"}}}]}]})
        with patch("sync.boto3.Session",return_value=source):
            process(db,job,source)
        for s in stubs.values():
            s.assert_no_pending_responses()
        def snapshot():
            return db.execute("SELECT * FROM cloud_connections WHERE id=%s",(job["id"],)).fetchone()
        result = snapshot()
        assert result["status"]=="ready", result["errors"]
        assert [x["service"] for x in result["findings"]]==["EBS","Elastic IP","EC2"]
        assert all(x["provider"]=="AWS" and x["monthly_savings"]>0 for x in result["findings"])
        services = {x["service"] for x in result["inventory"]}
        assert services == {"EC2","RDS","EBS","VPC","Elastic IP","Lambda","ECS","EKS","DynamoDB","ELB","S3"}, services
        assert len(result["inventory"])==11 and result["costs"][0]["amount"]=="42.25"

        # Soft failure on optional service keeps core inventory intact as partial status.
        with db.transaction(force_rollback=True):
            db.execute("UPDATE cloud_connections SET lease=%s WHERE id=%s",(job["lease"],job["id"]))
            with patch("sync.assume",return_value=source),patch("sync.discover",side_effect=TimeoutError),patch("sync.costs",return_value=[]):
                process(db,job,source)
            assert snapshot()["inventory"]==result["inventory"] and snapshot()["status"]=="partial"

        # Batch error isolation continues processing later CloudWatch batches on transient failure.
        cw = session.client("cloudwatch")
        targets = [{"service":"EC2","id":f"i-{i:03d}","region":"us-east-1"} for i in range(101)]
        errors = {}
        with Stubber(cw) as cw_stub:
            cw_stub.add_client_error("get_metric_data","Throttling")
            cw_stub.add_response("get_metric_data",{
                "MetricDataResults":[
                    {"Id":"m0","Timestamps":[now-timedelta(hours=i) for i in range(168)],"Values":[0.5]*168},
                ]
            })
            findings = list(_review_metrics(cw, "us-east-1", targets, now, errors))
            cw_stub.assert_no_pending_responses()
        assert "metrics" in errors and [f["id"] for f in findings] == ["i-100"]


if __name__=="__main__":
    with psycopg.connect(os.environ["DATABASE_URL"],row_factory=dict_row) as db:
        with db.transaction(force_rollback=True):
            org=db.execute("INSERT INTO organizations(name) VALUES('SDK contract test') RETURNING id").fetchone()["id"]
            job=db.execute("""INSERT INTO cloud_connections(org_id,account,role_arn,name,regions,lease)
                VALUES(%s,'123456789012','arn:aws:iam::123456789012:role/Test','Test',ARRAY['us-east-1'],gen_random_uuid()) RETURNING *""",(org,)).fetchone()
            run(db,job)
    print("AWS SDK discovery, batched review, trust checks and PostgreSQL snapshots passed")
