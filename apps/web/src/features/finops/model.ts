export type Finding = {
  provider?: string;
  id: string;
  region: string;
  service: string;
  detail: string;
  monthly_savings?: number;
};
export type Anomaly = {
  provider: string;
  service: string;
  recent: number;
  baseline: number;
  delta_pct: number;
};
export type Account = {
  provider: string;
  id: string;
  account: string;
  name: string;
  default_project: string | null;
  findings: Finding[];
  scanned_at: string | null;
  costs_at: string | null;
  errors: Record<string, string>;
};
export type Charge = {
  provider: string;
  date: string;
  amount: string;
  service: string;
  account: string;
  project: string | null;
  estimated: boolean;
  tag: string | null;
};
export type Budget = {
  id: string;
  project: string | null;
  project_id: string | null;
  cents: number;
  threshold: number;
  spent: number;
};
export type Data = {
  accounts: Account[];
  projects: { id: string; name: string }[];
  charges: Charge[];
  unmatched_tags: string[];
  budgets: Budget[];
  anomalies?: Anomaly[];
  savings_monthly?: number;
  weekly: boolean;
  last_report: string | null;
  today: string;
};
export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export function shifted(day: string, by: number) {
  return new Date(Date.parse(day) + by * 86400000).toISOString().slice(0, 10);
}
export function group(rows: Charge[], key: (r: Charge) => string) {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    totals.set(k, (totals.get(k) || 0) + Number(r.amount));
  }
  return totals;
}
