import { useSyncExternalStore, useState } from "react";
import { transition, monthly, type Asset, type Action } from "./lifecycle";

export const clouds = ["AWS", "Azure", "Google Cloud"];
export const rates = [32, 29, 24];
export const regions = ["us-east-1", "eastus", "us-central1"];
export const currency = (v: number) =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
export const tasks = [
  "Rightsize underutilized instances",
  "Optimize storage tiers",
  "Remove unattached disks",
];
export const services = ["ECS Fargate", "Container Apps", "Cloud Run"];
type Status = "Pending" | "Applied" | "Declined" | "Rolled back";
type Draft = {
  kind: "Deploy" | "Optimize" | "Secure" | "Recover" | "Provision";
  service?: string;
  sourceId?: number;
  region?: string;
  name: string;
  cloud: number;
  cost: number;
  detail: string;
  project?: string;
  network?: number;
  database?: boolean;
};
export type Change = Draft & { id: number; status: Status };
type Model = {
  assets: Record<string, Asset>;
  settings: Record<string, string>;
  widgets: number[];
  projects: string[][];
  pinned: string[];
  notes: string[];
  compact: boolean;
  recent: string[];
  roles: Record<string, string>;
  acknowledged: string[];
  changes: Change[];
  events: string[];
  budget: number;
  threshold: number;
};
const key = "inframesh.demo.v2";
function subscribe(notify: () => void) {
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) notify();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(key, notify);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(key, notify);
  };
}
function snapshot() {
  try {
    return localStorage.getItem(key);
  } catch {
    return "unavailable";
  }
}
export function useLab(viewer: boolean) {
  const initial: Model = {
    assets: {},
    settings: {},
    widgets: [0, 1, 2, 3],
    projects: [["E-commerce", "Internal tools"], ["Analytics"]],
    pinned: [],
    notes: [],
    compact: false,
    recent: [],
    roles: {
      John: "FinOps Analyst",
      David: "Cloud Engineer",
      Alex: "Security Analyst",
      Michael: "Viewer",
    },
    acknowledged: [],
    changes: [],
    events: [],
    budget: 14000,
    threshold: 85,
  };
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const [fallback, update] = useState<Model | null>(null);
  let owner = initial;
  let storageError = !!fallback;
  if (fallback) owner = fallback;
  else if (raw) {
    try {
      const value = JSON.parse(raw);
      value.widgets ??= initial.widgets;
      value.assets ??= {};
      value.settings ??= {};
      if (
        !value ||
        !Object.keys(initial).every(
          (k) =>
            Object.hasOwn(value, k) &&
            Array.isArray(value[k]) ===
              Array.isArray(initial[k as keyof Model]) &&
            typeof value[k] === typeof initial[k as keyof Model],
        ) ||
        !value.projects.every(Array.isArray) ||
        value.projects.length !== 2 ||
        value.widgets.length !== 4 ||
        new Set(value.widgets).size !== 4 ||
        !value.widgets.every((n: number) => initial.widgets.includes(n))
      )
        throw Error();
      owner = value;
    } catch {
      storageError = true;
    }
  }
  function set(change: Model | ((old: Model) => Model)) {
    const next = typeof change === "function" ? change(owner) : change;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      update(null);
      window.dispatchEvent(new Event(key));
    } catch {
      update(next);
    }
  }
  const model = viewer ? { ...initial, budget: 4000 } : owner;
  const { changes, events, budget, threshold } = model;
  const pending = changes.filter((c) => c.status === "Pending");
  const applied = changes
    .filter(
      (c) =>
        c.status === "Applied" &&
        model.assets["request-" + c.id]?.state !== "Deleted",
    )
    .map((c) => {
      const asset = model.assets["request-" + c.id];
      return asset ? { ...c, cost: monthly(asset) } : c;
    });
  // Retain names while a deleted deployment can still be recovered.
  const active = changes.filter(
    (c) => c.status === "Pending" || c.status === "Applied",
  );
  function assign(person: string, role: string) {
    if (
      viewer ||
      !Object.hasOwn(owner.roles, person) ||
      owner.roles[person] === role
    )
      return;
    set((m) => ({
      ...m,
      roles: { ...m.roles, [person]: role },
      events: [`Naveen assigned ${role} to ${person}`, ...m.events],
    }));
  }
  function acknowledge(id: string) {
    if (viewer || owner.acknowledged.includes(id)) return;
    set((m) => ({
      ...m,
      acknowledged: [id, ...m.acknowledged],
      events: [`Naveen acknowledged ${id}`, ...m.events],
    }));
  }
  function saveBudget(value: number, percent: number) {
    if (!viewer)
      set((m) => ({
        ...m,
        budget: value,
        threshold: percent,
        acknowledged: m.acknowledged.filter(
          (name) => name !== "Budget threshold reached",
        ),
        events: [
          `Monthly budget set to ${currency(value)} · Alert at ${percent}%`,
          ...m.events,
        ],
      }));
  }
  function exists(d: Draft) {
    return active.some(
      (c) =>
        c.cloud === d.cloud &&
        c.kind === d.kind &&
        (c.kind === "Provision"
          ? c.name === d.name && c.service === d.service
          : c.kind !== "Deploy" ||
            c.name === d.name ||
            c.network === d.network),
    );
  }
  function submit(d: Draft) {
    if (viewer || exists(d)) return;
    const id = changes.length + 1;
    set({
      ...model,
      changes: [{ ...d, id, status: "Pending" }, ...changes],
      events: [
        `#${id} · Naveen requested ${d.name} on ${clouds[d.cloud]}`,
        ...events,
      ],
    });
  }
  function dependent(id: number) {
    return active.some((c) => c.sourceId === id);
  }
  function decide(change: Change, status: Status) {
    if (status === "Rolled back" && dependent(change.id)) return;
    if (
      status === "Applied" &&
      change.sourceId &&
      !applied.some((c) => c.id === change.sourceId)
    )
      return;
    if (
      status === "Rolled back" &&
      model.assets["request-" + change.id]?.config.protected
    )
      return;
    if (
      viewer ||
      !(change.status === "Pending"
        ? ["Declined", "Applied"].includes(status)
        : change.status === "Applied" && status === "Rolled back")
    )
      return;
    const assets = { ...model.assets };
    if (status === "Rolled back") delete assets["request-" + change.id];
    set({
      ...model,
      assets,
      changes: changes.map((c) => (c.id === change.id ? { ...c, status } : c)),
      events: [
        `#${change.id} · Sarah (demo reviewer) · ${status} · ${change.name}`,
        ...events,
      ],
    });
  }
  return {
    assets: model.assets,
    settings: model.settings,
    save: (patch: Record<string, string>, event?: string) => {
      if (viewer) return;
      set({
        ...owner,
        settings: { ...owner.settings, ...patch },
        events: event ? [event, ...owner.events].slice(0, 300) : owner.events,
      });
    },
    operate: (id: string, seed: Asset, action: Action) => {
      if (viewer) return;
      if (
        action.type === "Delete" &&
        id.startsWith("request-") &&
        dependent(Number(id.slice(8)))
      )
        throw Error(
          "Remove or decline the migration target in Approvals first.",
        );
      const next = transition(
        owner.assets[id] ?? seed,
        action,
        new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC",
      );
      set({
        ...owner,
        assets: { ...owner.assets, [id]: next },
        events: [
          next.provider + " · " + next.name + " · " + next.events[0],
          ...owner.events,
        ].slice(0, 300),
      });
    },
    storageError,
    projects: owner.projects,
    pinned: model.pinned,
    notes: model.notes,
    compact: model.compact,
    widgets: model.widgets,
    moveWidget: (from: number, to: number) => {
      if (
        viewer ||
        from === to ||
        ![from, to].every((n) => Number.isInteger(n) && n >= 0 && n < 4)
      )
        return;
      const widgets = [...owner.widgets];
      widgets.splice(to, 0, ...widgets.splice(from, 1));
      set({ ...owner, widgets });
    },
    recent: model.recent,
    setProjects: (projects: string[][]) => {
      if (!viewer) set({ ...owner, projects });
    },
    bookmark: (title: string) => {
      if (!viewer)
        set({
          ...owner,
          pinned: owner.pinned.includes(title)
            ? owner.pinned.filter((t) => t !== title)
            : [title, ...owner.pinned],
        });
    },
    visit: (title: string) => {
      if (!viewer)
        set({
          ...owner,
          recent: [title, ...owner.recent.filter((t) => t !== title)].slice(
            0,
            5,
          ),
        });
    },
    note: (text: string) => {
      if (!viewer && text.trim())
        set({ ...owner, notes: [text.trim(), ...owner.notes].slice(0, 30) });
    },
    layout: () => {
      if (!viewer) set({ ...owner, compact: !owner.compact });
    },
    roles: viewer ? ({} as Record<string, string>) : owner.roles,
    assign,
    acknowledged: model.acknowledged,
    acknowledge,
    viewer,
    events,
    budget,
    threshold,
    pending,
    active,
    applied,
    changes,
    submit,
    decide,
    dependent,
    saveBudget,
    exists,
    reset: () => set(initial),
  };
}
export type Lab = ReturnType<typeof useLab>;
