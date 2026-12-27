import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { type StudioProps, Pick, panel } from "./Plans";
import { clouds, currency } from "./useLab";
import { pageOf } from "./catalog";

export function Scenarios({ title, lab, go }: StudioProps) {
  const [source, choose] = useState("AWS"),
    [role, setRole] = useState("Viewer"),
    [action, select] = useState("Read inventory"),
    [index, step] = useState(0),
    [query, search] = useState(""),
    [level, filter] = useState("All"),
    [hours, change] = useState(730),
    [discount, plan] = useState("On demand"),
    [trace, show] = useState("");
  if (title === "Workspace settings")
    return (
      <Card className={panel}>
        <b>Local workspace</b>
        <p className="text-sm">
          Reorder the overview cards here or drag them on the dashboard.
        </p>
        {lab.widgets.map((w, i) => (
          <div className="flex flex-wrap items-center gap-2 text-sm" key={w}>
            <span className="mr-auto">
              {
                [
                  "Discovered resources",
                  "Cloud spend",
                  "Potential savings",
                  "Pending approvals",
                ][w]
              }
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => lab.moveWidget(i, i - 1)}
              disabled={lab.viewer || i === 0}
            >
              Move up
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => lab.moveWidget(i, i + 1)}
              disabled={lab.viewer || i === 3}
            >
              Move down
            </Button>
          </div>
        ))}
        <p className="text-sm leading-relaxed">
          Projects, approvals, preferences and notes are saved in this browser.
          Open this demo in two tabs to share updates. The latest edit wins.
          Uploads and scratch tools are temporary. Reset clears demo progress.
        </p>
        <Button variant="outline" disabled={lab.viewer} onClick={lab.layout}>
          {lab.compact ? "Use detailed catalog" : "Use compact catalog"}
        </Button>
        <Button variant="secondary" onClick={() => go(16)}>
          Explore favorites · {lab.pinned.length}
        </Button>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            lab.note(String(new FormData(e.currentTarget).get("note")));
            e.currentTarget.reset();
          }}
        >
          <Input
            name="note"
            aria-label="Workspace note"
            placeholder="Sample note · No personal information"
            maxLength={240}
            required
            disabled={lab.viewer}
          />
          <Button type="submit" disabled={lab.viewer}>
            Add note
          </Button>
        </form>
        {lab.notes.map((n, i) => (
          <p className="break-words rounded-xl bg-slate-50 p-3 text-sm" key={i}>
            {n}
          </p>
        ))}
      </Card>
    );
  if (title === "Logs and traces") {
    const events = [
      [
        "ERROR",
        "GET /orders · 503",
        "req-318",
        "Gateway 5 ms → Orders API 15 ms → Database connection timeout 1180 ms",
      ],
      ["INFO", "GET /health · 200", "req-319", "Gateway 3 ms → API 9 ms"],
      [
        "WARN",
        "GET /search · 200",
        "req-320",
        "Gateway 6 ms → Cache miss → Query 470 ms",
      ],
      ...lab.events.map((v, i) => [
        "INFO",
        v,
        "audit-" + i,
        "Demo workspace event · " + v,
      ]),
    ].filter(
      (r) =>
        (level === "All" || r[0] === level) &&
        r.join(" ").toLowerCase().includes(query.toLowerCase()),
    );
    return (
      <Card className={panel}>
        <Pick
          name="Severity"
          options={["All", "ERROR", "WARN", "INFO"]}
          value={level}
          change={filter}
        />
        <Input
          aria-label="Search logs"
          value={query}
          placeholder="Search by request, service or message"
          onChange={(e) => search(e.target.value)}
        />
        {events.length === 0 && <p>No matching events</p>}
        {events.map(([l, msg, id, t]) => (
          <button
            key={id}
            className="cursor-pointer break-all rounded-lg bg-slate-50 p-3 text-left font-mono text-xs hover:bg-indigo-50"
            onClick={() => show(t)}
          >
            {l} · {id} · {msg}
          </button>
        ))}
        {trace && (
          <p className="rounded-lg bg-indigo-50 p-4 text-sm">{trace}</p>
        )}
        <Button onClick={() => go(pageOf("Incident response"))}>
          Investigate sample outage
        </Button>
      </Card>
    );
  }
  if (title === "Policy simulator") {
    const rules: Record<string, string[]> = {
      Viewer: ["Read inventory"],
      Developer: ["Read inventory", "Deploy application"],
      "Backup operator": ["Read inventory", "Restore backup"],
      Administrator: [
        "Read inventory",
        "Deploy application",
        "Restore backup",
        "Manage access",
      ],
    };
    const allowed = rules[role].includes(action);
    return (
      <Card className={panel}>
        <p>Evaluate a sample role policy without changing anyone’s access.</p>
        <Pick
          name="Principal role"
          options={Object.keys(rules)}
          value={role}
          change={setRole}
        />
        <Pick
          name="Requested action"
          value={action}
          options={rules.Administrator}
          change={select}
        />
        <strong
          role="status"
          className={allowed ? "text-teal-700" : "text-amber-800"}
        >
          {allowed ? "Allowed by sample role" : "Denied · No matching grant"}
        </strong>
        <code className="break-all text-sm">
          {JSON.stringify({ role, allow: rules[role] }, null, 2)}
        </code>
        <Button onClick={() => go(pageOf("Identity lifecycle"))}>
          Review identity changes
        </Button>
      </Card>
    );
  }
  if (title === "Price comparison") {
    const factor =
      discount === "Spot" ? 0.42 : discount === "One year" ? 0.72 : 1;
    return (
      <Card className={panel}>
        <p>
          Sample rates for 4 vCPU and 16 GB. Excludes storage, tax, discounts
          outside this example and network charges.
        </p>
        <label>
          Usage hours · {hours}
          <input
            type="range"
            min={1}
            max={744}
            value={hours}
            onChange={(e) => change(+e.target.value)}
            className="w-full accent-indigo-600"
          />
        </label>
        <Pick
          name="Pricing model"
          value={discount}
          options={["On demand", "One year", "Spot"]}
          change={plan}
        />
        {clouds.map((c, i) => {
          const r = [0.192, 0.205, 0.175][i];
          return (
            <div key={c}>
              <div className="flex justify-between text-sm">
                <span>
                  {c} · ${(r * factor).toFixed(3)}/h
                </span>
                <b>{currency(r * hours * factor)}/mo</b>
              </div>
              <div
                className="mt-2 h-2 rounded bg-indigo-500"
                style={{ width: (r * factor * hours) / 1.55 + "%" }}
              />
            </div>
          );
        })}
        <Button onClick={() => go(pageOf("Virtual machines"))}>
          Configure a virtual machine
        </Button>
      </Card>
    );
  }
  const recovery = title === "Recovery runbook";
  const steps = recovery
    ? [
        "Select a verified snapshot",
        "Replicate to a standby",
        "Restore the VM and data",
        "Verify health and checksums",
        "Switch private DNS",
        "Fail back to primary",
      ]
    : [
        "Acknowledge HTTP 503",
        "Trace the database timeout",
        "Roll back the connection pool change",
        "Check service health",
        "Close incident",
      ];
  const destination = clouds[(clouds.indexOf(source) + 1) % 3];
  return (
    <Card className={panel}>
      <Pick
        name="Primary cloud"
        options={clouds}
        value={source}
        change={(v) => {
          choose(v);
          step(0);
        }}
      />
      <p>
        {recovery
          ? "Standby · " + destination + " · Sample recovery point age 5 min"
          : "Sample incident · Orders API · Elevated 503 errors"}
      </p>
      {steps.map((s, i) => (
        <div
          key={s}
          className="flex items-center justify-between gap-2 border-b border-border py-2 text-sm"
        >
          <span>
            {i + 1}. {s}
          </span>
          <b className={i < index ? "text-teal-700" : "text-slate-500"}>
            {i < index ? "✓ Verified" : i === index ? "Next" : "Waiting"}
          </b>
        </div>
      ))}
      <p role="status">
        {recovery
          ? "Simulated routing · " +
            (index === 5 ? destination : source) +
            " · Elapsed " +
            index * 2 +
            " min"
          : index >= 4
            ? "Healthy · HTTP 200"
            : "Investigating · HTTP 503"}
      </p>
      {index < steps.length ? (
        <Button disabled={lab.viewer} onClick={() => step(index + 1)}>
          {steps[index]}
        </Button>
      ) : (
        <Button onClick={() => step(0)}>Run again</Button>
      )}
    </Card>
  );
}
