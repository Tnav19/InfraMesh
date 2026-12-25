# Existing resources and deployment revisions

## Import and release

An Owner or Admin opens Control plane, selects a synchronized account and uses Existing infrastructure. Import one discovered identity or the next 500 untracked records in that account. The bulk action applies to the full account and is hidden during searches. Repeat for larger inventories. Pages contain 50 records.

An import uses the exact connection, region, service and native identifier in the tenant's inventory. It saves the importing user and the name, kind and state snapshot. It never creates an object, attaches tags, copies credentials, or enables a cloud permission. Existing spend continues to come from billing data. Imported assets are excluded from estimates for new provisioning and from automated configuration backups and alert generation.

Imported shows the snapshot and the latest inventory observation. Matched means those fields agree. Changed means the observed name, kind or state differs. Missing means the identity is absent from the current inventory. No missing object is automatically recreated. Check the last successful sync and provider status before accepting a change. Accept observed state compares the exact values displayed before updating the local baseline. Release tracking preserves the provider object and audit events. Protection, dependencies and outstanding operations block release.

## Power operations

Only eligible EC2, Azure VM and Compute Engine records support start and stop. All other imports are observation-only. Delete, restart, tags, resize, recovery and IAM actions on imports are blocked. A reviewed power action requires an operations or provisioning grant for the observed region, no inventory drift and a separate administrator. A simulation updates local managed state and leaves the source fixture intact.

Live operations are disabled by default. The existing connection requires customer authorization and an operator-managed identity as described in [control-plane.md](control-plane.md). For a live VM, the selected account entry in management.json additionally requires an imports map. Each key is an exact native resource ID from discovery. A value contains region, actions (start and/or stop), and identity. Use the EC2 instance ID, Azure properties.vmId or numeric GCP instance ID as a string. Include the action in the account allowlist too. The worker checks the identity against the provider before operating. Use the actual discovery location, which may be a zone. A provider provisioning state alone is not evidence of guest health.

## Deployment choices

With live writes explicitly enabled, the worker fingerprints the entire management.json file every monitoring cycle. The API stores this revision in the approval plan and the worker checks the same file bytes before constructing the adapter. Editing a file, including whitespace, invalidates the old request. No profile body, token or credential goes to the browser. This check covers the management profile, not the separate service executor.

A base profile may define variants indexed by a lower-case slug. Each variant is a complete approved native profile with its own properties and required placement fields. It must share the base monthly estimate. Public parameters describe the choice. Accepted labels include zone, os, subnet, security_group, disk_gib, encrypted, engine, engine_version, replicas, backup_days, cidr, storage_class and network. Use only non-sensitive labels. An operator is responsible for verifying that these labels describe the underlying configuration. The UI filters by account, region, kind and size. The API resolves the selected variant against the published list and records its parameters for the reviewer. No raw native request bodies are accepted from the browser.

## Verification boundaries

Run `bun test tests/authorized-inventory.test.mjs` for the network-free acceptance harness. A separate opt-in command, `bun tests/authorized-inventory.mjs`, queries only the InfraMesh HTTPS API using GET requests. It verifies active onboarding, recent authentication, inventory and billing sync timestamps, account isolation and pagination for three explicitly selected connections. It cannot validate provider writes. Use only after the administrator authorizes a live read-only check. The command is excluded from CI.

Set INFRAMESH_LIVE_CHECK to authorized-read-only, INFRAMESH_TEST_ORIGIN to the trusted HTTPS origin, INFRAMESH_TEST_ORG to the organization UUID and INFRAMESH_TEST_CONNECTIONS to a JSON map of AWS, Azure and GCP to InfraMesh connection UUIDs. Provision INFRAMESH_TEST_ACCESS as a short-lived InfraMesh read-only test session from a secret manager. Never pass cloud credentials or use a local CLI profile.

The disposable integration suite seeds 500 additional inventory entries, exercises idempotent import, cross-tenant denial, power approval, drift, release and reimport. Isolated provider tests check an EC2 stop, immutable VM identifiers, subscription and project boundaries, and changed profile rejection. These tests do not establish live provider compatibility. Additional work includes broader lifecycle management, deeper configuration drift, direct customer-authored profiles, application deployment, provider-backed remote IaC state and production recovery validation.
