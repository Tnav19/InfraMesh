import { useState } from "react";
import {
  Activity,
  ChevronRight,
  Clock3,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  Cloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Art, brand, palette } from "./ProviderArt";
import { clouds, currency, type Lab } from "./useLab";

type Row = {
  i: number;
  count: number;
  cost: number;
  accounts: number;
  saving: number;
};
const panel =
  "min-w-0 gap-0 rounded-2xl border border-border bg-card px-5 py-4 shadow-none ring-0";
const action =
  "cursor-pointer text-xs font-semibold text-primary hover:underline";
const sub = "text-xs text-muted-foreground";
function Spend({
  rows,
  days,
  total,
}: {
  rows: Row[];
  days: number[];
  total: number;
}) {
  const [index, hover] = useState<number>();
  const series = rows.map((row) => {
    const weights = days.map(
      (d, k) =>
        d *
        (1 +
          0.17 * Math.sin(k * 0.81 + row.i * 2) +
          0.1 * Math.cos(k * 1.15 + row.i)),
    );
    const sum = weights.reduce((n, a) => n + a, 0);
    return {
      ...row,
      values: weights.map(
        (n) =>
          (((n * row.cost) / sum) * days.reduce((s, n) => s + n, 0)) / total,
      ),
    };
  });
  const max =
    Math.ceil(Math.max(...series.flatMap((s) => s.values)) / 150) * 150;
  const x = (i: number) => 48 + (i * 596) / (days.length - 1);
  const y = (v: number) => 149 - (v * 137) / max;
  return (
    <Card className={panel}>
      <h2 className="text-base font-semibold">Cloud spend over time</h2>
      <p className={sub + " mt-1"}>Daily cost · Last {days.length} days</p>
      <div className="mt-3 flex flex-wrap gap-4">
        {series.map((s) => (
          <div key={s.i} className="flex items-center gap-2 text-xs">
            <Art i={s.i} size={26} />
            {index === undefined ? clouds[s.i] : currency(s.values[index] ?? 0)}
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: palette[s.i] }}
            />
          </div>
        ))}
      </div>
      <svg
        role="img"
        aria-label={
          "Daily sample spend for " +
          series
            .map(
              (r) =>
                clouds[r.i] +
                " " +
                currency(r.values.reduce((n, v) => n + v, 0)),
            )
            .join(", ")
        }
        viewBox="0 0 650 177"
        className="my-auto w-full text-muted-foreground"
        onMouseLeave={() => hover(undefined)}
      >
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <text
              x="0"
              y={y((max * i) / 3) + 3}
              fill="currentColor"
              fontSize="11"
            >
              {currency((max * i) / 3)}
            </text>
            <path
              d={"M48 " + y((max * i) / 3) + "h596"}
              stroke="var(--color-border)"
              strokeDasharray="5 4"
            />
          </g>
        ))}
        {series.map((r) => (
          <polyline
            key={r.i}
            points={r.values.map((v, i) => x(i) + "," + y(v)).join(" ")}
            fill="none"
            stroke={palette[r.i]}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        ))}
        {days.map((_, i) => (
          <g key={i}>
            {(i === 0 ||
              i === days.length - 1 ||
              (i % Math.ceil(days.length / 6) === 0 &&
                i < days.length - 2)) && (
              <text
                x={x(i)}
                textAnchor={i === days.length - 1 ? "end" : "middle"}
                y="170"
                fontSize="11"
                fill="currentColor"
              >
                Day {i + 1}
              </text>
            )}
            {index === i && (
              <path
                stroke="currentColor"
                opacity=".55"
                d={"M" + x(i) + " 10v140"}
              />
            )}
            <rect
              x={x(i) - 298 / (days.length - 1)}
              width={596 / (days.length - 1)}
              height="152"
              fill="transparent"
              onMouseEnter={() => hover(i)}
            />
          </g>
        ))}
      </svg>
    </Card>
  );
}
export function CloudHome({
  lab,
  go,
  rows,
  cost,
  days,
  total,
  scope,
}: {
  lab: Lab;
  go: (id: number) => void;
  rows: Row[];
  days: number[];
  total: number;
  cost: number;
  scope: (i: number) => void;
}) {
  const count = rows.reduce((s, r) => s + r.count, 0),
    accounts = rows.reduce((s, r) => s + r.accounts, 0),
    saving = rows.reduce((s, r) => s + r.saving, 0);
  const pending = lab.pending.length;
  const risk =
    rows.some((r) => r.i === 1) &&
    !lab.applied.some((c) => c.kind === "Secure");
  const metrics = [
    [
      "Discovered resources",
      count.toLocaleString("en-US"),
      Layers,
      "Across " + accounts + " cloud accounts",
      2,
    ],
    [
      "Cloud spend",
      currency(cost),
      Wallet,
      "Last " + days.length + " days · Sample",
      3,
    ],
    ["Potential savings", currency(saving), Cloud, "Estimated per month", 4],
    [
      "Pending approvals",
      pending,
      ShieldCheck,
      pending ? "Review planned changes" : "All caught up",
      10,
    ],
  ] as const;
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-secondary px-5 py-4 lg:min-h-[92px]">
        <Sparkles className="text-primary" size={31} />
        <div className="mr-auto">
          <h2 className="text-xl font-semibold tracking-tight">
            Everything you manage, in one place.
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {rows.length} {rows.length === 1 ? "provider" : "providers"} · Demo
            workspace ·{" "}
            {saving
              ? "Save up to " + currency(saving) + " a month"
              : "Savings reviewed"}
          </p>
        </div>
        <Button
          variant="outline"
          className="bg-card text-xs font-semibold"
          onClick={() => go(4)}
        >
          View recommendations
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {lab.widgets.map((id, pos) => {
          const [label, value, Icon, hint, target] = metrics[id];
          return (
            <button
              key={id}
              onClick={() => go(target)}
              draggable={!lab.viewer}
              onDragStart={(e) =>
                e.dataTransfer.setData(
                  "application/x-inframesh-widget",
                  String(pos),
                )
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = e.dataTransfer.getData(
                  "application/x-inframesh-widget",
                );
                if (from) lab.moveWidget(+from, pos);
              }}
              className="relative flex min-h-[116px] min-w-0 cursor-pointer flex-col items-start rounded-2xl border bg-card px-3 py-3 text-left hover:border-primary sm:px-4"
            >
              <span className="text-xs text-muted-foreground sm:pr-8">
                {label}
              </span>
              <Icon className="absolute top-3 right-3 hidden size-8 rounded-lg bg-secondary p-1.5 text-primary sm:block" />
              <strong className="my-1 text-2xl tracking-tight sm:text-[28px]">
                {value}
              </strong>
              <span className={sub + " mt-auto"}>{hint}</span>
            </button>
          );
        })}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Spend key={days.length} rows={rows} days={days} total={total} />
        <Card className={panel}>
          <div className="flex justify-between gap-2">
            <h2 className="text-base font-semibold">Connected providers</h2>
            <button className={action} onClick={() => go(1)}>
              Manage
            </button>
          </div>
          <p className={sub + " mb-1 mt-1"}>Status and discovered inventory</p>
          {rows.map((r) => (
            <button
              key={r.i}
              onClick={() => {
                scope(r.i);
                go(2);
              }}
              className="flex cursor-pointer items-center gap-3 py-2.5 text-left hover:text-primary"
            >
              <Art i={r.i} size={40} />
              <span className="grid flex-1 gap-1">
                <span className="flex justify-between gap-2 text-[13px] font-semibold">
                  {brand[r.i]}
                  <b className="text-sm">{r.count}</b>
                </span>
                <span className={sub}>
                  {r.accounts} {["accounts", "subscriptions", "projects"][r.i]}
                </span>
                <span className="mt-1 h-1.5 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: (100 * r.count) / Math.max(count, 1) + "%",
                      backgroundColor: palette[r.i],
                    }}
                  />
                </span>
              </span>
            </button>
          ))}
        </Card>
        <Card className={panel}>
          <h2 className="text-base font-semibold">What needs your attention</h2>
          <p className={sub + " my-1"}>Recommended next steps</p>
          {(
            [
              [
                Wallet,
                "Review spend",
                "Potential monthly savings",
                currency(saving) + "/mo",
                4,
              ],
              [
                ShieldCheck,
                risk ? "Storage access finding" : "Storage access",
                "Review public permissions",
                risk ? "High risk" : "Reviewed",
                5,
              ],
              [
                Clock3,
                pending + " awaiting approval",
                "Review planned actions",
                pending ? "Review" : "Clear",
                10,
              ],
            ] as const
          ).map(([Icon, label, hint, status, id]) => (
            <button
              key={id}
              className="flex cursor-pointer items-center gap-3 border-b py-2.5 text-left text-[13px] hover:text-primary"
              onClick={() => go(id)}
            >
              <Icon className="shrink-0 text-primary" size={19} />
              <span className="mr-auto grid">
                <b>{label}</b>
                <span className={sub}>{hint}</span>
              </span>
              <strong
                className={
                  "text-xs " +
                  (status === "High risk"
                    ? lab.settings.dark === "on"
                      ? "text-rose-300"
                      : "text-rose-700"
                    : "text-secondary-foreground")
                }
              >
                {status}
              </strong>
            </button>
          ))}
        </Card>
        <Card className={panel}>
          <h2 className="text-base font-semibold">Quick actions</h2>
          <p className={sub + " my-1"}>What would you like to do?</p>
          {(
            [
              [Plus, "Deploy app", 9],
              [Search, "Find a resource", 2],
              [Activity, "Investigate an alert", 15],
              [Sparkles, "Ask assistant", 12],
            ] as const
          ).map(([Icon, label, id]) => (
            <button
              key={id}
              onClick={() => go(id)}
              className="flex cursor-pointer items-center gap-3 py-2.5 text-[13px] font-semibold hover:text-primary"
            >
              <Icon size={18} className="text-primary" />
              {label}
              <ChevronRight
                size={16}
                className="ml-auto text-muted-foreground"
              />
            </button>
          ))}
        </Card>
      </div>
    </div>
  );
}
