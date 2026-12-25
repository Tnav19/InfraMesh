# Operations center

See [service operations](service-operations.md) for payload recovery, delegated IAM, application events and reseller billing.

Open **Control plane** in the dashboard. New connections are read-only. The screens use the current organization, and opening a different client reloads that organization's workspace. The API uses the same membership checks and PostgreSQL tenant scope as inventory.

## What runs today

| Area | Workflow | Limits |
| --- | --- | --- |
| Monitoring | Look at inventory visibility, CPU samples, operational events and current or resolved alerts. Select a resource's logs for operation history. | These logs come from InfraMesh. Structured application events are available in the administrator console. No paging integration. |
| Infrastructure as code | Check **Track as stack** during creation. The Stacks tab exports a Terraform JSON document and compares the approved profile with the managed record. | One managed resource per document. No remote Terraform state, import, provider drift repair or arbitrary HCL. |
| Governance | Owners and administrators set schedules, alert thresholds and deletion protection. Review missing owner tags, inactive grant administrators, missing backups and stale inventory. Use Team for membership and role changes. | These are application controls. Reader access uses the separate service executor. No CVE scanning or compliance certification. |
| AI | Ask **Plan with AI** to create a VM, network, database or storage bucket. Compare eligible sandbox profiles in ascending estimated cost, choose a target and name, then request approval. | Rig selects a typed tool and provider. The sandbox uses its mock model. The API enforces limits on submission. Estimates exclude usage charges. |
| Recovery | Save a rule under **Protection**. After the first snapshot, choose **Use in creation form**, pick an authorized sandbox destination and matching target profile, and request a new resource. | Protection recovers portable configuration only. Use Recovery and IAM for separate payload drills. |
| MSP | Refresh **Client portfolio** to compare managed resources, members, administrators, reviews and findings across your admin memberships. Click **Open client** before acting. | Billing statements stay within the tenant. There is no global administrator or cross-tenant service identity. |

## Worker and policy behavior

- The worker samples visibility and evaluates conditions every 30 seconds. Sandbox VM CPU values are simulated. A missing live sample is never replaced with a simulation. Live collection uses the existing authorized discovery identity and requires ALLOW_LIVE_CLOUDS. It polls up to 50 running managed VMs per pass using CloudWatch, Azure Monitor or Google Cloud Monitoring. Provider permissions and metric availability must be verified before rollout.
- Thresholds are percentages. Schedules support off, hourly, six-hour and daily intervals. Samples expire after seven days and recovery points after 30 days. An administrator who loses their role cannot continue generating scheduled snapshots. Protection blocks deletion requests, including via the HTTP API. Resolve pending deletion requests before changing protection.
- Compose sets STACK_ENGINE=tofu by default. A worker image with a trusted terraform or tofu binary on PATH can set STACK_ENGINE=terraform or STACK_ENGINE=tofu. The engine validates, plans, checks and applies the built-in terraform_data record in a temporary directory. The worker compares its output with the approved inputs before any cloud operation. Actual resource creation goes through the existing provider adapters. No customer-supplied templates, provider plugins, shell commands or Terraform credentials are needed. The worker image includes OpenTofu. Terraform requires a custom image.
- The API returns the latest 100 stacks, recovery points and findings per tenant. Client portfolio fetches a separate summary for each admin membership. For a large fleet, paginate the summaries and partition monitoring jobs before increasing account limits.

## HTTP endpoints

Under /api/v1/orgs/{id}, GET /operations-center returns metrics, rules, recovery points, findings, stacks and counts. PATCH /resources/{resource}/rule accepts threshold, interval_hours and protect. POST /planner accepts message. The existing POST /resources accepts optional stack and recovery_point fields. Use a fresh UUID Idempotency-Key per distinct request. Every resulting infrastructure change follows the same independent approval and worker reauthorization path.

## Verification

Run the [control plane integration suite](control-plane.md#verification). tests/control.mjs checks scheduled sampling, deletion protection, recovery between simulated providers, cross-tenant reads, typed planning and stack state. apps/worker/tests/test_operations.py checks provider response handling and the CLI contract with mocks. These checks do not verify a real provider or Terraform installation.
