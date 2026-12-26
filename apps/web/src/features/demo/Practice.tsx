import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { download, Pick, input } from "./Plans";
import { clouds, currency, type Lab } from "./useLab";

type Message = {
  id: number;
  amount: number;
  attempts: number;
  status: "Queued" | "Dead letter" | "Delivered";
};
type Ticket = { id: number; subject: string; priority: string; state: string };
function exportJSON(name: string, value: unknown) {
  download(
    name + ".json",
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
}
export function Practice({ lab, area }: { lab: Lab; area: string }) {
  const [filter, set] = useState("");
  const [choice, select] = useState("");
  const s = lab.settings;
  if (area === "Activity") {
    const rows = lab.events.filter((e) =>
      e.toLowerCase().includes(filter.toLowerCase()),
    );
    return (
      <>
        <Input
          aria-label="Search activity"
          placeholder="Filter events"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <p>{rows.length} matching events</p>
        <div className="max-h-72 overflow-y-auto">
          {rows.map((e, i) => (
            <p key={i} className="border-b py-2 text-sm break-all">
              {e}
            </p>
          ))}
        </div>
        <Button onClick={() => exportJSON("activity", rows)}>
          Download activity
        </Button>
      </>
    );
  }
  if (area === "Chargeback") {
    const allocations = lab.applied.map((a) => ({
      ...a,
      tag: lab.assets["request-" + a.id]?.config.tag || a.project || "Shared",
    }));
    const projects = [
      "All projects",
      ...new Set(lab.applied.map((a) => a.project || "Shared")),
    ];
    const selected = choice || projects[0];
    const rows = allocations.filter(
      (a) =>
        (selected === projects[0] || (a.project || "Shared") === selected) &&
        a.tag.toLowerCase().includes(filter.trim().toLowerCase()),
    );
    const total = rows.reduce((n, a) => n + a.cost, 0);
    return (
      <>
        <Pick
          name="Allocation project"
          value={selected}
          options={projects}
          change={select}
        />
        <p className="text-sm">
          Monthly impact of approved changes only. Negative amounts represent
          estimated savings.
        </p>
        <Input
          aria-label="Owner tag filter"
          placeholder="Filter by owner tag"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <strong>{currency(total)} / month</strong>
        {clouds.map((c, i) => (
          <div key={c} className="flex justify-between border-b pb-2">
            {c}
            <b>
              {currency(
                rows
                  .filter((r) => r.cloud === i)
                  .reduce((n, r) => n + r.cost, 0),
              )}
            </b>
          </div>
        ))}
        {rows.map((a) => (
          <p className="break-all text-sm" key={a.id}>
            {a.project || "Shared"} · {a.name} · {currency(a.cost)} · Tag{" "}
            {a.tag}
          </p>
        ))}
        <Button
          disabled={!rows.length}
          onClick={() => exportJSON("chargeback", rows)}
        >
          Download allocation
        </Button>
      </>
    );
  }
  if (area === "Support") {
    const tickets: Ticket[] = JSON.parse(s.tickets || "[]");
    const priority = choice || "Normal";
    function save(list: Ticket[], event: string) {
      lab.save({ tickets: JSON.stringify(list) }, event);
    }
    return (
      <>
        <p className="text-sm">
          Practice with sample issues only. Tickets stay in this browser.
        </p>
        <Pick
          name="Ticket priority"
          value={priority}
          options={["Normal", "High", "Urgent"]}
          change={select}
        />
        <Input
          maxLength={100}
          aria-label="Issue summary"
          placeholder="Describe a sample issue"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <Button
          disabled={lab.viewer || !filter.trim()}
          onClick={() => {
            save(
              [
                {
                  id: (tickets[0]?.id || 0) + 1,
                  subject: filter.trim(),
                  priority,
                  state: "Open",
                },
                ...tickets,
              ].slice(0, 30),
              "Opened " + priority + " ticket",
            );
            set("");
          }}
        >
          Create local ticket
        </Button>
        {tickets.map((t) => (
          <div
            key={t.id}
            className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm"
          >
            <span className="mr-auto break-all">
              #{t.id} · {t.subject} · {t.priority} · {t.state}
            </span>
            {["Escalated", "Closed", "Open"]
              .filter(
                (v) =>
                  v !== t.state &&
                  (t.state === "Closed" ? v === "Open" : v !== "Open"),
              )
              .map((v) => (
                <Button
                  key={v}
                  disabled={lab.viewer}
                  variant="outline"
                  onClick={() =>
                    save(
                      tickets.map((x) =>
                        x.id === t.id ? { ...t, state: v } : x,
                      ),
                      "Ticket #" + t.id + " · " + v,
                    )
                  }
                >
                  {v === "Open"
                    ? "Reopen"
                    : v === "Closed"
                      ? "Close ticket"
                      : "Escalate"}
                </Button>
              ))}
          </div>
        ))}
      </>
    );
  }
  if (area === "Events") {
    const queue: Message[] = JSON.parse(s.queue || "[]");
    const paused = s.consumer === "offline";
    const amount = Number(filter);
    function store(list: Message[], event: string) {
      lab.save({ queue: JSON.stringify(list) }, event);
    }
    const next = queue.find((m) => m.status === "Queued");
    return (
      <>
        <strong>POST /orders → orders.created → billing</strong>
        <p className="text-sm">
          Local event pipeline. Two failed delivery attempts send an event to
          the dead-letter queue.
        </p>
        <Input
          type="number"
          aria-label="Order amount"
          value={filter}
          placeholder="Order total in USD"
          onChange={(e) => set(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={
              lab.viewer ||
              !Number.isFinite(amount) ||
              amount <= 0 ||
              amount > 1000000 ||
              queue.length >= 50
            }
            onClick={() => {
              store(
                [
                  ...queue,
                  {
                    id: (queue.at(-1)?.id || 0) + 1,
                    amount,
                    status: "Queued",
                    attempts: 0,
                  },
                ],
                "Published order",
              );
              set("");
            }}
          >
            Publish order
          </Button>
          <Button
            variant="outline"
            disabled={lab.viewer}
            onClick={() =>
              lab.save(
                { consumer: paused ? "online" : "offline" },
                "Billing consumer " + (paused ? "resumed" : "paused"),
              )
            }
          >
            {paused ? "Resume consumer" : "Pause consumer"}
          </Button>
          <Button
            disabled={lab.viewer || !next}
            onClick={() =>
              store(
                queue.map((m) =>
                  m !== next
                    ? m
                    : {
                        ...m,
                        attempts: m.attempts + 1,
                        status: paused
                          ? m.attempts
                            ? "Dead letter"
                            : "Queued"
                          : "Delivered",
                      },
                ),
                paused ? "Delivery failed" : "Delivered order",
              )
            }
          >
            Process next
          </Button>
        </div>
        <output>
          Delivered total ·{" "}
          {currency(
            queue.reduce(
              (n, m) => n + (m.status === "Delivered" ? m.amount : 0),
              0,
            ),
          )}
        </output>
        {queue.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
            #{m.id} · {currency(m.amount)} · {m.status} · {m.attempts} attempts{" "}
            {m.status === "Dead letter" && (
              <Button
                variant="outline"
                disabled={lab.viewer}
                onClick={() =>
                  store(
                    queue.map((x) =>
                      x === m ? { ...x, status: "Queued", attempts: 0 } : x,
                    ),
                    "Replayed order",
                  )
                }
              >
                Replay
              </Button>
            )}
          </div>
        ))}
        <Button
          variant="outline"
          disabled={lab.viewer || !queue.some((m) => m.status === "Delivered")}
          onClick={() =>
            store(
              queue.filter((m) => m.status !== "Delivered"),
              "Archived delivered orders",
            )
          }
        >
          Clear delivered
        </Button>
      </>
    );
  }
  return <Model lab={lab} />;
}
function Model({ lab }: { lab: Lab }) {
  const [csv, edit] = useState("10,42\n20,65\n30,89\n40,108");
  const [query, ask] = useState("50");
  const rows = csv
    .trim()
    .split("\n")
    .map((line) => line.split(",").map((v) => (v.trim() ? Number(v) : NaN)));
  const mean = (i: number) => rows.reduce((n, r) => n + r[i], 0) / rows.length;
  const x = mean(0),
    y = mean(1);
  const slope =
    rows.reduce((n, r) => n + (r[0] - x) * (r[1] - y), 0) /
    rows.reduce((n, r) => n + (r[0] - x) ** 2, 0);
  const intercept = y - slope * x;
  const error = Math.sqrt(
    rows.reduce((n, r) => n + (r[1] - slope * r[0] - intercept) ** 2, 0) /
      rows.length,
  );
  const valid =
    rows.every((r) => r.length === 2 && r.every(Number.isFinite)) &&
    Number.isFinite(error);
  const model = lab.settings.fit && JSON.parse(lab.settings.fit);
  const endpoint = lab.settings.endpoint && JSON.parse(lab.settings.endpoint);
  return (
    <>
      <p>
        Fit a local linear regression. Enter one pair per line with request
        volume and cost in USD.
      </p>
      <textarea
        className={input}
        aria-label="Training samples"
        maxLength={2000}
        value={csv}
        onChange={(e) => edit(e.target.value)}
      />
      {!valid && (
        <p role="alert">
          Enter numeric pairs with at least two distinct volumes.
        </p>
      )}
      <Button
        disabled={lab.viewer || !valid}
        onClick={() =>
          lab.save(
            {
              fit: JSON.stringify({
                slope,
                intercept,
                error,
                version: (model?.version || 0) + 1,
              }),
            },
            "Fit cost model",
          )
        }
      >
        Train cost model
      </Button>
      {model && (
        <>
          <p>
            Version {model.version} · Training RMSE {model.error.toFixed(2)} USD
          </p>
          <Button
            variant="outline"
            disabled={lab.viewer || model.version === endpoint?.version}
            onClick={() =>
              lab.save(
                { endpoint: lab.settings.fit },
                "Deployed local cost model",
              )
            }
          >
            Deploy local model
          </Button>
        </>
      )}
      {endpoint && (
        <>
          <Input
            type="number"
            aria-label="Request volume"
            value={query}
            onChange={(e) => ask(e.target.value)}
          />
          <output>
            Endpoint v{endpoint.version} ·{" "}
            {query && Number(query) >= 0
              ? currency(Number(query) * endpoint.slope + endpoint.intercept)
              : "Enter a positive volume"}
          </output>
          <Button
            disabled={lab.viewer}
            variant="outline"
            onClick={() => lab.save({ endpoint: "" }, "Removed local model")}
          >
            Remove endpoint
          </Button>
        </>
      )}
    </>
  );
}
