import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-14 text-slate-800">
      <Link href="/" className="text-sm font-medium text-indigo-600 hover:underline">
        ← Back to InfraMesh
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
        Privacy Policy
      </h1>
      <p className="text-sm text-slate-500">
        Draft template — review with legal counsel before accepting paying customers.
      </p>
      <section className="space-y-3 text-sm leading-relaxed">
        <h2 className="text-lg font-semibold text-slate-950">1. Data we collect</h2>
        <p>
          We store account profile details (name, email, hashed password),
          session device metadata, organization memberships, synchronized cloud
          resource metadata, billing line items, and audit events required to
          operate the service securely.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">2. Tenant isolation</h2>
        <p>
          Organization records are isolated in PostgreSQL using row-level
          security and dedicated runtime roles. Cloud identity files remain on
          operator-managed read-only mounts and are never served to browsers.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">3. Export & deletion</h2>
        <p>
          You can download a JSON copy of your account data or delete your
          account directly from <strong>Account security</strong>. Deleting an
          account removes credentials, sessions, MFA secrets, and SSO bindings
          while preserving anonymized references in organization audit logs.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">4. External processors</h2>
        <p>
          When enabled by the operator, transactional emails use configured SMTP,
          subscriptions use Stripe, and external AI planning uses the configured
          model provider. Local/mock deployments do not transmit data externally.
        </p>
      </section>
    </main>
  );
}
