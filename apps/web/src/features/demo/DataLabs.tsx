import { useState } from "react";
import { Box, Grid, Row, useBench, type Props } from "./bench";
export function DataCluster({ lab }: Props) {
  const b = useBench(lab, "Data cluster");
  const history: string[] = JSON.parse(b.get("versions", "[]"));
  const doc = b.get("Document", '{"id":1,"customer":"Ada"}');
  const role = b.get("Database role", "Writer");
  const name = b.get("Username", "analyst");
  const host = b.get("Primary", "east");
  const replicas = Number(b.get("Read replicas", "1"));
  const sql = b.get("Dialect", "PostgreSQL");
  const [result, show] = useState("");
  const command =
    sql === "SQL Server"
      ? "EXEC list_customers"
      : sql === "MySQL"
        ? "CALL list_customers()"
        : "SELECT * FROM list_customers()";
  return (
    <>
      <Box title="Database topology · sample credentials only">
        <Grid>
          {b.field("Username", "analyst")}
          {b.pick("Database role", ["Writer", "Reader"])}
          {b.pick("Dialect", ["PostgreSQL", "MySQL", "SQL Server"])}
          {b.pick("Read replicas", ["1", "2", "0"])}
        </Grid>
        {b.toggle("High availability")}
        <code className="break-all">
          {name}@{host}.demo.invalid · TLS required · {replicas} readers
        </code>
        <Row>
          {b.action(
            "Save connection",
            () => b.save("Saved " + role + " " + name),
            !name.trim(),
          )}
          {b.action(
            "Promote replica",
            () =>
              b.save("Replica promoted", {
                Primary: host === "east" ? "west" : "east",
              }),
            !replicas || b.get("High availability") !== "yes",
          )}
        </Row>
        <p>Supported routine · {command}</p>
        {b.field("Routine call", command)}
        {b.action("Run sample routine", () =>
          show(
            b.get("Routine call", command).trim().replace(/;$/, "") === command
              ? "Ada · Sam · " +
                  (replicas
                    ? "24 ms"
                    : "820 ms · Slow scan, add a read replica")
              : "Use the example for this dialect.",
          ),
        )}
        <output>{result}</output>
      </Box>
      <Box title="Document editor and point-in-time recovery">
        {b.field("Document", '{"id":1,"customer":"Ada"}', true)}
        <Row>
          {b.action(
            "Write version",
            () => {
              try {
                const data = JSON.parse(doc);
                if (!data || typeof data !== "object" || Array.isArray(data))
                  throw Error();
                b.save("Document saved", {
                  versions: JSON.stringify(
                    [
                      JSON.stringify({ ts: new Date().toISOString(), doc }),
                      ...history,
                    ].slice(0, 12),
                  ),
                });
              } catch {
                b.report("Expected a JSON object");
              }
            },
            role === "Reader",
          )}
          {b.action(
            "Migrate document",
            () =>
              b.save(
                "Copied latest document to " +
                  (host === "east" ? "west" : "east"),
                { replica: history[0] },
              ),
            !history.length || role === "Reader",
          )}
        </Row>
        {history.map((v) => (
          <Row key={v}>
            {JSON.parse(v).ts}
            {b.action(
              "Restore version",
              () =>
                b.save("Restored document", { Document: JSON.parse(v).doc }),
              role === "Reader",
            )}
          </Row>
        ))}
        {b.feedback}
      </Box>
    </>
  );
}

export function Pipeline({ lab }: Props) {
  const b = useBench(lab, "Pipeline");
  const queue: { route: string; payload: string; queue: string }[] = JSON.parse(
    b.get("messages", "[]"),
  );
  const route = b.get("API route", "/orders");
  const topic = b.get("Queue", "billing");
  const steps = b.get("Steps", "trim,uppercase");
  const handlers: Record<string, (s: string) => string> = {
    trim: (s) => s.trim(),
    uppercase: (s) => s.toUpperCase(),
    lowercase: (s) => s.toLowerCase(),
    reverse: (s) => Array.from(s).reverse().join(""),
  };
  return (
    <>
      <Box title="Local API gateway → queue → workflow">
        <Grid>
          {b.field("API route", "/orders")}
          {b.field("Queue", "billing")}
        </Grid>
        {b.field("Event payload", "new order")}
        {b.field("Steps", "trim,uppercase")}
        <p>Comma-separated stages · trim, uppercase, lowercase, reverse</p>
        <Row>
          {b.action(
            "POST event",
            () =>
              b.save("202 Accepted", {
                messages: JSON.stringify([
                  ...queue,
                  {
                    route,
                    queue: topic,
                    payload: b.get("Event payload", "new order"),
                  },
                ]),
              }),
            !/^\/[a-z0-9/-]+$/.test(route) ||
              !topic.trim() ||
              queue.length >= 25,
          )}
          {b.action("Run workflow", () => {
            const index = queue.findIndex((x) => x.queue === topic);
            if (index < 0) return b.report("Queue empty");
            let value = queue[index].payload;
            const trace = [value];
            for (const stage of steps.split(",").map((x) => x.trim())) {
              if (!Object.hasOwn(handlers, stage))
                return b.report("Invalid stage · event retained");
              value = handlers[stage](value);
              trace.push(value);
            }
            b.save("Workflow complete", {
              messages: JSON.stringify(queue.filter((_, i) => i !== index)),
              trace: trace.join(" → "),
            });
          })}
        </Row>
        {queue.map((m, i) => (
          <p key={i}>
            {m.route} → {m.queue} · {m.payload}
          </p>
        ))}
        <output>{b.get("trace")}</output>
        {b.feedback}
      </Box>
    </>
  );
}

export function Registry({ lab }: Props) {
  const b = useBench(lab, "Registry");
  const m = lab.settings.fit && JSON.parse(lab.settings.fit);
  const versions: {
    version: number;
    slope: number;
    intercept: number;
    error: number;
  }[] = JSON.parse(b.get("models", "[]"));
  const x = Number(b.get("Held-out volume", "60")),
    y = Number(b.get("Actual cost", "150"));
  return (
    <Box title="Local regression registry">
      <p>
        Train versions in Model playground, then register the current fit here.
        Use a fresh observation for validation.
      </p>
      <Grid>
        {b.field("Held-out volume", "60")}
        {b.field("Actual cost", "150")}
      </Grid>
      {b.action(
        "Register current fit",
        () =>
          b.save("Registered v" + m.version, {
            models: JSON.stringify([m, ...versions]),
          }),
        !m || versions.some((v) => v.version === m.version),
      )}
      {versions.map((v) => (
        <Row key={v.version}>
          v{v.version} · Absolute error{" "}
          {Math.abs(x * v.slope + v.intercept - y).toFixed(2)} USD
          {b.action("Serve v" + v.version, () =>
            lab.save({ endpoint: JSON.stringify(v) }, "Promoted v" + v.version),
          )}
        </Row>
      ))}
      <p>
        Active endpoint ·{" "}
        {lab.settings.endpoint
          ? "v" + JSON.parse(lab.settings.endpoint).version
          : "None"}
      </p>
      {b.feedback}
    </Box>
  );
}
