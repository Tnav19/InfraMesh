"""SDK contract and database tests. No AWS requests or real credentials."""
from contextlib import ExitStack
from unittest.mock import patch, Mock
from botocore.stub import Stubber
from datetime import UTC, datetime, timedelta
import os
import uuid
import boto3
import psycopg
from psycopg.rows import dict_row
from providers.aws import assume, UnsafeTrust
from sync import process


def run(db, job):
    session = boto3.Session(aws_access_key_id="A"*20, aws_secret_access_key="x"*40,
                            region_name="us-east-1")
    clients = {name:session.client(name) for name in ("sts","ec2","s3","rds","ce","cloudwatch")}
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
        stubs["s3"].add_response("list_buckets",{"Buckets":[{"Name":"test-bucket"}]})
        stubs["s3"].add_response("get_bucket_location",{"LocationConstraint":"eu-west-1"})
        stubs["ec2"].add_response("describe_volumes",{"Volumes":[{"VolumeId":"vol-test","Size":20,"State":"available"}]})
        stubs["ec2"].add_response("describe_addresses",{"Addresses":[{"AllocationId":"eipalloc-test"}]})
        for n in [168,4]:
            stubs["cloudwatch"].add_response("get_metric_statistics",{"Datapoints":[
                {"Timestamp":now-timedelta(hours=i),"Maximum":0.0} for i in range(n)]})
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
        assert len(result["inventory"])==3 and result["costs"][0]["amount"]=="42.25"
        with db.transaction(force_rollback=True):
            db.execute("UPDATE cloud_connections SET lease=%s WHERE id=%s",(job["lease"],job["id"]))
            with patch("sync.assume",return_value=source),patch("sync.discover",side_effect=TimeoutError),patch("sync.costs",return_value=[]):
                process(db,job,source)
            assert snapshot()["inventory"]==result["inventory"] and snapshot()["status"]=="partial"


if __name__=="__main__":
    with psycopg.connect(os.environ["DATABASE_URL"],row_factory=dict_row) as db:
        with db.transaction(force_rollback=True):
            org=db.execute("INSERT INTO organizations(name) VALUES('SDK contract test') RETURNING id").fetchone()["id"]
            job=db.execute("""INSERT INTO cloud_connections(org_id,account,role_arn,name,regions,lease)
                VALUES(%s,'123456789012','arn:aws:iam::123456789012:role/Test','Test',ARRAY['us-east-1'],gen_random_uuid()) RETURNING *""",(org,)).fetchone()
            run(db,job)
    print("AWS SDK pagination, trust checks and PostgreSQL snapshots passed")
