"""Run only the built-in terraform_data resource, never submitted HCL or providers."""
import json
import os
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path


def render(plan):
    spec = {key: plan.get(key) for key in (
        "connection_id", "kind", "name", "region", "profile", "depends_on", "recovery_point", "stack", "variant"
    )}
    for value in spec.values():
        if value is not None and type(value) not in (str, bool):
            raise ValueError("Invalid stack field")
        if isinstance(value, str) and ("${" in value or "%{" in value):
            raise ValueError("Template expressions are disabled")
    return {"terraform": {"required_version": ">= 1.4.0"},
            "resource": {"terraform_data": {"inframesh": {"input": spec}}}}


def materialize(plan):
    document = render(plan)
    engine = os.environ.get("STACK_ENGINE", "catalog")
    if engine == "catalog":
        return
    if engine not in ("tofu", "terraform"):
        raise ValueError("Unsupported stack engine")
    with TemporaryDirectory() as directory:
        Path(directory, "main.tf.json").write_text(json.dumps(document), encoding="utf8")

        def cli(*args):
            return subprocess.run([engine, *args], cwd=directory, timeout=60, check=True,
                                  stdin=subprocess.DEVNULL, capture_output=True,
                                  env={"HOME": directory, "PATH": os.environ["PATH"],
                                       "TF_IN_AUTOMATION": "1", "CHECKPOINT_DISABLE": "1"}).stdout

        cli("init", "-input=false", "-backend=false")
        cli("validate")
        cli("plan", "-input=false", "-out=reviewed")
        changes = json.loads(cli("show", "-json", "reviewed"))["resource_changes"]
        if len(changes) != 1 or changes[0]["address"] != "terraform_data.inframesh":
            raise ValueError("Unexpected plan")
        change = changes[0]["change"]
        expected = document["resource"]["terraform_data"]["inframesh"]["input"]
        if change["actions"] != ["create"] or change["after"]["input"] != expected:
            raise ValueError("Changed plan")
        cli("apply", "-input=false", "reviewed")
        state = json.loads(cli("show", "-json"))["values"]["root_module"]["resources"]
        if len(state) != 1 or state[0]["values"]["output"] != expected:
            raise ValueError("Unexpected stack result")
