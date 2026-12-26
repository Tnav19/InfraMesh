import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Pick, input, download } from "./Plans";
import type { Lab } from "./useLab";
export type Props = { lab: Lab };
export function useBench(lab: Lab, name: string) {
  const key = "bench." + name;
  const saved: Record<string, string> = JSON.parse(lab.settings[key] || "{}");
  const [draft, edit] = useState<Record<string, string>>({});
  const [notice, report] = useState("");
  const v = { ...saved, ...draft };
  const get = (k: string, d = "") => v[k] ?? d;
  const set = (k: string, x: string) => edit((old) => ({ ...old, [k]: x }));
  function save(event: string, patch: Record<string, string> = {}) {
    if (lab.viewer) return;
    lab.save(
      { [key]: JSON.stringify({ ...v, ...patch }) },
      name + " · " + event,
    );
    edit({});
    report(event);
  }
  const pick = (label: string, options: string[]) => (
    <Pick
      name={label}
      options={options}
      value={get(label, options[0])}
      change={(x) => set(label, x)}
    />
  );
  const field = (label: string, d = "", multi = false) => (
    <label className="grid gap-1.5 text-sm">
      {label}
      {multi ? (
        <textarea
          className={input}
          value={get(label, d)}
          maxLength={4000}
          onChange={(e) => set(label, e.target.value)}
        />
      ) : (
        <Input
          value={get(label, d)}
          maxLength={128}
          onChange={(e) => set(label, e.target.value)}
        />
      )}
    </label>
  );
  const toggle = (k: string) => (
    <label className="flex items-center gap-3 py-1 text-sm">
      <Switch
        checked={get(k) === "yes"}
        onCheckedChange={(x) => set(k, x ? "yes" : "no")}
      />
      {k}
    </label>
  );
  const action = (label: string, fn: () => void, disabled = false) => (
    <Button disabled={disabled || lab.viewer} onClick={fn}>
      {label}
    </Button>
  );
  const feedback = (
    <output className="text-sm font-medium text-foreground" aria-live="polite">
      {notice}
    </output>
  );
  return {
    saved,
    get,
    set,
    save,
    pick,
    field,
    toggle,
    action,
    report,
    feedback,
  };
}
export function Box({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-sm text-card-foreground">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}
export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}
export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">{children}</div>;
}
export function evidence(name: string, data: unknown) {
  download(
    name + ".json",
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
}
