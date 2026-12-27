# Live Cloud Pilot & Commercial Launch Checklist

Everything in code is verified against mocks, PostgreSQL 17, and OpenTofu `1.9.1`. Complete this checklist in an **isolated non-production account** before onboarding paying pilot customers.

## 1. Staging / Production Infrastructure
- [ ] Run `terraform -chdir=infra/terraform init && terraform -chdir=infra/terraform validate && terraform -chdir=infra/terraform apply` with remote state enabled in `infra/terraform/versions.tf`.
- [ ] Apply database migrations via the admin login, then run `scripts/provision-db-roles.sql` with generated passwords to create `inframesh_api_login`, `inframesh_jobs_login`, and `inframesh_sync_login`.
- [ ] Populate Secrets Manager values (`JWT_SECRET`, `MFA_ENCRYPTION_KEY`, `METRICS_TOKEN`, runtime DB URLs, `SMTP_PASSWORD`) and deploy standalone images (`apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/worker/Dockerfile`).
- [ ] Confirm `GET /ready` returns `200`, `GET /metrics` rejects unauthenticated requests (`401`/`403`) and serves Prometheus gauges with `Authorization: Bearer <METRICS_TOKEN>`.
- [ ] Rehearse an RDS automated backup restore into a separate instance and verify application rollback.

## 2. Read-Only Live Cloud Acceptance (Phase 19)
For Azure and AWS dashboard authorization, follow [browser onboarding](cloud-browser-onboarding.md). Use the `--aws-azure` option on the inventory check for a two-provider pilot.
1. Provision **one isolated test account** each in AWS (cross-account role + external ID), Azure (Entra federated credential + Reader/Cost Management Reader), and GCP (Workload Identity Federation + Asset/BigQuery Viewer).
2. Mount operator identity directories outside the repo at `/run/inframesh/{link_id}` (readable by UID `65532`).
3. Enable `ALLOW_LIVE_CLOUDS=true` only on the isolated pilot API and worker.
4. Authorize each account explicitly in **Cloud accounts** (**Authorize and sync**).
5. Run the opt-in read-only check:
   ```powershell
   $env:INFRAMESH_LIVE_CHECK="authorized-read-only"
   $env:INFRAMESH_TEST_ORIGIN="https://your-staging-origin"
   $env:INFRAMESH_TEST_ORG="<org-uuid>"
   $env:INFRAMESH_TEST_CONNECTIONS='{"AWS":"<id>","Azure":"<id>","GCP":"<id>"}'
   $env:INFRAMESH_TEST_ACCESS="<short-lived-read-only-session-token>"
   bun tests/authorized-inventory.mjs
   ```
6. Reconcile resource counts and 30-day USD spend totals against AWS Cost Explorer, Azure Cost Management, and GCP BigQuery billing export.

## 3. Controlled Live Write & Release Validation
- [ ] Freeze a reviewed `management.json` profile per account and confirm revision-pinning invalidates stale approvals when edited.
- [ ] Enable `ALLOW_LIVE_WRITES=true` on the pilot stack only; test importing one existing VM, stop/start with two distinct admins, drift detection, and release tracking.
- [ ] For container/serverless stacks, mount `/run/inframesh/plugins`, `providers.lock.hcl`, and a backed-up 32-byte `state.key`, set `ALLOW_PROVIDER_STACKS=true`, and verify deploy → monitor → rollback → full teardown.
- [ ] For native backups/IAM (`ALLOW_SERVICE_OPERATIONS=true`, `ALLOW_NATIVE_SERVICES=true`), validate snapshot creation and non-destructive restore to a separate target.
- [ ] Run `docker compose -f compose.test.yaml exec -T worker python tests/validate_templates.py` (requires public OpenTofu schema downloads) whenever changing `apps/worker/operations/blueprints.py`.

## 4. Commercial Launch Sign-Off
- [ ] Configure Stripe **test mode** (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS`) and verify checkout, `POST /api/v1/billing/stripe/webhook` signature & idempotency, portal, plan upgrade, and downgrade/cancellation.
- [ ] Switch to Stripe live keys and confirm email delivery over TLS (`SMTP_TLS=true`).
- [ ] Replace draft templates in `apps/web/src/app/terms/page.tsx`, `privacy/page.tsx`, and `dpa/page.tsx` with counsel-reviewed legal text and publish your support contact address.
- [ ] Run external load testing and security review against staging before opening general pilot access.
