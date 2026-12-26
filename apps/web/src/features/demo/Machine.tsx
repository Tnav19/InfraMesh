import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pick, panel, input } from "./Plans";
import { clouds, currency, type Lab } from "./useLab";
import type { Asset } from "./lifecycle";
export function Machine({
  asset,
  id,
  lab,
  review,
}: {
  asset: Asset;
  id: string;
  lab: Lab;
  review: () => void;
}) {
  const [size, choose] = useState("64"),
    [cmd, type] = useState("hostname"),
    [log, write] = useState(""),
    [name, rename] = useState(asset.name + "-clone");
  const key = "vm." + id + ".",
    s = lab.settings,
    c = asset.config;
  const image = s[key + "image"] && JSON.parse(s[key + "image"]);
  const attached = s[key + "volume"];
  const running = asset.state === "Running";
  const plan = {
    kind: "Provision" as const,
    service: "Virtual machines",
    region: asset.region,
    name: name.trim(),
    cloud: clouds.indexOf(asset.provider),
    project: c.tag,
    cost: Math.round(asset.price * (image?.units || c.units)),
    detail:
      "Size · " +
      image?.units +
      " / Disk · " +
      image?.disk +
      " / Image · " +
      image?.image +
      " / Zone · " +
      image?.zone +
      " / Network · " +
      image?.network,
  };
  const commands: Record<string, string> = {
    hostname: asset.name,
    whoami: "demo",
    lsblk: "vda " + c.disk + "G" + (attached ? "\nvdb " + attached + "G" : ""),
    uptime: running ? "running" : "stopped",
    "systemctl status": "sample-agent active",
    help: "hostname, whoami, lsblk, uptime, systemctl status",
  };
  return (
    <Card className={panel + " md:col-span-2"}>
      <strong>Machine workshop · Local simulation</strong>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <Pick
            name="Extra disk size (GB)"
            options={["64", "128", "256", "512"]}
            value={size}
            change={choose}
          />
          <Button
            variant="outline"
            disabled={lab.viewer}
            onClick={() =>
              lab.save(
                { [key + "volume"]: attached ? "" : size },
                asset.name +
                  (attached
                    ? " · Detached data disk"
                    : " · Attached " + size + " GB"),
              )
            }
          >
            {attached ? "Detach " + attached + " GB disk" : "Attach data disk"}
          </Button>
          <p className="text-sm">
            Image captures the current configuration only. Extra disk estimate{" "}
            {currency(Number(attached || 0) * 0.08)}/mo.
          </p>
          <Button
            variant="outline"
            disabled={lab.viewer}
            onClick={() =>
              lab.save(
                { [key + "image"]: JSON.stringify(c) },
                asset.name + " · Saved machine image",
              )
            }
          >
            Capture machine image
          </Button>
          {image && (
            <>
              <p>
                Revision {image.version} · {image.units} vCPU · {image.disk} GB
              </p>
              <Input
                aria-label="Clone name"
                value={name}
                maxLength={48}
                onChange={(e) => rename(e.target.value)}
              />
              <Button
                disabled={
                  lab.viewer ||
                  !/^[a-z][a-z0-9-]{2,47}$/.test(name) ||
                  lab.exists(plan) ||
                  name === asset.name
                }
                onClick={() => {
                  lab.submit(plan);
                  review();
                }}
              >
                Request VM clone
              </Button>
            </>
          )}
        </div>
        <div className="grid content-start gap-3">
          <strong>Read-only terminal</strong>
          <p className="text-sm">
            No SSH connection. Type help for sample commands.
          </p>
          <pre
            className={input + " overflow-auto whitespace-pre-wrap break-all"}
          >
            {running
              ? log || "$ help\n" + commands.help
              : "Power on to connect."}
          </pre>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              write(
                (
                  log +
                  "\n$ " +
                  cmd +
                  "\n" +
                  (Object.hasOwn(commands, cmd)
                    ? commands[cmd]
                    : "Unknown demo command")
                ).slice(-1200),
              );
              type("");
            }}
          >
            <Input
              aria-label="Machine command"
              maxLength={70}
              value={cmd}
              onChange={(e) => type(e.target.value)}
            />
            <Button disabled={!running || !cmd.trim()} type="submit">
              Run command
            </Button>
          </form>
        </div>
      </div>
    </Card>
  );
}
