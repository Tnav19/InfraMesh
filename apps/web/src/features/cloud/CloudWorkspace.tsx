import { ConnectionForm } from "./ConnectionForm";
import { SyncHistory } from "./SyncHistory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from "@/components/ui/table";

import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw, Download } from "lucide-react";

import type { Api } from "@/lib/api";
import type { Org } from "../workspace/model";
import {
  providers,
  Account,
  Resource,
  Cost,
  usd,
  date,
  template,
} from "./model";
export default function CloudWorkspace({
  org,
  view,
  navigate,
  api,
}: {
  org: Org;
  view: number;
  navigate: (n: number) => void;
  api: Api;
}) {
  const { admin, finance: fin } = org.permissions;
  const base = "orgs/" + org.id;
  const [accounts, list] = useState<Account[]>([]),
    [resources, inventory] = useState<Resource[]>([]),
    [costs, billing] = useState<Cost[]>([]),
    [more, next] = useState(false);
  const [provider, setProvider] = useState(""),
    [category, setCategory] = useState("");
  const [id, choose] = useState(""),
    [region, place] = useState(""),
    [service, filter] = useState(""),
    [q, search] = useState(""),
    [offset, page] = useState(0);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [ready, loaded] = useState(false),
    [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const query = new URLSearchParams({
          region,
          provider,
          category,
          service,
          q,
          offset: String(offset),
        });
        if (id) query.set("id", id);
        const rows = await api<Account[]>(base + "/cloud-accounts");
        const r =
          view === 5
            ? await api<{ items: Resource[]; more: boolean }>(
                base + "/resources?" + query,
              )
            : null;
        const c =
          fin && view === 0 ? await api<Cost[]>(base + "/costs?" + query) : [];
        if (!active) return;
        list(rows);
        billing(c);
        inventory(r?.items || []);
        next(!!r?.more);
        loaded(true);
        timer = setTimeout(
          load,
          rows.some((a) => ["queued", "syncing"].includes(a.status))
            ? 4000
            : 60000,
        );
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }
    timer = setTimeout(load, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    api,
    base,
    id,
    region,
    provider,
    category,
    service,
    q,
    offset,
    revision,
    view,
    fin,
  ]);
  async function action(path: string, method: string, body?: unknown) {
    wait(true);
    fail("");
    try {
      await api(base + path, method, body);
      refresh((n) => n + 1);
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  const days = costs.flatMap((c) => {
    const cutoff = new Date(Date.parse(c.updated) - 30 * 86400000)
      .toISOString()
      .slice(0, 10);
    return c.days.filter((d) => d.date >= cutoff);
  });
  const sum = days.reduce((n, d) => n + Number(d.amount), 0);
  const selected = accounts.filter((a) => !id || a.id === id);
  const count = selected.reduce((n, a) => n + a.count, 0);
  return (
    <div className="aws flex flex-col gap-5 empty:hidden">
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {error}{" "}
          <Button
            variant="ghost"
            className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
            onClick={() => {
              fail("");
              refresh((n) => n + 1);
            }}
          >
            Retry loading
          </Button>
        </p>
      )}
      {view === 4 && admin && (
        <ConnectionForm
          org={org}
          accounts={accounts}
          busy={busy}
          action={action}
        />
      )}
      {!ready && !error && (
        <p className="text-sm leading-relaxed text-slate-600">
          Loading Cloud accounts…
        </p>
      )}
      {ready && !accounts.length && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
            No Cloud accounts yet
          </h2>
          {view !== 4 && (
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() => navigate(4)}
            >
              Cloud accounts <ArrowRight size={16} />
            </Button>
          )}
        </Card>
      )}
      {view === 0 && accounts.length > 0 && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <section className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Cloud inventory
            </h2>
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() => navigate(4)}
            >
              Manage accounts <ArrowRight size={16} />
            </Button>
          </section>
          <section className="flex flex-wrap items-center gap-3">
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() => navigate(5)}
            >
              {selected.some((a) => a.inventory_at)
                ? count.toLocaleString() + " resources"
                : "Awaiting inventory"}
            </Button>
            {fin && (
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                onClick={() => navigate(6)}
              >
                {costs.length ? usd(sum) + " · Last 30 days" : "Awaiting costs"}
              </Button>
            )}
          </section>
          <p className="text-sm leading-relaxed text-slate-600">
            {accounts.filter((a) => a.status === "ready").length} of{" "}
            {accounts.length} accounts synced successfully.{" "}
            {accounts.some((a) => a.status !== "ready") &&
              "Displayed totals may be incomplete or stale."}
          </p>
        </Card>
      )}
      {view === 4 &&
        accounts.map((a) => (
          <Card
            className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6"
            key={a.id}
          >
            <section className="flex flex-wrap items-center gap-3">
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                {a.provider} · {a.name} · {a.account}
              </h2>
              <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
                {a.status}
              </Badge>
            </section>
            <p className="text-sm leading-relaxed text-slate-600">
              {a.link_name} · {a.regions.join(", ") || "All regions"} ·{" "}
              {a.count} resources
            </p>
            <p className="text-sm leading-relaxed text-slate-600">
              Inventory updated {date(a.inventory_at)} · Costs updated{" "}
              {date(a.costs_at)}
            </p>
            <SyncHistory account={a} />
            {Object.entries(a.errors).map(([k, v]) => (
              <p
                className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
                role="alert"
                key={k}
              >
                {k} — {v}
                {v === "NoCredentialsError"
                  ? " · Configure the worker AWS identity."
                  : v === "UnsafeTrust"
                    ? " · Require this connection’s external ID in the role trust policy."
                    : ""}
              </p>
            ))}
            {admin && (
              <>
                <p className="text-sm leading-relaxed text-slate-600">
                  Connection{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-1 text-xs break-all">
                    {a.link_id}
                  </code>{" "}
                  ·{" "}
                  {a.mock
                    ? "Sandbox"
                    : a.authorized_at
                      ? "Read-only access approved"
                      : "Awaiting approval"}
                </p>
                {!a.mock && a.provider !== "AWS" && (
                  <p className="text-sm leading-relaxed text-slate-600">
                    Configure{" "}
                    {a.provider === "Azure"
                      ? "Entra ID federation"
                      : "Workload Identity Federation and a BigQuery billing export"}{" "}
                    in the worker directory for this connection. Add {a.account}{" "}
                    to its allowlist.
                  </p>
                )}
                {!a.mock && a.provider === "AWS" && (
                  <details
                    className="space-y-3 rounded-xl bg-slate-50 p-4"
                    open={a.status === "pending"}
                  >
                    <summary className="cursor-pointer font-semibold">
                      IAM role setup
                    </summary>
                    <p className="text-sm leading-relaxed text-slate-600">
                      {a.role_arn}
                    </p>
                    <p className="text-sm leading-relaxed text-slate-600">
                      External ID{" "}
                      <code className="rounded bg-slate-100 px-1.5 py-1 text-xs break-all">
                        {a.external_id}
                      </code>
                    </p>
                    <a
                      className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                      download={"inframesh-" + a.account + ".json"}
                      href={template(a)}
                    >
                      <Download size={15} /> Download CloudFormation template
                    </a>
                    <p className="text-sm leading-relaxed text-slate-600">
                      Create the stack in account {a.account} with the InfraMesh
                      worker’s IAM role ARN as InfraMeshPrincipal. Allow the
                      worker to assume only this customer role. Enable Cost
                      Explorer. AWS may charge for cost requests.
                    </p>
                  </details>
                )}
                <section className="flex flex-wrap items-center gap-3">
                  <Button
                    className="cursor-pointer h-10 px-4 shadow-xs"
                    disabled={busy || ["queued", "syncing"].includes(a.status)}
                    onClick={() => {
                      const authorize = !a.mock && !a.authorized_at;
                      if (
                        !authorize ||
                        confirm(
                          "Authorize read-only discovery and recurring billable API requests for " +
                            a.account +
                            "?",
                        )
                      )
                        void action("/sync", "POST", { id: a.id, authorize });
                    }}
                  >
                    <RefreshCw size={15} />
                    {a.status === "pending" ? "Authorize and sync" : "Sync now"}
                  </Button>
                  <Button
                    variant="ghost"
                    className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                    disabled={busy}
                    onClick={() =>
                      confirm(
                        "Remove this connection and its snapshots? Revoke any live cloud permissions separately.",
                      ) && action("/cloud-accounts/" + a.id, "DELETE")
                    }
                  >
                    Disconnect
                  </Button>
                  {accounts.filter((b) => b.link_id === a.link_id).length >
                    1 && (
                    <Button
                      variant="ghost"
                      className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                      disabled={busy}
                      onClick={() =>
                        confirm(
                          "Disconnect every account in " +
                            a.link_name +
                            " and delete their snapshots?",
                        ) && action("/connections/" + a.link_id, "DELETE")
                      }
                    >
                      Disconnect group
                    </Button>
                  )}
                </section>
              </>
            )}
          </Card>
        ))}
      {view >= 5 && accounts.length > 0 && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <section className="flex flex-wrap items-center gap-3">
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              aria-label="Account"
              value={id}
              onChange={(e) => {
                choose(e.target.value);
                page(0);
              }}
            >
              <option value="">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.provider} · {a.name}
                </option>
              ))}
            </select>
            {view === 5 && (
              <>
                <Input
                  className="h-10 w-auto min-w-32 flex-1 bg-white"
                  placeholder="Search resources"
                  value={q}
                  onChange={(e) => {
                    search(e.target.value);
                    page(0);
                  }}
                />
                <select
                  className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                  aria-label="Provider"
                  value={provider}
                  onChange={(e) => {
                    setProvider(e.target.value);
                    page(0);
                  }}
                >
                  <option value="">All providers</option>
                  {providers.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
                <select
                  className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                  aria-label="Category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    page(0);
                  }}
                >
                  <option value="">All categories</option>
                  {["Compute", "Database", "Storage", "Network", "Other"].map(
                    (c) => (
                      <option key={c}>{c}</option>
                    ),
                  )}
                </select>
                <Input
                  className="h-10 w-auto min-w-32 flex-1 bg-white"
                  placeholder="Service"
                  value={service}
                  onChange={(e) => {
                    filter(e.target.value);
                    page(0);
                  }}
                />
                <Input
                  className="h-10 w-auto min-w-32 flex-1 bg-white"
                  placeholder="Region"
                  value={region}
                  onChange={(e) => {
                    place(e.target.value.trim());
                    page(0);
                  }}
                />
              </>
            )}
          </section>
          {selected.some((a) => a.status !== "ready") && (
            <p
              className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
              role="alert"
            >
              Some accounts have incomplete or stale data. Check Cloud accounts
              for details.
            </p>
          )}
          {view === 5 && (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "Resource",
                      "Provider",
                      "Category",
                      "Service",
                      "Type",
                      "Region",
                      "Account",
                      "State",
                    ].map((h) => (
                      <TableHead className="px-3 text-slate-600" key={h}>
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resources.map((r) => (
                    <TableRow
                      key={[r.account, r.region, r.service, r.id].join(":")}
                    >
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.name}
                        <br />
                        <span className="text-xs text-muted-foreground">
                          {r.id}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.provider}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.category}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.service}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.kind}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.region}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.account}
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal break-words">
                        {r.state}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {!resources.length && (
                <p className="text-sm leading-relaxed text-slate-600">
                  No matching resources in the current snapshot.
                </p>
              )}
              <section className="flex flex-wrap items-center gap-3">
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  disabled={!offset}
                  onClick={() => page(offset - 50)}
                >
                  Previous
                </Button>
                Page {1 + offset / 50}
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  disabled={!more}
                  onClick={() => page(offset + 50)}
                >
                  Next
                </Button>
              </section>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
