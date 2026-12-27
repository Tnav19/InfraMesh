import { useState } from "react";
import { Resource } from "./Resource";
import { assetKey } from "./lifecycle";
import { pageOf } from "./catalog";
import { Choice } from "@/features/demo/Choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Art, ResourceIcon } from "./ProviderArt";
import {
  ChevronRight,
  Layers,
  Server,
  Database,
  HardDrive,
} from "lucide-react";
import { clouds, regions, type Lab } from "./useLab";

export function Inventory({
  rows,
  selected,
  lab,
  open,
}: {
  rows: string[][];
  selected: string;
  lab: Lab;
  open: (provider: number, page: number) => void;
}) {
  const [manage, setManage] = useState(false);
  const removed = Object.entries(lab.assets).filter(
    ([, a]) => a.state === "Deleted",
  );
  const [search, setSearch] = useState(selected),
    [type, select] = useState(""),
    [offset, setOffset] = useState(0),
    [chosen, pick] = useState<string[] | undefined>(() =>
      rows.find((r) => r[1] === selected),
    );
  const [group, setGroup] = useState("All resources"),
    [status, setStatus] = useState("All statuses"),
    [region, setRegion] = useState("All regions");
  const categories = [
    "All resources",
    "Compute",
    "Storage",
    "Databases",
    "Other",
  ];
  const category = (r: string[]) =>
    [
      "EC2",
      "VM",
      "Compute",
      "Virtual machines",
      "Container",
      "Kubernetes",
    ].includes(r[2])
      ? "Compute"
      : ["S3", "Blob", "Storage"].includes(r[2])
        ? "Storage"
        : ["SQL", "RDS", "Cloud SQL", "Managed databases"].includes(r[2])
          ? "Databases"
          : "Other";
  const location = (r: string[]) =>
    lab.assets[assetKey(r)]?.region ??
    lab.applied.find((c) => String(c.id) === r[5])?.region ??
    regions[clouds.indexOf(r[0])];
  const state = (r: string[]) =>
    lab.assets[assetKey(r)]?.state === "Stopped"
      ? "Stopped"
      : category(r) === "Storage"
        ? "Healthy"
        : category(r) === "Databases"
          ? "Available"
          : "Running";
  function refresh() {
    setOffset(0);
    pick(undefined);
  }
  const filtered = rows
    .filter(
      (r) =>
        (!type || r[2] === type) &&
        (group === "All resources" || category(r) === group) &&
        (status === "All statuses" || state(r) === status) &&
        (region === "All regions" || region === location(r)) &&
        [...r, location(r), lab.assets[assetKey(r)]?.config.tag]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort(
      (a, b) => Number(b[2] === "Container") - Number(a[2] === "Container"),
    );
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((filtered.length - 1) / 12) * 12),
  );
  const cloud = chosen ? clouds.indexOf(chosen[0]) : 0;
  const saved: [string, string][] = JSON.parse(lab.settings.searches || "[]");
  const recent: string[] = JSON.parse(lab.settings.visits || "[]");
  const visits = recent
    .map((id) => rows.find((r) => assetKey(r) === id))
    .filter((r): r is string[] => !!r);
  function visit(row: string[]) {
    const id = assetKey(row);
    if (!lab.viewer)
      lab.save({
        visits: JSON.stringify(
          [id, ...recent.filter((k) => k !== id)].slice(0, 5),
        ),
      });
    pick(row);
    setManage(true);
  }
  const release = lab.applied.find(
    (c) =>
      (c.service ?? "Container") === chosen?.[2] &&
      c.cloud === cloud &&
      c.name === chosen?.[1],
  );
  if (manage && chosen && rows.some((r) => assetKey(r) === assetKey(chosen)))
    return (
      <Resource
        row={chosen}
        lab={lab}
        back={() => {
          pick(undefined);
          setManage(false);
        }}
        open={open}
      />
    );
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[Layers, Server, HardDrive, Database].map((Icon, k) => (
          <button
            key={k}
            onClick={() => {
              setGroup(categories[k]);
              refresh();
            }}
            className="relative cursor-pointer rounded-2xl border bg-card p-4 text-left hover:border-primary"
          >
            <Icon className="absolute top-3 right-3 hidden size-8 rounded-lg bg-secondary p-1.5 text-primary sm:block" />
            <span className="text-xs text-muted-foreground">
              {categories[k]}
            </span>
            <strong className="block text-[27px]">
              {rows
                .filter((r) => !k || category(r) === categories[k])
                .length.toLocaleString("en-US")}
            </strong>
            <span className="text-xs text-muted-foreground">
              {
                [
                  "Current scope",
                  "VMs and containers",
                  "Buckets and blobs",
                  "Managed databases",
                ][k]
              }
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 border-b">
        {categories
          .filter(
            (g) => g !== "Other" || rows.some((r) => category(r) === "Other"),
          )
          .map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={g === group}
              onClick={() => {
                setGroup(g);
                refresh();
              }}
              className="cursor-pointer border-b-2 border-transparent px-1 py-2 text-[13px] text-muted-foreground aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary"
            >
              {g}
            </button>
          ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => open(0, pageOf("Virtual machines"))}>
          Create VM
        </Button>
        {!lab.viewer && (
          <Button
            variant="outline"
            disabled={
              (!search.trim() && !type) ||
              saved.some(([q, t]) => q === search && t === type)
            }
            onClick={() =>
              lab.save({
                searches: JSON.stringify(
                  [[search, type], ...saved].slice(0, 8),
                ),
              })
            }
          >
            Save search
          </Button>
        )}
        {(saved.length > 0 || visits.length > 0) && (
          <details className="w-full min-w-0 text-sm">
            <summary className="cursor-pointer">
              Saved searches and recent resources
            </summary>
            {saved.map(([q, t], index) => (
              <div key={index} className="flex flex-wrap gap-1">
                <Button
                  variant="ghost"
                  className="max-w-full truncate"
                  onClick={() => {
                    setSearch(q);
                    select(t);
                    setOffset(0);
                    pick(undefined);
                  }}
                >
                  Find {[q, t].filter(Boolean).join(" · ")}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    lab.save({
                      searches: JSON.stringify(
                        saved.filter((_, i) => index !== i),
                      ),
                    })
                  }
                >
                  Forget search
                </Button>
              </div>
            ))}
            {visits.map((row) => (
              <Button
                key={assetKey(row)}
                variant="outline"
                onClick={() => visit(row)}
              >
                Reopen {row[1]}
              </Button>
            ))}
          </details>
        )}
        <Button
          variant="outline"
          onClick={() => open(0, pageOf("Account onboarding"))}
        >
          Import inventory
        </Button>
        {removed.length > 0 && (
          <details className="w-full rounded-xl border border-border p-3">
            <summary className="cursor-pointer">
              Recently deleted · {removed.length}
            </summary>
            {removed.map(([key, asset]) => (
              <div
                key={key}
                className="mt-3 flex items-center justify-between gap-2"
              >
                <span>
                  {asset.name} · {asset.provider}
                </span>
                <Button
                  disabled={lab.viewer}
                  onClick={() => lab.operate(key, asset, { type: "Recover" })}
                >
                  Recover resource
                </Button>
              </div>
            ))}
          </details>
        )}
      </div>
      <div className="grid min-w-0 items-start gap-4">
        <Card className="min-w-0 gap-3 border border-border p-4 shadow-xs ring-0">
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-36 flex-1"
              placeholder="Search name, ID, project or tag"
              aria-label="Search inventory"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
                pick(undefined);
              }}
            />
            <Choice
              label="Region"
              compact
              value={region}
              onChange={(v) => {
                setRegion(v);
                refresh();
              }}
              options={["All regions", ...new Set(rows.map(location))].map(
                (label) => ({ label, value: label }),
              )}
            />
            <Choice
              label="Status"
              compact
              value={status}
              onChange={(v) => {
                setStatus(v);
                refresh();
              }}
              options={[
                "All statuses",
                "Running",
                "Available",
                "Healthy",
                "Stopped",
              ].map((label) => ({ label, value: label }))}
            />
            <Choice
              label="Service"
              compact
              value={type}
              onChange={(v) => {
                select(v);
                setOffset(0);
                pick(undefined);
              }}
              options={[
                { value: "", label: "All services" },
                ...Array.from(new Set(rows.map((r) => r[2]))).map((label) => ({
                  label,
                  value: label,
                })),
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-auto">
              {filtered.length ? start + 1 : 0}–
              {Math.min(start + 12, filtered.length)} of {filtered.length}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!start}
              onClick={() => setOffset(start - 12)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={start + 12 >= filtered.length}
              onClick={() => setOffset(start + 12)}
            >
              Next
            </Button>
          </div>
          {!filtered.length && (
            <p className="py-6 text-center text-sm text-slate-500">
              No matches. Try another name or service.
            </p>
          )}
          <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_1fr_.8fr_18px] items-center gap-2 rounded-lg bg-muted px-3 py-2 text-[11px] font-semibold text-muted-foreground lg:grid">
            {[
              "Resource",
              "Provider",
              "Service",
              "Region",
              "Environment",
              "State",
              "",
            ].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
          <div className="divide-y divide-border">
            {filtered.slice(start, start + 12).map((r) => (
              <button
                key={assetKey(r)}
                className="grid w-full cursor-pointer grid-cols-[1fr_auto_16px] items-center gap-2 px-2 py-3 text-left text-[13px] hover:bg-muted aria-pressed:bg-secondary lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_.8fr_18px] lg:px-3"
                aria-pressed={!!chosen && assetKey(chosen) === assetKey(r)}
                onClick={() => {
                  pick(r);
                  document
                    .getElementById("demo-heading-main")
                    ?.scrollIntoView();
                }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <ResourceIcon i={clouds.indexOf(r[0])} type={r[2]} />
                  <span className="grid min-w-0">
                    <b className="break-all">{r[1]}</b>
                    <span className="truncate text-xs text-muted-foreground">
                      {r[3]}
                    </span>
                  </span>
                </span>
                <span className="hidden items-center gap-2 lg:flex">
                  <Art i={clouds.indexOf(r[0])} size={28} />
                  {r[0]}
                </span>
                <span className="hidden lg:block">{r[2]}</span>
                <span className="hidden lg:block">{location(r)}</span>
                <span className="hidden lg:block">
                  {r[4].split(" ").at(-1)}
                </span>
                <span
                  className={
                    "w-fit rounded-md px-2 py-1 text-[11px] font-semibold " +
                    (state(r) === "Stopped"
                      ? "bg-muted text-muted-foreground"
                      : "bg-emerald-50 text-emerald-800")
                  }
                >
                  ● {state(r)}
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </Card>
        <Card
          className={`order-first min-w-0 gap-3 border border-border p-5 text-sm shadow-xs ring-0  ${chosen ? "grid" : "hidden"}`}
        >
          {chosen ? (
            details()
          ) : (
            <p>
              Select a resource to inspect its provider, project and available
              actions.
            </p>
          )}
        </Card>
      </div>
    </>
  );
  function details() {
    if (!chosen) return null;
    return (
      <div className="grid gap-3">
        <b className="break-all">{chosen[1]}</b>
        <span>
          {chosen[0]} · {release?.region ?? regions[cloud]} · {chosen[2]}
        </span>
        <span>Project · {chosen[3]}</span>
        <span>Account · {chosen[4]}</span>
        <Button onClick={() => visit(chosen)}>Manage resource</Button>
        <Button variant="outline" onClick={() => pick(undefined)}>
          Close details
        </Button>
        {release && (
          <p>
            {release.detail} · ${release.cost}/mo
          </p>
        )}
        <Button variant="outline" onClick={() => open(cloud, 3)}>
          View provider costs
        </Button>
        <Button onClick={() => open(cloud, release ? 10 : 13)}>
          {release ? "Review deployment" : "Explore provider recovery"}
        </Button>
      </div>
    );
  }
}
