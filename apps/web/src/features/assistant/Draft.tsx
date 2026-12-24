"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useEffect, useState } from "react";

import { Props, VM, errorText } from "./model";
export function Draft({
  kind,
  props,
  close,
}: {
  kind: string;
  props: Props;
  close: () => void;
}) {
  const [vms, set] = useState<VM[]>([]),
    [index, pick] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const { api, org, navigate } = props;
  const [projects, setProjects] = useState(props.projects);
  const base = "orgs/" + org.id;
  useEffect(() => {
    let active = true;
    async function list() {
      if (kind !== "compute") {
        const all = await api<Props["projects"]>(base + "/projects");
        if (active) setProjects(all);
        return;
      }
      const all: VM[] = [];
      for (let i = 0; active; i += 50) {
        const r = await api<{ items: VM[]; more: boolean }>(
          base + "/resources?category=Compute&offset=" + i,
        );
        all.push(...r.items);
        if (!r.more) break;
      }
      if (active) set(all);
    }
    list().catch((e) => fail(errorText(e)));
    return () => {
      active = false;
    };
  }, [api, base, kind]);
  const vm = vms[index];
  return (
    <form
      className="flex flex-wrap items-center gap-3 mt-4 grid max-w-2xl gap-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-5 [&_select]:flex-1"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const change =
          kind === "budget"
            ? {
                action: "budget",
                project_id: f.get("project") || null,
                cents: Math.round(Number(f.get("limit")) * 100),
                threshold: Number(f.get("threshold")),
              }
            : {
                action: vm.state === "stopped" ? "start" : "stop",
                connection_id: vm.connection,
                region: vm.region,
                resource_id: vm.id,
              };
        wait(true);
        try {
          await api(base + "/approvals", "POST", {
            change,
            reason: f.get("reason"),
          });
          navigate(8);
        } catch (e) {
          fail(errorText(e));
          wait(false);
        }
      }}
    >
      <h3 className="text-base font-semibold">
        {kind === "budget"
          ? "Propose a monthly budget"
          : "Simulate a power change"}
      </h3>
      {kind === "budget" ? (
        <>
          <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
            Scope
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              name="project"
            >
              <option value="">Organization</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
            USD per month
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              type="number"
              min=".01"
              step=".01"
              max="10000000000"
              name="limit"
              required
            />
          </label>
          <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
            Alert at (%)
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              type="number"
              min="1"
              max="100"
              name="threshold"
              defaultValue="80"
              required
            />
          </label>
        </>
      ) : (
        <>
          <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
            Sandbox resource
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              value={index}
              onChange={(e) => pick(+e.target.value)}
            >
              {vms.map((v, i) => (
                <option key={i} value={i}>
                  {v.provider} · {v.account} · {v.name} · {v.region}
                </option>
              ))}
            </select>
          </label>
          {vm ? (
            <p className="text-sm leading-relaxed text-slate-600">
              {vm.state === "stopped" ? "Start" : "Stop"} {vm.id} · Currently{" "}
              {vm.state}
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-slate-600">
              No sandbox compute instances loaded.
            </p>
          )}
        </>
      )}
      <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
        Reason
        <Input
          className="h-10 w-auto min-w-32 flex-1 bg-white"
          name="reason"
          required
          maxLength={500}
          placeholder="Why is this change needed?"
        />
      </label>
      <p className="text-sm leading-relaxed text-slate-600">
        Another owner or administrator must review this request within 24 hours.
      </p>
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {error}
        </p>
      )}
      <section className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          className="cursor-pointer h-10 px-4 shadow-xs"
          disabled={busy || (kind === "compute" && !vm)}
        >
          Submit for approval
        </Button>
        <Button
          variant="ghost"
          className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
          type="button"
          onClick={close}
        >
          Discard
        </Button>
      </section>
    </form>
  );
}
