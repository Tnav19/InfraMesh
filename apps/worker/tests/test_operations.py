"""Native request contracts only. No network or credential lookup."""
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from operations.live import AWS, Rest
from operations.stack import materialize, render
from operations.monitoring import read_cpu
from datetime import datetime, UTC
import json


class OperationContracts(unittest.TestCase):
    def test_cpu_readers(self):
        end=datetime.now(UTC)
        reader=Mock()
        reader.client.return_value.get_metric_data.return_value={"MetricDataResults":[{"Timestamps":[end],"Values":[42]}]}
        self.assertEqual(read_cpu(dict(provider="AWS",native_id="i-12345678",region="us-east-1"),reader,end),(end,42))
        reader.base="https://management.azure.com/subscriptions/demo"
        reader.call.return_value={"value":[{"timeseries":[{"data":[{"timeStamp":end.isoformat(),"average":42}]}]}]}
        azure=reader.base+"/resourceGroups/dev/providers/Microsoft.Compute/virtualMachines/test"
        self.assertEqual(read_cpu(dict(provider="Azure",native_id=azure),reader,end),(end,42))
        gcp="https://compute.googleapis.com/compute/v1/projects/demo/zones/us-central1-a/instances/test"
        reader.call.side_effect=[{"id":"123"},{"timeSeries":[{"points":[{"interval":{"endTime":end.isoformat()},"value":{"doubleValue":0.42}}]}]}]
        self.assertEqual(read_cpu(dict(provider="GCP",native_id=gcp,account="demo"),reader,end),(end,42))
        with self.assertRaises(ValueError):
            read_cpu(dict(provider="GCP",native_id=gcp,account="other"),reader,end)

    @patch.dict("os.environ", {"STACK_ENGINE":"tofu"})
    @patch("operations.stack.subprocess.run")
    def test_stack(self, run):
        plan={"stack":True,"name":"sample","kind":"network"}
        spec=render(plan)["resource"]["terraform_data"]["inframesh"]["input"]
        changes={"resource_changes":[{"address":"terraform_data.inframesh",
                  "change":{"actions":["create"],"after":{"input":spec}}}]}
        state={"values":{"root_module":{"resources":[{"values":{"output":spec}}]}}}
        run.side_effect=[Mock(stdout=json.dumps(s)) for s in [{},{},{},changes,{},state]]
        materialize(plan)
        self.assertEqual(run.call_count,6)
        with self.assertRaises(ValueError):
            materialize({"name":"${unsafe}"})
        self.assertEqual(run.call_count,6)

    def setUp(self):
        self.reader = SimpleNamespace(base="https://example.invalid/subscriptions/mock")
        self.profile = {"properties": {}, "resource_group": "sandbox", "sql_server": "demo"}

    def job(self, provider, kind):
        return dict(provider=provider, account="123456789012", resource_id=uuid4(),
                    action="create", id=uuid4(), plan=dict(kind=kind, region="demo",
                    name="demo", profile="small"))

    def test_rest_ownership(self):
        for provider in ("Azure", "GCP"):
            for kind in ("vm", "database", "storage", "network"):
                with self.subTest(provider=provider, kind=kind):
                    job = self.job(provider, kind)
                    adapter = Rest(job, self.reader, self.profile)
                    adapter.verify_owner(adapter.body)
                    job.update(action="delete", native_id=adapter.url)
                    adapter.call = Mock(return_value={"name": adapter.name})
                    with self.assertRaises(ValueError):
                        adapter.execute(False)
                    adapter.call.assert_called_once_with("GET", adapter.url + adapter.query, missing=True)

    @patch("operations.live.boto3.Session")
    @patch("operations.live.assume")
    def test_aws_ownership(self, assume, session):
        config = {"role_arn":"arn:aws:iam::123456789012:role/Test",
                  "session_policy":{"Statement":[{"Action":["cloudformation:GetResource"]}]}}
        for kind in ("vm", "database", "storage", "network"):
            job = self.job("AWS", kind)
            adapter = AWS(job, config, self.profile)
            self.assertIn({"Key":"InfraMeshId","Value":str(job["resource_id"])}, adapter.body["Tags"])
            job.update(action="delete", native_id="wrong")
            adapter.cc.get_resource.return_value={"ResourceDescription":{"Properties":"{}"}}
            with self.assertRaises(ValueError):
                adapter.execute(False)
            adapter.cc.delete_resource.assert_not_called()


if __name__ == "__main__":
    unittest.main()
