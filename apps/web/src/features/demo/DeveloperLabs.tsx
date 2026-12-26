import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Box, Grid, Row, useBench, type Props, evidence } from "./bench";
export function Delivery({ lab }: Props) {
  const b = useBench(lab, "Delivery");
  const repo = b.get("Git host", "GitHub");
  const authenticated = b.get(repo) === "yes";
  const file = b.get("Repository file", "app.ts");
  const stage = Number(b.get(repo + "stage", "0"));
  const pipeline = b.get("Build steps", "test,build,scan");
  const patch = (i: number) => ({ [repo + "stage"]: String(i) });
  const draft = b.get(
    repo + file,
    file === "app.ts" ? "export const revision = 2" : "replicas: 2",
  );
  const id = JSON.stringify([file, draft, pipeline]);
  const match = b.get(repo + "commit") === id;
  return (
    <>
      <Box title="Local repository · simulated authorization">
        <Grid>
          {b.pick("Git host", ["GitHub", "GitLab"])}
          {b.pick("Repository file", ["app.ts", "values.yaml"])}
        </Grid>
        {b.action(
          authenticated
            ? "Disconnect repository"
            : "Authorize sample repository",
          () =>
            b.save(repo + " authorization changed", {
              [repo]: authenticated ? "no" : "yes",
              ...patch(0),
            }),
        )}
        {authenticated && (
          <>
            {b.field(repo + file, draft, true)}
            {b.field("Build steps", "test,build,scan")}
            {b.toggle("Bind mock secret reference")}
            <p>
              Steps · test, build, scan. Add fail to rehearse a blocked build.
              Source is never executed.
            </p>
            <Row>
              {b.action(
                "Open pull request",
                () =>
                  b.save("PR opened", { [repo + "commit"]: id, ...patch(1) }),
                !draft.trim(),
              )}
              {b.action(
                "Approve pull request",
                () => b.save("Review passed", patch(2)),
                stage !== 1 || !match,
              )}
              {b.action(
                "Build artifact",
                () => {
                  const steps = pipeline.split(",").map((x) => x.trim());
                  if (
                    !["test", "build", "scan"].every((v) =>
                      steps.includes(v),
                    ) ||
                    steps.some((v) => !["test", "build", "scan"].includes(v))
                  )
                    return b.report(
                      "Pipeline blocked. Fix the steps and request review.",
                    );
                  b.save("Artifact staged", patch(3));
                },
                !match ||
                  stage !== 2 ||
                  b.get("Bind mock secret reference") !== "yes",
              )}
              {b.action(
                "Promote to production preview",
                () => b.save("Production preview updated", patch(4)),
                !match || stage !== 3,
              )}
            </Row>
            {stage >= 3 && match && (
              <Button
                variant="outline"
                onClick={() =>
                  evidence("artifact", { repo, file, draft, pipeline })
                }
              >
                Export build artifact
              </Button>
            )}
          </>
        )}
        {b.feedback}
      </Box>
    </>
  );
}
export function Drift({ lab }: Props) {
  const b = useBench(lab, "Drift");
  const n = Number(b.get("Desired count", "2"));
  const actual = Number(b.get("actual", "1"));
  const examples: Record<string, string> = {
    HCL: 'variable "replicas" { default = ' + n + " }",
    CloudFormation: JSON.stringify(
      { Parameters: { Replicas: { Type: "Number", Default: n } } },
      null,
      2,
    ),
    Bicep: "param replicas int = " + n,
    Pulumi: "const replicas = " + n + ";",
  };
  return (
    <Box title="Configuration drift · generated snippets only">
      <Grid>
        {b.pick("Format", Object.keys(examples))}
        {b.pick("Desired count", ["2", "3", "4"])}
      </Grid>
      <pre className="overflow-auto rounded-lg bg-muted p-3">
        {examples[b.get("Format", "HCL")]}
      </pre>
      <p>
        {actual === n ? "In sync" : "Drift detected"} · actual {actual} →
        desired {n}
      </p>
      <Row>
        {b.action(
          "Reconcile count",
          () => b.save("Local state reconciled", { actual: String(n) }),
          actual === n,
        )}
        {b.action("Simulate external edit", () =>
          b.save("Actual count changed", { actual: String(actual + 1) }),
        )}
      </Row>
      {b.feedback}
    </Box>
  );
}
export function Workloads({ lab }: Props) {
  const b = useBench(lab, "Workloads");
  const [active, set] = useState(false);
  const [pods, scale] = useState(1);
  const [tick, step] = useState(0);
  const demand = Number(b.get("Requests per second", "240"));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      scale((n) => n + Math.sign(Math.min(10, Math.ceil(demand / 100)) - n));
      step((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [active, demand]);
  const host = b.get("Ingress", "app.demo.invalid"),
    svc = b.get("Service", "checkout");
  const mount = b.get("PVC", "10Gi");
  const spec = JSON.stringify({
    host,
    svc,
    mount,
    config: b.get("ConfigMap", "MODE=demo"),
    secret: b.get("Secret reference", "sample-key"),
  });
  return (
    <Box title="Chart release · offline controller">
      <Grid>
        {b.field("Ingress", host)}
        {b.field("Service", svc)}
        {b.pick("PVC", ["10Gi", "20Gi", "50Gi"])}
        {b.field("ConfigMap", "MODE=demo")}
        {b.field("Secret reference", "sample-key")}
        {b.pick("Requests per second", ["240", "80", "620"])}
      </Grid>
      <p>
        No secret values. Controller targets 100 requests per pod while this
        view stays open.
      </p>
      <Row>
        {b.action(
          "Install sample chart",
          () => b.save("Release installed", { spec }),
          !svc.trim() || !host.trim(),
        )}
        {b.action(
          active ? "Stop autoscaler" : "Start autoscaler",
          () => set(!active),
          b.get("spec") !== spec && !active,
        )}
      </Row>
      {b.get("spec") === spec && (
        <>
          <p>
            {host} → {svc} → {pods} pods → {mount} · {tick} checks
          </p>
          {b.pick("Pod shell", ["hostname", "df -h", "printenv MODE"])}
          <code>
            {b.get("Pod shell") === "df -h"
              ? mount
              : b.get("Pod shell") === "printenv MODE"
                ? b.get("ConfigMap", "MODE=demo")
                : svc + "-1"}
          </code>
        </>
      )}
      {b.feedback}
    </Box>
  );
}
export function Functions({ lab }: Props) {
  const b = useBench(lab, "Functions");
  const trigger = b.get("Trigger", "HTTP");
  const lang = b.get("Runtime", "JavaScript");
  const n = Number(b.get("Parallel events", "3")),
    limit = Number(b.get("Concurrency", "2"));
  const sample =
    lang === "JavaScript"
      ? "return event.toUpperCase()"
      : "return event.upper()";
  const script = b.get(lang + " handler", sample);
  return (
    <Box title="Endpoint tester · allowlisted handler templates">
      <Grid>
        {b.pick("Runtime", ["JavaScript", "Python"])}
        {b.pick("Trigger", ["HTTP", "Timer", "Queue"])}
        {b.pick("Concurrency", ["2", "5", "10"])}
        {b.field("Parallel events", "3")}
        {b.field("Environment prefix", "DEV")}
        {b.field("Payload", "order")}
      </Grid>
      {b.field(lang + " handler", sample, true)}
      <p>
        Use the sample uppercase handler or return event. No code execution.
      </p>
      {b.action(
        "Test trigger",
        () => {
          if (script !== sample && script !== "return event")
            return b.report("Unsupported handler");
          const payload = b.get("Payload", "order");
          b.save(
            trigger +
              " · " +
              Math.min(n, limit) +
              " accepted · " +
              Math.max(0, n - limit) +
              " throttled · " +
              b.get("Environment prefix", "DEV") +
              " " +
              (script === sample ? payload.toUpperCase() : payload),
          );
        },
        !Number.isInteger(n) || n < 1,
      )}
      {b.feedback}
    </Box>
  );
}
export function Copilot({ lab }: Props) {
  const b = useBench(lab, "Agent desk");
  const [text, set] = useState("");
  const [out, show] = useState("");
  const [i, step] = useState(0);
  const model = b.get("Response model", "Brief");
  useEffect(() => {
    if (i >= out.length) return;
    const t = setTimeout(() => step((n) => n + 5), 30);
    return () => clearTimeout(t);
  }, [i, out]);
  const agent = b.get("Specialist", "Auto");
  return (
    <Box title="Guided agents · deterministic local responses">
      <Grid>
        {b.pick("Specialist", ["Auto", "FinOps", "Reliability", "Security"])}
        {b.pick("Response model", ["Brief", "Detailed"])}
      </Grid>
      <textarea
        className="rounded-lg border p-3"
        aria-label="Agent question"
        placeholder="Ask about spend, incidents or access"
        maxLength={400}
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      {b.action(
        "Ask specialist",
        () => {
          const selected =
            agent !== "Auto"
              ? agent
              : /cost|budget|spend/i.test(text)
                ? "FinOps"
                : /incident|health|timeout/i.test(text)
                  ? "Reliability"
                  : /access|security/i.test(text)
                    ? "Security"
                    : b.get("last", "FinOps");
          const response =
            selected === "FinOps"
              ? "Monthly budget $" +
                lab.budget +
                ". Approved impact $" +
                lab.applied.reduce((s, a) => s + a.cost, 0) +
                ". Inspect Chargeback for project details."
              : selected === "Security"
                ? "Review " +
                  lab.pending.length +
                  " pending requests in Approvals before granting access."
                : "Latest incident · " +
                  (lab.settings.incident || "None") +
                  ". Inspect Monitoring for traces.";
          const answer =
            selected +
            " · " +
            response +
            (model === "Detailed"
              ? " Latest local event · " + (lab.events[0] || "No events yet")
              : "");
          set("");
          step(0);
          show(answer);
          b.save("Consulted " + selected, {
            last: selected,
            usage: String(
              Number(b.get("usage", "0")) + text.length + answer.length,
            ),
            previous: text,
          });
        },
        !text.trim(),
      )}
      <p>Last question · {b.get("previous", "None")}</p>
      <output>{out.slice(0, i)}</output>
      <small>
        {b.get("usage", "0")} input and output characters · No API charges
      </small>
    </Box>
  );
}
