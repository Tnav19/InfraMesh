import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { Pick, panel, input, type StudioProps } from "./Plans";
import { OperationsLab } from "./OperationsLab";

const samples: Record<string, object> = {
  Kubernetes: { namespace: "checkout", image: "checkout:v2", replicas: 3 },
  "Serverless functions": { operation: "sum", values: [25, 45, 20] },
  "Source deployments": { branch: "main", image: "checkout:v2", tests: "pass" },
  "Container registry": { image: "checkout:v2", base: "current" },
};
const actions: Record<string, string> = {
  Kubernetes: "Apply manifest",
  "Serverless functions": "Invoke function",
  "Source deployments": "Run pipeline",
  "Container registry": "Scan image",
};
function Runtime({ lab, title }: StudioProps) {
  const key = "runtime." + title;
  const saved = lab.settings[key];
  const [draft, edit] = useState(
    saved || JSON.stringify(samples[title], null, 2),
  );
  const [message, show] = useState("");
  const history: string[] = JSON.parse(lab.settings[key + ".history"] || "[]");
  const revision = Number(lab.settings[key + ".revision"] || 0);
  const active = JSON.parse(saved || JSON.stringify(samples[title]));
  function commit(
    data: string,
    result: string,
    previous = saved || JSON.stringify(samples[title], null, 2),
  ) {
    lab.save(
      {
        [key]: data,
        [key + ".previous"]: previous,
        [key + ".revision"]: String(revision + 1),
        [key + ".history"]: JSON.stringify([result, ...history].slice(0, 8)),
      },
      title + " · " + result,
    );
    show(result);
  }
  function run() {
    try {
      const v = JSON.parse(draft);
      const label = (s: unknown) =>
        typeof s === "string" && /^[a-z][a-z0-9-]{0,30}$/.test(s);
      if (title === "Serverless functions") {
        if (
          !Array.isArray(v.values) ||
          !v.values.length ||
          !v.values.every(Number.isFinite) ||
          !["sum", "max", "min"].includes(v.operation)
        )
          throw Error();
        const nums: number[] = v.values;
        const result =
          v.operation === "sum"
            ? nums.reduce((a, b) => a + b, 0)
            : v.operation === "max"
              ? Math.max(...nums)
              : Math.min(...nums);
        if (!Number.isFinite(result)) throw Error();
        commit(draft, "200 OK · " + v.operation + " = " + result);
        return;
      }
      if (
        typeof v.image !== "string" ||
        !/^checkout:v[1-9]\d{0,3}$/.test(v.image)
      )
        throw Error();
      if (title === "Kubernetes") {
        if (
          !label(v.namespace) ||
          !Number.isInteger(v.replicas) ||
          v.replicas < 0 ||
          v.replicas > 12
        )
          throw Error();
        commit(
          draft,
          v.namespace + " · " + v.replicas + " requested · " + v.image,
        );
      } else if (title === "Container registry") {
        if (!["legacy", "current"].includes(v.base)) throw Error();
        commit(
          draft,
          v.image +
            (v.base === "legacy"
              ? " · 2 critical · Quarantined"
              : " · No findings · Eligible"),
        );
      } else {
        if (!label(v.branch) || !["pass", "fail"].includes(v.tests))
          throw Error();
        const scan = lab.settings["runtime.Container registry"];
        const blocked =
          scan &&
          JSON.parse(scan).image === v.image &&
          JSON.parse(scan).base === "legacy";
        const result =
          "Checkout " +
          v.branch +
          " → Build " +
          v.image +
          (v.tests === "fail"
            ? " → Tests failed"
            : blocked
              ? " → Quarantined"
              : " → Tests passed → Released");
        if (v.tests === "fail" || blocked) {
          show(result + " · Previous release retained");
          lab.save(
            {
              [key + ".history"]: JSON.stringify(
                [result, ...history].slice(0, 8),
              ),
            },
            result,
          );
          return;
        }
        commit(draft, result);
      }
    } catch {
      show("Invalid input. Follow the sample JSON and allowed values below.");
    }
  }
  return (
    <Card className={panel}>
      <h2 className="font-semibold">{title} · Local sandbox</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-3">
          <textarea
            className={input}
            aria-label="Sandbox JSON"
            maxLength={1024}
            value={draft}
            onChange={(e) => edit(e.target.value)}
          />
          <p className="text-sm text-muted-foreground">
            {title === "Serverless functions"
              ? "Try sum, min or max with a list of numbers. Use sample data only."
              : "Use checkout:v1 through checkout:v9999. " +
                (title === "Kubernetes"
                  ? "Set replicas from 0 to 12."
                  : title === "Source deployments"
                    ? "Set tests to pass or fail. The last registry scan gates release."
                    : "Set base to current or legacy to test quarantine.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={lab.viewer} onClick={run}>
              {actions[title]}
            </Button>
            {title === "Kubernetes" && (
              <Button
                variant="outline"
                disabled={lab.viewer || !active.replicas}
                onClick={() =>
                  commit(
                    JSON.stringify(active, null, 2),
                    "Restarted " + active.replicas + " pods",
                  )
                }
              >
                Restart pods
              </Button>
            )}
            {lab.settings[key + ".previous"] &&
              ["Kubernetes", "Source deployments"].includes(title) && (
                <Button
                  variant="outline"
                  disabled={lab.viewer}
                  onClick={() => {
                    const prior = lab.settings[key + ".previous"];
                    edit(prior);
                    commit(prior, "Previous version restored");
                  }}
                >
                  Restore previous version
                </Button>
              )}
          </div>
        </div>
        <div className="grid content-start gap-2 text-sm break-all">
          <strong>
            Revision {revision} · {active.image || "Local handler"}
          </strong>
          {title === "Kubernetes" &&
            Array.from({ length: active.replicas }, (_, i) => (
              <div key={i} className="rounded-lg bg-muted p-2">
                {active.namespace}/api-{revision}-{i + 1} ·{" "}
                {i < Number(lab.settings.nodes || 2) * 3
                  ? "Running"
                  : "Pending"}
              </div>
            ))}
          <output aria-live="polite">{message}</output>
          {history.slice(message === history[0] ? 1 : 0).map((h, i) => (
            <p key={i}>{h}</p>
          ))}
        </div>
      </div>
    </Card>
  );
}
function Feed({ lab }: StudioProps) {
  const [live, toggle] = useState(false),
    [tick, step] = useState(0),
    [filter, select] = useState("All");
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => step((t) => t + 1), 1500);
    return () => clearInterval(id);
  }, [live]);
  const data = Array.from({ length: 24 }, (_, i) => ({
    id: tick + i,
    value: (tick + i) % 9 === 0 ? 350 : 60 + (((tick + i) * 67) % 112),
  }));
  const limit = Number(lab.settings.latency || 300);
  const failures = data.filter((d) => d.value > limit);
  const allowed = Math.floor(
    (data.length * (100 - Number(lab.settings.slo || 95))) / 100,
  );
  return (
    <Card className={panel}>
      <h2 className="font-semibold">Checkout API · Simulated latency</h2>
      <div className="grid grid-cols-2 gap-2">
        <Pick
          name="Latency limit (ms)"
          options={["100", "150", "200", "300", "400"]}
          value={String(limit)}
          change={(v) =>
            lab.save({ latency: v }, "Latency threshold " + v + " ms")
          }
        />
        <Pick
          name="Target success (%)"
          options={["80", "90", "95", "99"]}
          value={lab.settings.slo || "95"}
          change={(v) => lab.save({ slo: v }, "Latency objective " + v + "%")}
        />
      </div>
      <p className="text-sm">
        {failures.length} of {data.length} samples over threshold · {allowed}{" "}
        allowed ·{" "}
        {failures.length > allowed
          ? "Error budget exhausted"
          : "Within objective"}
      </p>
      <div className="flex h-28 items-end gap-1">
        {data.map((d) => (
          <div
            key={d.id}
            title={d.value + " ms"}
            className={
              "flex-1 rounded-t " +
              (d.value > limit ? "bg-orange-500" : "bg-teal-500")
            }
            style={{ height: d.value / 4 + "%" }}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => toggle(!live)}>
          {live ? "Pause stream" : "Start stream"}
        </Button>
        <Pick
          name="Stream severity"
          options={["All", "Warning"]}
          value={filter}
          change={select}
        />
      </div>
      {data
        .filter((d) => filter === "All" || d.value > limit)
        .slice(-4)
        .reverse()
        .map((d) => (
          <code key={d.id}>
            #{d.id} · {d.value > limit ? "Warning" : "Info"} · GET /checkout ·{" "}
            {d.value} ms
          </code>
        ))}
      <Button
        disabled={lab.viewer || !failures.length}
        onClick={() =>
          lab.save(
            {
              incident: "Open",
              resolution: "",
              trace: String(failures.at(-1)?.id),
            },
            "Latency incident opened",
          )
        }
      >
        Open latency incident
      </Button>
      {lab.settings.incident && (
        <p>Incident response · {lab.settings.incident}</p>
      )}
    </Card>
  );
}
export function Workflow(props: StudioProps) {
  if (Object.hasOwn(samples, props.title)) return <Runtime {...props} />;
  if (["Monitoring", "Logs and traces"].includes(props.title))
    return <Feed {...props} />;
  return <OperationsLab {...props} />;
}
