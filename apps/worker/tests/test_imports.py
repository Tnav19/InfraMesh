import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch,Mock
from uuid import uuid4
import json

from operations import imports
from operations.live import AWS,Rest


class ImportTests(unittest.TestCase):
    def test_pin_and_public_projection(self):
        job=dict(org_id=uuid4(),link_id=uuid4(),provider="AWS",account="demo")
        variant=dict(monthly_cents=800,parameters={"disk_gib":30,"encrypted":True},properties={"hidden":"private"})
        scope={"profiles":{"us-east-1":{"vm":{"t3.micro":{"monthly_cents":800,"variants":{"private-vm":variant}}}}}}
        config=dict(org_id=str(job["org_id"]),provider="AWS",accounts={"demo":scope})
        self.assertNotIn("hidden",json.dumps(imports.choices(scope)))
        with TemporaryDirectory() as path,patch.object(imports,"ROOT",Path(path)):
            profile=Path(path,str(job["link_id"]),"management.json")
            profile.parent.mkdir()
            profile.write_text(json.dumps(config))
            _,revision=imports.read_profile(job)
            variant["properties"]["hidden"]="changed"
            profile.write_text(json.dumps(config))
            with self.assertRaises(ValueError):
                imports.read_profile(job,revision)
        variant["parameters"]["password"]="forbidden"
        with self.assertRaises(ValueError):
            imports.choices(scope)

    def test_cross_scope_and_replaced_vm(self):
        for provider,region,native in [
            ("Azure","eastus","/subscriptions/demo/resourceGroups/group/providers/Microsoft.Compute/virtualMachines/node"),
            ("GCP","us-central1-a","//compute.googleapis.com/projects/demo/zones/us-central1-a/instances/node")]:
            reader=SimpleNamespace(base="https://management.azure.com/subscriptions/demo")
            job=dict(provider=provider,account="demo",resource_id=uuid4(),native_id=native,action="stop",
                     plan=dict(kind="vm",adopted=native,region=region))
            scope={"imports":{native:{"region":region,"identity":"123","actions":["stop"]}}}
            client=Rest(job,reader,{"properties":{}})
            client.identity=imports.bound_id(job,scope)
            client.call=Mock(return_value={"id":"456","zone":region,"location":region,"properties":{"vmId":"456"}})
            with self.assertRaises(ValueError):
                client.execute(False)
            self.assertEqual(client.call.call_count,1)
            job["native_id"]=native.replace("demo","other")
            with self.assertRaises(ValueError):
                imports.address(job,reader)
            job["native_id"]=native
            job["action"]="delete"
            with self.assertRaises(ValueError):
                imports.bound_id(job,scope)

    @patch("operations.live.boto3.Session")
    @patch("operations.live.assume")
    def test_aws_stops_without_creation(self,assume,session):
        native="i-0123456789abcdef0"
        job=dict(resource_id=uuid4(),account="123456789012",native_id=native,action="stop",
            plan=dict(adopted=native,profile="t3.micro",name="demo",kind="vm",region="us-east-1",
                      inventory={"kind":"t3.micro"},before="running"))
        scope=dict(role_arn="arn:aws:iam::123456789012:role/Test",session_policy={"Statement":[{"Action":["ec2:StopInstances"]}]})
        client=AWS(job,scope,{"properties":{}})
        client.identity=native
        client.ec2.describe_instances.return_value={"Reservations":[{"Instances":[{"InstanceId":native,"InstanceType":"t3.micro","State":{"Name":"running"}}]}]}
        self.assertEqual(client.execute(False),native)
        client.ec2.stop_instances.assert_called_once_with(InstanceIds=[native])
        client.cc.create_resource.assert_not_called()


if __name__=="__main__":
    unittest.main()
