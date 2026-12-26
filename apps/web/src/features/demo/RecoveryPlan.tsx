import { Box, Grid, Row, useBench, type Props, evidence } from "./bench";
export function RecoveryPlan({ lab }: Props) {
  const b = useBench(lab, "Recovery");
  const days = b.get("Cadence", "Daily") === "Daily" ? 1 : 7;
  const order = ["Storage", "Database", "Service", "Traffic"];
  const index = Number(b.get("index", "0"));
  const date = b.get("First backup", "2026-01-01");
  const start = Date.parse(date + "T02:00:00Z");
  const logs: string[] = JSON.parse(b.get("log", "[]"));
  const now = b.get("start");
  return (
    <>
      <Box title="Preview backup calendar · 02:00 UTC">
        <Grid>
          {b.field("First backup", "2026-01-01")}
          {b.pick("Cadence", ["Daily", "Weekly"])}
        </Grid>
        {Number.isFinite(start) ? (
          <>
            <p>
              {Array.from({ length: 4 }, (_, i) =>
                new Date(start + i * days * 86400000)
                  .toISOString()
                  .slice(0, 10),
              ).join(" · ")}
            </p>
            {b.action("Save calendar", () => b.save("Schedule preview saved"))}
          </>
        ) : (
          <p>Use YYYY-MM-DD</p>
        )}
      </Box>
      <Box title="Restore drill · simulated dependencies">
        <p>
          Restore in order. Recovery point age uses the latest scheduled sample
          at the time the drill starts.
        </p>
        {b.action(
          "Begin restore",
          () => {
            const t = new Date().getTime();
            if (t < start) return b.report("Choose a past backup date");
            b.save("Restore started", {
              index: "0",
              start: String(t),
              rpo: String(Math.floor(((t - start) % (days * 86400000)) / 1000)),
              log: "[]",
              elapsed: "",
            });
          },
          !Number.isFinite(start) || !/^\d{4}-\d{2}-\d{2}$/.test(date),
        )}
        <Row>
          {order.map((name, i) => (
            <span key={name}>
              {b.action(
                name + " ready",
                () => {
                  const elapsed = Math.ceil(
                    (new Date().getTime() - Number(now)) / 1000,
                  );
                  b.save(name + " restored", {
                    index: String(i + 1),
                    elapsed: String(elapsed),
                    log: JSON.stringify([
                      ...logs,
                      name + " · " + elapsed + "s",
                    ]),
                  });
                },
                !now || index !== i,
              )}
            </span>
          ))}
        </Row>
        {now && (
          <p>
            RPO sample age {b.get("rpo")}s · RTO{" "}
            {index === 4 ? b.get("elapsed") + "s" : "in progress"}
          </p>
        )}
        {b.action(
          "Export recovery report",
          () =>
            evidence("recovery", {
              logs,
              rpo: b.get("rpo"),
              rto: b.get("elapsed"),
            }),
          index !== 4,
        )}
        {b.feedback}
      </Box>
    </>
  );
}
