from azure.identity import ClientSecretCredential, WorkloadIdentityCredential
from datetime import date, datetime, timedelta
from urllib.parse import urlsplit
from .common import ARM, Reader, CloudError, resource, window, charge

class Azure(Reader):
    def __init__(self, job, settings, token_path):
        super().__init__()
        self.account = job["account"]
        self.base = ARM+"/subscriptions/"+self.account
        opts = dict(tenant_id=str(job["tenant_id"]), client_id=str(job["client_id"]))
        if any(settings.get(k) != v for k,v in opts.items()):
            raise CloudError("Entra identity does not match connection")
        if settings.get("client_secret"):
            self.credential = ClientSecretCredential(**opts, client_secret=settings["client_secret"])
        else:
            self.credential = WorkloadIdentityCredential(**opts,token_file_path=str(token_path))

    def token(self):
        return self.credential.get_token(ARM+"/.default").token

    def verify(self):
        info = self.call(self.base+"?api-version=2022-12-01")
        if info["subscriptionId"].lower() != self.account or info["state"]!="Enabled":
            raise CloudError("Subscription unavailable")

    def pages(self, url, body=None):
        path = urlsplit(url).path.lower()
        seen = set()
        while url:
            parts = urlsplit(url)
            if (parts.scheme!="https" or parts.netloc!="management.azure.com" or
                    parts.path.lower()!=path or url in seen):
                raise CloudError("Unexpected Azure pagination link")
            seen.add(url)
            result = self.call(url,body)
            data = result["properties"] if body is not None and result else result
            yield data
            url = data.get("nextLink")

    def discover(self):
        for page in self.pages(self.base+"/resources?api-version=2021-04-01&$expand=provisioningState"):
            for row in page["value"]:
                if not row["id"].lower().startswith("/subscriptions/"+self.account+"/"):
                    raise CloudError("Unexpected resource scope")
                yield resource(row["id"],row["name"],row["type"],row.get("location"),row.get("provisioningState"))

    def costs(self):
        start,end = window()
        body = {"type":"ActualCost","timeframe":"Custom","timePeriod":{
            "from":f"{start}T00:00:00Z","to":f"{end-timedelta(days=1)}T23:59:59Z"},
            "dataset":{"granularity":"Daily","aggregation":{"totalCost":{"name":"CostUSD","function":"Sum"}},
                       "grouping":[{"type":"Dimension","name":"ServiceName"},
                                   {"type":"TagKey","name":"InfraMeshProject"}]}}
        url = self.base+"/providers/Microsoft.CostManagement/query?api-version=2025-03-01"
        for page in self.pages(url,body):
            if not page:
                continue
            cols = [c["name"].lower() for c in page["columns"]]
            for values in page["rows"]:
                row = dict(zip(cols,values,strict=True))
                day = datetime.strptime(str(row["usagedate"]),"%Y%m%d").date()
                if start <= day < end:
                    amount = row.get("costusd",row.get("costinusd"))
                    if amount is None:
                        raise CloudError("Azure did not return USD billing")
                    yield charge(day,row["servicename"],amount,row.get("inframeshproject"))
