from google.auth import identity_pool
from google.auth.transport.requests import Request
import re
import time
from urllib.parse import urlencode
from .common import BQ, SCOPE, Reader, CloudError, resource, window, charge

class Google(Reader):
    def __init__(self, job, settings, token_path):
        super().__init__()
        self.account = job["account"]
        self.settings = settings
        self.number = job["project_number"]
        audience = settings["audience"]
        sa = settings["service_account"]
        if sa!=job["service_account"] or audience!=job["workload_provider"]:
            raise CloudError("Workload Identity does not match connection")
        if not re.fullmatch(r"//iam\.googleapis\.com/projects/[0-9]+/locations/global/workloadIdentityPools/[\w-]+/providers/[\w-]+",audience):
            raise CloudError("Invalid Workload Identity provider")
        if not re.fullmatch(r"[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com",sa):
            raise CloudError("Invalid impersonation identity")
        self.credential = identity_pool.Credentials(
            audience=audience, subject_token_type="urn:ietf:params:oauth:token-type:jwt",
            token_url="https://sts.googleapis.com/v1/token",
            credential_source={"file":str(token_path)},
            service_account_impersonation_url="https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"+sa+":generateAccessToken",
            scopes=[SCOPE])

    def token(self):
        if not self.credential.valid:
            self.credential.refresh(Request())
        return self.credential.token

    def verify(self):
        project = self.call("https://cloudresourcemanager.googleapis.com/v3/projects/"+self.account)
        if project["projectId"]!=self.account or project["state"]!="ACTIVE":
            raise CloudError("Project unavailable")
        self.scope = project["name"]
        if self.scope!="projects/"+self.number:
            raise CloudError("Invalid project scope")

    def discover(self):
        endpoint = "https://cloudasset.googleapis.com/v1/"+self.scope+":searchAllResources?"
        params = {"pageSize":500}
        while True:
            page = self.call(endpoint+urlencode(params))
            for row in page.get("results",[]):
                if row.get("project",self.scope)!=self.scope:
                    raise CloudError("Unexpected asset scope")
                yield resource(row["name"],row.get("displayName"),row["assetType"],
                               row.get("location"),row.get("state"))
            if not page.get("nextPageToken"):
                break
            params["pageToken"]=page["nextPageToken"]

    def review(self, inventory):
        for item in inventory:
            kind = item.get("kind", "").lower()
            state = item.get("state", "").upper()
            if kind == "compute.googleapis.com/instance" and state in ("STOPPED", "TERMINATED", "SUSPENDED"):
                yield dict(
                    provider="GCP",
                    region=item.get("region", "global"),
                    service="Compute Engine",
                    id=item.get("name") or item["id"],
                    detail=f"Instance is {state} (attached disks/IPs may still incur cost)",
                    monthly_savings=12.0,
                )
            elif kind == "sqladmin.googleapis.com/instance" and state in ("STOPPED", "SUSPENDED"):
                yield dict(
                    provider="GCP",
                    region=item.get("region", "global"),
                    service="Cloud SQL",
                    id=item.get("name") or item["id"],
                    detail=f"Cloud SQL instance is {state} (storage remains billed)",
                    monthly_savings=20.0,
                )
            elif kind == "compute.googleapis.com/address" and state == "RESERVED":
                yield dict(
                    provider="GCP",
                    region=item.get("region", "global"),
                    service="Static IP",
                    id=item.get("name") or item["id"],
                    detail="Reserved external IP not in use",
                    monthly_savings=7.30,
                )

    def costs(self):
        table = self.settings.get("billing_table","")
        if not re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]\.[a-zA-Z0-9_]+\.gcp_billing_export_v1_[a-zA-Z0-9_]+",table):
            raise CloudError("Configure the standard BigQuery billing export table")
        start,end = window()
        # Credits are repeated fields. Aggregate them per line before grouping costs.
        query = f"""
        SELECT DATE(usage_start_time) AS day, service.description AS service_name,
          (SELECT l.value FROM UNNEST(labels) l WHERE l.key='inframesh_project' LIMIT 1) AS tag,
          SUM((CAST(cost AS NUMERIC) + IFNULL((SELECT SUM(CAST(c.amount AS NUMERIC)) FROM UNNEST(credits) c),0))
            / CAST(IF(currency='USD',1,currency_conversion_rate) AS NUMERIC)) AS usd,
          COUNTIF(currency!='USD' AND IFNULL(currency_conversion_rate,0)<=0) AS invalid_rate
        FROM `{table}`
        WHERE project.id=@project AND usage_start_time>=TIMESTAMP(@start) AND usage_start_time<TIMESTAMP(@end)
        GROUP BY 1,2,3"""
        params = [{"name":k,"parameterType":{"type":t},"parameterValue":{"value":str(v)}}
                  for k,t,v in [("project","STRING",self.account),("start","DATE",start),("end","DATE",end)]]
        url = BQ+self.account+"/queries"
        body = dict(query=query,useLegacySql=False,parameterMode="NAMED",queryParameters=params,
                    location=self.settings.get("location","US"),timeoutMs=20000,
                    maximumBytesBilled=str(int(self.settings.get("max_bytes",10000000000))))
        page = self.call(url,body)
        deadline = time.monotonic()+600
        while True:
            if page.get("errors"):
                raise CloudError("BigQuery job returned errors")
            if page.get("jobComplete"):
                for row in page.get("rows",[]):
                    day,service,tag,value,invalid = (cell.get("v") for cell in row["f"])
                    if int(invalid):
                        raise CloudError("Missing currency conversion rate")
                    yield charge(day,service,value,tag)
                if not page.get("pageToken"):
                    break
            if time.monotonic()>deadline:
                raise CloudError("Billing query timed out")
            ref = page["jobReference"]
            args = {"location":ref.get("location",body["location"]),"timeoutMs":20000}
            if page.get("pageToken"):
                args["pageToken"]=page["pageToken"]
            page = self.call(url+"/"+ref["jobId"]+"?"+urlencode(args))
