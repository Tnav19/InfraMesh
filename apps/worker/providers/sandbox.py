"""Deterministic local data. No cloud clients, credentials or network calls."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal
import hashlib

CATALOG = {
    "AWS":("us-east-1","us-west-2",[
        ("EC2","t3.large","Compute","running",2230),
        ("RDS","db.m6g.large","Database","available",3190),
        ("S3","Bucket","Storage","Listed",650),
        ("VPC","NAT Gateway","Network","available",490)]),
    "Azure":("eastus","westeurope",[
        ("virtualMachines","Microsoft.Compute/virtualMachines","Compute","Succeeded",1980),
        ("databases","Microsoft.Sql/servers/databases","Database","Succeeded",1720),
        ("storageAccounts","Microsoft.Storage/storageAccounts","Storage","Succeeded",483),
        ("virtualNetworks","Microsoft.Network/virtualNetworks","Network","Succeeded",215)]),
    "GCP":("us-central1","europe-west1",[
        ("Instance","compute.googleapis.com/Instance","Compute","RUNNING",1430),
        ("Instance","sqladmin.googleapis.com/Instance","Database","RUNNABLE",1180),
        ("Bucket","storage.googleapis.com/Bucket","Storage","ACTIVE",297),
        ("Network","compute.googleapis.com/Network","Network","ACTIVE",182)])
}


class Sandbox:
    def __init__(self, job):
        self.account = job["account"]
        self.provider = job["provider"]
        self.regions = CATALOG[self.provider][:2]
        self.catalog = CATALOG[self.provider][2]
        self.projects = job["projects"]
        self.seed = int(hashlib.sha256(self.account.encode()).hexdigest()[:6],16)

    def discover(self):
        for i,(service,kind,category,state,_) in enumerate(self.catalog):
            for j in range([6,2,3,2][i]):
                name=f"{['api','orders','backups','private'][i]}-{'prod' if j%2==0 else 'dev'}-{j+1:02}"
                region=self.regions[j%2]
                if self.provider=="AWS":
                    rid=["i-","db-","bucket-","nat-"][i]+f"{self.seed+j:017x}"
                elif self.provider=="Azure":
                    rid=f"/subscriptions/{self.account}/resourceGroups/rg-platform/providers/{kind}/{name}"
                else:
                    rid=f"//{kind.split('/')[0]}/projects/{self.account}/regions/{region}/{name}"
                yield dict(id=rid,name=name,region=region,service=service,kind=kind,category=category,state=state)

    def costs(self):
        today=datetime.now(UTC).date()
        for n in range(60,0,-1):
            day=today-timedelta(days=n)
            for i,(service,kind,_,_,base) in enumerate(self.catalog):
                variation=(day.toordinal()*23+self.seed+i*41)%29
                factor=76 if day.weekday()>=5 else 95
                amount=Decimal(base*(factor+variation))/10000
                tag=self.projects[i%len(self.projects)] if self.projects and i<3 else ""
                yield dict(date=str(day),service=kind if self.provider=="GCP" else service,
                           tag=tag,amount=str(amount.quantize(Decimal("0.01"))),estimated=n<=2)
