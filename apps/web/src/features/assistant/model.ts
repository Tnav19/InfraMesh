import type { Api } from "@/lib/api";
import type { Org } from "../workspace/model";
export type Project = { id: string; name: string };
export type Props = {
  org: Org;
  api: Api;
  projects: Project[];
  approvals: boolean;
  navigate: (i: number) => void;
};
export type Turn = {
  id: string;
  question: string;
  message: string;
  tool: string;
  lines: string[];
  model: string;
  draft?: string;
  scope: { provider: string; days: number };
};
export type VM = {
  provider: string;
  account: string;
  connection: string;
  id: string;
  name: string;
  region: string;
  state: string;
};
export type Proposal = {
  cents?: number;
  project?: string;
  threshold?: number;
  resource_id?: string;
  region?: string;
  before: {
    cents?: number;
    threshold?: number;
    state?: string;
    provider?: string;
    account?: string;
    name?: string;
  };
};
export type Review = {
  id: string;
  author: string;
  decided_by: string | null;
  mine: boolean;
  action: string;
  reason: string;
  proposal: Proposal;
  result?: string;
  decision_note?: string;
  status: string;
  created_at: string;
  expires_at: string;
};
export type Event = {
  target?: string;
  id: number;
  event: string;
  name?: string;
  tool: string;
  created_at: string;
  request_id?: string;
};
export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const date = (v: string) => new Date(v).toLocaleString();
export function errorText(e: unknown) {
  return e instanceof Error ? e.message : "Request failed";
}
