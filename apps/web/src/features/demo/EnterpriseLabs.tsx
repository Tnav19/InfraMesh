import { Box, Grid, Row, useBench, type Props, evidence } from "./bench";
import { Button } from "@/components/ui/button";
import { clouds } from "./useLab";
export function Governance({ lab }: Props) {
  const b = useBench(lab, "Governance");
  const provider = b.get("Policy dialect", "AWS");
  const permission = b.get("Scope", "Read");
  const format =
    provider === "AWS"
      ? {
          Statement: [
            {
              Effect: "Allow",
              Action: permission === "Read" ? "s3:GetObject" : "s3:PutObject",
              Resource: "arn:aws:s3:::sample/*",
            },
          ],
        }
      : provider === "Azure"
        ? {
            permissions: [
              {
                actions: [
                  permission === "Read"
                    ? "Microsoft.Compute/virtualMachines/read"
                    : "Microsoft.Compute/virtualMachines/write",
                ],
              },
            ],
          }
        : {
            includedPermissions: [
              permission === "Read"
                ? "storage.objects.get"
                : "storage.objects.create",
            ],
          };
  const stage = Number(b.get("stage", "0"));
  const conditions = ["Verified SSO", "Second factor", "Managed device"];
  const current = JSON.stringify([
    provider,
    permission,
    b.get("Role", "Auditor"),
    b.get("Project", "Shop"),
  ]);
  const allowed =
    conditions.every((k) => b.get(k) === "yes") &&
    b.get("Parent deny") !== "yes";
  const valid = allowed && current === b.get("request");
  return (
    <>
      <Box title="Organization → folder → project · access review">
        <p>
          Sample policy fragments only. Use the switches to rehearse sign-in
          results. Never enter credentials.
        </p>
        <Grid>
          {b.field("Project", "Shop")}
          {b.field("Role", "Auditor")}
          {b.pick("Policy dialect", clouds)}
          {b.pick("Scope", ["Read", "Write"])}
        </Grid>
        <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs">
          {JSON.stringify(format, null, 2)}
        </pre>
        <Grid>
          {[...conditions, "Parent deny"].map((k) => (
            <div key={k}>{b.toggle(k)}</div>
          ))}
        </Grid>
        <output>
          {!allowed
            ? "Denied by organization or device policy"
            : !valid
              ? "Ready for review"
              : [
                  "Not requested",
                  "Manager review",
                  "Security review",
                  "Privileged session active",
                ][stage]}
        </output>
        <Row>
          {b.action(
            "Request session",
            () => b.save("Session requested", { request: current, stage: "1" }),
            !allowed || (valid && stage !== 0),
          )}
          {b.action(
            "Manager approval",
            () => b.save("Manager approved", { stage: "2" }),
            !valid || stage !== 1,
          )}
          {b.action(
            "Security approval",
            () => b.save("Security approved", { stage: "3" }),
            !valid || stage !== 2,
          )}
          {b.action(
            "Revoke session",
            () => b.save("Session revoked", { stage: "0" }),
            !stage,
          )}
        </Row>
        {b.feedback}
      </Box>
      <Box title="Threat investigation">
        <p>
          Simulated new device · 3 failed sign-ins followed by a write request
        </p>
        {b.action("Contain account", () =>
          b.save("Session revoked and parent deny enforced", {
            stage: "0",
            "Parent deny": "yes",
          }),
        )}
        <Button
          variant="outline"
          onClick={() =>
            evidence("access-review", {
              format,
              allowed,
              valid,
              stage,
              events: lab.events.filter((e) => e.startsWith("Governance")),
            })
          }
        >
          Download evidence pack
        </Button>
      </Box>
    </>
  );
}
export function Enterprise({ lab }: Props) {
  const b = useBench(lab, "Enterprise");
  const p = b.get("Vendor", "AWS");
  const limit = Number(b.get(p + "limit", "4"));
  const product = b.get("Listing", "Metrics");
  const cost = product === "Metrics" ? 12 : 25;
  const key = p + product;
  const used = lab.applied.filter((x) => clouds[x.cloud] === p).length;
  return (
    <Box title="Provider services · no orders sent">
      {b.pick("Vendor", clouds)}
      <p>
        {p} · {used} approved changes / practice quota {limit} ·{" "}
        {b.get(p + "health", "Operational")}
      </p>
      <Row>
        {b.action(
          "Request quota increase",
          () => b.save("Quota request pending", { [p + "pending"]: "yes" }),
          b.get(p + "pending") === "yes",
        )}
        {b.action(
          "Approve quota",
          () =>
            b.save("Quota increased", {
              [p + "limit"]: String(limit + 4),
              [p + "pending"]: "no",
            }),
          b.get(p + "pending") !== "yes",
        )}
        {b.action("Toggle outage", () =>
          b.save("Service health updated", {
            [p + "health"]:
              b.get(p + "health") === "Degraded" ? "Operational" : "Degraded",
          }),
        )}
      </Row>
      {b.pick("Listing", ["Metrics", "Security scanner"])}
      <p>
        {product} · ${cost} per month · {b.get(key, "Unsubscribed")}
      </p>
      {b.action(
        b.get(key) === "Subscribed"
          ? "Cancel subscription"
          : "Simulate purchase",
        () =>
          b.save(product + " subscription changed", {
            [key]: b.get(key) === "Subscribed" ? "Unsubscribed" : "Subscribed",
          }),
      )}
      {b.feedback}
    </Box>
  );
}
export function Billing({ lab }: Props) {
  const b = useBench(lab, "Billing");
  const provider = b.get("Billing provider", "AWS");
  const i = clouds.indexOf(provider);
  const fx = b.get("Currency", "USD");
  const convert = (n: number) =>
    new Intl.NumberFormat("en", { style: "currency", currency: fx }).format(
      n * ({ USD: 1, INR: 84, EUR: 0.93 }[fx] || 1),
    );
  const baseline = [6240, 3744, 2496][i];
  const changes = lab.applied.filter((a) => a.cloud === i);
  const pods = lab.settings["runtime.Kubernetes"]
    ? JSON.parse(lab.settings["runtime.Kubernetes"]).replicas
    : 0;
  const actual = baseline + changes.reduce((n, a) => n + a.cost, 0) + pods * 18;
  const forecast = Number(b.get("Forecast", String(baseline)));
  const share = Number(b.get("Department share", "50")) / 100;
  const reserved = Number(b.get(provider + "reserved", "0"));
  const hours = Number(b.get("Compute hours", "500"));
  const department = b.get("Department", "Product");
  const valid =
    [hours, forecast].every((v) => Number.isFinite(v) && v >= 0) &&
    forecast > 0;
  return (
    <Box title="Scenario invoice · fixed sample exchange rates">
      <Grid>
        {b.pick("Billing provider", clouds)}
        {b.pick("Currency", ["USD", "EUR", "INR"])}
        {b.field("Department", "Product")}
        {b.pick("Department share", ["50", "75", "100"])}
        {b.field("Forecast", String(baseline))}
        {b.field("Compute hours", "500")}
      </Grid>
      <p>
        Assumes the sample cluster runs on {provider}. Cluster{" "}
        {convert(pods * 18)} · Base {convert(baseline)}
      </p>
      {changes.map((c) => (
        <p key={c.id}>
          {c.name} · {convert(c.cost)}{" "}
          {Math.abs(c.cost) > 0.05 * baseline ? "· Review change over 5%" : ""}
        </p>
      ))}
      {valid ? (
        <>
          <strong>
            {convert(actual)} · Forecast variance{" "}
            {(((actual - forecast) / forecast) * 100).toFixed(1)}%
          </strong>
          <p>
            {department} {convert(actual * share)} · Shared{" "}
            {convert(actual * (1 - share))}
          </p>
          <p>
            Illustrative emissions · {(hours * 0.2 * 0.4).toFixed(2)} kg CO₂e at
            0.2 kWh/h and 0.4 kg/kWh
          </p>
          <p>
            {reserved} reserved hours ·{" "}
            {reserved ? Math.min(100, (hours / reserved) * 100).toFixed(1) : 0}%
            utilization
          </p>
          <Row>
            {b.action(
              "Reserve 730 hours",
              () =>
                b.save("Sample commitment reserved", {
                  [provider + "reserved"]: "730",
                }),
              !!reserved,
            )}
            <Button
              variant="outline"
              onClick={() =>
                evidence("sample-invoice", {
                  provider,
                  department,
                  share,
                  changes,
                  baseline,
                  pods,
                  actualUSD: actual,
                  forecastUSD: forecast,
                  reserved,
                  hours,
                })
              }
            >
              Export sample invoice
            </Button>
          </Row>
        </>
      ) : (
        <p>Check forecast and hours.</p>
      )}
      {b.feedback}
    </Box>
  );
}
export function Signals({ lab }: Props) {
  const b = useBench(lab, "Signals");
  const samples: { name: string; ms: number; time: string }[] = JSON.parse(
    b.get("samples", "[]"),
  );
  const ms = Number(b.get("Duration ms", "420"));
  const metric = b.get("Metric name", "checkout");
  const rows = samples.filter((x) => x.name.includes(b.get("Metric query")));
  const down = rows[0]?.ms > 300;
  return (
    <Box title="On-call and uptime drill">
      <Grid>
        {b.field("Metric name", "checkout")}
        {b.field("Duration ms", "420")}
        {b.field("Day responder", "Alex")}
        {b.field("Night responder", "Kai")}
      </Grid>
      {b.action(
        "Record probe",
        () =>
          b.save("Probe recorded", {
            samples: JSON.stringify(
              [
                { name: metric, ms, time: new Date().toISOString() },
                ...samples,
              ].slice(0, 100),
            ),
          }),
        !metric.trim() || !Number.isFinite(ms) || ms <= 0,
      )}
      {b.field("Metric query")}
      <strong>
        {rows.length
          ? (
              (rows.filter((r) => r.ms <= 300).length / rows.length) *
              100
            ).toFixed(1) + "% passing"
          : "No samples"}
      </strong>
      {rows.slice(0, 8).map((x) => (
        <p key={x.time}>
          {x.time} · {x.name} · {x.ms} ms
        </p>
      ))}
      {rows[0] &&
        ["Edge", "App", "DB"].map((n, i) => (
          <div key={n}>
            {n} · {(rows[0].ms * [0.1, 0.6, 0.3][i]).toFixed(1)} ms
            <div
              className="h-2 rounded bg-primary"
              style={{
                marginLeft: [0, 10, 70][i] + "%",
                width: [10, 60, 30][i] + "%",
              }}
            />
          </div>
        ))}
      <Row>
        {b.action(
          "Escalate alert",
          () => {
            const h = new Date().getUTCHours();
            b.save(
              "Paged " +
                (h >= 8 && h < 20
                  ? b.get("Day responder", "Alex")
                  : b.get("Night responder", "Kai")),
            );
          },
          !down,
        )}
        {b.action(
          "Update status preview",
          () =>
            b.save("Status saved", {
              public: down ? "Degraded" : "Operational",
            }),
          !rows.length,
        )}
      </Row>
      <p>Status page preview · {b.get("public", "Unpublished")}</p>
      {b.feedback}
    </Box>
  );
}
