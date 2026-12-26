import { pageOf, recipes, tools } from "./catalog";
import { useState } from "react";
import { Choice } from "@/features/demo/Choice";
import {
  ArrowRight,
  Check,
  History,
  Rocket,
  ShieldCheck,
  Sparkles,
  DatabaseBackup,
  Cloud,
  Box,
  Network,
  Activity,
  CircleDot,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  clouds,
  currency,
  rates,
  regions,
  services,
  tasks,
  type Lab,
} from "./useLab";

type Props = {
  lab: Lab;
  go: (page: number) => void;
  projects: string[];
  provider: number;
  spend: number;
  savings: number[];
};
const panel =
  "min-w-0 gap-4 rounded-2xl border border-border bg-white p-5 shadow-xs ring-0 sm:p-6";
export function Summary({ lab, go, spend, savings, provider }: Props) {
  const saved = -lab.applied
    .filter((c) => c.cost < 0 && (provider < 0 || provider === c.cloud))
    .reduce((v, c) => v + c.cost, 0);
  const actions = lab.pending.length;
  const available = savings.reduce(
    (v, c, i) => v + (provider < 0 || provider === i ? c : 0),
    0,
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[1.75fr_1fr]">
      <div className="relative isolate overflow-hidden rounded-2xl bg-linear-to-br from-[#161935] via-[#29275d] to-[#5144a9] p-6 text-white">
        <svg
          aria-hidden="true"
          viewBox="0 0 240 180"
          className="pointer-events-none absolute top-1/2 right-0 -z-10 hidden h-48 -translate-y-1/2 sm:block"
        >
          {[54, 78, 102].map((r) => (
            <circle
              key={r}
              cx="135"
              cy="90"
              r={r}
              stroke="#ffffff25"
              fill="none"
            />
          ))}
          {[
            [60, 62],
            [196, 33],
            [191, 148],
          ].map(([x, y], i) => (
            <g key={x}>
              <path
                d={`M135 90 L${x} ${y}`}
                stroke="#c4bcff"
                strokeDasharray="4 4"
              />
              <circle cx={x} cy={y} r="21" fill="#292858" stroke="#948cdf" />
              <text
                x={x}
                y={y + 3}
                textAnchor="middle"
                fontWeight="600"
                fontSize="10"
                fill="white"
              >
                {["AWS", "Azure", "GCP"][i]}
              </text>
            </g>
          ))}
          <circle cx="135" cy="90" r="28" fill="#ffffff22" />
          <circle cx="135" cy="90" r="22" fill="#fff" />
          <path
            d="M121 85l14-7 14 7-14 7z M121 91l14 7 14-7 M121 97l14 7 14-7"
            fill="none"
            stroke="#5443c7"
            strokeWidth="2.5"
          />
        </svg>
        <div className="space-y-3 sm:mr-52">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-indigo-200 uppercase">
            <Sparkles size={15} /> Cloud assistant
          </div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {actions
              ? `${actions} change${actions === 1 ? "" : "s"} awaiting review`
              : available
                ? `Save up to ${currency(available)} a month`
                : "All savings opportunities reviewed"}
          </h2>
          <p className="text-sm leading-relaxed text-indigo-100">
            {actions
              ? "Compare the impact before you approve or decline."
              : saved
                ? `${currency(saved)} in estimated monthly savings applied in the demo.`
                : "Explore spend, review risks or launch a private application."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="bg-white text-indigo-900 hover:bg-indigo-50"
              onClick={() => go(actions ? 10 : 12)}
            >
              {actions ? "Review changes" : "Ask assistant"}
              <ArrowRight />
            </Button>
            {!lab.viewer && (
              <Button
                variant="ghost"
                className="border border-white/30 text-white hover:bg-white/10 hover:text-white"
                onClick={() => go(9)}
              >
                <Rocket />
                Deploy app
              </Button>
            )}
          </div>
        </div>
      </div>
      <BudgetMeter lab={lab} spend={spend} go={go} />
    </div>
  );
}
function BudgetMeter({
  lab,
  spend,
  go,
}: {
  lab: Lab;
  spend: number;
  go?: (n: number) => void;
}) {
  const pct = Math.round((spend / lab.budget) * 100);
  const alert = spend >= (lab.budget * lab.threshold) / 100;
  return (
    <Card className={panel}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Monthly budget</h2>
        <Badge
          className={
            alert
              ? "bg-amber-50 text-amber-800"
              : "bg-emerald-50 text-emerald-800"
          }
        >
          {spend > lab.budget
            ? "Over budget"
            : alert
              ? "Near limit"
              : "On track"}
        </Badge>
      </div>
      <div>
        <strong className="text-2xl tracking-tight">{currency(spend)}</strong>
        <span className="text-sm text-slate-500">
          {" "}
          of {currency(lab.budget)}
        </span>
      </div>
      <div>
        <div
          role="meter"
          aria-label="Budget used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, pct)}
          className="relative h-2 rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full ${alert ? "bg-amber-500" : "bg-teal-500"}`}
            style={{ width: Math.min(100, pct) + "%" }}
          />
          <span
            className="absolute -top-1 h-4 w-0.5 bg-slate-700"
            style={{ left: lab.threshold + "%" }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {pct}% used · All providers · Alert at {lab.threshold}%
        </p>
      </div>
      {go && (
        <Button
          variant="link"
          className="h-auto justify-start px-0"
          onClick={() => go(11)}
        >
          View budget <ArrowRight />
        </Button>
      )}
    </Card>
  );
}
export function LabPage({
  page,
  lab,
  go,
  projects,
  provider,
  spend,
  savings,
}: Props & { page: number }) {
  const [cloud, setCloud] = useState(Math.max(0, provider)),
    [replicas, scale] = useState(2),
    [db, database] = useState(false),
    [network, setNetwork] = useState(32);
  const [prompt, setPrompt] = useState(""),
    [saved, save] = useState(false);
  const [questions, remember] = useState<string[]>([]);
  function ask(value: string) {
    if (prompt && prompt !== value)
      remember([prompt, ...questions.filter((q) => q !== prompt)].slice(0, 6));
    setPrompt(value);
  }
  const price = rates[cloud] * replicas + (db ? 45 : 0);
  const delta = lab.applied.reduce((v, c) => v + c.cost, 0);
  const host = clouds[cloud];
  const selection = (
    <label className="grid gap-1.5 text-sm font-medium">
      Target provider
      <Choice
        label="Target provider"
        value={cloud}
        onChange={(v) => setCloud(+v)}
        options={clouds.map((label, i) => ({
          label,
          value: i,
          hint: regions[i] + (page === 9 ? " · " + services[i] : ""),
        }))}
      />
    </label>
  );
  const conflict = lab.active.some(
    (c) => c.cloud === cloud && c.network === network,
  );
  const [name, setName] = useState("checkout-api");
  const duplicate = lab.active.some(
    (c) => c.kind === "Deploy" && c.name === name && c.cloud === cloud,
  );
  const propose = (d: Parameters<Lab["submit"]>[0]) => {
    lab.submit(d);
    go(10);
  };
  if (page === 9)
    return (
      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card className={panel}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Rocket size={19} /> Private container application
          </h2>
          <form
            className="grid gap-4 text-sm sm:grid-cols-2 [&_label]:grid [&_label]:gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (duplicate || conflict || lab.viewer) return;
              propose({
                kind: "Deploy",
                database: db,
                name,
                cloud,
                cost: price,
                network,
                project: String(new FormData(e.currentTarget).get("project")),
                detail: `${services[cloud]} · ${regions[cloud]} · ${replicas} replicas · 10.${network}.0.0/16${db ? " · PostgreSQL" : ""}`,
              });
            }}
          >
            <label>
              Service name
              <Input
                required
                pattern={"[a-z][a-z0-9\\x2d]{1,39}"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Project
              <Choice
                label="Project"
                name="project"
                options={projects.map((label) => ({ label, value: label }))}
              />
            </label>
            {selection}
            <label>
              Private network
              <Choice
                label="Private network"
                value={network}
                onChange={(v) => setNetwork(+v)}
                options={[32, 64, 96, 128].map((n) => {
                  const used = lab.active.some(
                    (c) => c.cloud === cloud && c.network === n,
                  );
                  return {
                    value: n,
                    label: "10." + n + ".0.0/16",
                    hint: used ? "Reserved by another request" : "Available",
                    disabled: used,
                  };
                })}
              />
            </label>
            <label>
              Replicas · {replicas}
              <input
                type="range"
                min={1}
                max={10}
                value={replicas}
                onChange={(e) => scale(+e.target.value)}
                className="accent-indigo-600"
              />
            </label>
            <label>
              Database
              <Choice
                label="Database"
                value={Number(db)}
                onChange={(v) => database(v === "1")}
                options={[
                  { value: 0, label: "None", hint: "Application only" },
                  {
                    value: 1,
                    label: "Private PostgreSQL",
                    hint: "Daily backups · +$45/month",
                  },
                ]}
              />
            </label>
            {(conflict || duplicate) && (
              <p role="alert" className="text-rose-700 sm:col-span-2">
                {conflict
                  ? "Choose an unused private network."
                  : "This service name is taken."}
              </p>
            )}
            <Button
              className="sm:col-span-2"
              type="submit"
              disabled={lab.viewer || duplicate || conflict}
            >
              {lab.viewer ? "Viewer access" : "Request approval"}
              <ArrowRight />
            </Button>
          </form>
        </Card>
        <Card className={panel}>
          <h2 className="font-semibold">Deployment preview</h2>
          {[
            [Cloud, host + " · " + regions[cloud]],
            [Network, `10.${network}.1.0/24 + 10.${network}.2.0/24`],
            [Box, services[cloud] + " · " + replicas + " replicas"],
            [ShieldCheck, "Private ingress · Port 8080"],
            ...(db
              ? [[DatabaseBackup, "Encrypted PostgreSQL · Daily backup"]]
              : []),
          ].map(([Icon, text]) => {
            const Mark = Icon as typeof Cloud;
            return (
              <div
                key={String(text)}
                className="flex items-center gap-3 text-sm"
              >
                <Mark size={18} className="text-indigo-600" />
                {String(text)}
              </div>
            );
          })}
          <p className="border-t pt-4 text-sm">
            Estimated monthly cost{" "}
            <strong className="float-right" aria-live="polite">
              {currency(price)}
            </strong>
          </p>
          <p className="text-xs text-slate-500">
            Simulation only. No infrastructure will be provisioned.
          </p>
        </Card>
      </div>
    );
  if (page === 10)
    return (
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card className={panel}>
          <h2 className="font-semibold">
            Change requests · {lab.pending.length} pending
          </h2>
          <p className="text-sm text-slate-600">
            Preview the reviewer role as Sarah. Decisions affect this demo only.
          </p>
          {!lab.changes.length && (
            <Button variant="outline" onClick={() => go(9)}>
              Explore a deployment <ArrowRight />
            </Button>
          )}
          {lab.changes.map((c) => (
            <div key={c.id} className="space-y-3 border-t pt-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="mr-auto break-all">
                  #{c.id} · {c.name}
                </strong>
                <Badge variant="secondary">{c.status}</Badge>
              </div>
              <p>
                {clouds[c.cloud]} · {c.kind} · {c.cost > 0 ? "+" : ""}
                {currency(c.cost)}/mo
              </p>
              <p className="text-slate-500">{c.detail}</p>
              {c.status === "Pending" && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      !!c.sourceId &&
                      !lab.applied.some((a) => a.id === c.sourceId)
                    }
                    onClick={() => lab.decide(c, "Applied")}
                  >
                    <Check />
                    Approve simulation
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => lab.decide(c, "Declined")}
                  >
                    Decline
                  </Button>
                </div>
              )}
              {c.status === "Applied" && (
                <Button
                  variant="outline"
                  disabled={
                    lab.dependent(c.id) ||
                    lab.assets["request-" + c.id]?.config.protected
                  }
                  onClick={() => lab.decide(c, "Rolled back")}
                >
                  {lab.dependent(c.id)
                    ? "Remove migration target first"
                    : lab.assets["request-" + c.id]?.config.protected
                      ? "Deletion protected"
                      : "Roll back"}
                </Button>
              )}
            </div>
          ))}
        </Card>
        <Card className={panel}>
          <h2 className="flex gap-2 font-semibold">
            <History size={19} />
            Activity history
          </h2>
          <p className="text-sm">Monthly impact · {currency(delta)}</p>
          <ol aria-live="polite" className="space-y-4 text-sm text-slate-600">
            {[
              ...lab.events,
              "Provider inventory synchronized",
              "Daily backup verified",
            ].map((e, i) => (
              <li key={i} className="flex items-start gap-2 break-all">
                <CircleDot size={14} className="mt-1 shrink-0 text-teal-600" />
                {e}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    );
  if (page === 11)
    return (
      <div className="grid gap-5 md:grid-cols-2">
        <BudgetMeter lab={lab} spend={spend} />
        <Card className={panel}>
          <h2 className="font-semibold">Budget alerts</h2>
          <form
            className="grid gap-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              lab.saveBudget(Number(d.get("limit")), Number(d.get("percent")));
              save(true);
            }}
            onChange={() => save(false)}
          >
            <label>
              Monthly limit in USD
              <Input
                name="limit"
                type="number"
                required
                min="1"
                max="10000000"
                defaultValue={lab.budget}
              />
            </label>
            <label>
              Alert threshold (%)
              <Input
                name="percent"
                type="number"
                required
                min={1}
                max={100}
                defaultValue={lab.threshold}
              />
            </label>
            <p>
              Projected next month after approved changes ·{" "}
              {currency(spend + delta)}
            </p>
            <Button type="submit" disabled={lab.viewer}>
              {lab.viewer ? "Viewer access" : "Save budget"}
            </Button>
            {saved && (
              <p role="status">
                Demo budget updated. Alerts appear on the overview.
              </p>
            )}
          </form>
        </Card>
      </div>
    );
  if (page === 12) {
    const shortcuts: [RegExp, string][] = [
      [/\b(vm|ec2|virtual machine|compute engine)\b/i, "Virtual machines"],
      [/\b(sql|query|schema)\b/i, "Database studio"],
      [/\b(k8s|eks|aks|gke|kubernetes|pods?)\b/i, "Kubernetes"],
      [/\b(files?|s3|blob|bucket|upload)\b/i, "Storage explorer"],
      [/\b(ssh|terminal|shell)\b/i, "Cloud shell"],
      [/\b(gitlab|github|pipeline|source code)\b/i, "Source deployments"],
      [/\b(logs?|traces?|timeout|503)\b/i, "Logs and traces"],
      [/\b(terraform|opentofu|architecture)\b/i, "Architecture designer"],
      [/\b(iam|permission|policy)\b/i, "Policy simulator"],
      [/\b(price|prices|pricing)\b/i, "Price comparison"],
      [/\b(deploy|plan|build)\b/i, "AI planner"],
    ];
    const topic =
      shortcuts.find(([r]) => r.test(prompt))?.[1] ??
      [...tools.map((t) => t[0]), ...recipes.map((r) => r.title)].find((t) =>
        prompt.toLowerCase().includes(t.toLowerCase()),
      );
    const context =
      lab.applied.find((c) =>
        prompt.toLowerCase().includes(c.name.toLowerCase()),
      ) ??
      (/\b(it|that app|its)\b/i.test(prompt)
        ? lab.applied.find((c) =>
            questions[0]?.toLowerCase().includes(c.name.toLowerCase()),
          )
        : undefined);
    const explanation =
      tools.find((t) => t[0] === topic)?.[1] ??
      recipes.find((r) => r.title === topic)?.native.join(" · ");
    const best = savings.indexOf(Math.max(...savings));
    const match = /budget|limit|forecast/i.test(prompt)
      ? 11
      : /deploy|launch|container/i.test(prompt)
        ? 9
        : /recover|backup|health/i.test(prompt)
          ? 13
          : /risk|public|security/i.test(prompt)
            ? 5
            : /cost|sav|spend|optim/i.test(prompt)
              ? 4
              : -1;
    const answers: Record<number, string> = {
      11: `The monthly limit is ${currency(lab.budget)}. Approved changes bring projected spend to ${currency(spend + delta)}.`,
      9: "Choose a project and compare the cost of a private container with or without PostgreSQL.",
      13: "Daily snapshots are available. Test a restore in an isolated network before switching traffic.",
      5: lab.applied.some((c) => c.kind === "Secure")
        ? "The storage access change has been applied."
        : "Review anonymous access to Azure storage before restricting it.",
      4: savings[best]
        ? `${clouds[best]} has the largest remaining opportunity. ${tasks[best]} to save an estimated ${currency(savings[best])} per month.`
        : "All sample savings have been applied.",
    };
    return (
      <Card className={panel}>
        <div className="flex items-center gap-2 font-semibold">
          <Sparkles className="text-indigo-600" /> Cloud assistant{" "}
          <Badge variant="secondary">Guided demo</Badge>
        </div>
        <p className="text-sm text-slate-600">
          Explore the organization using sample data. Questions stay in this
          browser.
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            "Where can I save?",
            "Check my budget",
            "Review security",
            "Launch an app",
            "Test a backup",
            "Plan a VM",
            "Investigate 503 errors",
          ].map((q) => (
            <Button variant="outline" key={q} onClick={() => ask(q)}>
              {q}
            </Button>
          ))}
        </div>
        {questions.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm">
              Previous questions
            </summary>
            {questions.map((q) => (
              <Button
                className="max-w-full whitespace-normal break-all"
                key={q}
                variant="ghost"
                onClick={() => ask(q)}
              >
                {q}
              </Button>
            ))}
          </details>
        )}
        {prompt && (
          <div
            className="grid gap-4 rounded-xl bg-indigo-50 p-5 text-sm"
            aria-live="polite"
          >
            <b>{prompt}</b>
            {context && (
              <div className="grid gap-2 rounded-lg border bg-background p-3 text-foreground">
                <strong>
                  {context.name} · {clouds[context.cloud]}
                </strong>
                <p>
                  Request #{context.id} · {context.project || "Shared"} ·{" "}
                  {currency(context.cost)}/month ·{" "}
                  {lab.settings["app." + context.id + ".health"] === "Failed"
                    ? "Service timeout"
                    : lab.assets["request-" + context.id]?.state ||
                      context.status}
                </p>
                <p>{context.detail}</p>
                <Button variant="outline" onClick={() => go(10)}>
                  Inspect approval history
                </Button>
              </div>
            )}
            <p>
              {topic
                ? explanation
                : (answers[match] ??
                  (context
                    ? "Review the approved configuration above."
                    : "I couldn't match that request. Search all services by provider or task."))}
            </p>
            {topic || match < 0 ? (
              <Button
                className="w-fit"
                onClick={() => go(topic ? pageOf(topic) : 16)}
              >
                Open {topic ?? "all services"}
                <ArrowRight />
              </Button>
            ) : (
              <Button className="w-fit" onClick={() => go(match)}>
                Open{" "}
                {
                  (
                    {
                      11: "budgets",
                      9: "deployments",
                      13: "recovery",
                      5: "security",
                      4: "recommendations",
                    } as Record<number, string>
                  )[match]
                }
                <ArrowRight />
              </Button>
            )}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(String(new FormData(e.currentTarget).get("question")));
            e.currentTarget.reset();
          }}
        >
          <Input
            name="question"
            aria-label="Question"
            placeholder="Ask about your cloud…"
            maxLength={180}
            required
          />
          <Button type="submit">Ask</Button>
        </form>
      </Card>
    );
  }
  return (
    <Card className={panel}>
      <h2 className="flex gap-2 font-semibold">
        <Activity size={20} /> Backup and recovery
      </h2>
      {selection}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          "Production database",
          "Latest backup · 02:00 UTC",
          "Isolated recovery target",
        ].map((name, i) => (
          <div className="rounded-xl border p-4 text-sm" key={name}>
            <DatabaseBackup size={20} className="mb-3 text-indigo-600" />
            {name}
            <p className="mt-2 text-teal-700">
              {i === 0
                ? "Healthy"
                : i === 1
                  ? "Verified"
                  : lab.applied.some(
                        (c) => c.cloud === cloud && c.kind === "Recover",
                      )
                    ? "Restore verified"
                    : "Ready"}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm">
        Simulate restoring a copy in {regions[cloud]}. Production traffic stays
        on the original database.
      </p>
      {lab.active.some((c) => c.cloud === cloud && c.kind === "Recover") ? (
        <Button onClick={() => go(10)}>View recovery request</Button>
      ) : (
        <Button
          disabled={lab.viewer}
          onClick={() =>
            propose({
              kind: "Recover",
              cloud,
              cost: 0,
              name: "Restore database copy",
              detail:
                "02:00 UTC backup · Isolated restore and checksum comparison",
            })
          }
        >
          Request recovery drill
        </Button>
      )}
    </Card>
  );
}
