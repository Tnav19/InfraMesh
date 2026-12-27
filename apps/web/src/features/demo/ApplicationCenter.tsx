import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ArrowRightLeft } from "lucide-react";
import { Pick, download, type StudioProps } from "./Plans";
import {
  clouds,
  rates,
  regions,
  services,
  currency,
  type Change,
  type Lab,
} from "./useLab";
import { template } from "./lifecycle";
import { Practice } from "./Practice";
import { exercises } from "./LabIndex";

const areas = [
  "Migration",
  "Reliability",
  "Chargeback",
  "Events",
  "Model playground",
  "Support",
  "Activity",
  ...Object.keys(exercises),
];
export function ApplicationCenter({ lab, go }: StudioProps) {
  const [open, set] = useState(false),
    [area, choose] = useState(areas[0]);
  const apps = lab.applied.filter((a) => a.kind === "Deploy" && !a.sourceId);
  const [selected, pick] = useState("");
  const Exercise = exercises[area];
  const label = (c: Change) =>
    "#" + c.id + " · " + c.name + " · " + clouds[c.cloud];
  const source = apps.find((c) => label(c) === selected) ?? apps[0];
  function navigate(i: number) {
    set(false);
    go(i);
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Operations center"
        title="Operations center"
        onClick={() => set(true)}
      >
        <ArrowRightLeft />
      </Button>
      <Dialog open={open} onOpenChange={set}>
        <DialogContent
          className={
            "max-h-[90dvh] overflow-y-auto break-words sm:max-w-3xl " +
            (lab.settings.dark === "on"
              ? "dark bg-background text-foreground"
              : "")
          }
        >
          <DialogTitle>Operations center</DialogTitle>
          <DialogDescription>
            Local simulations ·{" "}
            {lab.viewer ? "Read only" : "Changes saved in this browser"}
          </DialogDescription>
          <div className="grid gap-3 sm:grid-cols-2">
            <Pick
              name="Workspace tool"
              options={areas}
              value={area}
              change={choose}
            />
            {source && areas.indexOf(area) < 2 && (
              <Pick
                name="Source application"
                options={apps.map(label)}
                value={label(source)}
                change={pick}
              />
            )}
          </div>
          {Exercise ? (
            <Exercise key={area} lab={lab} />
          ) : areas.indexOf(area) < 2 ? (
            source ? (
              <Application
                key={source.id}
                lab={lab}
                source={source}
                go={navigate}
                area={area}
              />
            ) : (
              <div className="grid gap-3 rounded-xl border p-5">
                <strong>Deploy an application to begin</strong>
                <p className="text-sm">
                  Choose a project, region and network. Approve the request,
                  then return here to rehearse an outage or migration.
                </p>
                <Button disabled={lab.viewer} onClick={() => navigate(9)}>
                  Set up application
                </Button>
              </div>
            )
          ) : (
            <Practice key={area} lab={lab} area={area} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function Application({
  lab,
  source,
  go,
  area,
}: {
  lab: Lab;
  source: Change;
  go: (i: number) => void;
  area: string;
}) {
  const choices = clouds.filter((_, i) => i !== source.cloud);
  const [destination, choose] = useState(choices[0]);
  const target = clouds.indexOf(destination);
  const prefix = "app." + source.id + ".";
  const key = prefix + target + ".";
  const s = lab.settings;
  const asset =
    lab.assets["request-" + source.id] ??
    template(
      [clouds[source.cloud], source.name, "Container", source.project ?? ""],
      regions[source.cloud],
      source,
    );
  const count = asset.config.replicas;
  const cost = (i: number) => rates[i] * count + (source.database ? 45 : 0);
  const [requests, change] = useState("10000");
  const pending = lab.pending.find((a) => a.sourceId === source.id);
  const copies = lab.applied.filter((a) => a.sourceId === source.id);
  const copy = copies.find((a) => a.cloud === target);
  const destinationAsset = copy && lab.assets["request-" + copy.id];
  const ready =
    !!copy &&
    destinationAsset?.state !== "Stopped" &&
    asset.state === "Running" &&
    (!destinationAsset || destinationAsset.config.replicas === count) &&
    copy.detail.includes("· " + count + " replicas");
  const outage = s[prefix + "health"] === "Failed";
  const verified = ready && !outage && s[key + "verified"] === String(copy?.id);
  const split = verified ? Number(s[key + "traffic"] || 0) : 0;
  const dns = source.name + ".demo.invalid";
  const write = (patch: Record<string, string>, event: string) =>
    lab.save(patch, source.name + " · " + event);
  const plan = {
    kind: "Deploy" as const,
    sourceId: source.id,
    cloud: target,
    project: source.project,
    network: source.network,
    database: source.database,
    region: regions[target],
    name: source.name + "-copy",
    cost: cost(target),
    detail:
      services[target] +
      " · " +
      count +
      " replicas · 10." +
      source.network +
      ".0.0/16 · " +
      (source.database ? "Private PostgreSQL" : "Compute only") +
      " · Copy of #" +
      source.id,
  };
  const events = lab.events.filter((e) => e.includes(source.name));
  const down = asset.state !== "Running" || outage;
  const incidentKey = prefix + "opened";
  const elapsed = Number(s[prefix + "elapsed"] || 0);
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="grid gap-2 rounded-xl bg-muted p-4">
        <strong className="break-all">
          {dns} · {down ? "Unavailable" : "Healthy"}
        </strong>
        <p>
          {source.project} / 10.{source.network}.0.0/16 → {count} replicas{" "}
          {source.database ? "→ PostgreSQL" : ""}
        </p>
        <p>
          {currency(source.cost)}/mo · {asset.points.length} recovery points
        </p>
      </div>
      {area === "Migration" ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            {clouds.map((c, i) => (
              <div key={c} className="rounded-lg border p-2">
                <p>{c}</p>
                <strong>{currency(cost(i))}/mo</strong>
                <p className="text-xs text-muted-foreground">
                  {i === source.cloud
                    ? "Origin"
                    : currency(cost(source.cloud) - cost(i)) + " savings"}
                </p>
              </div>
            ))}
          </div>
          <p>
            Sample compute and optional database only. Both deployments incur
            estimated costs until one is removed. Data transfer is excluded.
          </p>
          <Pick
            name="Destination cloud"
            options={choices}
            value={destination}
            change={choose}
          />
          {copy ? (
            <>
              <p>
                Target #{copy.id} · {copy.name} · {regions[target]} ·{" "}
                {ready
                  ? "Replica count matches"
                  : "Check power and replica count"}
              </p>
              <div className="flex h-3 overflow-hidden rounded-full bg-indigo-500">
                <div className="bg-teal-500" style={{ width: split + "%" }} />
              </div>
              <output>
                {clouds[source.cloud]} {100 - split}% · {destination} {split}%
              </output>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={lab.viewer || !ready || down || verified}
                  onClick={() =>
                    write(
                      {
                        [key + "verified"]: String(copy.id),
                        [key + "traffic"]: "0",
                      },
                      "Verified " + destination + " target #" + copy.id,
                    )
                  }
                >
                  Verify target
                </Button>
                <Button
                  disabled={!verified || lab.viewer || split === 100}
                  onClick={() =>
                    write(
                      { [key + "traffic"]: split ? "100" : "10" },
                      destination + " traffic " + (split ? "100" : "10") + "%",
                    )
                  }
                >
                  {split ? "Complete cutover" : "Send 10% traffic"}
                </Button>
                <Button
                  variant="outline"
                  disabled={!split || lab.viewer}
                  onClick={() =>
                    write(
                      { [key + "traffic"]: "0" },
                      "Returned traffic to origin",
                    )
                  }
                >
                  Return to origin
                </Button>
              </div>
              <p>
                Traffic is a simulation for this pair. Roll back the target in
                Approvals to remove its inventory entry.
              </p>
            </>
          ) : pending ? (
            <Button onClick={() => go(10)}>Review pending migration</Button>
          ) : (
            <>
              {lab.exists(plan) && (
                <p role="alert">
                  Target name or network reserved. Check existing requests and
                  recently deleted resources.
                </p>
              )}
              <Button
                disabled={
                  down || lab.viewer || lab.exists(plan) || copies.length > 0
                }
                onClick={() => {
                  lab.submit(plan);
                  go(10);
                }}
              >
                Request migration copy
              </Button>
              {copies.length > 0 && (
                <p>
                  Existing target on {clouds[copies[0].cloud]}. Select it to
                  manage traffic or remove it before changing provider.
                </p>
              )}
            </>
          )}
          <label>
            Monthly requests
            <Input
              type="number"
              min={1}
              value={requests}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          {Number(requests) > 0 && (
            <p>
              Target cost per 1,000 requests ·{" "}
              {((cost(target) * 1000) / Number(requests)).toFixed(2)} USD
            </p>
          )}
        </>
      ) : (
        <>
          <strong>
            Request trace · GET /checkout · {down ? "503" : "200"}
          </strong>
          {[
            ["Gateway", 15],
            ["Service", down ? 900 : 74],
            ...(source.database ? [["Database", down ? 0 : 42]] : []),
          ].map(([label, v]) => (
            <div key={label}>
              {label} · {v} ms
              <div className="h-2 rounded bg-muted">
                <div
                  className="h-full rounded bg-indigo-500"
                  style={{ width: Number(v) / 9 + "%" }}
                />
              </div>
            </div>
          ))}
          <p>
            Local diagnosis ·{" "}
            {asset.state !== "Running"
              ? "Start this resource in inventory."
              : outage
                ? "Service timed out. Reset the simulated connection pool and retest."
                : "Checks passing. Record a checkpoint before rehearsing a fault."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={lab.viewer || down}
              onClick={() =>
                lab.operate("request-" + source.id, asset, { type: "Snapshot" })
              }
            >
              Save checkpoint
            </Button>
            <Button
              disabled={lab.viewer || down}
              variant="outline"
              onClick={() =>
                write(
                  {
                    [prefix + "health"]: "Failed",
                    [incidentKey]: String(Date.now()),
                    incident: "Open",
                    trace: source.name,
                    resolution: "",
                  },
                  "503 fault injected",
                )
              }
            >
              Inject timeout
            </Button>
            <Button
              disabled={lab.viewer || !outage || asset.state !== "Running"}
              onClick={() =>
                write(
                  {
                    [prefix + "health"]: "Healthy",
                    [prefix + "elapsed"]: String(
                      Math.ceil((Date.now() - Number(s[incidentKey])) / 1000),
                    ),
                    ...(s.trace === source.name
                      ? {
                          incident: "Resolved",
                          resolution: "Reset connection pool",
                        }
                      : {}),
                  },
                  "Reset connection pool · 200",
                )
              }
            >
              Reset connection pool
            </Button>
          </div>
          {!outage && elapsed > 0 && (
            <p>Last drill recovery time · {elapsed}s</p>
          )}
          <Button
            variant="outline"
            onClick={() =>
              download(
                "drill.json",
                new Blob([
                  JSON.stringify(
                    { application: source.name, down, elapsed, events },
                    null,
                    2,
                  ),
                ]),
              )
            }
          >
            Export drill report
          </Button>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {[
          ["View inventory", 2],
          ["Review changes", 10],
          ["Inspect network", 14],
          ["Open monitoring", 15],
        ].map(([name, i]) => (
          <Button
            key={name}
            size="sm"
            variant="ghost"
            onClick={() => go(Number(i))}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  );
}
