"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { WorkloadFields, deployment, workload } from "./Releases";
import type { Org } from "../workspace/model";
import type { Turn } from "../assistant/model";
type Resource = {
  id: string;
  name: string;
  kind: string;
  connection_id: string;
};
type Option = {
  connection_id: string;
  kind: string;
  region: string;
  profile: string;
  account: string;
  provider: string;
  monthly_cents: number;
};
type Center = {
  members: number;
  admins: number;
  pending: number;
  resources: number;
  open: number;
  metrics: {
    resource_id: string;
    metric: string;
    value: number;
    observed_at: string;
  }[];
  rules: {
    resource_id: string;
    threshold: number;
    interval_hours: number;
    protect: boolean;
  }[];
  alerts: {
    resource_id: string;
    reason: string;
    opened: string;
    resolved?: string;
  }[];
  points: {
    id: string;
    captured: string;
    snapshot: { name: string; provider: string; kind: string; profile: string };
  }[];
  stacks: {
    id: string;
    document: unknown;
    plan: { name: string };
    status: string;
    drift: boolean;
  }[];
};
type Props = {
  org: Org;
  orgs: Org[];
  switchTo: (id: string) => void;
  resources: Resource[];
  revision: number;
  restore: (point: string, kind: string) => void;
  request: (body: unknown) => void;
};
const tabs = [
  "Monitoring",
  "Protection",
  "Stacks",
  "AI planner",
  "Client portfolio",
];
const input = "rounded-lg border bg-white p-2 text-sm";
export default function OperationsCenter({
  org,
  orgs,
  switchTo,
  resources,
  revision,
  restore,
  request,
}: Props) {
  const [tab, open] = useState(0),
    [data, set] = useState<Center>(),
    [error, fail] = useState(""),
    [refresh, bump] = useState(0);
  const [portfolio, report] = useState<{ org: Org; data: Center }[]>([]);
  const [suggestions, show] = useState<Option[]>(),
    [pending, busy] = useState(false);
  const base = "orgs/" + org.id;
  const [option, chooseOption] = useState(0);
  const [assessment, setAssessment] = useState<Turn | null>(null);
  const [review, setReview] = useState<{
    target: Option;
    tenant: string;
    turn: Turn;
  }>();
  const target = suggestions?.[option];
  useEffect(() => {
    let active = true;
    api<Center>(base + "/operations-center")
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, revision, refresh]);
  async function action(task: () => Promise<void>) {
    if (pending) return;
    busy(true);
    fail("");
    try {
      await task();
      bump((x) => x + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busy(false);
    }
  }
  const label = (id: string) => resources.find((r) => r.id === id)?.name ?? id;
  return (
    <Card className="gap-4 border p-5 text-sm shadow-xs ring-0">
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t, i) => (
          <Button
            key={t}
            variant={i === tab ? "default" : "outline"}
            onClick={() => open(i)}
          >
            {t}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {data && tab === 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Managed", data.resources],
              ["Open findings", data.open],
              ["Awaiting review", data.pending],
              ["Administrators", data.admins],
            ].map(([name, count]) => (
              <div
                key={name}
                className="rounded-xl bg-slate-50 p-4 text-slate-600"
              >
                {name}
                <strong className="mt-1 block text-2xl text-slate-900">
                  {count}
                </strong>
              </div>
            ))}
          </div>
          <h3 className="font-semibold">Latest observations</h3>
          {!data.metrics.length && (
            <p>Waiting for a managed resource sample.</p>
          )}
          <div className="max-h-60 overflow-auto">
            {data.metrics.map((m) => (
              <div
                key={m.metric + m.resource_id}
                className="flex flex-wrap justify-between gap-2 border-t py-2"
              >
                <span>{label(m.resource_id)}</span>
                <span>
                  {m.metric === "inventory_visible"
                    ? m.value
                      ? "In inventory"
                      : "Missing from inventory"
                    : (m.metric === "cpu_percent" ? "CPU " : "Simulated CPU ") +
                      Number(m.value).toFixed(1) +
                      "%"}
                </span>
                <time>{new Date(m.observed_at).toLocaleString()}</time>
              </div>
            ))}
          </div>
          <h3 className="font-semibold">Security and operational alerts</h3>
          {!data.alerts.length && <p>No findings recorded.</p>}
          <div className="max-h-60 overflow-auto">
            {data.alerts.map((f) => (
              <p className="border-t py-2" key={f.resource_id + f.reason}>
                <strong
                  className={f.resolved ? "text-emerald-700" : "text-amber-800"}
                >
                  {f.resolved ? "Resolved" : "Open"}
                </strong>{" "}
                · {label(f.resource_id)} · {f.reason} ·{" "}
                {new Date(f.opened).toLocaleString()}
              </p>
            ))}
          </div>
        </>
      )}
      {data && tab === 1 && (
        <>
          <h3 className="font-semibold">
            Configuration recovery and deletion protection
          </h3>
          <p>
            Configuration only. No disk, bucket or database contents. Recovery
            creates a separate sandbox resource on the selected target account.
            Choose a compatible profile before requesting approval.
          </p>
          {org.permissions.admin &&
            resources.map((r) => {
              const rule = data.rules.find((x) => x.resource_id === r.id);
              return (
                <form
                  key={r.id + JSON.stringify(rule)}
                  className="flex flex-wrap items-end gap-3 border-t py-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = new FormData(e.currentTarget);
                    void action(() =>
                      api(base + "/resources/" + r.id + "/rule", "PATCH", {
                        interval_hours: Number(v.get("hours")),
                        threshold: Number(v.get("cpu") ?? 80),
                        protect: v.has("protect"),
                      }),
                    );
                  }}
                >
                  <strong className="mr-auto">{r.name}</strong>
                  {r.kind === "vm" && (
                    <label>
                      CPU alert %{" "}
                      <Input
                        name="cpu"
                        type="number"
                        min={1}
                        max={100}
                        required
                        defaultValue={rule?.threshold ?? 80}
                      />
                    </label>
                  )}
                  <label>
                    Backup schedule{" "}
                    <select
                      name="hours"
                      className={input}
                      defaultValue={rule?.interval_hours ?? 0}
                    >
                      {[0, 1, 6, 24].map((n) => (
                        <option key={n} value={n}>
                          {n ? "Every " + n + " h" : "Off"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="protect"
                      defaultChecked={rule?.protect}
                    />{" "}
                    Prevent deletion
                  </label>
                  <Button type="submit" disabled={pending}>
                    Save rule
                  </Button>
                </form>
              );
            })}
          <h3 className="font-semibold">Recovery points · 30 day retention</h3>
          {data.points.map((p) => (
            <div
              className="flex flex-wrap items-center justify-between gap-2"
              key={p.id}
            >
              {p.snapshot.provider} · {p.snapshot.name} · {p.snapshot.profile} ·{" "}
              {new Date(p.captured).toLocaleString()}
              {org.sandbox && org.permissions.write && (
                <Button
                  variant="outline"
                  onClick={() => restore(p.id, p.snapshot.kind)}
                >
                  Use in creation form
                </Button>
              )}
            </div>
          ))}
        </>
      )}
      {data && tab === 2 && (
        <>
          <p>
            Stack documents track desired configuration with Terraform or
            OpenTofu. InfraMesh handles cloud execution after approval.
          </p>
          {!data.stacks.length && (
            <p>Select Track as stack when creating a resource.</p>
          )}
          {data.stacks.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap justify-between gap-2 border-t py-3"
            >
              <span>
                {s.plan.name} · {s.status}
                {s.status === "succeeded" &&
                  (s.drift ? " · Drift detected" : " · Profile matches")}
              </span>
              <a
                className="underline"
                download={s.plan.name + ".tf.json"}
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify(s.document, null, 2))
                }
              >
                Download .tf.json
              </a>
            </div>
          ))}
        </>
      )}
      {tab === 3 &&
        (org.sandbox && org.permissions.write ? (
          <>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const message = form.get("message");
                setAssessment(null);
                chooseOption(0);
                setReview(undefined);
                show(undefined);
                void action(async () => {
                  const result = await api<{
                    options: Option[];
                    finops: Turn | null;
                  }>(base + "/planner", "POST", {
                    message,
                    finops: form.has("finops"),
                  });
                  show(result.options);
                  setAssessment(result.finops);
                });
              }}
            >
              <Input
                name="message"
                required
                maxLength={500}
                aria-label="Infrastructure request"
                placeholder="Create a PostgreSQL database on the cheapest cloud"
              />
              {org.permissions.finance && (
                <label className="flex items-center gap-2 text-sm">
                  <input name="finops" type="checkbox" /> Include FinOps review
                </label>
              )}
              <Button type="submit" disabled={pending}>
                Plan with AI
              </Button>
            </form>
            {assessment && org.permissions.finance && (
              <Card className="p-3 text-sm" aria-live="polite">
                <strong>
                  FinOps review · {assessment.scope.provider || "All providers"}
                </strong>
                <p>{assessment.message}</p>
                {assessment.lines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </Card>
            )}
            {suggestions &&
              (!suggestions.length ? (
                <p>No matching provisioning grants.</p>
              ) : (
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = new FormData(e.currentTarget);
                    const { connection_id, kind, region, profile } =
                      suggestions[Number(v.get("option"))];
                    request({
                      connection_id,
                      kind,
                      region,
                      profile,
                      name: v.get("name"),
                      ...(deployment(kind)
                        ? { workload: workload(Object.fromEntries(v)) }
                        : { stack: true }),
                    });
                  }}
                >
                  <select
                    aria-label="Proposed target"
                    disabled={pending}
                    onChange={(e) => chooseOption(Number(e.target.value))}
                    className={input}
                    name="option"
                  >
                    {suggestions.map((o, i) => (
                      <option key={i} value={i}>
                        {o.account} · {o.provider} · {o.region} · {o.kind} ·{" "}
                        {o.profile} · ${(o.monthly_cents / 100).toFixed(2)}/mo
                        estimate
                      </option>
                    ))}
                  </select>
                  {deployment(
                    suggestions[option]?.kind ?? suggestions[0].kind,
                  ) && (
                    <WorkloadFields
                      base={
                        (suggestions[option] ?? suggestions[0]).monthly_cents
                      }
                    />
                  )}
                  {org.permissions.finance && target && (
                    <div className="space-y-2 text-sm">
                      <Button
                        type="button"
                        disabled={pending}
                        variant="outline"
                        onClick={() =>
                          void action(async () => {
                            setReview(undefined);
                            const { response } = await api<{ response: Turn }>(
                              base + "/agents/chat",
                              "POST",
                              {
                                agent: "finops",
                                message:
                                  "Compare " +
                                  target.provider +
                                  " costs over 30 days",
                              },
                            );
                            if (
                              response.tool !== "costs" ||
                              response.scope.provider !== target.provider ||
                              response.scope.days !== 30
                            )
                              throw new Error(
                                "FinOps did not return the requested provider and period.",
                              );
                            setReview({ target, tenant: base, turn: response });
                          })
                        }
                      >
                        Review {target.provider} spend with FinOps
                      </Button>
                      {review?.target === target && review.tenant === base && (
                        <Card className="p-3" aria-live="polite">
                          <strong>
                            Organization-wide {target.provider} spend · Previous
                            30 days
                          </strong>
                          <p>{review.turn.message}</p>
                          {review.turn.lines.map((line, i) => (
                            <p key={i}>{line}</p>
                          ))}
                        </Card>
                      )}
                    </div>
                  )}
                  <Input required name="name" placeholder="Resource name" />
                  <Button disabled={pending} type="submit">
                    Request independent review
                  </Button>
                </form>
              ))}
          </>
        ) : (
          <p>Planning requires a writable sandbox membership.</p>
        ))}
      {tab === 4 && (
        <>
          <p>
            Only organizations where you are an Owner or Admin are included.
            Switch into a client organization to review its changes.
          </p>
          <Button
            className="w-fit"
            disabled={pending}
            onClick={() =>
              void action(async () => {
                report([]);
                const rows = [];
                for (const client of orgs.filter((o) => o.permissions.admin)) {
                  const summary = await api<Center>(
                    "orgs/" + client.id + "/operations-center",
                  );
                  rows.push({ org: client, data: summary });
                }
                report(rows);
              })
            }
          >
            Refresh client portfolio
          </Button>
          {portfolio.map(({ org: client, data: d }) => (
            <div
              key={client.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t py-2"
            >
              <strong>{client.name}</strong>
              {d.members} members · {d.admins} admins · {d.resources} resources
              · {d.open} findings · {d.pending} pending
              <Button variant="outline" onClick={() => switchTo(client.id)}>
                Open client
              </Button>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}
