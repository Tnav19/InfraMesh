# InfraMesh

Explore the [interactive demo walkthrough](docs/demo.md) for a credential-free tour of the dashboard, approval workflow and recovery drills.

See [application releases and production gates](docs/releases.md) for the container and function workflow, provider requirements, recovery limits and mock test procedure.

See [existing resource imports](docs/imports.md) for inventory adoption, drift review, power permissions and versioned deployment choices.

The [operations center](docs/operations-center.md) covers monitoring, stack tracking, configuration backups, governance, AI planning and client management.

See the [resource control plane guide](docs/control-plane.md) for supported operations, sandbox approvals, deployment boundaries and test instructions.

The workspace uses Next.js, Bun, Axum, PostgreSQL and a Python multi-cloud worker. The real workspace is at http://localhost:3000. The standalone sample cloud inventory is at /demo.

## Local development

New to this repository? Start with the [architecture and tenant isolation guide](docs/architecture.md) for the running services, feature map, authorization checks and scaling priorities.

Install Docker Compose, Bun and Node. Run these commands in PowerShell from the repository root. Keep the generated .env private.

```powershell
if (!(Test-Path .env)) {
  $secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
  (Get-Content .env.example).Replace('JWT_SECRET=',"JWT_SECRET=$secret") | Set-Content .env
}
docker compose -f compose.yaml -f compose.api.yaml up -d --build api aws-worker
docker compose -f compose.yaml -f compose.api.yaml logs -f api
```

The initial Rust build takes several minutes. SQLx applies migrations at startup. Check http://127.0.0.1:58080/health. Restart the api service after Rust changes to rebuild. The container uses port 8080 internally. For native Cargo development use `cargo run -p api` with PostgreSQL and Mailpit running and set API_ORIGIN=http://127.0.0.1:8080 in apps/web/.env.local.

In another terminal run

```powershell
cd apps/web
bun install --frozen-lockfile
bun run dev
```

Create an account using a test address and a password of at least 10 characters. Open http://localhost:8025 to confirm the email. Sign in, create an organization and use Team to invite another address. Open the invitation in a separate browser profile, then register or sign in with that address and accept. Use localhost consistently because browser storage and cookies are host-specific.

## Workspace layout

The Rust workspace contains the API and five libraries. See [package boundaries](docs/architecture.md#rust-package-boundaries) before adding a module. The Python cloud worker runs from `apps/worker/sync.py`. Its dependencies are in `apps/worker/requirements.txt`. The test Compose file uses a separate image stage that includes provider fixtures.

PostgreSQL and Mailpit are the default local services. To start the optional Redis and Jaeger containers use `docker compose --profile extras up -d redis jaeger`. The application currently uses PostgreSQL for its queues.

## Phase 5.3 account security and enterprise sign-in

Migration `0008_account_security.sql` adds password reset, encrypted TOTP MFA (`AES-256-GCM`) with single-use recovery codes, device/method session metadata and revocation, account activity history, deployment-wide OpenID Connect (PKCE + nonce) sign-in, and database triggers that record organization, membership, invitation, project, budget and cloud connection changes in `agent_audit`.

- **Account security UI**: Open **Account security** in the sidebar to change passwords, enroll or disable TOTP MFA, review recovery code count, revoke individual or other sessions, and inspect recent account events.
- **MFA encryption key**: Development and testing derive a key from `JWT_SECRET`. Production requires a dedicated `MFA_ENCRYPTION_KEY` (32 bytes encoded as 64 lowercase hex digits).
- **Optional OIDC SSO**: Set `OIDC_ISSUER`, `OIDC_AUTHORIZATION_URL`, `OIDC_TOKEN_URL`, `OIDC_JWKS_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` (HTTPS outside testing). A deployment trusts one configured issuer. Operators currently provision `(issuer, subject, user_id)` rows in `oidc_identities` directly in PostgreSQL (`inframesh_api` has read-only access). MFA is still enforced after SSO when enabled.
- **Security hygiene**: Migration `0009_hygiene.sql` caps SMTP retries at 10 attempts with backoff (moving permanently failed rows to `failed_at`) and adds `cleanup_expired_auth()`, which `inframesh_jobs` runs every 15 minutes to prune expired `oidc_flows`, `login_challenges`, `auth_limits` and `sessions` rows.

## Production container builds

Build standalone production images for the API, web dashboard and worker (see [database deployment and runtime role setup](docs/architecture.md#database-deployment) for required secrets and runtime roles):

```powershell
docker build -f apps/api/Dockerfile -t inframesh-api .
docker build -t inframesh-web --build-arg API_ORIGIN=http://api:8080 apps/web
docker build -t inframesh-worker apps/worker
```

## Phase 5.1 tenant boundaries and scaling

Review [database deployment and runtime role setup](docs/architecture.md#database-deployment) before upgrading. PostgreSQL migration 0007 introduces three runtime roles. Development Compose switches roles automatically. Production requires separate API and job login URLs plus a dedicated worker login. Restart the API after rebuilding, then deploy the matching dashboard and worker.

The dashboard uses server-issued permissions, 50-row project and team pages, and compact daily FinOps totals. The sync worker accepts `SYNC_CONCURRENCY` and schedules separate organizations concurrently. See the [feature map and operating limits](docs/architecture.md).

## Phase 5 assistant and approvals

Open **AI assistant** in an organization. Ask the cloud assistant “How many Azure resources do we have?” or ask FinOps “Compare spend across all clouds over the last 30 days.” The API reads the organization's synchronized inventory and billing records. Chat history is private to each user, organization and agent.

The Next.js dashboard uses Bun, Tailwind CSS v4 and shadcn/ui. Shared components live in `apps/web/src/components/ui`. The Tailwind entry point and theme tokens live in `apps/web/src/app/globals.css`.

Rust Rig selects one tool per message. The API validates the tool, scope and current membership before reading data. Sandbox organizations and tests use a deterministic mock planner. Other organizations default to mock as well. To opt in to external planning outside the sandbox, configure `AI_PROVIDER=openai`, `AI_MODEL` and `OPENAI_API_KEY` on the API server and restart it. This sends the prompt, prior filters and available tool definitions to the model. Keep secrets out of prompts. Tool results stay on the server for answer formatting.

Ask for a budget change or a simulated instance start or stop. Review the draft and submit it. A different Owner or Admin must review it in **Approvals** within 24 hours. The requester can cancel a pending request. The API worker checks permissions and target state again before applying an approved request. Budget changes update InfraMesh budgets. Power changes affect only simulated compute resources. Review decisions and execution outcomes in **Audit log**.

## Phase 4 multi-cloud workspace

Run `bun scripts/seed-dev.mjs` after the development API is healthy. The seed uses the local Mailpit verification flow, saves a random development login in the ignored .env.sandbox file and creates **InfraMesh Development** (slug inframesh-dev). Sign in using that file at http://localhost:3000. Seeding again preserves an existing workspace. Keep the login private. No provider access is needed.

The sandbox contains aws-dev-sandbox, azure-dev-sandbox and gcp-dev-sandbox, two projects and one monthly budget. Every account uses deterministic synthetic resources and rolling 60-day billing. These jobs never create a cloud client. The dashboard marks this workspace as development mock data. Use **Cloud accounts** to add another mock account, subscription or project. Select New connection or an existing connection for the provider. Removing the last account removes its parent. Disconnect group removes all of that connection's local snapshots.

**Resources** supports account, provider, category, service, region and text filters. Each record carries a provider, scope, native identifier, type, name, location, native state and shared category. **Cost analysis** compares the same UTC period across providers and reconciles service, account and project totals. The billing bases differ. AWS uses unblended USD, Azure uses actual CostUSD and GCP uses exported usage costs including credits divided by the export currency conversion rate. Missing USD data fails that sync rather than mixing currencies. Late provider adjustments can change recent totals. Resource review rules currently cover AWS only.

### Isolation and authorization

Use a separate database, login signing key, mail configuration, identity mount and network per environment. APP_ENV is development, testing or production. The first API startup binds the database to that environment. The worker checks the binding when claiming jobs. The development Compose stack is for local use only. Production requires HTTPS, SMTP TLS, private database credentials, separate secret management and no development mounts. Tests run with a temporary PostgreSQL database and Mailpit, no credentials and no live jobs. Mock scopes are rejected in production.

Live access is disabled by default. Leave ALLOW_LIVE_CLOUDS unset during development. To onboard a real customer later, use a separate non-sandbox organization. An Owner or Admin registers pending accounts in **Cloud accounts**. Use an individual account's setup instructions to provision trust. Only after the operator enables ALLOW_LIVE_CLOUDS=true on both the API and worker can an administrator confirm **Authorize and sync** for that specific scope. The API records the approving user and time. No inherited approval for additional accounts. Sync is read-only for managed resources. Billing queries can incur charges. Revoking access requires removing cloud-side trust as well as disconnecting in InfraMesh.

POST /api/v1/orgs/{id}/connections/{aws|azure|gcp|mock} accepts an optional link_id to add a scope to an existing connection. GET cloud-accounts includes link_id, link_name, provider and account IDs. POST sync accepts an account row id plus authorize=true for initial live approval. DELETE cloud-accounts/{accountRowId} removes one scope. DELETE connections/{linkId} removes the group. Owners and admins manage connections. Members can read inventory. Owners, admins and FinOps analysts can read billing. Connection identity files are never served by the API.

### Worker identity provisioning for future live use

The Compose service retains the name aws-worker for compatibility. Set INFRAMESH_IDENTITIES to an absolute host directory **outside the repository**, readable by the worker UID 65532. It mounts read-only at /run/inframesh. Use a directory per connection UUID with identity.json and a short-lived, externally refreshed subject.jwt. Configure the identity issuer to bind the token subject and audience to the intended connection. Rotate credentials in the mounted directory. The worker reloads configuration on every sync. Do not use the local Azure CLI profile for customers. Never put cloud keys in the dashboard, Git, browser environment or seed files.

**Azure** requires the exact Entra tenant and application client IDs, plus each authorized subscription ID. Set identity.json fields provider (Azure), accounts (array of lowercase subscription UUIDs), tenant_id and client_id. Use the same tenant and app across subscriptions in one group. Configure an [Entra federated credential](https://learn.microsoft.com/en-us/entra/workload-id/workload-identity-federation) with the worker issuer and subject. Alternatively supply client_secret only via a protected worker secret mount. Grant Reader and Cost Management Reader scoped to those subscriptions. The worker validates subscription status, reads [ARM resources](https://learn.microsoft.com/en-us/rest/api/resources/resources/list?view=rest-resources-2021-04-01) and queries [Cost Management](https://learn.microsoft.com/en-us/rest/api/cost-management/query/usage?view=rest-cost-management-2025-03-01). Use the InfraMeshProject tag with the project UUID.

**GCP** requires project ID, project number, service account email and full provider audience of the form //iam.googleapis.com/projects/NUMBER/locations/global/workloadIdentityPools/POOL/providers/PROVIDER. Configure [Workload Identity Federation](https://cloud.google.com/iam/docs/workload-identity-federation-with-other-providers) with a subject-specific service account impersonation grant. Set identity.json fields provider (GCP), accounts (array of project IDs), audience, service_account, billing_table (fully qualified standard gcp_billing_export_v1_ table), location (dataset location) and optionally max_bytes (10 GB default per query). Share a connection only between projects with the same identity and export. No service account keys. Enable Resource Manager, Cloud Asset Inventory, IAM Credentials, STS and BigQuery. Grant projects.get and [asset search](https://cloud.google.com/asset-inventory/docs/reference/rest/v1/TopLevel/searchAllResources) on the approved projects, BigQuery Job User on the query projects and Data Viewer on the [billing export](https://cloud.google.com/billing/docs/how-to/export-data-bigquery-tables/standard-usage). Prefer a tenant-specific export. The query filters by project ID. Use label inframesh_project with the project UUID.

## Phase 2 AWS setup

1. Use a dedicated InfraMesh worker role in a commercial AWS account. Give that role permission to assume only the customer roles you intend to manage. The worker needs a source identity before it can call STS. Never use customer access keys or paste credentials into the dashboard.
2. For local Compose, export the worker's short-lived AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and AWS_SESSION_TOKEN into the current shell using your organization's credential tooling. Keep them out of the root .env because the API reads that file. Run `docker compose -f compose.yaml -f compose.api.yaml up -d --force-recreate aws-worker` after setting or renewing them. Docker administrators can inspect container environment variables. For a deployed worker use a workload role and the SDK credential chain instead of passing static credentials.
3. In Cloud accounts, an Owner or Admin enters the planned customer IAM role ARN and comma-separated regions, then generates the external ID. Download the CloudFormation JSON and review it. Deploy it as a named IAM stack in the account matching the ARN. Set InfraMeshPrincipal to the precise worker IAM role ARN, not a session ARN. Use a different customer role per organization. An existing customer role can instead be configured with the equivalent trust and permissions.
4. Enable AWS Cost Explorer for the customer account. Choose Authorize and sync. Normal sync runs every six hours. If inventory or billing cannot be collected, the worker retries the full sync after 5 minutes, then 15 minutes, then 1 hour, then every 6 hours until recovery. Each run can incur charges including Cost Explorer requests. Optional service or review warnings alone keep the normal schedule. The account page shows the last 12 completed attempts and the next scheduled run. Before assuming the role with the generated ID, the worker checks that missing and wrong IDs are denied. Those two expected denials may appear in CloudTrail. UnsafeTrust means the role accepted one of those requests. NoCredentialsError indicates missing worker credentials.
5. Check the account status and snapshot timestamps. Regional AWS inventory covers EC2 instances, EBS volumes, VPCs, Elastic IPs, ELB load balancers, RDS instances, DynamoDB tables, Lambda functions, ECS clusters and EKS clusters. S3 covers general purpose buckets globally. Newly added optional services degrade softly per service if an older customer IAM role lacks the permission. The worker collects unblended USD by service and tag for 60 complete UTC days. The overview shows 30 days. Billing data can lag and estimates can change. A cost or inventory failure preserves its previous snapshot. A manual retry is allowed after one minute. Expired job leases can be reclaimed after 65 minutes. Each run obtains fresh temporary customer credentials for up to one hour. An inventory run must finish within that session.
6. Disconnect deletes the local connection and its snapshots. Remove the customer stack and source role permission separately to revoke future AWS access. A call already running may finish, but its result cannot restore a disconnected account.

Example worker identity policy, replacing the example ARN with the specific customer role

```json
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"sts:AssumeRole","Resource":"arn:aws:iam::123456789012:role/InfraMeshReadOnly"}]}
```

All endpoints below are relative to /api/v1/orgs/{id}. Owner and Admin manage connections. All members can view inventory. Owner, Admin and FinOps Analyst can view costs.

- POST connections/aws accepts name, role_arn and regions. GET cloud-accounts returns status, errors and snapshot times. DELETE cloud-accounts/{connection_id} disconnects.
- POST sync accepts a JSON object containing the connection UUID in id.
- GET resources accepts id, q, service, region and offset. Pages contain up to 50 items. GET costs optionally accepts id.

## Phase 3 FinOps

Open **Cost analysis** as Owner, Admin or FinOps Analyst. The live workspace reads PostgreSQL snapshots from all configured providers. The separate /demo page uses sample data. For an existing installation, rebuild the worker and restart the API after updating the code. Wait for SQLx migration 5 before running a sync. The API scheduler and mail sender run inside the Rust service.

- **Spend** shows daily USD totals, credits and estimates by project, service and linked account. Periods exclude the current UTC day. The worker reads the AWS LINKED_ACCOUNT dimension to avoid counting other accounts in a payer's bill. Check the timestamps before acting on a partial sync.
- **Allocation** displays each project UUID. Tag AWS resources with the exact key `InfraMeshProject` and a project UUID as the value. [Activate that cost allocation tag in AWS Billing](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html). The worker requests [Cost Explorer service and tag groups](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_GetCostAndUsage.html). A missing tag uses the account default, if set. Unknown and cross-organization values stay unallocated. Until activation or for untaggable charges, leave the default empty when an account is shared. Changing defaults recalculates retained untagged charges. Deleting a project removes its budget and clears associated defaults.
- **Budgets** tracks monthly organization and project spend against a USD limit. Each minute the scheduler checks recorded spend against the warning percentage and 100%. A threshold crossing queues one email per eligible verified member per budget, level and UTC month. This is an alert only. It does not stop AWS resources or cap spending. Costs may arrive late.
- **Resource review** lists unattached EBS volumes, unassociated Elastic IPs, running EC2 instances with peak CPU below 5% and available RDS instances with zero connections. The last two checks require 168 hourly CloudWatch maxima over seven days with a one-hour ingestion buffer. Missing hours skip the finding. Review candidates manually. No resources are changed. Update existing customer CloudFormation stacks using a newly downloaded template to allow `ec2:DescribeVolumes`, `ec2:DescribeAddresses`, `ec2:DescribeVpcs`, `dynamodb:ListTables`, `lambda:ListFunctions`, `ecs:ListClusters`, `eks:ListClusters`, `elasticloadbalancing:DescribeLoadBalancers` and `cloudwatch:GetMetricData`. Metrics and billing API requests may incur AWS charges. Large fleets must finish within the one-hour role session.
- **Reports** enables weekly delivery to the signed-in user's verified email. At 08:00 UTC Monday or the next scheduler check, the API queues the previous Monday–Sunday totals, top services, allocation and current review count. Subscribing later in the week queues the latest report. Delivery uses Mailpit locally. Configure SMTP for real recipients. A role downgrade disables subscriptions and clears pending financial mail.

FinOps endpoints under /api/v1/orgs/{id} include GET finops, PATCH allocations/{connection_id}, POST budgets (upsert per scope), DELETE budgets/{budget_id} and PATCH reports. All require a finance-capable membership. The dashboard refreshes every minute and reads the latest stored sync. It does not call AWS directly.

## Permissions

Each organization has one protected owner. All members can read projects and the member directory. FinOps Analyst, Security Analyst and Viewer have read access in Phase 1. Cloud Engineer can also create and edit projects. Admin can additionally delete projects, invite members, revoke invitations and manage non-admin members. Only Owner can manage admins, rename the organization or delete it and its projects.

## API

Next.js forwards /api/v1 to Axum. Send JSON, include cookies and set X-InfraMesh to 1 on every write. Access JWTs expire after 15 minutes by default. Refresh tokens rotate within a seven-day session. Logout revokes the session. Verification links last 24 hours and invitations last seven days. The API runs a background SMTP task backed by the PostgreSQL mail_queue table. Failed deliveries back off up to 60 minutes and stop after 10 attempts (`failed_at`). Treat the database and local inbox as sensitive because queued messages contain live links.

- POST auth/register, auth/verify, auth/resend, auth/login, auth/refresh and auth/logout
- GET users/me and GET or POST organizations
- PATCH or DELETE orgs/{id}
- GET orgs/{id}/members and PATCH or DELETE orgs/{id}/members/{user}
- POST or DELETE orgs/{id}/invitations and POST invitations/accept
- GET or POST orgs/{id}/projects and GET, PATCH or DELETE orgs/{id}/projects/{project}

See tests/phase1.mjs for request bodies and expected status codes.

## Checks

Start the local Docker stack and Next.js as described above. Run the seed before the dashboard smoke test. The automated integration suite reuses the compiled API binary read-only, runs isolated test services on 58081 and 58025, exercises mocked cloud contracts, tenant permissions, PostgreSQL, account security/MFA/OIDC (`tests/security.mjs`), scheduled emails and Chrome (`apps/web/tests/workspace.mjs`), then removes those test containers. Use PowerShell 7 and installed Chrome.

```powershell
cargo fmt --all --check
docker compose -f compose.yaml -f compose.api.yaml run --rm --no-deps api cargo build --locked --workspace
docker compose -f compose.yaml -f compose.api.yaml run --rm --no-deps api cargo test --locked --workspace
pwsh -NoProfile -File scripts/test-cloud.ps1
cd apps/web
bunx tsc --noEmit
bun run lint
node tests/multicloud.mjs
```

Note: `apps/web/tests/multicloud.mjs` runs from `apps/web` against the seeded development workspace (`bun scripts/seed-dev.mjs`), while `scripts/test-cloud.ps1` runs against the isolated test stack.

Docker Compose uses development credentials and exposes PostgreSQL on loopback port 55432. Do not deploy this development stack publicly. For external SMTP use SMTP_TLS=true with STARTTLS, SMTP_USER and SMTP_PASSWORD. Outside development configure an HTTPS FRONTEND_URL and a private JWT_SECRET.
