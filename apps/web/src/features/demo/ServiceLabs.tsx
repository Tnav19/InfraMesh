import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Pick, panel, input, download, type StudioProps } from "./Plans";
import { currency, type Lab } from "./useLab";
function Cluster({ lab }: { lab: Lab }) {
  const [cpu, load] = useState("75"),
    [max, limit] = useState("6");
  const s = lab.settings;
  const spec = JSON.parse(
    s["runtime.Kubernetes"] ||
      '{"namespace":"checkout","replicas":3,"image":"checkout:v2"}',
  );
  const next = Math.max(
    1,
    Math.min(Number(max), Math.ceil((spec.replicas * Number(cpu)) / 60)),
  );
  const nodes = Number(s.nodes || 2),
    capacity = nodes * 3;
  const ready = Math.min(spec.replicas, capacity);
  return (
    <Card className={panel}>
      <strong>Node pool and autoscaling · {spec.namespace}</strong>
      <p>
        Three pod slots per node · {ready} scheduled · {spec.replicas - ready}{" "}
        pending
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {Array.from({ length: nodes }, (_, i) => (
          <div key={i} className="rounded-lg bg-muted p-3">
            Node {i + 1} · {Math.max(0, Math.min(3, ready - i * 3))}/3 pods
          </div>
        ))}
      </div>
      <Pick
        name="Worker nodes"
        options={["1", "2", "3", "4"]}
        value={String(nodes)}
        change={(n) => {
          if (!lab.viewer) lab.save({ nodes: n }, "Node pool resized to " + n);
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Pick
          name="CPU sample"
          options={["10", "35", "60", "75", "95"]}
          value={cpu}
          change={load}
        />
        <Pick
          name="Replica ceiling"
          options={["3", "6", "9", "12"]}
          value={max}
          change={limit}
        />
      </div>
      <p>
        60% target · {spec.replicas} → {next} pods · {currency(next * 18)} per
        month at $18 per pod
      </p>
      <Button
        disabled={lab.viewer || next === spec.replicas}
        onClick={() =>
          lab.save(
            {
              "runtime.Kubernetes": JSON.stringify(
                { ...spec, replicas: next },
                null,
                2,
              ),
              "runtime.Kubernetes.previous": JSON.stringify(spec, null, 2),
              "runtime.Kubernetes.revision": String(
                Number(s["runtime.Kubernetes.revision"] || 0) + 1,
              ),
            },
            "Scaled " + spec.namespace + " to " + next,
          )
        }
      >
        Apply scaling decision
      </Button>
    </Card>
  );
}
function Edge({ lab }: { lab: Lab }) {
  const s = lab.settings;
  const [host, set] = useState(s.host || "checkout"),
    [weight, choose] = useState(s.weight || "10");
  const [hits, test] = useState("");
  const domain = (s.host || "checkout") + ".demo.invalid";
  const up = (v: string) => s["backend." + v] !== "down";
  const split = up("green") ? (up("blue") ? Number(s.weight || 10) : 100) : 0;
  return (
    <Card className={panel}>
      <strong>Traffic lab · {domain}</strong>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          DNS alias
          <Input
            aria-label="DNS alias"
            maxLength={40}
            value={host}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <Pick
          name="Green traffic (%)"
          options={["0", "10", "25", "50", "100"]}
          value={weight}
          change={choose}
        />
      </div>
      <Button
        disabled={lab.viewer || !/^[a-z][a-z0-9-]{0,38}[a-z0-9]$/.test(host)}
        onClick={() => {
          lab.save({ host, weight }, "Updated route " + host + ".demo.invalid");
          test("");
        }}
      >
        Publish local route
      </Button>
      {["blue", "green"].map((v) => (
        <label key={v} className="flex items-center gap-3">
          <Switch
            disabled={lab.viewer}
            checked={up(v)}
            onCheckedChange={(ok) => {
              lab.save(
                { ["backend." + v]: ok ? "up" : "down" },
                v + " health probe " + (ok ? "passed" : "failed"),
              );
              test("");
            }}
          />
          {v} · /health · {up(v) ? "200" : "503"}
        </label>
      ))}
      <Button
        variant="outline"
        onClick={() =>
          test(
            up("blue") || up("green")
              ? "200 OK · Blue " + (100 - split) + " · Green " + split
              : "503 · No healthy targets",
          )
        }
      >
        Simulate 100 requests
      </Button>
      <output>{hits}</output>
    </Card>
  );
}
function Policy({ lab }: { lab: Lab }) {
  const [draft, edit] = useState(
    lab.settings.policy ||
      JSON.stringify(
        { allow: ["Inspect", "Publish"], deny: ["Destroy"] },
        null,
        2,
      ),
  );
  const [action, choose] = useState("Destroy");
  const actions = ["Inspect", "Publish", "Destroy"];
  let verdict = "";
  try {
    const obj = JSON.parse(draft);
    if (
      Object.keys(obj).length !== 2 ||
      ![obj.allow, obj.deny].every(
        (arr) => Array.isArray(arr) && arr.every((v) => actions.includes(v)),
      )
    )
      throw Error();
    verdict = obj.deny.includes(action)
      ? "Explicit deny"
      : obj.allow.includes(action)
        ? "Allowed"
        : "Implicit deny";
  } catch {}
  return (
    <Card className={panel}>
      <strong>Custom policy · Local evaluator</strong>
      <p>
        Use allow and deny lists. Explicit denial takes priority. This exercise
        does not change account permissions.
      </p>
      <textarea
        className={input}
        maxLength={1500}
        aria-label="Policy JSON"
        value={draft}
        onChange={(e) => edit(e.target.value)}
      />
      <Pick
        name="Permission to evaluate"
        value={action}
        change={choose}
        options={actions}
      />
      <output>
        {verdict ||
          "Invalid policy. Use arrays of Inspect, Publish or Destroy."}
      </output>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={lab.viewer || !verdict}
          onClick={() => lab.save({ policy: draft }, "Saved sample policy")}
        >
          Save test policy
        </Button>
        <Button
          variant="outline"
          disabled={!verdict}
          onClick={() =>
            download(
              "evidence.json",
              new Blob([
                JSON.stringify(
                  { action, verdict, policy: JSON.parse(draft) },
                  null,
                  2,
                ),
              ]),
            )
          }
        >
          Export decision
        </Button>
      </div>
    </Card>
  );
}
export function ServiceLabs({ title, lab }: StudioProps) {
  if (["Kubernetes", "Auto scaling"].includes(title))
    return <Cluster lab={lab} />;
  if (["DNS and certificates", "Load balancing", "Networking"].includes(title))
    return <Edge lab={lab} />;
  if (["Security", "Policy simulator"].includes(title))
    return <Policy lab={lab} />;
  return null;
}
