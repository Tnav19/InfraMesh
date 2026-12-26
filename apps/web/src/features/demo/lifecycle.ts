import type { Change } from "./useLab";

export type Config = {
  units: number;
  disk: number;
  nic: string;
  zone: string;
  identity: string;
  network: string;
  ingress: string;
  image: string;
  tag: string;
  version: number;
  replicas: number;
  retention: number;
  daily: boolean;
  protected: boolean;
};
type Point = { label: string; when: string; config: Config };
export type Asset = {
  name: string;
  provider: string;
  type: string;
  config: Config;
  state: "Running" | "Stopped" | "Deleted";
  points: Point[];
  events: string[];
  previous: Config[];
  region: string;
  price: number;
  comments: string[];
};
export const assetKey = (row: string[]) =>
  row[5] ? "request-" + row[5] : [row[0], row[1], row[2]].join("/");
export const template = (
  row: string[],
  region: string,
  change?: Change,
): Asset => {
  const detail = change?.detail ?? "";
  const setting = (label: string) =>
    detail
      .split(" / ")
      .find((f) => f.startsWith(label + " · "))
      ?.slice(label.length + 3);
  const config: Config = {
    units: parseInt(setting("Size") ?? "") || 2,
    disk: parseInt(setting("Disk") ?? "") || 64,
    nic: "eth0",
    zone: setting("Zone") ?? "Zone 1",
    identity: "Reader",
    network: setting("Network") ?? "Private A",
    ingress: "Private HTTPS",
    image: setting("Image") ?? "Standard image",
    tag: row[3] || "Shared",
    version: 1,
    replicas: Number(detail.match(/(\d+) replicas/)?.[1] ?? 1),
    retention: 14,
    daily: true,
    protected: false,
  };
  return {
    name: row[1],
    provider: row[0],
    type: row[2],
    config,
    region,
    state: "Running",
    points: [],
    comments: [],
    previous: [],
    events: [
      change
        ? "Provisioned from approved request #" + change.id
        : "Discovered by inventory sync",
    ],
    price: (change?.cost || 36) / config.units / config.replicas,
  };
};
export function monthly(asset: Asset) {
  if (asset.state === "Deleted") return 0;
  const c = asset.config;
  return Math.round(
    (asset.state === "Running" ? asset.price * c.units * c.replicas : 0) +
      Math.max(0, c.disk - 64) * 0.08,
  );
}
export type Action =
  | {
      type:
        | "Start"
        | "Stop"
        | "Restart"
        | "Rollback"
        | "Delete"
        | "Recover"
        | "Snapshot";
    }
  | { type: "Restore" | "Expire"; index: number }
  | { type: "Configure"; patch: Partial<Config> }
  | { type: "Comment"; message: string };
export function transition(asset: Asset, action: Action, when: string): Asset {
  const { state, config, points, previous } = asset;
  const next = { ...asset };
  let message: string = action.type;
  function guard(ok: boolean) {
    if (!ok) throw Error("This action is unavailable in the current state.");
  }
  guard((state === "Deleted") === (action.type === "Recover"));
  const replace = (settings: Config) => {
    if (
      settings.units !== config.units ||
      settings.nic !== config.nic ||
      settings.zone !== config.zone
    )
      guard(state === "Stopped");
    next.previous = [config, ...previous].slice(0, 10);
    next.config = { ...settings, version: config.version + 1 };
  };
  switch (action.type) {
    case "Start":
      guard(state === "Stopped");
      next.state = "Running";
      break;
    case "Stop":
      guard(state === "Running");
      next.state = "Stopped";
      break;
    case "Restart":
      guard(state === "Running");
      break;
    case "Snapshot":
      next.points = [
        { label: "Revision " + config.version, when, config },
        ...points,
      ].slice(0, config.retention);
      break;
    case "Restore":
      guard(!!points[action.index]);
      replace(points[action.index].config);
      message += " · " + points[action.index].label;
      break;
    case "Expire":
      guard(!!points[action.index] && !config.protected);
      next.points = points.filter((_, i) => i !== action.index);
      break;
    case "Configure": {
      const c = { ...config, ...action.patch };
      guard(
        [1, 2, 4, 8, 16].includes(c.units) &&
          [64, 128, 256, 512].includes(c.disk) &&
          Number.isInteger(c.replicas) &&
          c.replicas > 0 &&
          c.replicas <= 20 &&
          [7, 14, 30].includes(c.retention),
      );
      replace(c);
      message += " · " + Object.keys(action.patch).join(", ");
      break;
    }
    case "Rollback":
      guard(previous.length > 0);
      replace(previous[0]);
      next.previous = previous.slice(1);
      break;
    case "Delete":
      guard(!config.protected && state === "Stopped");
      next.state = "Deleted";
      break;
    case "Recover":
      next.state = "Stopped";
      break;
    case "Comment":
      guard(!!action.message.trim());
      next.comments = [
        action.message.trim().slice(0, 300),
        ...asset.comments,
      ].slice(0, 30);
      break;
  }
  next.events = [when + " · " + message, ...asset.events].slice(0, 100);
  return next;
}
