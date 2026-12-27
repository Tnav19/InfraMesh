import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowLeft, Camera, Power, RotateCcw, ShieldCheck } from "lucide-react";
import {
  assetKey,
  monthly,
  template,
  type Action,
  type Config,
} from "./lifecycle";
import { regions, clouds, currency, type Lab } from "./useLab";
import { Pick, panel, download } from "./Plans";
import { ResourceIcon } from "./ProviderArt";
import { pageOf } from "./catalog";
import { Machine } from "./Machine";

export function Resource({
  row,
  lab,
  back,
  open,
}: {
  row: string[];
  lab: Lab;
  back: () => void;
  open: (provider: number, target: number) => void;
}) {
  const id = assetKey(row),
    cloud = clouds.indexOf(row[0]);
  const release = lab.applied.find((c) => String(c.id) === row[5]);
  const asset =
    lab.assets[id] ?? template(row, release?.region ?? regions[cloud], release);
  const c = asset.config,
    running = asset.state === "Running";
  const storage = ["S3", "Blob", "Storage"].includes(row[2]);
  const database = ["RDS", "SQL", "Cloud SQL", "Managed databases"].includes(
    row[2],
  );
  const vm = ["EC2", "VM", "Compute", "Virtual machines"].includes(row[2]);
  const [confirm, ask] = useState<Action>(),
    [error, warn] = useState(""),
    [text, type] = useState(""),
    [filter, search] = useState("");
  function act(action: Action) {
    try {
      lab.operate(id, asset, action);
      warn("");
      ask(undefined);
      type("");
      if (action.type === "Delete") back();
    } catch (e) {
      warn((e as Error).message);
    }
  }
  function change(patch: Partial<Config>) {
    act({ type: "Configure", patch });
  }
  const tabs = [
    "Overview",
    "Configuration",
    "Monitoring",
    "Networking",
    "Permissions",
    "Backups",
    "Activity",
    "Troubleshoot",
  ];
  const metrics = {
    "CPU %": Math.round(72 / c.replicas),
    "Memory %": Math.round(88 / c.units),
    "Disk %": Math.round((35 * 100) / c.disk),
    "Network MB/s": 12 * c.replicas,
    "Latency ms": Math.round(95 / c.replicas),
    "Errors / hour": c.replicas === 1 ? 2 : 0,
  };
  const links = lab.applied.filter(
    (a) => a.cloud === cloud && a.project === row[3] && String(a.id) !== row[5],
  );
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={back}>
          <ArrowLeft />
          Inventory
        </Button>
        <ResourceIcon i={cloud} type={asset.type} />
        <h2 className="break-all text-[26px] font-semibold">{asset.name}</h2>
        <Badge
          variant="secondary"
          className={running ? "bg-emerald-50 text-emerald-800" : ""}
        >
          ● {asset.state}
        </Badge>
        <Badge className="bg-orange-50 text-amber-800">Demo resource</Badge>
        <span className="text-sm text-muted-foreground">
          {asset.type} · {asset.region}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!lab.viewer && (
          <>
            <Button onClick={() => act({ type: running ? "Stop" : "Start" })}>
              <Power />
              {running ? "Stop" : "Start"}
            </Button>
            <Button
              variant="outline"
              disabled={!running}
              onClick={() => act({ type: "Restart" })}
            >
              Restart
            </Button>
            <Button variant="outline" onClick={() => act({ type: "Snapshot" })}>
              <Camera />
              Create snapshot
            </Button>
            <Button
              variant="outline"
              disabled={!asset.previous.length}
              onClick={() => act({ type: "Rollback" })}
            >
              <RotateCcw />
              Undo configuration
            </Button>
            <Button
              variant="outline"
              className="text-rose-700"
              disabled={
                running ||
                c.protected ||
                (!!release && lab.dependent(release.id))
              }
              onClick={() => ask({ type: "Delete" })}
            >
              {release && lab.dependent(release.id)
                ? "Remove migration target first"
                : "Delete resource"}
            </Button>
          </>
        )}
        <Button
          variant="secondary"
          onClick={() =>
            download(
              asset.name + ".json",
              new Blob([JSON.stringify(asset, null, 2)], {
                type: "application/json",
              }),
            )
          }
        >
          Export record
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {lab.viewer
          ? "Read-only view."
          : "Stop the resource to resize compute, change interfaces or delete. Disable deletion protection first."}{" "}
        These actions affect this sample only.
      </p>
      <p role="status" className="text-sm text-teal-700">
        {asset.events[0]}
      </p>
      {error && <p role="alert">{error}</p>}
      <Tabs defaultValue="Overview" className="min-w-0">
        <TabsList className="h-auto max-w-full flex-wrap justify-start">
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t} className="h-9 flex-none px-3">
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="Overview">
          <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <Card className={panel}>
              <h3 className="text-base font-semibold">
                Resource configuration
              </h3>
              <div className="grid gap-x-3 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["Project", row[3]],
                  ["Account", row[4]],
                  ["Zone", c.zone],
                  ["Image", c.image],
                  ["Compute", c.units + " vCPU"],
                  ["Storage", c.disk + " GB"],
                  ["Network", c.network],
                  ["Replicas", c.replicas],
                  ["Monthly estimate", currency(monthly(asset))],
                ].map(([k, v]) => (
                  <div key={k} className="grid gap-1">
                    <span className="text-xs text-muted-foreground">{k}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              <Button
                onClick={() =>
                  open(
                    cloud,
                    pageOf(
                      storage
                        ? "Storage explorer"
                        : database
                          ? "Database studio"
                          : vm
                            ? "Cloud shell"
                            : row[2] === "Kubernetes"
                              ? "Kubernetes"
                              : "Logs and traces",
                    ),
                  )
                }
              >
                {storage
                  ? "Browse storage"
                  : database
                    ? "Open SQL editor"
                    : vm
                      ? "Open sample terminal"
                      : row[2] === "Kubernetes"
                        ? "Inspect cluster"
                        : "Inspect logs"}
              </Button>
            </Card>
            <Card className={panel}>
              <b>Dependencies</b>
              <p>
                {c.network} → {asset.name} →{" "}
                {release?.database ? "PostgreSQL" : "Managed disk"}
              </p>
              <p>
                {c.identity} · {c.ingress}
              </p>
              <b>Related in this project</b>
              {links.length ? (
                links.map((a) => <span key={a.id}>{a.name}</span>)
              ) : (
                <span>No other approved deployments.</span>
              )}
              <Button variant="outline" onClick={() => open(cloud, 14)}>
                Open network map
              </Button>
            </Card>
            {vm && (
              <Machine
                key={id}
                asset={asset}
                lab={lab}
                id={id}
                review={() => open(cloud, 10)}
              />
            )}
          </div>
        </TabsContent>
        <TabsContent value="Configuration">
          <Card className={panel}>
            <strong>
              Revision {c.version} · {currency(monthly(asset))}/month
            </strong>
            <fieldset
              disabled={lab.viewer}
              className="grid gap-4 sm:grid-cols-2"
            >
              <fieldset
                disabled={running}
                className="grid gap-4 disabled:opacity-60"
              >
                <Pick
                  name="Compute size"
                  options={["1", "2", "4", "8", "16"]}
                  value={String(c.units)}
                  change={(v) => change({ units: +v })}
                />
                <Pick
                  name="Network interface"
                  value={c.nic}
                  options={["eth0", "eth0 + eth1", "Isolated NIC"]}
                  change={(nic) => change({ nic })}
                />
                <Pick
                  name="Availability zone"
                  options={["Automatic", "Zone 1", "Zone 2", "Zone 3"]}
                  value={c.zone}
                  change={(zone) => change({ zone })}
                />
              </fieldset>
              <div className="grid gap-4">
                <Pick
                  name="Volume size (GB)"
                  value={String(c.disk)}
                  options={["64", "128", "256", "512"]}
                  change={(v) => change({ disk: +v })}
                />
                <Pick
                  name="Replica count"
                  options={Array.from({ length: 20 }, (_, i) => String(i + 1))}
                  value={String(c.replicas)}
                  change={(v) => change({ replicas: +v })}
                />
                <Pick
                  name="Image"
                  options={Array.from(
                    new Set([
                      c.image,
                      "Ubuntu 24.04",
                      "Windows Server",
                      "RHEL",
                      "Custom image",
                    ]),
                  )}
                  value={c.image}
                  change={(image) => change({ image })}
                />
              </div>
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  change({
                    tag: String(new FormData(e.currentTarget).get("tag")),
                  });
                }}
              >
                <label>
                  Owner tag
                  <Input
                    key={c.version}
                    defaultValue={c.tag}
                    required
                    name="tag"
                    maxLength={48}
                  />
                </label>
                <Button type="submit">Save tag</Button>
              </form>
              <label className="flex items-center gap-2">
                <Switch
                  checked={c.protected}
                  onCheckedChange={(value) => change({ protected: value })}
                />
                Deletion protection
              </label>
            </fieldset>
          </Card>
        </TabsContent>
        <TabsContent value="Monitoring">
          <Card className={panel}>
            <b>Simulated telemetry · Current sample</b>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {Object.entries(metrics).map(([name, n]) => (
                <div className="rounded-xl border border-border p-4" key={name}>
                  {name}
                  <strong className="block text-2xl">{running ? n : 0}</strong>
                  <div className="mt-3 flex h-14 items-end gap-1">
                    {[
                      0.6, 0.85, 0.7, 0.33, 0.45, 0.76, 0.97, 0.7, 0.86, 0.63,
                      1,
                    ].map((factor, i) => (
                      <span
                        key={i}
                        className="flex-1 rounded-t bg-indigo-500"
                        style={{
                          height: running ? Math.min(100, n * factor) + "%" : 0,
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              onClick={() => open(cloud, pageOf("Logs and traces"))}
            >
              Query application logs
            </Button>
          </Card>
        </TabsContent>
        <TabsContent value="Networking">
          <Card className={panel}>
            <fieldset disabled={lab.viewer} className="grid gap-4">
              <Pick
                name="Connected subnet"
                options={["Private A", "Private B", "Isolated"]}
                value={c.network}
                change={(network) => change({ network })}
              />
              <Pick
                name="Firewall policy"
                value={c.ingress}
                options={[
                  "Private HTTPS",
                  "Internal services",
                  "Bastion only",
                  "Deny all",
                ]}
                change={(ingress) => change({ ingress })}
              />
            </fieldset>
            <p>
              {c.nic} · {c.network} · {c.ingress}
            </p>
            <Button
              variant="outline"
              onClick={() => open(cloud, pageOf("Subnets and routes"))}
            >
              Edit a route plan
            </Button>
          </Card>
        </TabsContent>
        <TabsContent value="Permissions">
          <Card className={panel}>
            <ShieldCheck />
            <fieldset disabled={lab.viewer}>
              <Pick
                name="Workload identity"
                value={c.identity}
                options={["Reader", "Backup operator", "Application", "None"]}
                change={(identity) => change({ identity })}
              />
            </fieldset>
            <p>External access disabled · Storage encrypted</p>
            <Button onClick={() => open(cloud, pageOf("Policy simulator"))}>
              Simulate permissions
            </Button>
          </Card>
        </TabsContent>
        <TabsContent value="Backups">
          <Card className={panel}>
            <fieldset
              className="grid gap-4 sm:grid-cols-2"
              disabled={lab.viewer}
            >
              <label className="flex items-center gap-2">
                <Switch
                  checked={c.daily}
                  onCheckedChange={(daily) => change({ daily })}
                />
                Daily policy · 02:00 UTC
              </label>
              <Pick
                name="Maximum recovery points"
                value={String(c.retention)}
                options={["7", "14", "30"]}
                change={(v) => change({ retention: +v })}
              />
            </fieldset>
            <p>
              Policy preview only. Create snapshots manually to rehearse
              recovery.
            </p>
            {!asset.points.length && <p>No recovery points yet.</p>}
            {asset.points.map((point, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto">
                  {point.when} · {point.label} · {point.config.units} vCPU
                </span>
                <Button
                  disabled={lab.viewer}
                  onClick={() => ask({ type: "Restore", index })}
                >
                  Restore snapshot
                </Button>
                <Button
                  disabled={lab.viewer || c.protected}
                  variant="outline"
                  onClick={() => ask({ type: "Expire", index })}
                >
                  Expire
                </Button>
              </div>
            ))}
          </Card>
        </TabsContent>
        <TabsContent value="Activity">
          <Card className={panel}>
            <Input
              placeholder="Filter activity"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            {asset.events
              .filter((e) => e.toLowerCase().includes(filter.toLowerCase()))
              .map((e, i) => (
                <p key={i} className="break-all font-mono text-xs">
                  {e}
                </p>
              ))}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                act({
                  type: "Comment",
                  message: String(new FormData(e.currentTarget).get("message")),
                });
                e.currentTarget.reset();
              }}
            >
              <Input
                aria-label="Comment"
                name="message"
                maxLength={300}
                required
                placeholder="Mention @Sarah in a sample note"
              />
              <Button disabled={lab.viewer} type="submit">
                Comment
              </Button>
            </form>
            {asset.comments.map((v, i) => (
              <p className="break-all" key={i}>
                {v}
              </p>
            ))}
          </Card>
        </TabsContent>
        <TabsContent value="Troubleshoot">
          <Card className={panel}>
            <strong>Boot diagnostics</strong>
            <code>
              {!running
                ? "Stopped · Start to resume checks"
                : c.network === "Isolated" || c.ingress === "Deny all"
                  ? "Boot succeeded · Network blocked by configuration"
                  : "Boot succeeded · Internal checks passed"}
            </code>
            <p>
              {!asset.points.length
                ? "Create a recovery point before making changes."
                : "Recovery point available."}
            </p>
            <Button
              variant="outline"
              onClick={() => open(cloud, pageOf("Incident response"))}
            >
              Open incident drill
            </Button>
          </Card>
        </TabsContent>
      </Tabs>
      <Dialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!v) {
            ask(undefined);
            type("");
          }
        }}
      >
        <DialogContent>
          <DialogTitle>
            {confirm?.type} · {asset.name}
          </DialogTitle>
          <DialogDescription>
            {confirm?.type === "Delete"
              ? "Move this sample to Recently deleted."
              : "This changes the local recovery configuration."}{" "}
            Enter the resource name to confirm.
          </DialogDescription>
          <Input
            aria-label="Confirm resource name"
            value={text}
            onChange={(e) => type(e.target.value)}
          />
          <Button
            disabled={text !== asset.name}
            onClick={() => confirm && act(confirm)}
          >
            Confirm {confirm?.type.toLowerCase()}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
