# InfraMesh developer guide

A Next.js dashboard calls a modular Axum API. PostgreSQL holds identities, tenant data, queues and cloud snapshots. A Python worker synchronizes cloud data. One codebase serves all customers. An organization is the tenant. Projects group spending and resources within it. A project assignment does not grant or restrict membership.

## Where to make a change

| Feature | Dashboard in [features](../apps/web/src/features) | API in [src](../apps/api/src) | Data or other implementation |
| --- | --- | --- | --- |
| Session and verification | auth/SignIn.tsx, [HTTP client](../apps/web/src/lib/api.ts) | auth.rs, mailer crate | 0001, 0009 |
| Account security, MFA and SSO | auth/Security.tsx, auth/SignIn.tsx | auth/security.rs, auth/oidc.rs | [TOTP vault](../crates/auth/src/mfa.rs), 0008, 0009 |
| Tenant switcher | workspace/model.ts | organizations.rs, tenancy.rs | 0001, 0007 |
| Members and invitations | workspace/Team.tsx | memberships.rs | 0001, 0007 |
| Project management | workspace/Projects.tsx | projects.rs | 0001, 0003 |
| Paged lists | workspace/DirectoryPage.tsx | directory.rs | 0007 indexes |
| Cloud onboarding and discovery | cloud/CloudWorkspace.tsx, ConnectionForm.tsx and model.ts | cloud/connections.rs, cloud/inventory.rs | [provider adapters](../apps/worker/providers), 0002–0006 |
| Billing, allocation and reports | finops/FinOps.tsx, Breakdown.tsx, model.ts | finops.rs, mailer crate | 0003, 0004 |
| AI tool selection and chat | assistant/Assistant.tsx and model.ts | agents.rs | [Rig planner](../crates/ai/src/lib.rs), 0006 |
| Draft, review, execution and audit | assistant/Draft.tsx and Queue.tsx | agents/changes.rs | 0006, 0008 triggers |
| Billing, quotas and onboarding | billing/Billing.tsx | billing.rs | 0011, Stripe webhook HMAC |

[main.rs](../apps/api/src/main.rs) starts the API and job loops. [routes.rs](../apps/api/src/routes.rs) wires the HTTP endpoints. The [Next.js route](../apps/web/src/app/page.tsx) renders the workspace. [Next rewrites](../apps/web/next.config.ts) proxy requests. Shared shadcn/ui primitives live in `apps/web/src/components/ui` and Tailwind scans the app, components and features. `/demo` is a standalone sample.

The [Compose](../compose.api.yaml) service named `aws-worker` runs Python for all clouds. The name is retained for existing deployments. The [worker image](../apps/worker/Dockerfile) installs pinned requirements. Only its tests stage includes the Python fixtures. Redis and Jaeger are optional Compose services under the extras profile.

## Rust package boundaries

| Package | Owns |
| --- | --- |
| [api](../apps/api/src/main.rs) | HTTP transport, cookies, authorization checks, feature queries and application orchestration |
| [inframesh-auth](../crates/auth/src/lib.rs) | Argon2 password hashes, one-time token primitives, signed session claims and encrypted TOTP MFA ([mfa.rs](../crates/auth/src/mfa.rs)) |
| [inframesh-database](../crates/database/src/lib.rs) | Migrations, environment isolation, API and job pools, transaction-local tenant context and membership locking |
| [inframesh-mailer](../crates/mailer/src/lib.rs) | Recipient validation, transactional email enqueueing, leased SMTP delivery and retries |
| [inframesh-core](../crates/core/src/lib.rs) | Named permissions, role assignment and finance rules |
| [ai](../crates/ai/src/lib.rs) | Rig planning and tool validation |

The libraries have no dependency on Axum or the API application. Keep handlers responsible for translating failures into HTTP responses. Use [the web API client](../apps/web/src/lib/api.ts) for browser requests so session refresh is shared. Add a separate package only when another application needs to consume it.

## How authorization works

1. The server authenticates the session. The selected organization in local storage is a preference. The dashboard uses permissions and assignable roles returned by `GET /api/v1/organizations`. [Core RBAC](../crates/core/src/lib.rs) defines permissions for the API and Rig. All current roles can read the directory. Only administrators receive invitations.
2. An organization route calls [access](../apps/api/src/tenancy.rs) with a named permission set. It starts a transaction, writes transaction-local actor and tenant IDs from authenticated context and the route, and checks membership with a shared row lock. Unknown roles are denied. Use the **returned transaction** for every tenant query. Always include the organization in SQL and validate parent IDs.
3. [Migration 0007](../migrations/0007_tenancy.sql) enables RLS on 13 tables. A missing scope or nonmember yields no tenant rows. Reads and writes use the same membership-backed scope. Private conversations also require matching user IDs. Inventory and cost views run with the caller's permissions. Authentication data is global. The mail queue accepts unscoped sign-up and invitation inserts.
4. Three narrowly scoped security-definer functions handle organization listing, owner creation and token redemption before membership is available. Only the API role and trusted database owners should execute them. The server must derive their actor argument from authentication. Database settings are trusted application inputs. RLS protects against missing predicates and accidental cross-tenant operations. It does not authenticate arbitrary SQL clients.
5. Background processing uses dedicated roles. Approval execution checks requester and reviewer permissions again in SQL and validates the immutable target. Update the SQL checks and revocation triggers in a **new migration** when changing role semantics. Keep a distinct reviewer for approved changes.

## Database deployment

Use PostgreSQL 17 as in Compose. Apply migrations with a trusted owner authorized to create roles or have a database administrator pre-create the three NOLOGIN roles. Reserve these role names for InfraMesh. Do not allow untrusted schema creation in public. The owner must be able to read memberships for the scope function. Table owners and superusers bypass RLS. Never use them for a production request pool.

| Variable | Scope |
| --- | --- |
| API process `DATABASE_URL` | Migration owner and environment check during startup. This pool closes before serving requests. |
| `API_DATABASE_URL` | Dedicated non-owner login allowed to set only `inframesh_api` |
| `JOBS_DATABASE_URL` | Separate non-owner login allowed to set only `inframesh_jobs` |
| Worker process `DATABASE_URL` | Separate non-owner login allowed to set only `inframesh_sync` |

Provide these URLs through server secrets. Create login roles without superuser, bypass-RLS, schema ownership or unrelated grants. Grant each login membership in its corresponding runtime role with SET permission. Use direct connections or session pooling because SET ROLE runs at connection creation. The API requires separate runtime URLs outside development and testing. Local Compose and isolated tests share a bootstrap login and explicitly switch roles. They do not validate your production login provisioning.

Keep databases and secrets separate by environment. For a rollout back up the database, pause old workers, run the new API migration, verify the three role grants, then deploy matching workers and dashboard. The new frontend requires the new directory and permission responses. Retain migrations when rolling application code back and verify compatibility before reopening traffic.

## Workload controls

- The overview requests counts and the first 50 projects. Team and project pages use `/orgs/{id}/directory?section=team|projects&offset=0` with stable ordering. Invitations follow the team offset. Existing list endpoints remain available. The organization switcher, budget pickers and legacy lists can still load complete collections.
- The FinOps dashboard requests `/finops?summary=true` for the last 30 complete UTC days grouped by provider, account, day, service and project, plus 7-day vs 3-week spending anomalies and total estimated monthly savings. `/finops/export` streams formula-safe CSV exports for finance-capable roles. Migration `0010_fact_tables.sql` normalizes inventory and daily billing into RLS-protected indexed tables (`cloud_resources` and `daily_costs`) synced automatically via trigger, retaining billing history older than the provider's 60-day rolling window.
- [Sync](../apps/worker/sync.py) uses one database connection per thread. `SYNC_CONCURRENCY` defaults to 3, bounded to 1–16 per process. A short advisory lock serializes claims across replicas. Only one unexpired sync lease per organization is eligible at once. Least recently attempted tenants go first. Provider calls happen outside the claim transaction. Lease tokens fence stale writes.
- Each API replica uses up to `DATABASE_MAX_CONNECTIONS` request connections and three job connections. Allow extra capacity for startup and operations. FinOps scheduling uses an advisory lock. Mail claims use a five-minute lease and release the database connection before SMTP. Delivery is at least once (a crash between delivery and acknowledgement can cause duplicates), with backoff capped at 60 minutes and permanent failure recorded in `failed_at` after 10 attempts. `cleanup_expired_auth()` runs every 15 minutes via `inframesh_jobs` to prune expired `oidc_flows`, `login_challenges`, `auth_limits` and `sessions` rows.
- Operational endpoints: `/health` (liveness), `/ready` (PostgreSQL `SELECT 1` readiness probe), and `/metrics` (Prometheus text metrics gated by `METRICS_TOKEN` outside development/testing). Every request gets an `X-Request-Id` header and structured JSON log line (omitting query strings). Production role provisioning lives in [provision-db-roles.sql](../scripts/provision-db-roles.sql), container topology in [compose.prod.yaml](../compose.prod.yaml), and starter AWS IaC in [infra/terraform](../infra/terraform/README.md).
- Before setting capacity targets, test representative tenant sizes, mixed read/write traffic, queue age, pool waits and p95 latency with and without a dominant tenant. Functional concurrency tests do not establish production throughput.

## Change checklist

Run the [root checks](../README.md#checks). [CI](../.github/workflows/checks.yml) builds the mounted test binary and runs the mock stack. Add tests for two organizations with overlapping names, membership changes and substituted IDs. Test both return values and side effects. Extend [RLS tests](../tests/tenancy.sql) for each new relation or view, [API scenarios](../tests/phase1.mjs) for permissions, [security scenarios](../tests/security.mjs) for auth/MFA/SSO/audit triggers, [worker tests](../apps/worker/tests/test_providers.py) for scheduling, and [browser flows](../apps/web/tests/workspace.mjs) for user-visible changes.
