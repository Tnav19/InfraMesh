# Resource control plane

Open **Control plane** in an organization. New accounts are read-only. The catalog covers virtual machines, object storage, databases and networks. Administrators can [import existing resources](imports.md) and request approved power changes for eligible virtual machines.

| Operation | Sandbox | Live adapter |
| --- | --- | --- |
| Create and delete all four kinds | Yes | Requires a deployment profile |
| Start, stop and restart a VM | Yes | Requires a deployment profile |
| Resize a stopped VM or replace tags | Yes | Unsupported |

Live adapters are experimental and have only been tested with mocks. A running power state after restart does not prove the guest finished booting. Prices are illustrative monthly estimates in USD cents. The limit covers managed resources and pending reservations on one account. It does not cover usage charges, other inventory or actual billing.

## Try it safely

1. Use a development sandbox with two distinct members. A second Owner or Admin must review each operation.
2. As an Owner or Admin, select a simulated account and grant provisioning in an allowed region with count and cost limits. Operations mode only allows power actions. Governance grants no resource writes.
3. As a Cloud Engineer, Admin or Owner, choose the region, kind, name and profile. An optional dependency prevents deletion of its parent while the child exists. It does not wire cloud networking.
4. Submit and have the other administrator review the plan. Pending reviews expire after 24 hours. Changing the access policy invalidates older plans. The worker rechecks membership, policy revision, dependencies and resource version.
5. Inspect operation history and inventory. The logs endpoint reports lifecycle events. The metrics endpoint records estimated monthly spend.

## Code and HTTP contracts

- `crates/cloud-catalog`, `crates/policy` and `crates/orchestration` validate profiles, permissions, limits and state changes.
- `migrations/0012_control_plane.sql` defines the catalog, tenant policies, operation queue, audit events and inventory view.
- `apps/api/src/cloud/control.rs` serves `/api/v1/cloud/resource-types` and `/{kind}/schema`. Under `/api/v1/orgs/{id}`, use GET `/control`, PATCH `/cloud-accounts/{account}/access`, POST `/resources`, GET/PATCH/DELETE `/resources/{resource}` and POST `/resources/{resource}/actions`. Supply a UUID in `Idempotency-Key` on each resource mutation. Reuse that key only for retries with the same payload and target.
- GET or PATCH `/operations/{id}` for details and decisions. The reviewer can approve or reject. The requester can cancel. GET `/operations/stream` streams change notifications. The UI also refreshes periodically.
- `apps/worker/operations` claims work with row locks and a lease. An ambiguous live outcome enters `reconcile` and blocks further requests on that resource. Inspect the provider and audit trail before manual recovery. There is no automated repair workflow.
- `apps/web/src/features/cloud/ControlPlane.tsx` contains the dashboard.

## Live deployment boundary

Keep both ALLOW_LIVE_CLOUDS and ALLOW_LIVE_WRITES false in development and testing. Live use requires explicit account authorization in onboarding, both flags on the API and worker, a separate access grant, a second reviewer and a trusted worker configuration. Never commit credentials or send them to the browser.

The worker reads `/run/inframesh/{link_id}/management.json` from a read-only operator mount. Set provider and org_id, then accounts keyed by native account ID. Each account contains actions and profiles indexed by region, kind and profile name. Each leaf supplies monthly_cents and vetted native properties. Treat these profiles as privileged infrastructure code. Freeze them during approvals and revoke the grant before changing them. The approved plan records the profile name, not a copy of native properties.

- AWS requires role_arn and session_policy on the account, scoped to the specific operations and resources. The role must enforce the external ID. Use a workload identity for STS.
- Azure requires matching tenant_id and client_id, a federated subject.jwt, resource_group and an existing sql_server for databases.
- GCP requires matching audience and service_account, a federated subject.jwt and an appropriate VM zone.

Supply prerequisites such as private subnets, VM images and database connectivity in reviewed profiles. Use provider-side restrictions on access, public exposure and spending. Test in an explicitly authorized isolated account before production.

## Verification

Build the workspace using the Compose API service, start the Next.js dev server using Bun, then run `pwsh -NoProfile -File scripts/test-cloud.ps1`. This uses disposable PostgreSQL, mocked identity and mail services, and no live accounts.

See the [operations center guide](operations-center.md) for telemetry, configuration recovery, stack execution, governance, AI planning and client portfolio workflows.
