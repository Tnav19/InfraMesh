"""Contract tests use the actual response decoders with transport mocked out."""
import unittest
from pathlib import Path
from unittest.mock import Mock,patch
from providers import Azure, Google, CloudError, window, ARM
from sync import process, claim
from providers.sandbox import Sandbox
import os
import psycopg
from psycopg.rows import dict_row


class ProviderTests(unittest.TestCase):
    def test_onboarding_is_bound_to_org_and_actor(self):
        self.assertEqual(os.environ["APP_ENV"], "testing")
        with psycopg.connect(os.environ["DATABASE_URL"]) as db, db.transaction(force_rollback=True):
            org = db.execute("INSERT INTO organizations(name) VALUES('Pilot') RETURNING id").fetchone()[0]
            actors = []
            for name in ("first", "second"):
                actor = db.execute("INSERT INTO users(name,email,password_hash) VALUES('Admin',%s,'fixture') RETURNING id", (name+"@example.test",)).fetchone()[0]
                db.execute("INSERT INTO memberships(org_id,user_id,role) VALUES(%s,%s,'Admin')", (org,actor))
                actors.append(actor)
            db.execute("SET LOCAL ROLE inframesh_api")
            db.execute("SELECT set_config('inframesh.org',%s,true)", (str(org),))
            def switch(actor):
                db.execute("SELECT set_config('inframesh.actor',%s,true)", (str(actor),))
            switch(actors[0])
            db.execute("""INSERT INTO cloud_onboarding(hash,org_id,actor,provider,external_id)
                VALUES('test',%s,%s,'AWS',gen_random_uuid())""",(org,actors[0]))
            consume = "DELETE FROM cloud_onboarding WHERE hash='test' AND expires>now() RETURNING provider"
            switch(actors[1])
            self.assertIsNone(db.execute(consume).fetchone())
            switch(actors[0])
            self.assertEqual(db.execute(consume).fetchone()[0], "AWS")
            self.assertIsNone(db.execute(consume).fetchone())
            db.execute("RESET ROLE")
            db.execute("SET LOCAL ROLE inframesh_sync")
            db.execute("DELETE FROM cloud_onboarding WHERE expires<=now()")

    def test_claim_fairness(self):
        self.assertEqual(os.environ["APP_ENV"], "testing")
        with psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row) as db, db.transaction(force_rollback=True):
            for name in ("first", "second"):
                org = db.execute("INSERT INTO organizations(name,sandbox) VALUES(%s,true) RETURNING id", (name,)).fetchone()["id"]
                for i in range(3):
                    db.execute("""INSERT INTO cloud_connections(org_id,provider,name,account,mock,regions,status,due)
                        VALUES(%s,'GCP',%s,%s,true,'{}','queued',now())""", (org,name,f"{name}-test-{i}"))
            db.execute("SET LOCAL ROLE inframesh_sync")
            first, second = claim(db), claim(db)
            self.assertNotEqual(first["account"].split("-")[0], second["account"].split("-")[0])
            self.assertIsNone(claim(db))
            process(db, first, None)
            self.assertEqual(claim(db)["account"].split("-")[0],first["account"].split("-")[0])

    def test_azure(self):
        settings=dict(tenant_id="tenant",client_id="client")
        with patch("providers.azure.WorkloadIdentityCredential") as credential:
            a=Azure(dict(account="abc",**settings),settings,Path("/test.jwt"))
            a.token()
            credential.return_value.get_token.assert_called_with(ARM+"/.default")
        a.call=Mock(side_effect=[
            {"subscriptionId":"abc","state":"Enabled"},
            {"value":[],"nextLink":a.base+"/resources?next=1"},
            {"value":[{"id":"/subscriptions/abc/resources/vm","name":"api","type":"Microsoft.Compute/virtualMachines","location":"eastus"}]},
            {"properties":{"columns":[{"name":k} for k in ("UsageDate","CostUSD","ServiceName","InfraMeshProject")],
                           "rows":[[int(window()[0].strftime("%Y%m%d")),2.75,"VM","proj"]]}}])
        a.verify()
        self.assertEqual(list(a.discover())[0]["category"],"Compute")
        self.assertEqual(list(a.costs())[0]["tag"],"proj")
        az_findings = list(a.review([
            {"kind":"Microsoft.Compute/disks","name":"orphan","region":"eastus","service":"disks","state":"Unattached"},
            {"kind":"Microsoft.Compute/virtualMachines","name":"idle-vm","region":"eastus","service":"virtualMachines","state":"Deallocated"},
        ]))
        self.assertEqual([f["service"] for f in az_findings], ["Managed Disk", "Virtual Machine"])
        self.assertEqual(sum(f["monthly_savings"] for f in az_findings), 22.0)
        a.call=Mock(return_value={"value":[],"nextLink":"https://example.com/resources"})
        with self.assertRaises(CloudError):
            list(a.discover())
        self.assertEqual(a.call.call_count,1)

    def test_google(self):
        config=dict(audience="//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/testing/providers/oidc",
                    service_account="reader@sample.iam.gserviceaccount.com",billing_table="testing-project.billing.gcp_billing_export_v1_001")
        job=dict(account="testing-project",project_number="42",service_account=config["service_account"],workload_provider=config["audience"])
        g=Google(job,config,Path("/test.jwt"))
        ref={"jobId":"fixture","location":"EU"}
        g.call=Mock(side_effect=[
            {"projectId":"testing-project","state":"ACTIVE","name":"projects/42"},
            {"nextPageToken":"next"},
            {"results":[{"name":"//storage.googleapis.com/example","assetType":"storage.googleapis.com/Bucket"}]},
            {"jobComplete":False,"jobReference":ref},
            {"jobComplete":True,"jobReference":ref,"pageToken":"more"},
            {"jobComplete":True,"rows":[{"f":[{"v":v} for v in (str(window()[0]),"Storage",None,"12.35","0")]}]}])
        g.verify()
        self.assertEqual(list(g.discover())[0]["category"],"Storage")
        self.assertEqual(list(g.costs())[0]["amount"],"12.35")
        gcp_findings = list(g.review([
            {"kind":"compute.googleapis.com/Address","name":"unused-ip","region":"us-central1","service":"Address","state":"RESERVED"},
            {"kind":"sqladmin.googleapis.com/Instance","name":"stopped-db","region":"us-central1","service":"Instance","state":"SUSPENDED"},
        ]))
        self.assertEqual([f["service"] for f in gcp_findings], ["Static IP", "Cloud SQL"])
        self.assertEqual(sum(f["monthly_savings"] for f in gcp_findings), 27.3)
        self.assertEqual(g.call.call_args_list[3].args[1]["queryParameters"][0]["parameterValue"]["value"],job["account"])
        g.call=Mock(return_value={"projectId":"testing-project","state":"ACTIVE","name":"projects/43"})
        with self.assertRaises(CloudError):
            g.verify()
        config["billing_table"]="invalid"
        with self.assertRaises(CloudError):
            list(g.costs())

    def test_isolation_and_claim(self):
        self.assertEqual(os.environ["APP_ENV"],"testing")
        with psycopg.connect(os.environ["DATABASE_URL"],row_factory=dict_row) as db,db.transaction(force_rollback=True):
            org=db.execute("INSERT INTO organizations(name,sandbox) VALUES('Test',true) RETURNING id").fetchone()["id"]
            db.execute("""INSERT INTO cloud_connections(org_id,provider,name,account,mock,regions,status,due)
                        VALUES(%s,'GCP','Fixture','example-test',true,'{}','queued',now())""",(org,))
            with patch.dict(os.environ,APP_ENV="production"):
                self.assertIsNone(claim(db))
            job=claim(db)
            self.assertIsNone(claim(db))
            with patch("sync.connect",side_effect=AssertionError("attempted live access")):
                process(db,job,None)
            row=db.execute("SELECT * FROM cloud_connections WHERE id=%s",(job["id"],)).fetchone()
            self.assertEqual(row["status"],"ready")
            self.assertEqual(len(row["costs"]),240)
            self.assertEqual(len(row["inventory"]),13)
            self.assertEqual(row["costs"],list(Sandbox(job).costs()))
            self.assertEqual(row["sync_history"][0]["resources"], 13)
            # A late completion must never append duplicate history or alter scheduling.
            process(db, job, None)
            db.execute("SET LOCAL ROLE inframesh_sync")

            def read():
                return db.execute("""SELECT *, extract(epoch from due-now()) AS delay
                    FROM cloud_connections WHERE id=%s""", (job["id"],)).fetchone()

            def retry():
                db.execute("UPDATE cloud_connections SET due=now() WHERE id=%s", (job["id"],))
                process(db, claim(db), None)
                return read()

            self.assertEqual(len(read()["sync_history"]), 1)
            with patch.object(Sandbox, "costs", side_effect=TimeoutError("private")):
                partial = retry()
                self.assertEqual(partial["status"], "partial")
                self.assertEqual(partial["costs"], row["costs"])
                self.assertEqual(partial["delay"], 300)
                self.assertEqual(partial["sync_history"][0]["issues"], ["cost"])
                self.assertFalse(partial["sync_history"][0]["billing_updated"])
            with patch("sync.Sandbox", side_effect=TimeoutError("private")):
                for delay in [900, 3600] + [21600] * 9:
                    failed = retry()
                    self.assertEqual(failed["status"], "failed")
                    self.assertEqual(failed["inventory"], row["inventory"])
                    self.assertEqual(failed["delay"], delay)
                    self.assertNotIn("private", str(failed["sync_history"]))
            recovered = retry()
            self.assertEqual(recovered["sync_failures"], 0)
            self.assertEqual(recovered["delay"], 21600)
            self.assertEqual(len(recovered["sync_history"]), 12)
            self.assertEqual(recovered["sync_history"][0]["status"], "ready")


if __name__=="__main__":
    unittest.main()
