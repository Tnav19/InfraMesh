# Application releases and production gates

## Exercise a deployment without credentials

Use an isolated testing database and a mock account with provisioning access. In Control plane, choose a container application or serverless function and an approved region. Supply an immutable registry digest, a private network, a port and a replica count. Select PostgreSQL to include a database and backup retention. Review the estimate and submit the proposed change for independent approval.

The following example shows the workload field of a resource request. The registry is deliberately unreachable. The mock worker never pulls the image.

```json
{
  "artifact": "registry.invalid/demo@sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
  "replicas": 1,
  "network": 22,
  "port": 8080,
  "database": "postgres",
  "backup_days": 14
}
```

Network 22 selects 10.22.0.0/16 with 10.22.1.0/24 and 10.22.2.0/24. Reserve non-overlapping space before deployment. Network and database changes require a separate migration. A rollback resubmits an earlier workload for approval. It does not roll back database contents. Read release summaries at `GET /api/v1/orgs/{org}/resources/{resource}/releases`. State files stay with the worker.

Run `pwsh -NoProfile -File scripts/test-cloud.ps1` with the development API build and Bun web server available. The disposable stack uses PostgreSQL, mock identity and mail services, and mock accounts. OpenTofu runs locally with built-in terraform_data resources. This verifies the dependency graph, approval flow, changes and checkpoints. It cannot establish cloud API compatibility, traffic reachability, application health or recoverability. The authorized inventory harness is a separate opt-in read-only check.

## Operator requirements for live deployments

Keep live flags off until an administrator has approved the specific connection and an operator has reviewed its policies. Separate each environment's database, identities, plugin mirror, keys and secret mounts. Never use developer CLI sessions for customers.

* Application stacks require ALLOW_LIVE_CLOUDS, ALLOW_LIVE_WRITES and ALLOW_PROVIDER_STACKS. Supply a read-only provider mirror at `/run/inframesh/plugins`. Under the connection directory mount a 32-byte binary `state.key`, `providers.lock.hcl`, federated identity material and the revision-pinned management profile. Preserve keys separately with restricted recovery access. Changing the key without migrating checkpoints prevents decryption.
* In `management.json`, select `accounts[account].stacks[region][kind].standard`. Set the exact provider version, lock_sha256, images, ports, networks and max_replicas. For custom templates, define resources per database choice (none or postgres) as provider resource types, logical names and attributes. The worker accepts whole-value substitutions such as `@input.artifact`, `@input.port`, `@input.replicas` and `@input.id`. See [bundle validation](../apps/worker/operations/plugins.py) for the complete contract. Provider binaries and customer-specific templates are external deployment inputs.
* Independently review the rendered resources for least privilege, private routing, firewall rules, database encryption, retention, health checks and image provenance. The template validator checks structure and selected inputs. It cannot prove these properties. Account resource limits count a stack as one managed resource. Enforce component quotas and budgets separately.
* Native service actions require ALLOW_SERVICE_OPERATIONS and ALLOW_NATIVE_SERVICES in addition to live access and writes. Bind each resource UUID under the account's services map to its exact native_id, region, actions and provider-specific reader identity. See [native adapters](../apps/worker/operations/native.py). AWS supports EC2 images, encrypted RDS snapshots and S3 reader policies. Azure supports OS disk snapshots and Reader assignments. GCP supports boot disk snapshots and storage viewer grants. A disk snapshot alone is insufficient evidence of an application-consistent backup. For optional native recovery and routing, see the recovery requirements below. Other restore paths use the authenticated external executor.

## Included templates

Use blueprint_sha256 instead of resources to select the built-in [private workload templates](../apps/worker/operations/blueprints.py). Pin the SHA-256 of the exact file in the worker image. The worker rejects a different revision. Each bundle needs a bindings object in addition to its provider version, approved images, networks, ports, replica limit and provider lock checksum.

| Provider | Required bindings | Runtime |
| --- | --- | --- |
| AWS | zones (two distinct zones), runtime_role and execution_role for ECS | Fargate or Lambda |
| Azure | resource_group, identity, registry and tenant_id for PostgreSQL | Container Apps |
| GCP | service_account | Cloud Run |

Set database_class for PostgreSQL. For Azure and GCP, the included function option expects an HTTP function packaged as a container. Dedicated Functions products require custom resources. Reserve network ranges with your IP management system. The unique reservation in InfraMesh applies within one organization connection, across regions, including requests awaiting approval. Resolve any overlapping historical reservations before migration 0019.

The worker preserves changed state found after an apply error as an encrypted checkpoint for manual reconciliation. A hard crash can still prevent state collection. Inspect provider inventory before taking any further action.

## Optional native recovery

Keep ALLOW_NATIVE_RECOVERY off by default. Native recovery requires native service execution, a revision-pinned target with recovery_source set to the source resource UUID, and a current receipt from the same organization, connection and region. Set restore_mode to clone. Provide zone for EBS or Compute disks, snapshot_group for Azure disks and subnet_group and database_sg for RDS. Restore creates a separate disk from the backed-up OS volume or an RDS clone. Attachments, application consistency checks and final cleanup remain operator responsibilities.

A DNS cutover assumes a prepared warm standby. Validate replication and application health externally before authorizing it. The target route binds archive, action, ready, verified_at (Unix seconds within the last 15 minutes), primary and standby private IPv4 addresses, zone, label, ttl (30–300 seconds) and zone_id (Route 53 zone ID, Azure resource group or Google managed zone). Failback reverses the addresses with fresh approval. DNS updates cannot ensure data consistency or fence writes to an old primary.

## Isolated validation

The mock suite includes a four-tenant, 16-client load check with 512 mixed requests. It checks denied cross-tenant reads, verifies project counts, and reports latency percentiles. This short run is a regression check. Establish deployment capacity separately using representative hardware, sustained traffic and fault injection. The optional validate_templates.py script downloads public provider plugins and runs schema validation without planning or applying.

## Release acceptance

Treat a reconciliation status as a stop signal. Compare provider inventory and operation logs with the last verified checkpoint before any retry. A failed or interrupted apply may leave resources outside the saved state. Never retry a create blindly. Restrict access to temporary worker storage and back up the checkpoint database and encryption keys separately.

Before customer rollout, validate each provider bundle in an explicitly authorized disposable account. Verify isolation, deployment, application connectivity, cost, drift, rollback, restore to a separate target and complete cleanup. Exercise worker interruption and database recovery under load. Record actual recovery times and confirm alerts reach operators. Mock test results alone do not satisfy those checks.
