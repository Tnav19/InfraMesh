"use client";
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
import { RefreshCw, ShieldCheck } from "lucide-react";

import { Props, Review, Event, money, date, errorText } from "./model";
export function Queue({ props, admin }: { props: Props; admin: boolean }) {
  const { api, org } = props;
  const base = "orgs/" + org.id;
  const [requests, set] = useState<Review[]>([]),
    [events, log] = useState<Event[]>([]),
    [audit, mode] = useState(false),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [revision, refresh] = useState(0),
    [loaded, ready] = useState(false);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        if (audit) {
          const v = await api<Event[]>(base + "/audit-logs");
          if (active) log(v);
        } else {
          const v = await api<Review[]>(base + "/approvals");
          if (active) set(v);
        }
        if (active) {
          ready(true);
          timer = setTimeout(load, 4000);
        }
      } catch (e) {
        if (active) {
          fail(errorText(e));
          set([]);
          log([]);
        }
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, audit, base, revision]);
  async function decide(r: Review, decision: string, note: string) {
    wait(true);
    fail("");
    try {
      await api(base + "/approvals/" + r.id, "PATCH", { decision, note });
      refresh((i) => i + 1);
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-wrap items-center gap-3 gap-2 [&>button:last-child]:ml-auto">
        <Button
          variant="outline"
          className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
          aria-pressed={!audit}
          onClick={() => mode(false)}
        >
          <ShieldCheck size={17} />
          Requests
        </Button>
        {admin && (
          <Button
            variant="outline"
            className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
            aria-pressed={audit}
            onClick={() => mode(true)}
          >
            Audit log
          </Button>
        )}
        <Button
          variant="outline"
          className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
          onClick={() => {
            fail("");
            refresh((i) => i + 1);
          }}
        >
          <RefreshCw size={15} />
          Refresh
        </Button>
      </section>
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {error}
        </p>
      )}
      {audit ? (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-3 text-slate-600">Time</TableHead>
                <TableHead className="px-3 text-slate-600">Actor</TableHead>
                <TableHead className="px-3 text-slate-600">Action</TableHead>
                <TableHead className="px-3 text-slate-600">Event</TableHead>
                <TableHead className="px-3 text-slate-600">Request</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="px-3 py-3 whitespace-normal break-words">
                    {date(e.created_at)}
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal break-words">
                    {e.name || "Worker"}
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal break-words">
                    {e.tool}
                    {e.target && (
                      <code className="mt-1 block break-all text-xs text-muted-foreground">
                        {e.target}
                      </code>
                    )}
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal break-words">
                    {e.event}
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal break-words">
                    {e.request_id?.slice(0, 8)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <>
          {!requests.length && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              {loaded ? "No change requests to show." : "Loading requests…"}
            </Card>
          )}
          {requests.map((r) => {
            const p = r.proposal,
              b = p.before;
            return (
              <Card
                className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6 review"
                key={r.id}
              >
                <section className="flex flex-wrap items-center gap-3">
                  <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                    {r.action === "budget"
                      ? "Monthly budget · " + (p.project || "Organization")
                      : (r.action === "stop" ? "Stop" : "Start") +
                        " sandbox instance · " +
                        b.provider}
                  </h2>
                  <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
                    {r.status}
                  </Badge>
                </section>
                <span className="text-xs text-muted-foreground">
                  {r.author} · {date(r.created_at)} · {r.id.slice(0, 8)}
                </span>
                {r.action === "budget" ? (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {b.cents
                      ? money(b.cents) + " at " + b.threshold + "%"
                      : "No existing budget"}{" "}
                    → {money(p.cents!)} at {p.threshold}%
                  </p>
                ) : (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {b.account} · {p.region} · {b.name} · {p.resource_id} ·{" "}
                    {b.state}
                  </p>
                )}
                <p className="text-sm leading-relaxed text-slate-600">
                  {r.reason}
                </p>
                {r.status === "pending" && (
                  <>
                    <span className="text-xs text-muted-foreground">
                      Expires {date(r.expires_at)}
                      {r.mine ? " · Waiting for a different administrator" : ""}
                    </span>
                    {(r.mine || admin) && (
                      <form
                        className="flex flex-wrap items-center gap-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const action = (
                            (e.nativeEvent as SubmitEvent)
                              .submitter as HTMLButtonElement
                          )?.value;
                          if (action)
                            void decide(
                              r,
                              action,
                              String(new FormData(e.currentTarget).get("note")),
                            );
                        }}
                      >
                        <Input
                          className="h-10 w-auto min-w-32 flex-1 bg-white"
                          name="note"
                          placeholder="Decision reason"
                          required
                          maxLength={500}
                        />
                        {r.mine ? (
                          <Button
                            type="submit"
                            variant="ghost"
                            className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                            value="cancel"
                            disabled={busy}
                          >
                            Cancel request
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="submit"
                              value="approve"
                              className="cursor-pointer h-10 px-4 shadow-xs"
                              disabled={busy}
                            >
                              Approve
                            </Button>
                            <Button
                              type="submit"
                              variant="ghost"
                              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                              value="reject"
                              disabled={busy}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </form>
                    )}
                  </>
                )}
                {r.decision_note && (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {r.decided_by || r.author} · {r.decision_note}
                  </p>
                )}
                {r.result && (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {r.result}
                  </p>
                )}
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}
