import time
from unittest import TestCase,main
from unittest.mock import Mock
from uuid import uuid4

from operations.recovery import recover


class Recovery(TestCase):
    def setUp(self):
        self.source=uuid4()
        archive=uuid4()
        self.plan=dict(kind="vm",archive=str(archive),source_id=str(self.source),reference="im-"+archive.hex)
        self.job=dict(native_id="target",resource_id=uuid4(),account="demo",id=uuid4(),plan=self.plan,action="restore")
        self.scope={"services":{str(self.source):dict(region="eastus",native_id="old",actions=["backup"],snapshot_group="rg")}}
        self.bound=dict(region="eastus",recovery_source=str(self.source),restore_mode="clone",snapshot_group="rg")
        self.client=Mock(base="https://management.azure.com/subscriptions/demo")
        self.rest=Mock()

    def invoke(self,provider):
        self.job["provider"]=provider
        return recover(self.job,self.bound,self.scope,self.client,self.rest)

    def test_azure(self):
        self.rest.side_effect=[dict(id="source",location="eastus",properties=dict(provisioningState="Succeeded"),
            tags=dict(InfraMeshId=self.source.hex)),None,{},dict(properties=dict(provisioningState="Succeeded",
            creationData=dict(sourceResourceId="source")))]
        self.assertEqual(self.invoke("Azure"),"im-"+self.job["id"].hex)
        self.assertEqual(self.rest.call_args_list[2].kwargs["headers"],{"If-None-Match":"*"})

    def test_gcp(self):
        self.bound["zone"]="eastus-a"
        self.rest.side_effect=[dict(id="1",status="READY",labels=dict(inframesh_id=self.source.hex)),{},
                               dict(status="READY",sourceSnapshotId="1")]
        self.invoke("GCP")
        self.assertIn("requestId=",self.rest.call_args_list[1].args[2])

    def test_aws(self):
        self.bound["zone"]="eastusa"
        image=dict(Name=self.plan["reference"],State="available",Tags=[dict(Key="InfraMeshId",Value=str(self.source))],
                   RootDeviceName="root",BlockDeviceMappings=[dict(DeviceName="root",Ebs=dict(SnapshotId="snap"))])
        self.plan["reference"]="ami-12345678"
        sdk=self.client.client.return_value
        sdk.describe_images.return_value=dict(Images=[image])
        sdk.create_volume.return_value=dict(VolumeId="vol-demo")
        sdk.describe_volumes.return_value=dict(Volumes=[dict(State="available",Encrypted=True,SnapshotId="snap")])
        self.assertEqual(self.invoke("AWS"),"vol-demo")
        self.assertTrue(sdk.create_volume.call_args.kwargs["Encrypted"])

    def test_rds(self):
        self.bound.update(subnet_group="private",database_sg="sg")
        self.plan["kind"]="database"
        sdk=self.client.client.return_value
        sdk.describe_db_snapshots.return_value=dict(DBSnapshots=[dict(DBInstanceIdentifier="old",Encrypted=True,Status="available")])
        sdk.describe_db_instances.return_value=dict(DBInstances=[dict(DBInstanceStatus="available",StorageEncrypted=True,PubliclyAccessible=False)])
        self.invoke("AWS")
        self.assertFalse(sdk.restore_db_instance_from_db_snapshot.call_args.kwargs["PubliclyAccessible"])

    def route(self,action):
        self.job["action"]=action
        self.bound["route"]=dict(action=action,archive=self.plan["archive"],verified_at=time.time(),ready=True,
            zone="internal.example",label="api",ttl=60,zone_id="private",primary="10.0.0.1",standby="10.0.0.2")

    def test_route53(self):
        self.route("failover")
        sdk=self.client.client.return_value
        sdk.get_hosted_zone.return_value=dict(HostedZone=dict(Name="internal.example.",Config=dict(PrivateZone=True)))
        sdk.change_resource_record_sets.return_value=dict(ChangeInfo=dict(Id="receipt"))
        sdk.get_change.return_value=dict(ChangeInfo=dict(Status="INSYNC"))
        self.invoke("AWS")
        changes=sdk.change_resource_record_sets.call_args.kwargs["ChangeBatch"]["Changes"]
        self.assertEqual([x["Action"] for x in changes],["DELETE","CREATE"])

    def test_azure_route(self):
        self.route("failback")
        self.rest.side_effect=[dict(properties=dict(ttl=60,aRecords=[dict(ipv4Address="10.0.0.2")]),etag="pin"),{},
                               dict(properties=dict(aRecords=[dict(ipv4Address="10.0.0.1")]))]
        self.invoke("Azure")
        self.assertEqual(self.rest.call_args_list[1].kwargs["headers"],{"If-Match":"pin"})

    def test_google_route(self):
        self.route("failover")
        self.rest.side_effect=[dict(visibility="private",dnsName="internal.example."),dict(id="2"),dict(status="done")]
        self.invoke("GCP")
        self.assertEqual(self.rest.call_args_list[1].args[3]["additions"][0]["rrdatas"],["10.0.0.2"])

    def test_denials(self):
        self.route("failover")
        for invalid in (dict(verified_at=0),dict(standby="8.8.8.8"),dict(ready=False),dict(archive="other")):
            self.route("failover")
            self.bound["route"].update(invalid)
            with self.assertRaises(ValueError):
                self.invoke("Azure")
        self.bound["recovery_source"]="wrong"
        with self.assertRaises(ValueError):
            self.invoke("AWS")
        self.rest.assert_not_called()
        self.client.client.assert_not_called()


if __name__=="__main__":
    main()
