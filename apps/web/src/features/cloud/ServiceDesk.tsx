"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fields } from "@/lib/forms";
import type { Org, Person, Directory } from "../workspace/model";
type Item = { id: string; name: string; kind: string; connection_id: string };
type Statement = {
  id: string;
  period: string;
  partner: string;
  usage_cents: number;
  total_cents: number;
  fixed_cents: number;
  markup_bps: number;
  status: string;
};
type Report = {
  receipts: {
    operation_id: string;
    resource_id: string;
    completed: string;
    action: string;
  }[];
  events: {
    id: number;
    event: string;
    recorded: string;
    severity: string;
    duration_ms: number | null;
    resource_id: string;
  }[];
  bindings: { resource_id: string; principal: string }[];
  routes: { source_id: string; active_id: string }[];
  compliance: {
    id: string;
    resource: string;
    protected: boolean;
    backup: boolean;
    owner: boolean;
    separation: boolean;
  }[];
  statements: Statement[];
};
const style = "rounded-lg border p-2 min-w-0 bg-white";
const money = (n: number) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export default function ServiceDesk({
  org,
  resources,
  accounts,
  revision,
  request,
}: {
  org: Org;
  resources: Item[];
  accounts: { id: string; name: string; provider: string }[];
  revision: number;
  request: (path: string, method: string, body: unknown) => void;
}) {
  const [page, setPage] = useState("Compliance"),
    [data, set] = useState<Report>(),
    [people, members] = useState<Person[]>([]),
    [error, fail] = useState(""),
    [version, reload] = useState(0),
    [action, select] = useState("backup"),
    [busy, wait] = useState(false);
  const base = "orgs/" + org.id;
  useEffect(() => {
    let active = true;
    api<Report>(base + "/services")
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, revision, version]);
  useEffect(() => {
    let active = true;
    if (page === "Recovery and IAM")
      api<Directory>(base + "/directory?section=team")
        .then((d) => {
          if (active) members(d.people);
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    return () => {
      active = false;
    };
  }, [base, page]);
  async function send(path: string, method: string, body: unknown) {
    wait(true);
    fail("");
    try {
      await api(base + path, method, body);
      reload((n) => n + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function label(id: string) {
    const r = resources.find((r) => r.id === id);
    const a = accounts.find((a) => a.id === r?.connection_id);
    return r ? [a?.provider, a?.name, r.name].join(" / ") : id;
  }
  const iam = action.endsWith("reader");
  return (
    <Card className="gap-4 border p-5 text-sm shadow-xs ring-0">
      <div className="flex flex-wrap gap-2">
        {[
          "Compliance",
          "Application events",
          "Recovery and IAM",
          "Reseller billing",
        ].map((p) => (
          <Button
            key={p}
            variant={page === p ? "default" : "outline"}
            onClick={() => setPage(p)}
          >
            {p}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {data && page === "Compliance" && (
        <>
          <p>
            Checks evaluate deletion protection, a data backup in the last 24
            hours, an owner tag and a second administrator. These checks do not
            certify compliance.
          </p>
          {!data.compliance.length && <p>No managed resources to assess.</p>}
          {data.compliance.map((r) => {
            const issues = [
              !r.protected && "Deletion allowed",
              !r.backup && "No recent backup",
              !r.owner && "Missing owner",
              !r.separation && "No second admin",
            ].filter(Boolean);
            return (
              <div
                key={r.id}
                className="flex flex-wrap justify-between gap-2 border-t pt-2"
              >
                <strong>{label(r.id)}</strong>
                <span
                  className={
                    issues.length ? "text-amber-800" : "text-emerald-700"
                  }
                >
                  {issues.join(" · ") || "All four checks pass"}
                </span>
              </div>
            );
          })}
        </>
      )}
      {data && page === "Application events" && (
        <>
          <p>
            Latest structured events from authenticated applications · 30 day
            retention
          </p>
          {!data.events.length && <p>No application events received.</p>}
          {data.events.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap justify-between border-t pt-2"
            >
              <strong>
                {e.severity} · {e.event}
              </strong>
              {label(e.resource_id)} · {e.duration_ms ?? "—"} ms ·{" "}
              {new Date(e.recorded).toLocaleString()}
            </div>
          ))}
        </>
      )}
      {data && page === "Recovery and IAM" && (
        <>
          <p>
            {org.sandbox
              ? "Sandbox simulation uses synthetic payloads and route records."
              : "Requires a configured service executor and explicit live authorization."}{" "}
            Reader changes require governance mode. Backup and recovery require
            provisioning on both accounts.
          </p>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              const f = fields(e);
              request("/resources/" + f.target + "/services", "POST", {
                action,
                ...(iam
                  ? { principal: f.principal }
                  : action === "backup"
                    ? {}
                    : { archive: f.archive }),
              });
            }}
          >
            <label>
              Operation{" "}
              <select
                className={style}
                value={action}
                onChange={(e) => select(e.target.value)}
              >
                {[
                  "backup",
                  "restore",
                  "failover",
                  "failback",
                  "grant-reader",
                  "revoke-reader",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              {action === "backup" || iam ? "Resource" : "Recovery target"}{" "}
              <select name="target" required className={style}>
                {resources
                  .filter((r) => iam || r.kind !== "network")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {label(r.id)}
                    </option>
                  ))}
              </select>
            </label>
            {iam ? (
              <label>
                Member{" "}
                <select className={style} name="principal" required>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.email}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              action !== "backup" && (
                <label>
                  Source backup{" "}
                  <select className={style} name="archive" required>
                    {data.receipts
                      .filter((r) => r.action === "backup")
                      .map((r) => (
                        <option value={r.operation_id} key={r.operation_id}>
                          {label(r.resource_id)} ·{" "}
                          {new Date(r.completed).toLocaleString()}
                        </option>
                      ))}
                  </select>
                </label>
              )
            )}
            <Button type="submit" disabled={!resources.length}>
              Submit for review
            </Button>
          </form>
          {data.routes.map((r) => (
            <p key={r.source_id}>
              Active route · {label(r.source_id)} → {label(r.active_id)}
            </p>
          ))}
          {data.bindings.map((r) => (
            <p key={r.resource_id + r.principal}>
              Reader · {label(r.resource_id)} ·{" "}
              {people.find((p) => p.id === r.principal)?.email ?? r.principal}
            </p>
          ))}
          {data.receipts.map((r) => (
            <p key={r.operation_id} className="border-t pt-2">
              {r.action} · {label(r.resource_id)} ·{" "}
              {new Date(r.completed).toLocaleString()}
            </p>
          ))}
        </>
      )}
      {data && page === "Reseller billing" && (
        <>
          <p>
            Closed months only. Confirm cost coverage before issuing a
            statement. Issuing records the amount internally and does not charge
            the client.
          </p>
          <form
            className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              const f = fields(e);
              void send("/statements", "POST", {
                month: f.month,
                partner: f.partner,
                markup_bps: Math.round(Number(f.rate) * 100),
                fixed_cents: Math.round(Number(f.fee) * 100),
              });
            }}
          >
            <label>
              Partner
              <Input name="partner" required maxLength={100} />
            </label>
            <label>
              Month
              <Input name="month" type="month" required />
            </label>
            <label>
              Markup %
              <Input
                name="rate"
                type="number"
                required
                defaultValue="0"
                min="0"
                max="50"
                step=".01"
              />
            </label>
            <label>
              Service fee USD
              <Input
                name="fee"
                type="number"
                required
                defaultValue="0"
                min="0"
                step=".01"
              />
            </label>
            <Button type="submit" disabled={busy}>
              Draft statement
            </Button>
          </form>
          {data.statements.map((s) => (
            <div
              className="flex flex-wrap items-center gap-2 border-t py-2"
              key={s.id}
            >
              <strong>
                {s.partner} · {s.period.slice(0, 7)} · {s.status}
              </strong>
              Usage {money(s.usage_cents)} · {s.markup_bps / 100}% · Fee{" "}
              {money(s.fixed_cents)} · Total {money(s.total_cents)}
              {s.status === "draft" &&
                ["issued", "void"].map((decision) => (
                  <Button
                    variant="outline"
                    key={decision}
                    disabled={busy}
                    onClick={() =>
                      void send("/statements/" + s.id, "PATCH", { decision })
                    }
                  >
                    {decision === "issued" ? "Issue" : "Void"}
                  </Button>
                ))}
              <a
                className="underline"
                download={s.id + ".json"}
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify(s, null, 2))
                }
              >
                Export
              </a>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}
