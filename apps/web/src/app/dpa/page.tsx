import Link from "next/link";

export default function DpaPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-14 text-slate-800">
      <Link href="/" className="text-sm font-medium text-indigo-600 hover:underline">
        ← Back to InfraMesh
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
        Data Processing Addendum (Summary)
      </h1>
      <p className="text-sm text-slate-500">
        Draft template — attach executed legal DPA prior to enterprise onboarding.
      </p>
      <section className="space-y-3 text-sm leading-relaxed">
        <h2 className="text-lg font-semibold text-slate-950">1. Processing scope</h2>
        <p>
          InfraMesh processes cloud metadata, billing records, and user access
          logs solely on the customer’s documented instructions to deliver the
          subscribed control plane services.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">2. Security controls</h2>
        <p>
          Encryption in transit (TLS/HTTPS), Argon2 password hashing, AES-256-GCM
          encrypted TOTP secrets, least-privilege database roles, row-level
          security isolation, MFA, OIDC PKCE sign-in, and immutable workspace
          change auditing.
        </p>
        <h2 className="text-lg font-semibold text-slate-950">3. Incident & subprocessor notice</h2>
        <p>
          Customers should confirm hosting region, backup retention, and
          subprocessor disclosures with the deployment operator before enabling
          live cloud accounts.
        </p>
      </section>
    </main>
  );
}
