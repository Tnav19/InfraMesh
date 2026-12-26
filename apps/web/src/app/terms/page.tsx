import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-14 text-slate-800">
      <Link href="/" className="text-sm font-medium text-indigo-600 hover:underline">
        ← Back to InfraMesh
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
        Terms of Service
      </h1>
      <p className="text-sm text-slate-500">
        Draft template — review with legal counsel before accepting paying customers.
      </p>
      <section className="space-y-3 text-sm leading-relaxed">
        <h2 className="text-lg font-semibold text-slate-950">1. Service scope</h2>
        <p>
          InfraMesh provides multi-cloud resource discovery, FinOps analytics,
          governance workflows, and approval-gated cloud operations. Read-only
          access is the default. Live write operations require explicit
          administrator authorization and operator configuration.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">2. Customer responsibilities</h2>
        <p>
          You are responsible for cloud IAM policies, external ID bindings,
          federated identity rotation, user memberships, and verifying approval
          requests before execution. Never submit secrets or credentials inside
          prompts, resource names, or event payloads.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">3. Billing & quotas</h2>
        <p>
          Subscription plans enforce organization quotas for connected cloud
          accounts, members, and daily AI usage. Paid subscriptions are billed
          monthly via Stripe and may be canceled anytime from Billing & setup.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">4. Disclaimer</h2>
        <p>
          Cost estimates, anomaly alerts, and potential savings figures are
          informational guidance only and may differ from official provider
          invoices. Compliance checks provide operational evidence and do not
          constitute formal certification.
        </p>
      </section>
    </main>
  );
}
