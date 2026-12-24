"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Circle, CreditCard, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Api } from "@/lib/api";

type Plan = {
  id: string;
  name: string;
  monthly_cents: number;
  max_accounts: number;
  max_members: number;
  max_ai_prompts_daily: number;
};
type BillingData = {
  subscription: {
    plan_id: string;
    plan_name: string;
    monthly_cents: number;
    status: string;
    current_period_end: string | null;
    has_customer: boolean;
    limits: { accounts: number; members: number; ai_prompts_daily: number };
  };
  plans: Plan[];
  usage: {
    accounts: number;
    members: number;
    pending_invites: number;
    ai_prompts_today: number;
  };
  onboarding: {
    has_project: boolean;
    has_cloud: boolean;
    has_budget: boolean;
    has_team: boolean;
    has_mfa: boolean;
  };
  stripe_enabled: boolean;
};

const panel =
  "min-w-0 gap-4 rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6";

export default function Billing({
  org,
  owner,
  api,
  navigate,
}: {
  org: string;
  owner: boolean;
  api: Api;
  navigate: (view: number) => void;
}) {
  const base = "orgs/" + org + "/billing";
  const [data, set] = useState<BillingData>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");

  useEffect(() => {
    let active = true;
    api<BillingData>(base)
      .then((res) => {
        if (active) set(res);
      })
      .catch((e) => {
        if (active) fail((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [base, api]);

  async function openExternal(path: string, body?: unknown) {
    wait(true);
    fail("");
    try {
      const res = await api<{ url: string }>(base + path, "POST", body);
      location.assign(res.url);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }

  if (!data)
    return (
      <p className="text-sm leading-relaxed text-slate-600">
        {error || "Loading billing and setup checklist…"}
      </p>
    );

  const { subscription, plans, usage, onboarding, stripe_enabled } = data;
  const membersUsed = usage.members + usage.pending_invites;
  const meters = [
    {
      label: "Cloud accounts",
      used: usage.accounts,
      limit: subscription.limits.accounts,
    },
    {
      label: "Team members & invites",
      used: membersUsed,
      limit: subscription.limits.members,
    },
    {
      label: "AI prompts today (UTC)",
      used: usage.ai_prompts_today,
      limit: subscription.limits.ai_prompts_daily,
    },
  ];
  const steps = [
    { label: "Create a project", done: onboarding.has_project, view: 1 },
    { label: "Connect a cloud account", done: onboarding.has_cloud, view: 4 },
    { label: "Set a monthly budget", done: onboarding.has_budget, view: 6 },
    { label: "Invite a teammate", done: onboarding.has_team, view: 2 },
    { label: "Enable TOTP MFA", done: onboarding.has_mfa, view: 9 },
  ];
  const completed = steps.filter((s) => s.done).length;

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {error}
        </p>
      )}
      <Card className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <CreditCard size={18} />
              Current plan: {subscription.plan_name}
            </h2>
            <p className="text-sm text-slate-600">
              ${(subscription.monthly_cents / 100).toFixed(0)} / month
              {subscription.current_period_end
                ? ` · Renews ${new Date(subscription.current_period_end).toLocaleDateString()}`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-indigo-50 text-indigo-700">
              {subscription.status}
            </Badge>
            {owner && stripe_enabled && subscription.has_customer && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void openExternal("/portal")}
              >
                Manage billing
              </Button>
            )}
          </div>
        </div>
        {!stripe_enabled && (
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            Self-service Stripe checkout is disabled in this environment. Set{" "}
            <code>STRIPE_SECRET_KEY</code>, <code>STRIPE_WEBHOOK_SECRET</code>,{" "}
            <code>STRIPE_PRICE_PRO</code>, and{" "}
            <code>STRIPE_PRICE_BUSINESS</code> on the API to enable upgrades.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {meters.map((m) => {
            const pct = Math.min(100, (m.used * 100) / Math.max(1, m.limit));
            return (
              <div key={m.label} className="grid gap-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">{m.label}</span>
                  <b>
                    {m.used} / {m.limit}
                  </b>
                </div>
                <progress
                  value={m.used}
                  max={m.limit}
                  className="w-full accent-indigo-600"
                />
                {pct >= 80 && (
                  <span className="text-xs text-amber-700">
                    Approaching plan limit
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const current = p.id === subscription.plan_id;
          return (
            <Card key={p.id} className={panel}>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">{p.name}</h3>
                {current && (
                  <Badge className="bg-emerald-50 text-emerald-700">
                    Current
                  </Badge>
                )}
              </div>
              <strong className="text-2xl font-semibold">
                ${(p.monthly_cents / 100).toFixed(0)}
                <span className="text-sm font-normal text-slate-500">
                  {" "}
                  / mo
                </span>
              </strong>
              <ul className="space-y-1 text-sm text-slate-600">
                <li>Up to {p.max_accounts} cloud accounts</li>
                <li>Up to {p.max_members} team members</li>
                <li>{p.max_ai_prompts_daily} AI prompts / day</li>
              </ul>
              {owner && !current && p.id !== "free" && (
                <Button
                  className="mt-auto cursor-pointer"
                  disabled={busy || !stripe_enabled}
                  onClick={() =>
                    void openExternal("/checkout", { plan_id: p.id })
                  }
                >
                  Upgrade to {p.name}
                </Button>
              )}
            </Card>
          );
        })}
      </div>

      <Card className={panel}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles size={18} />
            Workspace onboarding ({completed} / {steps.length})
          </h2>
          <Badge className="bg-slate-100 text-slate-700">
            {Math.round((completed * 100) / steps.length)}% complete
          </Badge>
        </div>
        <div className="divide-y divide-border">
          {steps.map((s) => (
            <div
              key={s.label}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <span className="flex items-center gap-2">
                {s.done ? (
                  <CheckCircle2 size={17} className="text-emerald-600" />
                ) : (
                  <Circle size={17} className="text-slate-400" />
                )}
                <span className={s.done ? "text-slate-500 line-through" : ""}>
                  {s.label}
                </span>
              </span>
              {!s.done && (
                <Button
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => navigate(s.view)}
                >
                  Open
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
