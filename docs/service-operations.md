# Service operations

The Control plane includes an administrator console. Each action uses the tenant selected in the workspace. Lab operations run in the isolated worker and use synthetic data. No customer cloud account is needed for the test suite.

## Recovery drill

1. Provision two managed resources of the same kind. Use separate accounts for a migration drill. Both must have current provisioning grants. Use a dedicated empty recovery target.
2. Under **Recovery and IAM**, select the source and request **backup**. A different administrator reviews the plan in Organization operations. A completed backup has a receipt valid for 30 days.
3. Choose the target and source backup. **Restore** copies a payload without changing routing. **Failover** verifies the copy and activates the target route in the same sandbox transaction. Use one or the other on an unused target. Recovery is approval-triggered. No missing metric or single observation can autonomously redirect traffic.
4. **Failback** copies the active sandbox payload back to its origin and removes the route. Active route endpoints cannot be deleted. Check the operation history and data receipt before taking another action.
5. For configuration-only recovery, use Protection instead. Configuration recovery never copies application data.

Sandbox payloads are synthetic bytes in worker-only PostgreSQL tables. Restore verifies the archive checksum before writing. The target, source, grant revisions and requester and reviewer memberships are checked again. Pending work blocks conflicting operations on the source. A worker interruption during an external mutation enters reconciliation. Compare the remote receipt with the approved request before any manual repair.

## Governance and evidence

- In governance mode an administrator can request grant-reader or revoke-reader for an existing organization member. This never changes InfraMesh membership. Sandbox grants are isolated records. They expire with the membership.
- The compliance screen checks owner tagging, deletion protection, a recent service backup and the presence of a second administrator. These checks are operational evidence only. They do not constitute certification or a provider-wide security scan.
- The existing mail worker delivers new or reopened monitoring findings to verified administrators. Use an isolated SMTP sink in development. Application events expire after 30 days.
- Authorized writers POST to /api/v1/orgs/{org}/resources/{id}/events with a structured event name, severity (info, warn or error), and optional duration_ms. Use lowercase event slugs such as request-timeout. Never send passwords, tokens, customer data or raw logs. The endpoint permits up to 300 events per writer per tenant per minute.
- Administrators GET /api/v1/orgs/{org}/services. POST /resources/{id}/services under that tenant with a UUID Idempotency-Key and action. Include archive for recovery or principal for IAM. The normal independent operation review endpoint applies.

## Reseller statements

A client administrator creates a statement for a closed month. The report freezes grouped provider/account costs in cents, a markup in basis points and a fixed service fee. Estimated charges block issuance through the draft path. A fee-only statement is possible when no cost rows exist. Verify data completeness, currency and terms before approval. Another administrator issues or voids the draft. The export contains the statement and account lines. No funds are transferred, no tax is calculated and no external invoice is sent. Existing subscription billing remains separate.

## External execution contract

Leave ALLOW_SERVICE_OPERATIONS, ALLOW_LIVE_CLOUDS and ALLOW_LIVE_WRITES false until independently validated. Testing always refuses external execution. Production refuses simulation. No live credentials or cloud API client belongs in the browser.

For the optional native backup and reader adapters see [application releases and production gates](releases.md). With ALLOW_NATIVE_SERVICES enabled, the worker uses the pinned management profile for those three actions. Unsupported native requests fail closed. The following service configuration applies to delegated operations, including restore and failover when ALLOW_NATIVE_RECOVERY is off.

The worker expects an operator-managed service at https://{host}/v1/operations. Mount /run/inframesh/{link_id}/services read-only with ca.pem, client.pem, client.key and config.json. The JSON declares org_id, provider, host and accounts keyed by approved native account. Each account declares allowed actions and a readers map from organization user IDs to preapproved cloud identities. The mounted directory is a privileged trust boundary. Rotate it only after revoking grants and draining approvals.

The request includes the operation UUID as Idempotency-Key, org_id, resource_id, native_id, account, action, provider and id. Recovery also sends archive, reference and source_id. IAM sends the configured principal and a fixed reader permission. The executor must enforce its own tenant mapping and grant restrictions, verify source and target identities, protect data in transit and at rest, reserve an empty target, verify restore integrity and health before switching routes and retain deduplication records. An HTTP 200 receipt includes the same id, verified set to true and a non-secret opaque reference of 8–128 alphanumeric, dash or underscore characters. Redirects are disabled. Errors and uncertain outcomes are never blindly retried.

This repository includes the client side of that contract. It does not deploy a native snapshot, IAM or DNS executor. Do not enable the service switches without a separately verified executor and a tested rollback procedure.

## Release checks

Use the isolated suite in scripts/test-cloud.ps1. The test Compose file sets both cloud readers and the service boundary to testing defaults. The worker image includes a pinned OpenTofu binary. A generated terraform_data plan must match the approved document before resource creation. The temporary CLI state is deliberately local and disposable. This is not remote state management for arbitrary Terraform modules.

Before production, validate grants in a dedicated authorized account, rehearse recovery and reconciliation, confirm provider-specific retention and deletion behavior, load-test monitoring and alert fan-out, verify deployment secrets and backup restoration, and review tenant access and cost completeness.
