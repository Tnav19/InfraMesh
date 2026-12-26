import { useState } from "react";
import { Choice } from "@/features/demo/Choice";
import {
  Network,
  Database,
  Cloud,
  ShieldCheck,
  ShieldX,
  ArrowDown,
  Boxes,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { clouds, regions, services, type Lab } from "./useLab";

const panel = "min-w-0 gap-5 border border-border p-5 shadow-xs ring-0 sm:p-6";
export function Networks({ lab, go }: { lab: Lab; go: (i: number) => void }) {
  const networks = [
    ...lab.applied
      .filter((c) => c.kind === "Deploy")
      .map((c) => ({
        name: c.name,
        cloud: c.cloud,
        range: c.network!,
        database: c.database,
        project: c.project,
      })),
    ...clouds.map((_, i) => ({
      name: ["orders", "analytics", "catalog"][i] + "-private",
      cloud: i,
      range: 10 + i,
      database: i !== 1,
      project: lab.viewer ? "Analytics" : "E-commerce",
    })),
  ];
  const [index, pick] = useState(0),
    [source, from] = useState("internet"),
    [target, to] = useState("app"),
    [port, change] = useState(8080);
  const current = networks[index] ?? networks[0];
  const prefix = "10." + current.range;
  const allowed =
    (source === "private" && target === "app" && port === 8080) ||
    (source === "service" &&
      target === "db" &&
      current.database &&
      port === 5432);
  const Icon = allowed ? ShieldCheck : ShieldX;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_1fr]">
      <Card className={panel}>
        <div className="flex items-center gap-2 font-semibold">
          <Network size={19} />
          Private topology
        </div>
        <Choice
          label="Active network"
          value={index}
          onChange={(v) => {
            pick(+v);
            to("app");
            change(8080);
            from("internet");
          }}
          options={networks.map((n, i) => ({
            label: n.name + " · " + clouds[n.cloud],
            value: i,
            hint: "10." + n.range + ".0.0/16",
          }))}
        />
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-center text-sm">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-medium text-indigo-800">
            <span>
              {current.project} · {regions[current.cloud]}
            </span>
            <span>{prefix}.0.0/16</span>
          </div>
          <div className="mx-auto my-4 flex w-fit items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-white">
            <Cloud size={17} />
            {services[current.cloud]}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-indigo-100 bg-white p-3 shadow-xs"
              >
                <Boxes className="mx-auto mb-1 text-indigo-600" size={19} />
                <b>Private subnet {i}</b>
                <p className="text-xs text-slate-500">
                  {prefix}.{i}.0/24
                </p>
              </div>
            ))}
          </div>
          {current.database && (
            <>
              <ArrowDown className="mx-auto my-2 text-slate-400" size={18} />
              <div className="mx-auto flex w-fit items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-teal-900">
                <Database size={18} />
                PostgreSQL · TCP 5432
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <LockKeyhole size={16} />
          Public ingress blocked by default
        </div>
        <Button variant="outline" onClick={() => go(9)}>
          Plan a deployment
        </Button>
      </Card>
      <Card className={panel}>
        <h2 className="font-semibold">Test a connection</h2>
        <p className="text-sm text-slate-600">
          Simulate firewall decisions using sample rules. No network traffic is
          sent.
        </p>
        <label className="grid gap-2 text-sm">
          Source
          <Choice
            label="Traffic source"
            value={source}
            onChange={from}
            options={[
              { value: "internet", label: "Public internet" },
              { value: "private", label: "Private client" },
              { value: "service", label: "Application identity" },
            ]}
          />
        </label>
        <label className="grid gap-2 text-sm">
          Destination
          <Choice
            label="Traffic destination"
            value={target}
            onChange={(v) => {
              to(v);
              change(v === "app" ? 8080 : 5432);
            }}
            options={[
              { value: "app", label: "Application" },
              ...(current.database ? [{ value: "db", label: "Database" }] : []),
            ]}
          />
        </label>
        <label className="grid gap-2 text-sm">
          TCP port
          <Choice
            label="TCP port"
            value={port}
            onChange={(v) => change(+v)}
            options={[22, 443, 5432, 8080].map((value) => ({
              value,
              label: String(value),
            }))}
          />
        </label>
        <div
          role="status"
          className={`rounded-xl p-4 text-sm ${allowed ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`}
        >
          <strong className="mb-1 flex items-center gap-2">
            <Icon size={17} />
            {allowed ? "Allowed" : "Blocked"}
          </strong>
          {target === "app"
            ? "Only private clients can reach the application on TCP 8080."
            : "Only the application identity can reach PostgreSQL on TCP 5432."}
        </div>
      </Card>
    </div>
  );
}
