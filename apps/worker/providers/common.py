"""Connection-scoped cloud readers. Identity files are operator-managed, never supplied over HTTP."""
from datetime import UTC, datetime, timedelta, date
from decimal import Decimal
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT = Path("/run/inframesh")
ARM = "https://management.azure.com"
BQ = "https://bigquery.googleapis.com/bigquery/v2/projects/"
SCOPE = "https://www.googleapis.com/auth/cloud-platform"


class CloudError(Exception):
    """Only static messages and numeric HTTP status codes may reach the UI."""


def window():
    end = datetime.now(UTC).date()
    return end - timedelta(days=60), end


def charge(day, service, value, tag):
    amount = Decimal(str(value))
    if not amount.is_finite():
        raise CloudError("Invalid billing amount")
    return dict(date=str(date.fromisoformat(str(day))), service=service or "Other",
                amount=str(amount), tag=tag or "", estimated=True)


def category(kind):
    key = kind.lower()
    for label, matches in {
        "Compute": ("virtualmachines", "compute.googleapis.com/instance", "containerservice",
                    "container.googleapis.com", "web/sites", "run.googleapis.com"),
        "Storage": ("storage", "disk", "snapshot"),
        "Database": ("sql", "database", "cosmos", "redis", "spanner", "bigtable", "firestore"),
        "Network": ("network", "subnet", "address", "firewall", "forwardingrule", "loadbalancer"),
    }.items():
        if any(s in key for s in matches):
            return label
    return "Other"


def resource(identifier, name, kind, region, state):
    return dict(id=identifier, name=name or "", kind=kind, service=kind.split("/")[-1],
                category=category(kind), region=region or "global", state=state or "Listed")


class Reader:
    def __init__(self):
        self.http = requests.Session()
        self.http.mount("https://", HTTPAdapter(max_retries=Retry(
            total=3, backoff_factor=1, status_forcelist=[429,502,503,504],
            allowed_methods=["GET","POST"], raise_on_status=False)))

    def call(self, url, body=None):
        res = self.http.request("GET" if body is None else "POST", url,
                                headers={"Authorization":"Bearer "+self.token()},
                                json=body, timeout=(6,60), allow_redirects=False)
        if res.status_code == 204:
            return {}
        if not 200 <= res.status_code < 300:
            raise CloudError("Provider HTTP "+str(res.status_code))
        return res.json(parse_float=Decimal)
