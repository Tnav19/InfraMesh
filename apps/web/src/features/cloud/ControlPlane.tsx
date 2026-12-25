"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { Org } from "../workspace/model";
import { fields } from "@/lib/forms";
import OperationsCenter from "./OperationsCenter";
import ServiceDesk from "./ServiceDesk";
import Imports from "./Imports";
import {
  Releases,
  WorkloadFields,
  deployment,
  workload,
  type Workload,
} from "./Releases";
type Catalog = {
  kind: string;
  category: string;
  services: Record<string, string>;
  profiles: Record<string, Record<string, number>>;
  capabilities: Record<string, boolean>;
};
type Policy = {
  mode: string;
  regions: string[];
  max_resources: number;
  max_cents: number;
};
type Account = {
  choices: {
    region: string;
    kind: string;
    profile: string;
    variant: string;
    parameters: Record<string, string | number | boolean>;
  }[];
  id: string;
  provider: string;
  name: string;
  mock: boolean;
  account: string;
  policy?: Policy;
};
type Resource = {
  private_range: number | null;
  id: string;
  name: string;
  kind: string;
  profile: string;
  connection_id: string;
  region: string;
  state: string;
  cents: number;
  tags: Record<string, string>;
};
type Op = {
  id: string;
  mine: boolean;
  action: string;
  resource_id: string;
  status: string;
  result?: string;
  plan: Resource & {
    provider: string;
    mock: boolean;
    before: string;
    monthly_cents: number;
    depends_on?: string;
    recovery_point?: string;
    principal?: string;
    archive?: string;
    source_id?: string;
    adopted?: string;
    deployment_revision?: string;
    workload?: Workload;
    variant?: string;
    parameters?: Record<string, string | number | boolean>;
  };
};
type Data = {
  accounts: Account[];
  resources: Resource[];
  operations: Op[];
  live_enabled: boolean;
};
const panel = "gap-4 border bg-white p-5 shadow-xs ring-0";
const input = "w-full rounded-lg border bg-white p-2 text-sm";
const usd = (c: number) =>
  new Intl.NumberFormat("en-US", { currency: "USD", style: "currency" }).format(
    c / 100,
  );
const names: Record<string, string> = {
  vm: "Virtual machine",
  network: "Network",
  storage: "Object storage",
  database: "Database",
  function: "Serverless function",
  container: "Container application",
};

export default function ControlPlane({
  org,
  orgs,
  switchTo,
}: {
  org: Org;
  orgs: Org[];
  switchTo: (id: string) => void;
}) {
  const [point, recover] = useState("");
  const [catalog, setCatalog] = useState<Catalog[]>([]),
    [data, set] = useState<Data>(),
    [account, choose] = useState(""),
    [kind, select] = useState("vm"),
    [profile, size] = useState(""),
    [revision, reload] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [detail, inspect] = useState<unknown>(null),
    [notice, tell] = useState("");
  const base = "orgs/" + org.id;
  useEffect(() => {
    let active = true;
    api<Catalog[]>("cloud/resource-types")
      .then((v) => {
        if (active) setCatalog(v);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    const events = new EventSource("/api/v1/" + base + "/operations/stream");
    events.onmessage = () => reload((x) => x + 1);
    const timer = setInterval(() => reload((x) => x + 1), 15000);
    return () => {
      active = false;
      clearInterval(timer);
      events.close();
    };
  }, [base]);
  useEffect(() => {
    let active = true;
    api<Data>(base + "/control")
      .then((v) => {
        if (active) set(v);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, revision]);
  const current =
    data?.accounts.find((a) => a.id === account) ?? data?.accounts[0];
  const entry = catalog.find((c) => c.kind === kind);
  async function run(fn: () => Promise<unknown>, message = "") {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      const result = await fn();
      if (!message) inspect(result);
      tell(message);
      reload((x) => x + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function request(path: string, method: string, body?: unknown) {
    const key = crypto.randomUUID();
    return run(
      () => api(base + path, method, body, true, { "Idempotency-Key": key }),
      "Submitted for independent review.",
    );
  }
  const policy = current?.policy;
  const [location, locate] = useState("");
  const region = policy?.regions.includes(location)
    ? location
    : policy?.regions[0];
  const profiles = current && entry ? entry.profiles[current.provider] : {};
  const chosen = Object.hasOwn(profiles, profile)
    ? profile
    : Object.keys(profiles)[0];
  const canWrite = !!current && (current.mock || data?.live_enabled);
  const choices =
    current?.choices?.filter(
      (c) => c.kind === kind && c.profile === chosen && c.region === region,
    ) ?? [];
  const resources =
    data?.resources.filter((r) => r.connection_id === current?.id) ?? [];
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Cloud control plane</h1>
        <Button variant="outline" onClick={() => reload((x) => x + 1)}>
          Refresh
        </Button>
      </header>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-emerald-800"
        >
          {notice}
        </p>
      )}
      {data && (
        <OperationsCenter
          org={org}
          orgs={orgs}
          switchTo={switchTo}
          resources={data.resources}
          revision={revision}
          restore={(id, type) => {
            recover(id);
            select(type);
            size("");
            tell(
              "Recovery point selected. Choose a target account and enter a new resource name below.",
            );
          }}
          request={(body) => request("/resources", "POST", body)}
        />
      )}
      {data && org.permissions.admin && (
        <ServiceDesk
          org={org}
          resources={data.resources}
          accounts={data.accounts}
          revision={revision}
          request={request}
        />
      )}
      {!data ? (
        <p>Loading catalog…</p>
      ) : !current ? (
        <Card className={panel}>
          Add a connection in Cloud accounts to begin.
        </Card>
      ) : (
        <>
          <Card className={panel}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="min-w-0 flex-1 text-sm font-medium">
                Target account
                <select
                  className={input}
                  value={current.id}
                  onChange={(e) => {
                    choose(e.target.value);
                    size("");
                    inspect(null);
                    tell("");
                  }}
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.provider} · {a.name} · {a.account}
                    </option>
                  ))}
                </select>
              </label>
              <Badge variant="outline">
                {current.mock ? "Simulation" : "Live account"}
              </Badge>
              <Badge>{policy?.mode ?? "read-only"}</Badge>
            </div>
            {!canWrite && (
              <p className="text-sm">
                Live management is disabled on this deployment.
              </p>
            )}
            {org.permissions.admin && (
              <details key={current.id}>
                <summary className="cursor-pointer text-sm font-semibold text-indigo-700">
                  Manage access and limits
                </summary>
                <form
                  key={JSON.stringify(policy)}
                  className="mt-4 grid gap-3 text-sm sm:grid-cols-2"
                  onSubmit={(e) => {
                    const v = fields(e);
                    void run(
                      () =>
                        api(
                          base + "/cloud-accounts/" + current.id + "/access",
                          "PATCH",
                          {
                            mode: v.mode,
                            regions: String(v.regions)
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                            max_resources: Number(v.quota),
                            max_cents: Math.round(Number(v.cap) * 100),
                          },
                        ),
                      "Access policy saved.",
                    );
                  }}
                >
                  <label>
                    Access mode
                    <select
                      className={input}
                      name="mode"
                      defaultValue={policy?.mode ?? "read-only"}
                    >
                      {[
                        "read-only",
                        "operations",
                        "provisioning",
                        "governance",
                      ].map((m) => (
                        <option
                          disabled={m !== "read-only" && !canWrite}
                          key={m}
                        >
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Allowed regions
                    <Input
                      name="regions"
                      defaultValue={
                        policy?.regions.join(", ") ??
                        {
                          AWS: "us-east-1",
                          GCP: "us-central1",
                          Azure: "eastus",
                        }[current.provider]
                      }
                    />
                  </label>
                  <label>
                    Managed resource limit
                    <Input
                      name="quota"
                      type="number"
                      required
                      min={1}
                      max={1000}
                      defaultValue={policy?.max_resources ?? 10}
                    />
                  </label>
                  <label>
                    Estimated monthly limit in USD
                    <Input
                      name="cap"
                      type="number"
                      required
                      min={0}
                      step=".01"
                      defaultValue={(policy?.max_cents ?? 10000) / 100}
                    />
                  </label>
                  <p className="col-span-full text-xs text-muted-foreground">
                    Operations allows VM power changes. Provisioning also
                    permits creation and deletion. Governance keeps
                    infrastructure read-only. Saving invalidates outstanding
                    approvals.
                  </p>
                  <Button type="submit" disabled={busy}>
                    Save access policy
                  </Button>
                </form>
              </details>
            )}
          </Card>
          <Imports
            key={current.id}
            base={base}
            account={current.id}
            revision={revision}
            admin={org.permissions.admin}
            operate={
              !!canWrite &&
              org.permissions.write &&
              ["operations", "provisioning"].includes(policy?.mode ?? "")
            }
            request={request}
          />
          {entry && (
            <Card className={panel}>
              <h2 className="text-lg font-semibold">Create a resource</h2>
              <form
                key={current.id + kind}
                className="grid gap-4 text-sm sm:grid-cols-2"
                onSubmit={(e) => {
                  const v = fields(e);
                  void request("/resources", "POST", {
                    connection_id: current.id,
                    kind,
                    profile: chosen,
                    name: v.name,
                    region: v.region,
                    ...(v.variant ? { variant: v.variant } : {}),
                    stack: !!v.stack,
                    ...(deployment(kind) ? { workload: workload(v) } : {}),
                    ...(point ? { recovery_point: point } : {}),
                    ...(v.dependency ? { depends_on: v.dependency } : {}),
                  });
                }}
              >
                <label>
                  Resource type
                  <select
                    disabled={!!point}
                    className={input}
                    value={kind}
                    onChange={(e) => {
                      select(e.target.value);
                      size("");
                    }}
                  >
                    {catalog.map((c) => (
                      <option key={c.kind} value={c.kind}>
                        {names[c.kind]} · {c.services[current.provider]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Resource name
                  <Input
                    name="name"
                    required
                    minLength={2}
                    maxLength={48}
                    pattern="[a-z][a-z0-9\x2d]*[a-z0-9]"
                    placeholder="app-server"
                  />
                </label>
                <label>
                  Region
                  <select
                    className={input}
                    required
                    name="region"
                    value={region ?? ""}
                    onChange={(e) => locate(e.target.value)}
                  >
                    {policy?.regions.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Provider profile
                  <select
                    className={input}
                    value={chosen}
                    onChange={(e) => size(e.target.value)}
                  >
                    {Object.keys(profiles).map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                {deployment(kind) ? (
                  <WorkloadFields
                    base={profiles[chosen]}
                    reserved={resources.flatMap((r) =>
                      r.private_range == null ? [] : [r.private_range],
                    )}
                  />
                ) : (
                  <>
                    {!!choices.length && (
                      <label className="col-span-full">
                        Deployment configuration
                        <select
                          key={current.id + region + chosen}
                          name="variant"
                          className={input}
                        >
                          <option value="">Default profile</option>
                          {choices.map((c) => (
                            <option key={c.variant} value={c.variant}>
                              {c.variant} ·{" "}
                              {Object.entries(c.parameters)
                                .map(([k, v]) => k + " " + String(v))
                                .join(" · ")}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      Wait for resource
                      <select className={input} name="dependency">
                        <option value="">No dependency</option>
                        {resources.map((r) => (
                          <option value={r.id} key={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="rounded-lg bg-indigo-50 p-3">
                      <strong>{usd(profiles[chosen])} / month</strong>
                      <p>Illustrative estimate, excluding usage and taxes.</p>
                    </div>
                    <label>
                      <input name="stack" type="checkbox" /> Track as stack
                    </label>
                  </>
                )}
                {point && (
                  <div className="col-span-full break-all">
                    Configuration recovery · {point}{" "}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => recover("")}
                    >
                      Clear recovery point
                    </Button>
                  </div>
                )}
                <p className="col-span-full text-muted-foreground">
                  Supported changes ·{" "}
                  {Object.keys(entry.capabilities)
                    .filter((k) => current.mock || entry.capabilities[k])
                    .join(", ")}
                  . A different Owner or Admin must approve each change.
                </p>
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !org.permissions.write ||
                    !canWrite ||
                    policy?.mode !== "provisioning"
                  }
                >
                  Request creation
                </Button>
                {policy?.mode !== "provisioning" && (
                  <p>Requires provisioning access.</p>
                )}
              </form>
            </Card>
          )}
          <Card className={panel}>
            <h2 className="text-lg font-semibold">Managed resources</h2>
            {!resources.length && (
              <p className="text-sm text-muted-foreground">
                Resources created through InfraMesh will appear here. Discovered
                resources remain in Resources.
              </p>
            )}
            {resources.map((r) => {
              const type = catalog.find((c) => c.kind === r.kind);
              const change =
                org.permissions.write &&
                canWrite &&
                policy?.mode === "provisioning";
              return (
                <section className="grid gap-3 border-t pt-4" key={r.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{r.name}</strong>
                    <Badge variant="secondary">{r.state}</Badge>
                    {r.region} · {r.profile}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {["Configuration", "Metrics", "Operation logs"].map(
                      (label, i) => (
                        <Button
                          variant="outline"
                          key={label}
                          onClick={() =>
                            void run(() =>
                              api(
                                base +
                                  "/resources/" +
                                  r.id +
                                  ["", "/metrics", "/logs"][i],
                              ),
                            )
                          }
                        >
                          {label}
                        </Button>
                      ),
                    )}
                    {r.kind === "vm" &&
                      org.permissions.write &&
                      canWrite &&
                      ["operations", "provisioning"].includes(
                        policy?.mode ?? "",
                      ) &&
                      (r.state === "running"
                        ? ["stop", "restart"]
                        : ["start"]
                      ).map((action) => (
                        <Button
                          disabled={busy}
                          key={action}
                          onClick={() =>
                            void request(
                              "/resources/" + r.id + "/actions",
                              "POST",
                              { action },
                            )
                          }
                        >
                          {action}
                        </Button>
                      ))}
                    {change && (
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() =>
                          void request("/resources/" + r.id, "DELETE")
                        }
                      >
                        Request deletion
                      </Button>
                    )}
                  </div>
                  {deployment(r.kind) && (
                    <Releases
                      base={base}
                      id={r.id}
                      change={!!change}
                      request={request}
                    />
                  )}
                  {(current.mock || r.kind === "vm") &&
                    change &&
                    !deployment(r.kind) && (
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => {
                          const v = fields(e);
                          void request("/resources/" + r.id, "PATCH", {
                            tags: { ...r.tags, [String(v.key)]: v.value },
                          });
                        }}
                      >
                        <Input
                          className="max-w-44"
                          required
                          name="key"
                          placeholder={current.mock ? "Tag key" : "im-team"}
                          pattern={
                            current.mock ? undefined : "im-[a-z0-9\\x2d]+"
                          }
                        />
                        <Input
                          className="max-w-44"
                          name="value"
                          required
                          placeholder="Value"
                        />
                        <Button type="submit" variant="outline" disabled={busy}>
                          Request tag
                        </Button>
                      </form>
                    )}
                  {change &&
                    type &&
                    r.kind === "vm" &&
                    r.state === "stopped" && (
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          const v = fields(e);
                          void request(
                            "/resources/" + r.id + "/actions",
                            "POST",
                            { action: "resize", profile: v.profile },
                          );
                        }}
                      >
                        <select name="profile" aria-label="New profile">
                          {Object.keys(type.profiles[current.provider])
                            .filter((p) => p !== r.profile)
                            .map((p) => (
                              <option key={p}>{p}</option>
                            ))}
                        </select>
                        <Button type="submit" disabled={busy}>
                          Request resize
                        </Button>
                      </form>
                    )}
                </section>
              );
            })}
          </Card>
          {detail != null && (
            <Card className={panel}>
              <Button
                variant="ghost"
                className="w-fit"
                onClick={() => inspect(null)}
              >
                Close details
              </Button>
              <pre className="overflow-auto text-xs">
                {JSON.stringify(detail, null, 2)}
              </pre>
            </Card>
          )}
          <Card className={panel}>
            <h2 className="text-lg font-semibold">Organization operations</h2>
            {!data.operations.length && <p>No requests yet.</p>}
            {data.operations.map((o) => (
              <section className="grid gap-2 border-t pt-3 text-sm" key={o.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <strong>
                    {o.action} · {o.plan.name}
                  </strong>
                  <Badge variant="secondary">{o.status}</Badge>
                  {o.plan.mock ? "Simulation" : "Live"} · {o.plan.provider} ·{" "}
                  {o.plan.region} · {o.plan.profile} ·{" "}
                  {usd(o.plan.monthly_cents)}/mo
                </div>
                <p className="break-all">
                  {
                    data.accounts.find((a) => a.id === o.plan.connection_id)
                      ?.account
                  }{" "}
                  · {o.plan.kind} · {o.resource_id}
                </p>
                {o.plan.adopted && <p>Existing VM · {o.plan.adopted}</p>}
                {o.plan.deployment_revision && (
                  <p className="break-all">
                    Deployment revision · {o.plan.deployment_revision}
                  </p>
                )}
                {o.plan.depends_on && <p>Requires {o.plan.depends_on}</p>}
                {o.plan.workload && (
                  <div className="break-all">
                    Artifact {o.plan.workload.artifact} · Private 10.
                    {o.plan.workload.network}.0.0/16 · Port{" "}
                    {o.plan.workload.port} · {o.plan.workload.replicas} replicas
                    · Database {o.plan.workload.database} · Backup retention{" "}
                    {o.plan.workload.backup_days} days
                  </div>
                )}
                {o.plan.variant && (
                  <p>
                    {o.plan.variant} ·{" "}
                    {Object.entries(o.plan.parameters ?? {})
                      .map(([k, v]) => k + " " + String(v))
                      .join(" · ")}
                  </p>
                )}
                {o.plan.principal && (
                  <p>Reader membership · {o.plan.principal}</p>
                )}
                {o.plan.archive && (
                  <p>
                    Source {o.plan.source_id} · Backup {o.plan.archive}
                  </p>
                )}
                {o.plan.recovery_point && (
                  <p>Configuration recovery from {o.plan.recovery_point}</p>
                )}
                {o.action === "configure" && (
                  <pre>{JSON.stringify(o.plan.tags)}</pre>
                )}
                {o.result && <p>{o.result}</p>}
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() =>
                      void run(() => api(base + "/operations/" + o.id))
                    }
                  >
                    Operation history
                  </Button>
                  {o.status === "pending" &&
                    (o.mine
                      ? ["cancel"]
                      : org.permissions.admin
                        ? ["approve", "reject"]
                        : []
                    ).map((decision) => (
                      <Button
                        key={decision}
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              api(base + "/operations/" + o.id, "PATCH", {
                                decision,
                              }),
                            "Decision recorded.",
                          )
                        }
                      >
                        {decision}
                      </Button>
                    ))}
                </div>
              </section>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
