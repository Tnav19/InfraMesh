from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase,main
from uuid import uuid4
from unittest.mock import patch
import json

from operations.releases import run_cli,verify_changes,crypt
from operations.plugins import render


class ReleaseChecks(TestCase):
    def test_real_offline_lifecycle(self):
        item={"action":"create","mock":True,"plan":{"kind":"container","name":"demo",
          "workload":{"artifact":"registry.invalid/demo@sha256:"+"f"*64,"network":32,
            "database":"postgres","backup_days":7,"port":8080,"replicas":1}}}
        state=None
        for action,scale in [("create",1),("release",2),("release",1),("delete",1)]:
            item["action"]=action
            item["plan"]["workload"]["replicas"]=scale
            with TemporaryDirectory() as root:
                state,summary=run_cli(item,Path(root),state,lambda:True)
                self.assertEqual(summary["count"],0 if action=="delete" else 10)
                if action=="release":
                    self.assertEqual(summary["changes"],[{"address":"terraform_data.scale","actions":["update"]}])
        self.assertEqual(json.loads(state)["resources"],[])

    def test_disallow_replace_and_escape(self):
        with self.assertRaises(ValueError):
            verify_changes([{"address":"a.b","change":{"actions":["delete","create"]}}],"release",{"a.b"})
        for value in [{"provisioner":[]},{"file":"${file('secret')}"},{"provider":"other"}]:
            with self.assertRaises(ValueError):
                render(value,{})
        self.assertEqual(render({"image":"@input.artifact"},{"artifact":"digest"}),{"image":"digest"})

    def test_checkpoint_binding(self):
        with TemporaryDirectory() as folder,patch("operations.releases.ROOT",Path(folder)):
            item={"link_id":uuid4(),"resource_id":uuid4(),"org_id":uuid4(),"mock":False}
            key=Path(folder,str(item["link_id"]),"state.key")
            key.parent.mkdir()
            key.write_bytes(bytes(range(32)))
            blob=crypt(item,b"sample")
            self.assertEqual(crypt(item,blob,True),b"sample")
            item["org_id"]=uuid4()
            from cryptography.exceptions import InvalidTag
            with self.assertRaises(InvalidTag):
                crypt(item,blob,True)


if __name__=="__main__":
    main()
