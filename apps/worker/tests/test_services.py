"""Exercise failure boundaries without an identity or a live endpoint."""
from unittest import TestCase, main
from unittest.mock import Mock, patch
from uuid import uuid4
from operations.services import execute, sandbox


class ServiceTests(TestCase):
    def setUp(self):
        self.item = dict(action="restore", mock=False, status="queued", org_id=uuid4(),
                         resource_id=uuid4(), id=uuid4(), lease=uuid4(),
                         plan={"archive":str(uuid4()),"reference":"0"*64})

    def test_corrupt_restore(self):
        db = Mock()
        db.execute.return_value.fetchone.return_value={"payload":b"changed"}
        with self.assertRaises(ValueError):
            sandbox(db,self.item)
        # Verification precedes every write.
        self.assertEqual(db.execute.call_count,1)
        self.assertTrue(db.execute.call_args.args[0].startswith("SELECT"))

    @patch.dict("os.environ",{"APP_ENV":"testing","ALLOW_LIVE_CLOUDS":"true",
               "ALLOW_LIVE_WRITES":"true","ALLOW_SERVICE_OPERATIONS":"true"})
    @patch("operations.services.delegated")
    def test_no_external_execution(self,provider):
        finish=Mock()
        execute(Mock(),self.item,Mock(),finish)
        self.assertEqual(finish.call_args.args[2],"failed")
        self.item["status"]="running"
        execute(Mock(),self.item,Mock(),finish)
        self.assertEqual(finish.call_args.args[2],"reconcile")
        provider.assert_not_called()

    @patch.dict("os.environ",{"APP_ENV":"production"})
    def test_no_production_simulation(self):
        self.item["mock"]=True
        finish=Mock()
        execute(Mock(),self.item,Mock(),finish)
        self.assertEqual(finish.call_args.args[2],"failed")


if __name__=="__main__":
    main()
