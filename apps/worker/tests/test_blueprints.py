import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
from uuid import uuid4

from operations import plugins, blueprints


class Blueprints(TestCase):
    def test_mumbai_private_application(self):
        image = "123456789012.dkr.ecr.ap-south-1.amazonaws.com/pilot@sha256:" + "a"*64
        params = dict(id=uuid4().hex, region="ap-south-1", port=8080, artifact=image,
                      replicas=1, backup_days=14, **blueprints.network(19))
        bindings = dict(zones=["ap-south-1a", "ap-south-1b"], runtime_role="runtime",
                        execution_role="execution", database_class="db.t4g.micro")
        for kind in ("container", "function"):
            for database in ("none", "postgres"):
                with self.subTest(kind=kind, database=database):
                    resources = blueprints.build("aws", kind, dict(params, database=database), bindings)
                    subnets = resources["aws_subnet"].values()
                    self.assertEqual({s["availability_zone"] for s in subnets}, set(bindings["zones"]))
                    self.assertFalse(any(s["map_public_ip_on_launch"] for s in subnets))
                    for endpoint in resources["aws_vpc_endpoint"].values():
                        self.assertTrue(endpoint["service_name"].startswith("com.amazonaws.ap-south-1."))
                    if kind == "container":
                        service = resources["aws_ecs_service"]["main"]
                        self.assertEqual(service["launch_type"], "FARGATE")
                        self.assertFalse(service["network_configuration"][0]["assign_public_ip"])
                        task = resources["aws_ecs_task_definition"]["main"]
                        container = json.loads(task["container_definitions"])[0]
                        self.assertEqual(container["image"], image)
                        self.assertEqual(container["portMappings"][0]["containerPort"], 8080)
                    else:
                        self.assertEqual(resources["aws_lambda_function"]["main"]["image_uri"], image)
                    self.assertEqual("aws_db_instance" in resources, database == "postgres")
                    if database == "postgres":
                        db = resources["aws_db_instance"]["main"]
                        self.assertTrue(db["storage_encrypted"])
                        self.assertFalse(db["publicly_accessible"])
                        self.assertEqual(db["backup_retention_period"], 14)

    def test_matrix(self):
        for provider in plugins.NAMES:
            for kind in ("function","container"):
                for database in ("postgres","none"):
                    with self.subTest(provider=provider,kind=kind,db=database):
                        self.render(provider,kind,database)

    def render(self,provider,kind,db):
        w=dict(network=19,database=db,port=8000,replicas=2,artifact="registry.invalid/app@sha256:"+"a"*64,backup_days=14)
        plan=dict(region="eastus",kind=kind,profile="standard",deployment_revision="rev",name="app",workload=w)
        item=dict(provider=provider,account="demo",resource_id=uuid4(),link_id=uuid4(),plan=plan,action="create")
        bindings=dict(zones=["a","b"],runtime_role="exec",execution_role="exec",service_account="sa",database_class="small",
                      registry="registry.invalid",identity="identity",tenant_id="tenant",resource_group="demo")
        bundle=dict(blueprint_sha256=blueprints.REVISION,bindings=bindings,images=[w["artifact"]],networks=[19],
                    max_replicas=4,ports=[8000],version="1.0.0",lock_sha256=hashlib.sha256(b"fixture").hexdigest())
        scope=dict(actions=["create"],stacks={"eastus":{kind:{"standard":bundle}}})
        with TemporaryDirectory() as folder,patch.object(plugins,"ROOT",Path(folder)),patch.object(
                plugins,"read_profile",return_value=({"accounts":{"demo":scope}},"rev")),patch.object(
                plugins,"credentials",return_value={}):
            link=Path(folder,str(item["link_id"]))
            link.mkdir()
            (link/"providers.lock.hcl").write_bytes(b"fixture")
            doc,allowed=plugins.configure(item,Path(folder),{})
            data=json.dumps(doc)
            self.assertIn(w["artifact"],data)
            self.assertIn("10.19.1.0/24",data)
            self.assertIn("10.19.2.0/24",data)
            self.assertNotIn("@input",data)
            self.assertEqual(plugins.DATABASES[plugins.NAMES[provider]] in doc["resource"],db=="postgres")
            self.assertGreater(len(allowed),4)
            bundle["blueprint_sha256"]="stale"
            with self.assertRaises(ValueError):
                plugins.configure(item,Path(folder),{})


if __name__=="__main__":
    main()
