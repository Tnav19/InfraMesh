import json

from .common import ROOT, ARM, CloudError, window
from .azure import Azure
from .google import Google

def connect(job):
    folder = ROOT/str(job["link_id"])
    if job["provider"] == "Azure" and job.get("azure_onboarded"):
        folder = ROOT.parent/"inframesh-azure"/str(job["org_id"])
    try:
        settings = json.loads((folder/"identity.json").read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        raise CloudError("Mount this connection's identity.json in the worker") from None
    if job["account"] not in settings.get("accounts",[]) or settings.get("provider")!=job["provider"]:
        raise CloudError("Identity file scope mismatch")
    cls = {"Azure":Azure,"GCP":Google}[job["provider"]]
    reader = cls(job,settings,folder/"subject.jwt")
    reader.verify()
    return reader
