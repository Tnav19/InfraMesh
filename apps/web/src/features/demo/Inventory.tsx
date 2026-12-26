import { useState } from "react";
import { Resource } from "./Resource";
import { assetKey } from "./lifecycle";
import { pageOf } from "./catalog";
import { Choice } from "@/features/demo/Choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ChevronRight, Box } from "lucide-react";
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
  const filtered = rows
    .filter(
      (r) =>
        (!type || r[2] === type) &&
        r.join(" ").toLowerCase().includes(search.trim().toLowerCase()),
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
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_300px]">
        <Card className="min-w-0 gap-3 border border-border p-4 shadow-xs ring-0">
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-36 flex-1"
              placeholder="Search resources or projects"
              aria-label="Search inventory"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
                pick(undefined);
              }}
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
          {filtered.slice(start, start + 12).map((r) => (
            <button
              key={assetKey(r)}
              className="flex cursor-pointer items-center gap-3 rounded-lg border-t border-border px-2 py-3 text-left text-sm hover:bg-slate-50 aria-pressed:bg-indigo-50"
              aria-pressed={chosen?.[1] === r[1] && chosen?.[0] === r[0]}
              onClick={() => pick(r)}
            >
              <Box size={18} className="shrink-0 text-indigo-600" />
              <span className="mr-auto grid break-all">
                <b>{r[1]}</b>
                <span className="text-xs text-slate-500">
                  {r[0]} · {r[2]}
                  {lab.assets[assetKey(r)]?.state === "Stopped" && " · Stopped"}
                </span>
              </span>
              <span className="hidden truncate text-xs sm:block">{r[3]}</span>
              <ChevronRight size={16} />
            </button>
          ))}
        </Card>
        <Card
          className={`order-first min-w-0 gap-3 border border-border p-5 text-sm shadow-xs ring-0 xl:sticky xl:top-5 xl:order-last xl:grid ${chosen ? "grid" : "hidden"}`}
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
