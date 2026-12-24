"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { useState, useEffect } from "react";
import { RefreshCw, Download } from "lucide-react";

import type { Api } from "@/lib/api";
import { Data, usd, shifted, group } from "./model";
import { Breakdown } from "./Breakdown";
export default function FinOps({ org, api }: { org: string; api: Api }) {
  const base = "orgs/" + org;
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [tab, show] = useState("Spend"),
    [period, range] = useState("30"),
    [provider, providerFilter] = useState(""),
    [account, choose] = useState(""),
    [project, filter] = useState(""),
    [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await api<Data>(base + "/finops?summary=true");
        if (active) {
          set(result);
          timer = setTimeout(load, 60000);
        }
      } catch (e) {
        if (active) {
          set(undefined);
          fail((e as Error).message);
        }
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [base, api, revision]);
  async function save(path: string, method: string, body?: unknown) {
    wait(true);
    fail("");
    try {
      await api(base + path, method, body);
      set(await api<Data>(base + "/finops?summary=true"));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const reload = (
    <Button
      variant="ghost"
      className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
      onClick={() => {
        refresh((n) => n + 1);
        fail("");
      }}
    >
      <RefreshCw size={15} />
      Refresh
    </Button>
  );
  if (!data)
    return (
      <section className="flex flex-wrap items-center gap-3">
        <p className="text-sm leading-relaxed text-slate-600">
          {error || "Loading cost data…"}
        </p>
        {reload}
      </section>
    );
  const { projects, accounts, charges, today, budgets } = data;
  const labels = new Map(projects.map((p) => [p.id, p.name]));
  const options = projects.map((p) => (
    <option key={p.id} value={p.id}>
      {p.name}
    </option>
  ));
  const start =
    period === "month"
      ? today.slice(0, 8) + "01"
      : shifted(today, -Number(period));
  const length = (Date.parse(today) - Date.parse(start)) / 86400000;
  const days = Array.from({ length }, (_, i) => shifted(start, i));
  const selected = accounts.filter(
    (a) =>
      (!provider || provider === a.provider) &&
      (!account || account === a.account),
  );
  const rows = charges.filter(
    (c) =>
      c.date >= start &&
      c.date < today &&
      (!provider || provider === c.provider) &&
      (!account || account === c.account) &&
      (!project || (c.project || "none") === project),
  );
  const totals = group(rows, (c) => c.date);
  const sum = rows.reduce((n, c) => n + Number(c.amount), 0);
  const peak = Math.max(0.01, ...Array.from(totals.values(), Math.abs));
  const findings = accounts.flatMap((a) =>
    a.findings.map((f) => ({
      ...f,
      provider: f.provider || a.provider,
      account: a.account,
    })),
  );
  const anomalies = data.anomalies || [];
  const savingsMonthly = data.savings_monthly || 0;
  async function exportCsv() {
    wait(true);
    fail("");
    try {
      const daysParam = period === "month" ? "30" : period;
      const query = new URLSearchParams({ days: daysParam });
      if (provider) query.set("provider", provider);
      const res = await fetch(
        `/api/v1/${base}/finops/export?${query.toString()}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "inframesh-costs.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const stale = accounts.filter(
    (a) =>
      !a.costs_at ||
      a.errors.cost ||
      a.errors.connection ||
      a.costs_at.slice(0, 10) < today,
  );
  const available = selected.some((a) => a.costs_at);
  return (
    <div className="finance flex flex-col gap-5">
      <section className="flex flex-wrap items-center gap-3 gap-2 border-b border-border pb-3 [&>button:last-child]:ml-auto">
        {["Spend", "Allocation", "Budgets", "Resource review", "Reports"].map(
          (t) => (
            <Button
              variant="outline"
              className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                show(t);
                fail("");
              }}
            >
              {t}
            </Button>
          ),
        )}
        {reload}
      </section>
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {error}
        </p>
      )}
      {!accounts.length ? (
        <p className="text-sm leading-relaxed text-slate-600">
          Connect an account in Cloud accounts to start collecting costs.
        </p>
      ) : (
        !!stale.length && (
          <p
            className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
            role="alert"
          >
            {stale.length} accounts lack a current cost snapshot. Totals and
            budget progress may be incomplete.
          </p>
        )
      )}
      {tab === "Spend" && (
        <>
          <section className="flex flex-wrap items-center gap-3">
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              aria-label="Period"
              value={period}
              onChange={(e) => range(e.target.value)}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="month">Month to date</option>
            </select>
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              aria-label="Provider"
              value={provider}
              onChange={(e) => {
                providerFilter(e.target.value);
                choose("");
              }}
            >
              <option value="">All providers</option>
              {["AWS", "Azure", "GCP"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              aria-label="Cloud account"
              value={account}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">All accounts</option>
              {accounts
                .filter((a) => !provider || a.provider === provider)
                .map((a) => (
                  <option key={a.id} value={a.account}>
                    {a.name}
                  </option>
                ))}
            </select>
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              aria-label="Project"
              value={project}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All projects</option>
              {options}
              <option value="none">Unallocated</option>
            </select>
          </section>
          <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
            <section className="flex flex-wrap items-center gap-3">
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                Daily cloud spend
              </h2>
              <span className="text-xs text-muted-foreground">
                {start} – {shifted(today, -1)} UTC
              </span>
            </section>
            <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              {available && length ? usd(sum) : "No complete period"}
            </strong>
            <p className="text-sm leading-relaxed text-slate-600">
              USD · AWS unblended, Azure actual, GCP net of credits ·{" "}
              {rows.some((c) => c.estimated)
                ? "Includes estimates"
                : "Synced charges"}{" "}
              ·{" "}
              {length && available
                ? usd(sum / length) + " daily average"
                : "Waiting for billing data"}
            </p>
            {available && length > 0 && (
              <div className="relative mt-10 mb-10 flex h-44 items-end gap-1">
                {days.map((day, i) => {
                  const value = totals.get(day) || 0;
                  return (
                    <div
                      key={day}
                      tabIndex={0}
                      className={cn(
                        "group relative flex-1 rounded-t-md",
                        value < 0 ? "bg-teal-500" : "bg-indigo-500",
                      )}
                      style={{
                        height:
                          Math.max(2, (Math.abs(value) * 100) / peak) + "%",
                      }}
                    >
                      <b className="absolute bottom-full z-10 mb-1 hidden rounded-md bg-slate-900 p-2 text-xs whitespace-nowrap text-white group-hover:block group-focus:block group-[:nth-last-child(-n+6)]:right-0">
                        {day} · {usd(value)}
                      </b>
                      {i % Math.ceil(length / 6) === 0 && (
                        <span className="absolute top-full mt-2 text-[10px] whitespace-nowrap text-slate-500 sm:text-xs">
                          {day.slice(5)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Provider comparison
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Same UTC period and project filter. Cloud providers apply
              discounts and credits differently.
            </p>
            <div className="compare grid grid-cols-1 gap-4 sm:grid-cols-3">
              {["AWS", "Azure", "GCP"]
                .filter((p) => !provider || p === provider)
                .map((p) => {
                  const scopes = selected.filter((a) => a.provider === p);
                  const billed = scopes.filter((a) => a.costs_at);
                  const total = rows
                    .filter((c) => c.provider === p)
                    .reduce((n, c) => n + Number(c.amount), 0);
                  return (
                    <Button
                      variant="ghost"
                      className="cursor-pointer grid h-auto justify-items-stretch gap-3 rounded-xl bg-slate-50 p-4 text-left hover:bg-indigo-50 [&>div]:h-1.5 [&>div]:rounded-full [&>div]:bg-primary [&:nth-child(2)>div]:bg-sky-500 [&:nth-child(3)>div]:bg-teal-500"
                      key={p}
                      onClick={() => {
                        providerFilter(provider === p ? "" : p);
                        choose("");
                      }}
                    >
                      <b>{p}</b>
                      <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                        {billed.length && length ? usd(total) : "—"}
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {billed.length} of {scopes.length} accounts reporting
                      </span>
                      <div
                        style={{
                          width:
                            Math.min(
                              100,
                              (Math.abs(total) / (Math.abs(sum) || 1)) * 100,
                            ) + "%",
                        }}
                      />
                    </Button>
                  );
                })}
            </div>
          </Card>
          {anomalies.length > 0 && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs ring-0 sm:p-6">
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                Spending anomalies ({anomalies.length})
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Services whose last 7 complete UTC days jumped at least 50%
                above their prior 3-week weekly average (minimum $10).
              </p>
              {anomalies.map((item) => (
                <section
                  className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-200/70 pt-3 text-sm"
                  key={`${item.provider}:${item.service}`}
                >
                  <div>
                    {item.provider} · {item.service}
                    <br />
                    <span className="text-xs text-muted-foreground">
                      Baseline {usd(item.baseline)} / wk
                    </span>
                  </div>
                  <b>
                    {usd(item.recent)} (+{item.delta_pct}%)
                  </b>
                </section>
              ))}
            </Card>
          )}
          <div className="grid gap-4 xl:grid-cols-2">
            <Breakdown
              title="By service"
              totals={group(rows, (c) => c.service)}
            />
            <Breakdown
              title="By project"
              totals={group(
                rows,
                (c) => labels.get(c.project || "") || "Unallocated",
              )}
            />
          </div>
          <Breakdown
            title="By cloud account"
            totals={group(rows, (c) => c.provider + " · " + c.account)}
          />
          {selected.map((a) => (
            <p className="text-sm leading-relaxed text-slate-600" key={a.id}>
              {a.name} · {a.account} ·{" "}
              {a.costs_at
                ? "Synced " + new Date(a.costs_at).toLocaleString()
                : "No cost snapshot"}
            </p>
          ))}
        </>
      )}
      {tab === "Allocation" && (
        <>
          <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Project tags
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Use GCP label inframesh_project, Azure tag InfraMeshProject or
              activate the AWS cost allocation tag{" "}
              <code className="rounded bg-slate-100 px-1.5 py-1 text-xs break-all">
                InfraMeshProject
              </code>
              . Use the project ID as its value. Unknown tags remain
              unallocated.
            </p>
            {projects.map((p) => (
              <section
                key={p.id}
                className="flex flex-wrap items-center gap-3 flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
              >
                {p.name}
                <code className="rounded bg-slate-100 px-1.5 py-1 text-xs break-all">
                  {p.id}
                </code>
              </section>
            ))}
            {!projects.length && (
              <p className="text-sm leading-relaxed text-slate-600">
                Create a project first.
              </p>
            )}
            {data.unmatched_tags.map((tag) => (
              <p className="text-sm leading-relaxed text-slate-600" key={tag}>
                Unmatched tag · {tag}
              </p>
            ))}
          </Card>
          <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Untagged charges
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Each default applies to all retained untagged charges for that
              account, including past days and budget totals.
            </p>
            {accounts.map((a) => (
              <section
                className="flex flex-wrap items-center gap-3 flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
                key={a.id}
              >
                {a.name} · {a.account}
                <select
                  className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                  disabled={busy}
                  aria-label={"Default for " + a.name}
                  value={a.default_project || ""}
                  onChange={(e) =>
                    save("/allocations/" + a.id, "PATCH", {
                      project_id: e.target.value || null,
                    })
                  }
                >
                  <option value="">Unallocated</option>
                  {options}
                </select>
              </section>
            ))}
          </Card>
        </>
      )}
      {tab === "Budgets" && (
        <>
          <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Monthly budget
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Set one USD limit per scope. Saving replaces its current limit.
              Owners, admins and FinOps analysts receive email at the warning
              threshold and at 100%, once per level each UTC month.
            </p>
            <form
              className="flex flex-wrap items-center gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save("/budgets", "POST", {
                  project_id: f.get("project") || null,
                  cents: Math.round(Number(f.get("limit")) * 100),
                  threshold: Number(f.get("threshold")),
                });
              }}
            >
              <select
                className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                name="project"
                aria-label="Budget scope"
              >
                <option value="">Organization</option>
                {options}
              </select>
              <Input
                className="h-10 w-auto min-w-32 flex-1 bg-white"
                name="limit"
                type="number"
                step=".01"
                required
                min=".01"
                max="10000000000"
                placeholder="Limit in USD"
              />
              <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                Notify at{" "}
                <Input
                  className="h-10 w-auto min-w-32 flex-1 bg-white"
                  name="threshold"
                  type="number"
                  min="1"
                  max="100"
                  required
                  defaultValue="80"
                />
                %
              </label>
              <Button
                type="submit"
                className="cursor-pointer h-10 px-4 shadow-xs"
                disabled={busy}
              >
                Save budget
              </Button>
            </form>
          </Card>
          {budgets.map((b) => {
            const pct = (b.spent * 10000) / b.cents;
            return (
              <Card
                className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6"
                key={b.id}
              >
                <section className="flex flex-wrap items-center gap-3">
                  <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                    {b.project || "Organization"}
                  </h2>
                  <Button
                    variant="ghost"
                    className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                    disabled={busy}
                    onClick={() =>
                      confirm("Remove this budget?") &&
                      save("/budgets/" + b.id, "DELETE")
                    }
                  >
                    Remove
                  </Button>
                </section>
                <p className="text-sm leading-relaxed text-slate-600">
                  {usd(b.spent)} of {usd(b.cents / 100)} · {pct.toFixed(1)}% ·
                  Alert at {b.threshold}%
                </p>
                <progress
                  value={Math.max(0, pct)}
                  max={100}
                  className={cn(
                    "w-full",
                    pct >= b.threshold
                      ? "accent-orange-500"
                      : "accent-indigo-600",
                  )}
                />
              </Card>
            );
          })}
        </>
      )}
      {tab === "Resource review" && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">
              {findings.length} candidates for review
            </h2>
            {savingsMonthly > 0 && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-800">
                Est. {usd(savingsMonthly)} / mo potential savings
              </span>
            )}
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            Check ownership and workload schedules before taking action. No
            changes are made. AWS checks cover unattached EBS, unused Elastic
            IPs and 7-day EC2/RDS metrics; Azure and GCP checks inspect
            inventory state. Savings numbers are rough on-demand estimates.
          </p>
          {accounts.map((a) => (
            <p className="text-sm leading-relaxed text-slate-600" key={a.id}>
              {a.name} ({a.provider}) ·{" "}
              {a.scanned_at
                ? new Date(a.scanned_at).toLocaleString()
                : "Not scanned"}{" "}
              {Object.entries(a.errors)
                .map(([k, v]) => k + " — " + v)
                .join(", ")}
            </p>
          ))}
          {findings.map((f) => (
            <section
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
              key={[f.provider, f.account, f.region, f.service, f.id].join(":")}
            >
              <div>
                {f.provider} · {f.service} · {f.id}
                <br />
                <span className="text-xs text-muted-foreground">
                  {f.account} · {f.region}
                </span>
              </div>
              <div className="text-right">
                <b>{f.detail}</b>
                {typeof f.monthly_savings === "number" &&
                  f.monthly_savings > 0 && (
                    <div className="text-xs text-emerald-700">
                      Est. {usd(f.monthly_savings)} / mo
                    </div>
                  )}
              </div>
            </section>
          ))}
        </Card>
      )}
      {tab === "Reports" && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
            Weekly cloud email
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Every Monday at 08:00 UTC, get last week’s spend, top services,
            project totals, and current resource review count at your verified
            email. A missed report is queued when enabled later in the week.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={busy}
              className="cursor-pointer h-10 px-4 shadow-xs"
              onClick={() => save("/reports", "PATCH", { weekly: !data.weekly })}
            >
              {data.weekly ? "Unsubscribe" : "Subscribe"}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              className="cursor-pointer h-10 px-4"
              onClick={() => void exportCsv()}
            >
              <Download size={15} />
              Export CSV
            </Button>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            {data.last_report
              ? "Last queued " + new Date(data.last_report).toLocaleString()
              : "No reports queued yet"}
          </p>
        </Card>
      )}
    </div>
  );
}
