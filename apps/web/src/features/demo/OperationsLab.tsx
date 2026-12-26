import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Pick, panel, download, type StudioProps } from "./Plans";
import { clouds, currency } from "./useLab";

export function OperationsLab({ title, lab, go }: StudioProps) {
  const s = lab.settings;
  const [choice, choose] = useState(""),
    [value, set] = useState("");
  const save = (key: string, v: string) =>
    lab.save({ [key]: v }, title + " · " + key + " · " + v);
  const toggle = (key: string, label: string) => (
    <label key={key} className="flex items-center gap-3">
      <Switch
        checked={s[key] === "on"}
        disabled={lab.viewer}
        onCheckedChange={(v) => save(key, v ? "on" : "off")}
      />
      {label}
    </label>
  );
  const pick = (name: string, options: string[]) => (
    <Pick
      name={name}
      options={options}
      value={choice || options[0]}
      change={choose}
    />
  );
  function content() {
    switch (title) {
      case "Workspace settings":
        return (
          <>
            {toggle("dark", "Dark appearance")}
            {toggle("alerts", "Show incident reminders")}
            <p>Saved for this demo workspace in your browser.</p>
          </>
        );
      case "Incident response": {
        const state = s.incident || "Open";
        return (
          <>
            <strong>
              Checkout API · Trace #{s.trace || 18} · {state}
            </strong>
            {pick("Responder", ["Platform", "Application", "On-call lead"])}
            <Input
              placeholder="Resolution notes"
              aria-label="Resolution notes"
              maxLength={180}
              value={value}
              onChange={(e) => set(e.target.value)}
            />
            <Button
              disabled={
                lab.viewer || (state === "Investigating" && !value.trim())
              }
              onClick={() => {
                const next =
                  state === "Open"
                    ? "Investigating"
                    : state === "Investigating"
                      ? "Resolved"
                      : "Open";
                lab.save(
                  {
                    incident: next,
                    responder: choice || "Platform",
                    resolution: next === "Resolved" ? value : "",
                  },
                  "Checkout · " + next,
                );
                set("");
              }}
            >
              {state === "Open"
                ? "Take ownership"
                : state === "Investigating"
                  ? "Resolve incident"
                  : "Reopen incident"}
            </Button>
            <p>
              {s.responder} {s.resolution}
            </p>
            <Button variant="outline" onClick={() => go(15)}>
              View latency stream
            </Button>
          </>
        );
      }
      case "Identity lifecycle":
      case "Policy simulator": {
        const principal = choice || "Build agent";
        return (
          <>
            {pick("Sample principal", [
              "Build agent",
              "Support user",
              "Project group",
            ])}
            {["Inspect", "Publish", "Destroy"].map((p) =>
              toggle(principal + "." + p, p),
            )}
            <p>Effective permissions including group grants</p>
            {["Inspect", "Publish", "Destroy"].map((p) => (
              <p key={p}>
                {p} ·{" "}
                {s[principal + "." + p] === "on"
                  ? "Direct allow"
                  : s["Project group." + p] === "on"
                    ? "Inherited allow"
                    : "Denied"}
              </p>
            ))}
          </>
        );
      }
      case "Secrets and keys": {
        const n = Number(s.rotation || 1);
        return (
          <>
            <p>checkout/token · Metadata only</p>
            {Array.from({ length: Math.min(n, 6) }, (_, i) => (
              <p key={i}>
                v{n - i} · {i ? "Revoked" : "Active"}
              </p>
            ))}
            <Button
              disabled={lab.viewer}
              onClick={() => save("rotation", String(n + 1))}
            >
              Rotate sample key
            </Button>
          </>
        );
      }
      case "Compliance scans": {
        const controls = [
          "Enforce MFA",
          "Restrict public access",
          "Enable audit logs",
        ];
        return (
          <>
            <strong>
              {controls.filter((k) => s[k] === "on").length} / 3 checks passed
            </strong>
            {controls.map((k) => toggle(k, k))}
          </>
        );
      }
      case "Subnets and routes":
      case "Firewall and ACLs": {
        const prefix = s.subnet || "10.20.1";
        return (
          <>
            <p>Private route · {prefix}.0/24 → app gateway</p>
            {pick("Route destination", ["10.20.1", "10.20.2", "10.20.3"])}
            <Button
              disabled={lab.viewer}
              onClick={() => save("subnet", choice || "10.20.1")}
            >
              Update route
            </Button>
            {toggle("tls", "Allow HTTPS on this gateway")}
            <Input
              placeholder="10.20.1.10"
              aria-label="Destination IPv4"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
            <p>
              TCP 443 ·{" "}
              {!value.startsWith(prefix + ".") ||
              !/^[1-9]\d{0,2}$/.test(value.split(".")[3]) ||
              value.split(".").length !== 4 ||
              Number(value.split(".")[3]) > 254
                ? "No matching host"
                : s.tls === "on"
                  ? "Reachable"
                  : "Firewall denied"}
            </p>
          </>
        );
      }
      case "Recovery":
      case "Recovery runbook":
        return (
          <>
            {pick("Replication interval", ["15 minutes", "1 hour", "24 hours"])}
            <Button
              disabled={lab.viewer}
              onClick={() => save("replication", choice || "15 minutes")}
            >
              Save recovery target
            </Button>
            <p>
              Data loss target · {s.replication || "Unconfigured"} · Primary
              site · {s.site || "East"}
            </p>
            <Button
              disabled={lab.viewer || !s.replication}
              onClick={() => save("site", s.site === "West" ? "East" : "West")}
            >
              {s.site === "West" ? "Simulate failback" : "Simulate failover"}
            </Button>
          </>
        );
      case "Cost analysis":
      case "Reports": {
        const provider = choice || "All providers";
        const series = Array.from({ length: 6 }, (_, i) =>
          clouds.reduce(
            (total, c, j) =>
              total +
              (provider === "All providers" || provider === c
                ? Math.round(
                    ([5100, 3200, 2200][j] +
                      lab.applied
                        .filter((a) => a.cloud === j)
                        .reduce((t, a) => t + a.cost, 0)) *
                      Math.pow(1.04, i + 1),
                  )
                : 0),
            0,
          ),
        );
        return (
          <>
            {pick("Forecast scope", ["All providers", ...clouds])}
            <p>
              Scenario using sample monthly baselines and deployed services at
              4% monthly growth. Budget {currency(lab.budget)}
            </p>
            {series.map((v, i) => (
              <div
                key={i}
                className="grid grid-cols-[5rem_1fr_6rem] items-center gap-2"
              >
                <span>Month {i + 1}</span>
                <div className="h-3 rounded bg-muted">
                  <div
                    style={{ width: (v / Math.max(...series)) * 100 + "%" }}
                    className={
                      "h-full rounded " +
                      (v > lab.budget ? "bg-orange-500" : "bg-teal-600")
                    }
                  />
                </div>
                {currency(v)}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  download(
                    "forecast.csv",
                    new Blob([
                      "month,usd\n" +
                        series.map((v, i) => [i + 1, v].join(",")).join("\n"),
                    ]),
                  )
                }
              >
                Export forecast
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                Print / Save PDF
              </Button>
              <Button
                disabled={lab.viewer}
                variant="outline"
                onClick={() => save("weekly", s.weekly ? "" : provider)}
              >
                {s.weekly ? "Cancel weekly preview" : "Schedule weekly preview"}
              </Button>
            </div>
            {s.weekly && (
              <p>Monday · {s.weekly} · Local schedule only, no email sent</p>
            )}
          </>
        );
      }
      default:
        return null;
    }
  }
  const body = content();
  return body ? (
    <Card className={panel + " mt-4 text-sm"}>
      <h2 className="text-base font-semibold">Practice lab · {title}</h2>
      {body}
    </Card>
  ) : null;
}
