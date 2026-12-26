import { useState } from "react";
import { Box, Grid, Row, useBench, type Props } from "./bench";
import { clouds, currency } from "./useLab";

export function Fleet({ lab }: Props) {
  const b = useBench(lab, "Fleet");
  const provider = b.get("Fleet provider", "AWS");
  const state = b.get(provider, "Running");
  const running = state === "Running";
  const on = running || state === "Allocated";
  const count = Number(b.get(provider + "count", "1"));
  const spot = b.get("Purchase", "On demand") === "Spot";
  const stop = provider === "Azure" ? "Allocated" : "Stopped";
  const pause = provider === "Google Cloud" ? "Suspended" : "Hibernated";
  const rate =
    (b.get("GPU accelerator") === "yes" ? 240 : 36) *
    (spot ? 0.4 : b.get("Purchase") === "Reserved" ? 0.7 : 1);
  const [cmd, type] = useState("");
  const update = (next: string) =>
    b.save(provider + " → " + next, { [provider]: next });
  const alias = provider + "volume",
    volume = b.get(alias, "Absent");
  const image = b.get(provider + "image");
  return (
    <>
      <Box title="Fleet rehearsal · illustrative monthly run rate">
        <Grid>
          {b.pick("Fleet provider", clouds)}
          {b.pick("Purchase", ["On demand", "Spot", "Reserved"])}
        </Grid>
        {b.toggle("GPU accelerator")}
        <strong>
          {state} · {count} machines ·{" "}
          {currency(
            (on || b.get("Purchase") === "Reserved" ? rate * count : 0) +
              count * 5 +
              (volume !== "Absent" ? 8 : 0),
          )}
          /mo
        </strong>
        <p>
          Includes sample disk costs while powered off. Reserved compute remains
          committed. Azure allocated machines retain compute charges.
        </p>
        <Row>
          {b.action(running ? "Power off" : "Power on", () =>
            update(running ? stop : "Running"),
          )}
          {provider === "Azure" &&
            b.action(
              "Deallocate",
              () => update("Deallocated"),
              state !== "Allocated",
            )}
          {b.action(
            pause === "Suspended" ? "Suspend" : "Hibernate",
            () => update(pause),
            !running || spot,
          )}
          {spot &&
            b.action(
              "Interrupt spot instance",
              () => update("Interrupted"),
              !running,
            )}
          {b.action("Confirm capacity plan", () => b.save("Capacity saved"))}
        </Row>
        <Grid>
          {b.pick("Power schedule", ["08:00 start", "20:00 stop"])}
          {b.pick("Observed load", ["Normal", "High", "Low"])}
        </Grid>
        <Row>
          {b.action("Run scheduled task", () =>
            update(
              b.get("Power schedule", "08:00 start").includes("start")
                ? "Running"
                : stop,
            ),
          )}
          {b.action(
            "Scale fleet",
            () =>
              b.save("Scaled fleet", {
                [provider + "count"]: String(
                  Math.max(
                    1,
                    Math.min(
                      8,
                      count + (b.get("Observed load") === "High" ? 1 : -1),
                    ),
                  ),
                ),
              }),
            !running ||
              !b.get("Observed load") ||
              b.get("Observed load") === "Normal",
          )}
        </Row>
      </Box>
      <Box title="Boot media and remote access · offline">
        <Row>
          {b.action(
            (
              {
                Absent: "Create volume",
                Free: "Mount volume",
                Mounted: "Unmount volume",
              } as Record<string, string>
            )[volume],
            () =>
              b.save("Volume updated", {
                [alias]:
                  volume === "Absent"
                    ? "Free"
                    : volume === "Free"
                      ? "Mounted"
                      : "Free",
              }),
          )}
          {b.action(
            "Delete free volume",
            () => b.save("Volume removed", { [alias]: "Absent" }),
            volume !== "Free",
          )}
          {b.action(
            "Capture boot image",
            () =>
              b.save("Image captured", {
                [provider + "image"]: provider + "-golden",
              }),
            !running,
          )}
          {b.action(
            "Boot from image",
            () => update("Running"),
            !image || running,
          )}
        </Row>
        <p>
          Disk · {volume} / Image · {image || "Default"}
        </p>
        {b.pick("Console mode", ["Serial", "SSH", "RDP"])}
        {b.get("Console mode") === "SSH" ? (
          <>
            <input
              className="rounded-md border p-2"
              aria-label="Simulated SSH command"
              value={cmd}
              onChange={(e) => type(e.target.value)}
            />
            <code>
              {!running
                ? "Host offline"
                : cmd === "hostname"
                  ? provider + "-worker"
                  : cmd === "lsblk"
                    ? "root 64 GB · data " + volume
                    : "Try hostname or lsblk. No credentials."}
            </code>
          </>
        ) : b.get("Console mode") === "RDP" ? (
          <div className="rounded-xl bg-slate-900 p-4 text-white">
            {running ? (
              <>
                {b.action("Open device manager", () =>
                  b.report(
                    "Disk " +
                      volume +
                      " · GPU " +
                      b.get("GPU accelerator", "no"),
                  ),
                )}
              </>
            ) : (
              "Desktop offline"
            )}
          </div>
        ) : (
          <code>
            {running
              ? "POST passed → root mounted → services ready"
              : "Boot paused · " + state}
          </code>
        )}
        {b.feedback}
      </Box>
    </>
  );
}

type Rule = { port: string; verdict: string };
export function Connectivity({ lab }: Props) {
  const b = useBench(lab, "Connectivity");
  const rules: Rule[] = JSON.parse(b.get("rules", "[]"));
  const port = b.get("TCP service", "443"),
    path = b.get("Path", "Inbound");
  const controls = [
    "Public IP",
    "Internet gateway",
    "NAT gateway",
    "Peering",
    "VPN",
    "Private endpoint",
  ];
  const needs: Record<string, string[]> = {
    Inbound: controls.slice(0, 2),
    Outbound: controls.slice(1, 3),
    Peer: ["Peering"],
    Branch: ["VPN"],
    Storage: ["Private endpoint"],
  };
  const missing = needs[path].filter((k) => b.get(k) !== "yes");
  const verdict =
    rules.find((r) => r.port === port || r.port === "Any")?.verdict ||
    "Default deny";
  const logs: string[] = JSON.parse(b.get("flows", "[]"));
  return (
    <>
      <Box title="Route simulator · 10.24.0.0/16">
        <Grid>
          {controls.map((k) => (
            <div key={k}>{b.toggle(k)}</div>
          ))}
        </Grid>
        <p>
          {b.get("Public IP") === "yes" ? "192.0.2.42 → " : ""}10.24.1.8 · First
          matching ACL wins
        </p>
        <Grid>
          {b.pick("Rule port", ["443", "8080", "5432", "Any"])}
          {b.pick("Rule decision", ["Allow", "Deny"])}
        </Grid>
        {b.action(
          "Append rule",
          () =>
            b.save("Rule added", {
              rules: JSON.stringify([
                ...rules,
                {
                  port: b.get("Rule port", "443"),
                  verdict: b.get("Rule decision", "Allow"),
                },
              ]),
            }),
          rules.length >= 12,
        )}
        {rules.map((r, i) => (
          <Row key={i}>
            #{i + 1} · {r.port} · {r.verdict}
            {b.action("Remove rule " + (i + 1), () =>
              b.save("Removed rule", {
                rules: JSON.stringify(rules.filter((_, n) => n !== i)),
              }),
            )}
          </Row>
        ))}
        <Grid>
          {b.pick("Path", Object.keys(needs))}
          {b.pick("TCP service", ["443", "8080", "5432"])}
        </Grid>
        {b.action("Trace packet", () => {
          const line =
            path +
            " · " +
            port +
            " · " +
            (missing.length ? "Missing " + missing.join(", ") : verdict);
          b.save("Packet traced", {
            flows: JSON.stringify([line, ...logs].slice(0, 10)),
          });
        })}
        {b.feedback}
      </Box>
      <Box title="Flow log">
        {logs.map((line, i) => (
          <code key={i}>{line}</code>
        ))}
      </Box>
    </>
  );
}
export function Zone({ lab }: Props) {
  const b = useBench(lab, "Edge");
  const records: string[] = JSON.parse(b.get("records", "[]"));
  const pool = b
    .get("Origins", "blue,green")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const host = b.get("Record label", "app") + ".demo.invalid";
  const record =
    host + " " + b.get("Record type", "A") + " " + b.get("Value", "192.0.2.42");
  const request = b.get("Test request", "Normal");
  const cache = b.get("Cache static assets") === "yes";
  const code = !records.some((r) => r.startsWith(host + " "))
    ? "NXDOMAIN"
    : b.get("cert") !== host
      ? "No matching certificate"
      : request === "Blocked path" && b.get("WAF") === "yes"
        ? "403"
        : request === "Flood"
          ? "429 · Rate limited"
          : !pool.length
            ? "503"
            : cache && b.get("cached") === host
              ? "200 · Cache hit"
              : "200 · " + pool[Number(b.get("index", "0")) % pool.length];
  return (
    <>
      <Box title="demo.invalid · isolated DNS zone">
        <Grid>
          {b.field("Record label", "app")}
          {b.pick("Record type", ["A", "CNAME", "TXT"])}
        </Grid>
        {b.field("Value", "192.0.2.42")}
        <Row>
          {b.action(
            "Add DNS record",
            () =>
              b.save("Record added", {
                records: JSON.stringify([...records, record]),
                cached: "",
              }),
            records.includes(record) ||
              !/^([a-z0-9-]+\.)*demo\.invalid$/.test(host) ||
              !b.get("Value", "192.0.2.42").trim(),
          )}
          {b.action(
            "Issue sample certificate",
            () => b.save("Issued for " + host, { cert: host }),
            !records.some((r) => r.startsWith(host + " ")),
          )}
          {b.action(
            "Revoke certificate",
            () => b.save("Certificate revoked", { cert: "" }),
            !b.get("cert"),
          )}
        </Row>
        {records.map((r, i) => (
          <Row key={r}>
            {r}
            {b.action("Delete record " + (i + 1), () =>
              b.save("Deleted record", {
                records: JSON.stringify(records.filter((x) => x !== r)),
                cached: "",
              }),
            )}
          </Row>
        ))}
      </Box>
      <Box title="Edge request drill">
        {b.field("Origins", "blue,green")}
        <Grid>
          {b.toggle("WAF")}
          {b.toggle("Cache static assets")}
        </Grid>
        {b.pick("Test request", ["Normal", "Blocked path", "Flood"])}
        {b.action("Test edge", () =>
          b.save(code, {
            cached: code.startsWith("200") && cache ? host : "",
            index: String(Number(b.get("index", "0")) + 1),
          }),
        )}
        {b.feedback}
      </Box>
    </>
  );
}
