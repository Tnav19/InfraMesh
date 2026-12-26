"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  ChartColumn,
  Check,
  Cloud,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fields } from "@/lib/forms";

type Props = {
  reset: string;
  setReset: (value: string) => void;
  challenge: string;
  setChallenge: (value: string) => void;
  brand: ReactNode;
  status: ReactNode;
  busy: boolean;
  verify: string;
  code: (token: string) => void;
  invite: string;
  run: (fn: () => Promise<void>) => void;
  tell: (message: string) => void;
  onAuthenticated: () => Promise<void>;
};

const features = [
  {
    icon: Cloud,
    title: "Multi-cloud discovery",
    body: "Unify AWS, Azure, and GCP inventory in indexed relational tables with cross-account IAM and Workload Identity Federation.",
  },
  {
    icon: ChartColumn,
    title: "Cross-cloud FinOps",
    body: "Compare daily USD spend side by side, allocate charges by project tag, track monthly budgets, and export formula-safe CSVs.",
  },
  {
    icon: TrendingDown,
    title: "Savings & anomaly detection",
    body: "Spot idle compute, unattached disks, and unused IPs with estimated monthly savings plus 7-day vs 3-week spending spike alerts.",
  },
  {
    icon: Sparkles,
    title: "Human-approved AI ops",
    body: "Ask natural-language cloud and FinOps questions. Proposed changes require a distinct Owner or Admin approval before executing.",
  },
  {
    icon: ShieldCheck,
    title: "Zero-trust tenant isolation",
    body: "PostgreSQL row-level security across dedicated runtime roles, encrypted TOTP MFA, OIDC PKCE SSO, and immutable audit triggers.",
  },
  {
    icon: Boxes,
    title: "Ready for teams & SaaS",
    body: "Role-based access for six personas, paged directories, weekly email reports, onboarding checklists, and Stripe-backed plan quotas.",
  },
];

const plans = [
  {
    name: "Free",
    price: "$0",
    tagline: "Validate your first multi-cloud workspace.",
    items: [
      "Up to 5 cloud accounts",
      "Up to 10 team members",
      "50 AI prompts / day",
      "Weekly email digest & CSV export",
    ],
  },
  {
    name: "Pro",
    price: "$49",
    tagline: "For startups controlling growing cloud spend.",
    featured: true,
    items: [
      "Up to 15 cloud accounts",
      "Up to 25 team members",
      "500 AI prompts / day",
      "Anomaly alerts & savings tracking",
    ],
  },
  {
    name: "Business",
    price: "$199",
    tagline: "For platform teams managing fleets at scale.",
    items: [
      "Up to 100 cloud accounts",
      "Up to 200 team members",
      "5,000 AI prompts / day",
      "Full audit trail & priority onboarding",
    ],
  },
];

export function SignIn({
  reset,
  setReset,
  challenge,
  setChallenge,
  brand,
  status,
  busy,
  verify,
  code,
  invite,
  run,
  tell,
  onAuthenticated,
}: Props) {
  const [register, signup] = useState(false);
  const [email, address] = useState("");
  const [forgot, setForgot] = useState(false);
  const [sso, setSso] = useState(false);
  useEffect(() => {
    api<{ enabled: boolean }>("auth/sso")
      .then((r) => setSso(r.enabled))
      .catch(() => setSso(false));
  }, []);

  const focusedAuth = Boolean(challenge || forgot || reset || verify || invite);

  const authCard = (
    <Card className="panel w-full max-w-[420px] min-w-0 gap-5 rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-xl shadow-indigo-950/5 ring-0 backdrop-blur sm:p-8 [&>strong]:mb-2 [&>strong>svg]:text-primary">
      {brand}
      {busy ? (
        <p className="text-sm leading-relaxed text-slate-600">Connecting…</p>
      ) : challenge || forgot || reset ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            const body = fields(e);
            run(async () => {
              if (challenge) {
                await api("auth/mfa", "POST", { ...body, challenge });
                setChallenge("");
                await onAuthenticated();
              } else if (reset) {
                await api("auth/reset", "POST", { ...body, token: reset });
                setReset("");
                tell("Password updated. Sign in again.");
              } else {
                await api("auth/forgot", "POST", body);
                setForgot(false);
                tell(
                  "If your email is verified, a reset link will arrive shortly. It expires in 15 minutes.",
                );
              }
            });
          }}
        >
          <h1 className="text-2xl font-semibold">
            {challenge
              ? "Verify your sign-in"
              : reset
                ? "Choose a new password"
                : "Reset your password"}
          </h1>
          {challenge ? (
            <>
              <p className="text-sm text-muted-foreground">
                Enter your six-digit authenticator code or a single-use recovery
                code. This request expires after five minutes or five attempts.
              </p>
              <Input
                name="code"
                aria-label="Verification code"
                autoComplete="one-time-code"
                required
              />
            </>
          ) : reset ? (
            <Input
              name="password"
              type="password"
              aria-label="New password"
              placeholder="New password (10+ characters)"
              autoComplete="new-password"
              minLength={10}
              maxLength={256}
              required
            />
          ) : (
            <Input
              name="email"
              type="email"
              aria-label="Recovery email"
              placeholder="Work email"
              defaultValue={email}
              required
            />
          )}
          <Button type="submit">
            {challenge
              ? "Verify sign-in"
              : reset
                ? "Save new password"
                : "Send reset link"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setChallenge("");
              setForgot(false);
              setReset("");
              tell("");
            }}
          >
            Back to sign in
          </Button>
        </form>
      ) : verify ? (
        <>
          <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
            Confirm your email
          </h1>
          <Button
            className="h-10 cursor-pointer px-4 shadow-xs"
            onClick={() =>
              run(async () => {
                await api("auth/verify", "POST", { token: verify });
                code("");
                tell("Email verified. Sign in to continue.");
              })
            }
          >
            Verify email
          </Button>
          <Button
            variant="ghost"
            className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
            onClick={() => code("")}
          >
            Back to sign in
          </Button>
        </>
      ) : (
        <>
          <h2 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[26px]">
            {register ? "Create an account" : "Welcome back"}
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            {invite
              ? "Use the email address from your invitation."
              : "Manage your projects, clouds, and FinOps in one place."}
          </p>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              const body = fields(e);
              run(async () => {
                const result = await api<{ challenge?: string }>(
                  register ? "auth/register" : "auth/login",
                  "POST",
                  body,
                );
                if (result.challenge) {
                  setChallenge(result.challenge);
                  return;
                }
                if (register) {
                  signup(false);
                  tell(
                    "Check your email for a verification link. It expires in 24 hours.",
                  );
                } else {
                  await onAuthenticated();
                }
              });
            }}
          >
            {register && (
              <Input
                className="h-11 w-full"
                name="name"
                required
                placeholder="Full name"
                maxLength={80}
              />
            )}
            <Input
              className="h-11 w-full"
              type="email"
              required
              name="email"
              placeholder="Work email"
              value={email}
              onChange={(e) => address(e.target.value)}
            />
            <Input
              className="h-11 w-full"
              type="password"
              name="password"
              required
              minLength={10}
              placeholder="Password (10+ characters)"
              autoComplete={register ? "new-password" : "current-password"}
            />
            <Button
              type="submit"
              className="h-10 cursor-pointer px-4 shadow-xs"
            >
              {register ? "Create account" : "Sign in"}
              <ArrowRight size={17} />
            </Button>
          </form>
          {!register && (
            <Button
              variant="link"
              onClick={() => {
                setForgot(true);
                tell("");
              }}
            >
              Forgot password?
            </Button>
          )}
          {!register && sso && (
            <Button
              variant="outline"
              onClick={() =>
                run(async () => {
                  const result = await api<{ url: string }>(
                    "auth/sso",
                    "POST",
                  );
                  location.assign(result.url);
                })
              }
            >
              Continue with single sign-on
            </Button>
          )}
          <Button
            variant="ghost"
            className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
            onClick={() => {
              signup(!register);
              tell("");
            }}
          >
            {register
              ? "Already registered? Sign in"
              : "New to InfraMesh? Create an account"}
          </Button>
          {!register && email && (
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() =>
                run(async () => {
                  await api("auth/resend", "POST", { email });
                  tell("Check your inbox if your account needs verification.");
                })
              }
            >
              Resend verification email
            </Button>
          )}
        </>
      )}
      {status}
    </Card>
  );

  if (focusedAuth) {
    return (
      <div className="grid min-h-dvh place-items-center bg-radial-[at_20%_10%] from-indigo-100 via-slate-50 to-indigo-50 p-4">
        {authCard}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            className="text-slate-900 [&>strong]:text-xl [&>strong>svg]:size-6 [&>strong>svg]:text-indigo-600"
          >
            {brand}
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-950">
              Features
            </a>
            <a href="#security" className="hover:text-slate-950">
              Security
            </a>
            <a href="#pricing" className="hover:text-slate-950">
              Pricing
            </a>
          </nav>
          <Link
            href="/demo"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-950"
          >
            Live demo
            <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      <section className="relative overflow-hidden bg-radial-[at_15%_15%] from-indigo-100 via-slate-50 to-white">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:py-20">
          <div className="space-y-6">
            <Badge className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-medium text-indigo-800">
              AWS · Azure · Google Cloud
            </Badge>
            <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl lg:leading-[1.1]">
              One workspace for multi-cloud inventory, FinOps, and AI operations
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Connect read-only AWS, Azure, and GCP accounts in minutes. Track
              spending across providers, catch cost anomalies early, surface
              monthly savings, and govern AI-assisted actions with human
              approvals.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/demo"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#171a30] px-5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
              >
                Explore sample dashboard
                <ArrowRight size={16} />
              </Link>
              <a
                href="#pricing"
                className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                View pricing
              </a>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Check size={16} className="text-emerald-600" />
                Read-only by default
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={16} className="text-emerald-600" />
                PostgreSQL RLS isolation
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={16} className="text-emerald-600" />
                Human-approved changes
              </span>
            </div>
          </div>
          <div className="flex justify-center lg:justify-end">{authCard}</div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-[0.16em] text-indigo-600 uppercase">
            Platform
          </p>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950">
            Everything your cloud & FinOps team needs in one control plane
          </h2>
          <p className="text-slate-600">
            Built on Rust, Next.js, PostgreSQL, and a dedicated multi-cloud
            worker — no fragile spreadsheets or stitched-together consoles.
          </p>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className="gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs ring-0"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Icon size={20} />
                </div>
                <h3 className="text-base font-semibold text-slate-950">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {item.body}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      <section id="security" className="bg-[#171a30] text-slate-100">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div className="space-y-4">
            <Badge className="bg-indigo-500/20 text-indigo-200">
              <Lock size={12} className="mr-1" />
              Defense in depth
            </Badge>
            <h2 className="text-3xl font-semibold tracking-tight text-white">
              Tenant boundaries enforced in PostgreSQL, not just middleware
            </h2>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              InfraMesh separates API, background jobs, and cloud sync across
              dedicated database roles with row-level security, encrypted TOTP
              MFA, OIDC PKCE sign-in, and immutable audit triggers.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              "Row-level security on tenant tables",
              "Three least-privilege runtime DB roles",
              "AES-256-GCM encrypted TOTP MFA",
              "External ID & WIF cloud trust checks",
              "Single-use recovery codes & session revoke",
              "Immutable workspace change audit trail",
            ].map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-slate-200"
              >
                <Check size={16} className="mt-0.5 shrink-0 text-indigo-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-[0.16em] text-indigo-600 uppercase">
            Pricing
          </p>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950">
            Predictable plans that scale with your cloud footprint
          </h2>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={
                plan.featured
                  ? "gap-5 rounded-2xl border-2 border-indigo-600 bg-white p-6 shadow-md ring-0"
                  : "gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs ring-0"
              }
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-950">
                  {plan.name}
                </h3>
                {plan.featured && (
                  <Badge className="bg-indigo-50 text-indigo-700">
                    Popular
                  </Badge>
                )}
              </div>
              <div>
                <span className="text-3xl font-semibold text-slate-950">
                  {plan.price}
                </span>
                <span className="text-sm text-slate-500"> / month</span>
                <p className="mt-1 text-sm text-slate-600">{plan.tagline}</p>
              </div>
              <ul className="space-y-2 text-sm text-slate-600">
                {plan.items.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Button
                variant={plan.featured ? "default" : "outline"}
                className="mt-auto cursor-pointer"
                onClick={() => {
                  signup(true);
                  tell("");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Get started
                <ArrowRight size={15} />
              </Button>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-slate-500 sm:px-8">
          <div className="[&>strong]:text-base [&>strong]:text-slate-900 [&>strong>svg]:size-5 [&>strong>svg]:text-indigo-600">
            {brand}
          </div>
          <div className="flex flex-wrap gap-6">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#security" className="hover:text-slate-900">
              Security
            </a>
            <a href="#pricing" className="hover:text-slate-900">
              Pricing
            </a>
            <Link href="/demo" className="hover:text-slate-900">
              Live demo
            </Link>
            <Link href="/terms" className="hover:text-slate-900">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-slate-900">
              Privacy
            </Link>
            <Link href="/dpa" className="hover:text-slate-900">
              DPA
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
