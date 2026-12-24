"use client";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { usd } from "./model";
export function Breakdown({
  title,
  totals,
}: {
  title: string;
  totals: Map<string, number>;
}) {
  const max = Math.max(0.01, ...Array.from(totals.values(), Math.abs));
  return (
    <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
      <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
        {title}
      </h2>
      {!totals.size && (
        <p className="text-sm leading-relaxed text-slate-600">
          No charges recorded
        </p>
      )}
      {[...totals]
        .sort((a, b) => b[1] - a[1])
        .map(([name, value]) => (
          <div key={name} className="space-y-1.5 [&_b]:ml-auto">
            <section className="flex flex-wrap items-center gap-3">
              {name}
              <b>{usd(value)}</b>
            </section>
            <div
              className={cn(
                "h-2 rounded-full",
                value < 0 ? "bg-teal-500" : "bg-indigo-500",
              )}
              style={{ width: (Math.abs(value) * 100) / max + "%" }}
            />
          </div>
        ))}
    </Card>
  );
}
