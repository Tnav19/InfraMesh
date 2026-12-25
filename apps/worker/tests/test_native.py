from types import SimpleNamespace
from unittest import TestCase,main
from unittest.mock import Mock,patch
from uuid import uuid4

from operations import native
from operations.live import AWS,Rest


class NativeOperations(TestCase):
    def setUp(self):
        self.job=dict(account="demo",native_id="i-00000000000000001",resource_id=uuid4(),id=uuid4(),
                      action="backup",plan={"kind":"vm","profile":"small","region":"eastus","name":"web"})
        self.bound={"native_id":self.job["native_id"],"region":"eastus","actions":["backup"]}
        self.azure=SimpleNamespace(base="https://management.azure.com/subscriptions/demo")
        self.gcp=SimpleNamespace()
        self.group=self.azure.base+"/resourceGroups/group/providers/Microsoft.Compute/virtualMachines/name"
        self.tag={"Key":"InfraMeshId","Value":str(self.job["resource_id"])}

    def test_aws_image_and_owner(self):
        session=Mock()
        ec2=session.client.return_value
        ec2.describe_instances.return_value={"Reservations":[{"Instances":[{"Tags":[self.tag]}]}]}
        ec2.create_image.return_value={"ImageId":"ami-demo"}
        ec2.describe_images.return_value={"Images":[{"State":"available"}]}
        self.assertEqual(native.aws(self.job,self.bound,session),"ami-demo")
        self.tag["Value"]="foreign"
        with self.assertRaises(ValueError):
            native.aws(self.job,self.bound,session)
        ec2.create_image.assert_called_once()

    @patch("operations.native.rest")
    def test_azure_disk_copy(self,call):
        self.job["native_id"]=self.group
        disk="/subscriptions/demo/resourceGroups/group/providers/Microsoft.Compute/disks/os"
        call.side_effect=[{"tags":{"InfraMeshId":self.job["resource_id"].hex},
            "properties":{"storageProfile":{"osDisk":{"managedDisk":{"id":disk}}}}},None,{},
            {"properties":{"provisioningState":"Succeeded"}}]
        native.azure(self.job,{"snapshot_group":"recovery","region":"eastus"},self.azure)
        self.assertEqual(call.call_args_list[2].args[3]["properties"]["creationData"]["sourceResourceId"],disk)

    @patch("operations.native.rest")
    def test_google_boot_snapshot(self,call):
        prefix="https://compute.googleapis.com/compute/v1/projects/demo/zones/us-central1-a"
        self.job["native_id"]=prefix+"/instances/demo"
        call.side_effect=[{"labels":{"inframesh_id":self.job["resource_id"].hex},
          "disks":[{"boot":True,"source":prefix+"/disks/boot"}]}, {},{"status":"READY"}]
        native.google(self.job,self.bound,self.gcp)
        self.assertEqual(call.call_args_list[1].args[3]["sourceDisk"],prefix+"/disks/boot")

    @patch("operations.native.rest")
    def test_azure_reader(self,call):
        person=str(uuid4())
        principal=str(uuid4())
        self.job.update(action="grant-reader",native_id=self.group)
        self.job["plan"]["principal"]=person
        role="/subscriptions/demo/providers/Microsoft.Authorization/roleDefinitions/acdd72a7-3385-48ef-bd42-f606fba81ae7"
        call.side_effect=[{"tags":{"InfraMeshId":self.job["resource_id"].hex}},None,{},
                          {"properties":{"principalId":principal,"roleDefinitionId":role}}]
        native.azure(self.job,{"readers":{person:principal}},self.azure)
        self.assertEqual(call.call_args_list[2].args[3]["properties"]["roleDefinitionId"],role)

    @patch("operations.live.boto3.Session")
    @patch("operations.live.assume")
    def test_resize_stopped_only(self,assume,session):
        self.job.update(action="resize",account="123456789012")
        config={"role_arn":"arn:aws:iam::123456789012:role/Test","session_policy":{"Statement":[{"Action":["ec2:ModifyInstanceAttribute"]}]}}
        client=AWS(self.job,config,{"properties":{}})
        import json
        client.cc.get_resource.return_value={"ResourceDescription":{"Properties":json.dumps({"Tags":[self.tag]})}}
        vm={"Tags":[self.tag],"InstanceType":"small","State":{"Name":"running"}}
        client.ec2.describe_instances.return_value={"Reservations":[{"Instances":[vm]}]}
        with self.assertRaises(ValueError):
            client.execute(False)
        client.ec2.modify_instance_attribute.assert_not_called()
        vm["State"]["Name"]="stopped"
        client.execute(False)
        client.ec2.modify_instance_attribute.assert_called_once()

    def test_google_preserves_owner_label(self):
        self.job.update(provider="GCP",action="configure")
        self.job["plan"].update(tags={"im-team":"ops"})
        self.job["native_id"]="https://compute.googleapis.com/compute/v1/projects/demo/zones/eastus-a/instances/im"+self.job["resource_id"].hex[:20]
        client=Rest(self.job,self.gcp,{"properties":{}})
        labels={"inframesh_id":self.job["resource_id"].hex,"existing":"keep"}
        client.call=Mock(side_effect=[{"labels":labels,"labelFingerprint":"version"}, {},
                                      {"labels":{**labels,"im-team":"ops"}}])
        client.execute(False)
        self.assertEqual(client.call.call_args_list[1].args[2]["labels"],{**labels,"im-team":"ops"})


if __name__=="__main__":
    main()
