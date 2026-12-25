import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
from uuid import uuid4

from operations import plugins, blueprints


class Blueprints(TestCase):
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
