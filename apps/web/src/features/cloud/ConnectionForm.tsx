import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { providers, type Account } from "./model";
import type { Org } from "../workspace/model";

type Props = {
  org: Org;
  accounts: Account[];
  busy: boolean;
  action: (path: string, method: string, body?: unknown) => Promise<boolean>;
};
export function ConnectionForm({ org, accounts, busy, action }: Props) {
  const [source, setSource] = useState("AWS");
  const [opening, setOpening] = useState("");
  const [error, setError] = useState("");
  async function connect(provider: string) {
    setOpening(provider);
    setError("");
    try {
      const { url } = await api<{ url: string }>(
        `orgs/${org.id}/onboarding/start`,
        "POST",
        { provider },
      );
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
      setOpening("");
    }
  }
  return (
    <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
      <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
        {org.sandbox
          ? "Add a sandbox account"
          : "Set up a read-only connection"}
      </h2>
      <p className="text-sm leading-relaxed text-slate-600">
        {org.sandbox
          ? "Simulated data only. Sandbox sync never contacts cloud providers."
          : "Create a pending scope, configure its worker identity, then approve read-only access. Do not enter credentials."}
      </p>
      {!org.sandbox && (
        <section className="space-y-3 rounded-xl border bg-slate-50 p-4">
          <div className="flex flex-wrap gap-3">
            {["Azure", "AWS"].map((provider) => (
              <Button
                key={provider}
                disabled={busy || !!opening}
                onClick={() => connect(provider)}
              >
                {opening === provider
                  ? "Redirecting…"
                  : provider === "Azure"
                    ? "Connect with Microsoft"
                    : "Connect with AWS"}
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Microsoft will ask for consent to list subscriptions. For AWS,
            review the read-only role, create the stack, then open
            ReturnToInfraMesh under Outputs. Review the account here before
            enabling sync.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <h3 className="text-sm font-medium">
            Or configure a connection manually
          </h3>
        </section>
      )}
      <form
        className="flex flex-wrap items-center gap-3"
        key={source}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = Object.fromEntries(new FormData(form));
          const body = { ...data, link_id: data.link_id || null };
          const request = org.sandbox
            ? { ...body, provider: source }
            : source === "AWS"
              ? {
                  ...body,
                  regions: String(data.regions)
                    .split(",")
                    .map((r) => r.trim()),
                }
              : body;
          if (
            await action(
              "/connections/" + (org.sandbox ? "mock" : source.toLowerCase()),
              "POST",
              request,
            )
          )
            form.reset();
        }}
      >
        <select
          className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
          aria-label="Connection provider"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
          name="link_id"
          aria-label="Parent connection"
        >
          <option value="">New connection</option>
          {Array.from(
            new Map(
              accounts
                .filter((a) => a.provider === source)
                .map((a) => [a.link_id, a.link_name]),
            ),
          ).map(([id, name]) => (
            <option key={id} value={id}>
              {name} · {id.slice(0, 8)}
            </option>
          ))}
        </select>
        <Input
          className="h-10 w-auto min-w-32 flex-1 bg-white"
          required
          name="name"
          placeholder="Account name"
          maxLength={100}
        />
        {!org.sandbox && source === "AWS" && (
          <>
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="role_arn"
              placeholder="arn:aws:iam::123456789012:role/InfraMeshReadOnly"
              aria-label="Role ARN"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="regions"
              aria-label="Regions"
              defaultValue="us-east-1"
            />
          </>
        )}
        {!org.sandbox && source === "Azure" && (
          <>
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="tenant_id"
              placeholder="Tenant ID"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="client_id"
              placeholder="Client ID"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="subscription_id"
              placeholder="Subscription ID"
            />
          </>
        )}
        {!org.sandbox && source === "GCP" && (
          <>
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="project_id"
              placeholder="Project ID"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="project_number"
              placeholder="Project number"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              type="email"
              required
              name="service_account"
              placeholder="Service account email"
            />
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              required
              name="workload_provider"
              placeholder="//iam.googleapis.com/projects/…/providers/…"
            />
          </>
        )}
        <Button
          type="submit"
          disabled={busy}
          className="cursor-pointer h-10 px-4 shadow-xs"
        >
          {org.sandbox
            ? "Add mock account"
            : source === "AWS"
              ? "Generate external ID"
              : "Add pending account"}
        </Button>
      </form>
      <p className="text-sm leading-relaxed text-slate-600">
        Choose an existing connection to add another{" "}
        {source === "Azure"
          ? "subscription"
          : source === "GCP"
            ? "project"
            : "AWS account"}
        .{" "}
        {source === "AWS" && !org.sandbox
          ? "Enter comma-separated regions. S3 discovery is global."
          : ""}
      </p>
    </Card>
  );
}
