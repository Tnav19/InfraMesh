import { useState } from "react";
import { Activity, ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Choice } from "./Choice";
import { clouds, currency, type Lab } from "./useLab";

const panel = "min-w-0 gap-4 border border-border p-5 shadow-xs ring-0";
const permissions: Record<string, string> = {
  Viewer: "Browse inventory and operational status.",
  "Cloud Engineer": "Request infrastructure changes for independent approval.",
  "FinOps Analyst": "Analyze spending, allocations and budget alerts.",
  "Security Analyst": "Review access risks and security findings.",
  Admin: "Manage members and review infrastructure changes.",
};

export function Access({ lab }: { lab: Lab }) {
  const [person, select] = useState("Michael");
  const [role, choose] = useState(lab.roles[person]);
  const [message, tell] = useState("");
  return (
    <Card className={panel}>
      <h2 className="flex items-center gap-2 font-semibold">
        <ShieldCheck size={18} />
        Preview access changes
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm">
          Team member
          <Choice
            label="Team member"
            value={person}
            onChange={(name) => {
              select(name);
              choose(lab.roles[name]);
              tell("");
            }}
            options={Object.keys(lab.roles).map((name) => ({
              label: name,
              value: name,
              hint: lab.roles[name],
            }))}
          />
        </label>
        <label className="grid gap-2 text-sm">
          New role
          <Choice
            label="New role"
            value={role}
            onChange={(v) => {
              choose(v);
              tell("");
            }}
            options={Object.keys(permissions).map((label) => ({
              value: label,
              label,
            }))}
          />
        </label>
      </div>
      <p className="text-sm text-slate-600">{permissions[role]}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={lab.roles[person] === role}
          onClick={() => {
            lab.assign(person, role);
            tell(person + " is now a " + role + " in this demo.");
          }}
        >
          Apply demo role
        </Button>
        <span role="status" className="text-sm text-teal-700">
          {message}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        The owner and designated reviewer stay fixed so you can finish the
        approval walkthrough. No invitations are sent.
      </p>
    </Card>
  );
}

export function Monitoring({
  lab,
  spend,
  go,
}: {
  lab: Lab;
  spend: number;
  go: (target: number) => void;
}) {
  const deployed = lab.applied.filter((c) => c.kind === "Deploy");
  const alerts = [
    ...(spend >= (lab.threshold * lab.budget) / 100
      ? [
          {
            name: "Budget threshold reached",
            detail:
              currency(spend) +
              " spent against " +
              currency(lab.budget) +
              " · " +
              lab.threshold +
              "% threshold",
            target: 11,
            action: "Review budget",
          },
        ]
      : []),
    ...(!lab.applied.some((c) => c.kind === "Secure")
      ? [
          {
            name: "Azure storage access",
            detail:
              "Anonymous reads are enabled in the sample storage account.",
            target: 5,
            action: "Review access",
          },
        ]
      : []),
  ];
  return (
    <>
      <p className="text-sm text-slate-600">
        Simulated service checks and active findings across your organization.
        Acknowledging an alert records your review and keeps it visible until
        the cause is resolved.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {clouds.map((name, i) => {
          const data = [
            [65, 70, 64, 59, 81, 92, 83, 71, 64, 58, 65, 60],
            [49, 51, 60, 80, 90, 92, 84, 75, 66, 54, 55, 51],
            [35, 40, 37, 35, 33, 49, 55, 47, 50, 43, 40, 42],
          ][i];
          const scale = (v: number) => Math.round(v * (lab.viewer ? 0.8 : 1));
          const points = data
            .map((v, j) => j * 20 + "," + (105 - scale(v)))
            .join(" ");
          return (
            <Card key={name} className={panel}>
              <div className="flex items-center justify-between">
                <strong>{name}</strong>
                <Badge className="bg-emerald-50 text-emerald-800">
                  Healthy
                </Badge>
              </div>
              <div className="text-sm text-slate-600">
                API latency · Last hour
              </div>
              <strong className="text-2xl">
                {scale(data[data.length - 1])} ms
              </strong>
              <svg
                role="img"
                aria-label={
                  name +
                  " latency peaked at " +
                  scale(Math.max(...data)) +
                  " milliseconds"
                }
                viewBox="0 0 220 105"
                className="h-24 w-full"
                preserveAspectRatio="none"
              >
                <polygon
                  points={"0,105 " + points + " 220,105"}
                  fill="#eef2ff"
                />
                <polyline
                  points={points}
                  fill="none"
                  stroke="#6354d9"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="text-xs text-slate-600">
                Peak {scale(Math.max(...data))} ms ·{" "}
                {deployed.filter((c) => c.cloud === i).length} demo deployments
              </span>
            </Card>
          );
        })}
      </div>
      <Card className={panel}>
        <h2 className="flex items-center gap-2 font-semibold">
          <Activity size={18} />
          Open alerts · {alerts.length}
        </h2>
        {!alerts.length && (
          <p role="status" className="text-sm text-teal-700">
            All sample alerts resolved.
          </p>
        )}
        {alerts.map((a) => (
          <div
            key={a.name}
            className="flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm"
          >
            <div className="mr-auto grid gap-1">
              <strong>{a.name}</strong>
              <span className="text-slate-500">{a.detail}</span>
            </div>
            {lab.acknowledged.includes(a.name) ? (
              <Badge variant="secondary">
                <CheckCircle2 />
                Acknowledged
              </Badge>
            ) : (
              !lab.viewer && (
                <Button
                  variant="outline"
                  onClick={() => lab.acknowledge(a.name)}
                >
                  Acknowledge
                </Button>
              )
            )}
            <Button variant="link" onClick={() => go(a.target)}>
              {a.action}
              <ArrowRight />
            </Button>
          </div>
        ))}
      </Card>
    </>
  );
}
