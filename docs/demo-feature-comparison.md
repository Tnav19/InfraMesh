# InfraMesh public demo compared with AWS, Azure and Google Cloud

Scope: the anonymous /demo workspace. The authenticated backend has separate capabilities and tests. No public demo operation provisions infrastructure, accesses a customer's account or sends email. The two organizations are sample scenarios. Local browser storage is shared across tabs, with the latest edit winning. Use synthetic data only.

## How to read the comparison

The 61 catalog entries include 31 interactive views and 30 configuration previews. Some previews also contain a separate working practice lab. Opening a card or submitting a plan alone does not demonstrate the underlying service. A check means an observable, local workflow. An open item can include partially implemented work. The provider names below are reference points, not statements of identical behavior or pricing.

## Provider equivalents

| Capability | AWS | Azure | Google Cloud | Demo depth |
| --- | --- | --- | --- | --- |
| Compute | EC2 | Virtual Machines | Compute Engine | Interactive simplified states |
| Scaling | Auto Scaling | Scale Sets | Managed instance groups | Plan plus local pod scaling |
| Object storage | S3 | Blob Storage | Cloud Storage | Tab-local explorer and persistent local vault |
| Block and file storage | EBS, EFS | Managed Disks, Azure Files | Persistent Disk, Filestore | Limited disks |
| Relational databases | RDS | Azure Database | Cloud SQL | Sample tables and separate in-memory SQLite |
| NoSQL | DynamoDB | Cosmos DB | Firestore | Local versioned JSON documents |
| Cache | ElastiCache | Managed Redis | Memorystore | Plan |
| Warehouses | Redshift | Synapse | BigQuery | Plan |
| Data processing | Glue | Data Factory | Dataflow | Plan |
| Kubernetes | EKS | AKS | GKE | Manifest subset |
| Images | ECR | ACR | Artifact Registry | Sample scan and gate |
| Containers | ECS Fargate | Container Apps | Cloud Run | Approval and rollback |
| Functions | Lambda | Functions | Cloud Run functions | Allowlisted invocations |
| Networks | VPC | Virtual Network | VPC | Private connectivity tests |
| Firewall | Security groups | Network security groups | VPC firewall | Limited traffic model |
| Load balancing | Elastic Load Balancing | Load Balancer | Cloud Load Balancing | Two local backends and probes |
| DNS | Route 53 | Azure DNS | Cloud DNS | Local alias under demo.invalid |
| Private connectivity | Direct Connect | ExpressRoute | Cloud Interconnect | Plan |
| Edge | CloudFront | Front Door | Cloud CDN | Local origin, cache and firewall drill |
| Identity | IAM | Entra ID and Azure RBAC | Cloud IAM | Role simulator |
| Secrets | Secrets Manager | Key Vault | Secret Manager | Version metadata |
| Posture | Security Hub | Defender for Cloud | Security Command Center | Sample controls |
| Observability | CloudWatch, X-Ray | Azure Monitor, Application Insights | Cloud Monitoring, Trace | Sample signals |
| Spend | Cost Explorer | Cost Management | Cloud Billing | Illustrative costs |
| Savings | Compute Optimizer | Advisor | Recommender | Approval-backed estimates |
| Backups | AWS Backup | Azure Backup | Backup and DR | Configuration snapshots, local file copies and timed drill |
| Infrastructure | CloudFormation | Bicep | Infrastructure Manager | Local terraform_data subset and drift scenarios |
| Queues | SQS | Service Bus | Pub/Sub | Local delivery and replay |
| Event routing | EventBridge | Event Grid | Eventarc | Local paths and named queues |
| API management | API Gateway | API Management | Apigee | Local POST simulator |
| Orchestration | Step Functions | Logic Apps | Workflows | Ordered string transformations |
| Machine learning | SageMaker | Azure Machine Learning | Vertex AI | Local linear regression and inference |
| Generative AI | Bedrock | Azure OpenAI | Vertex AI | Plan and guided assistant |
| Migration | Migration Hub | Azure Migrate | Migration Center | Approval, target validation and simulated traffic |
| Support | AWS Support | Azure Support | Cloud Support | Local practice tickets |
| Marketplace | AWS Marketplace | Azure Marketplace | Cloud Marketplace | Two fictional listings and subscription state |

## Detailed checklist and roadmap

Open Operations center and choose a Workspace tool for the additional exercises. Use Customize workspace for dashboard preferences. Unchecked follow-ups describe remaining gaps beyond the demonstrated behavior. Use only non-sensitive fixtures. Vault uploads and SQLite checkpoints use browser IndexedDB until reset.

### Workspace and navigation

- [x] Cloud overview, organization switch, provider filters, inventory search, command palette and service favorites
- [x] Mobile menu, guided demo, widget ordering, notes, saved preferences and local reset
- [x] Save eight inventory queries and reopen up to five recent resources in the current scope. Reorder the four overview cards by dragging.
- [x] Customize workspace supports named metric dashboards, pinned page shortcuts and a dark theme.
- [x] Scan the overview, inventory, monitoring, catalog, Operations center dialog, dark overview and mobile navigation with axe-core in Chrome. Verify skip navigation, search result announcements, keyboard focus containment and Escape focus restoration.
- [ ] Review remaining pages and third-party popups for contrast and keyboard behavior. Perform manual assistive technology testing.
- [x] Set approval and incident reminders, open contextual help and choose a numeric locale. Spanish shortcut labels and keyboard dialog dismissal are available.
- [ ] Full UI translation, screen-reader review and formal accessibility certification

### Phase 12 — Compute

- [x] Plan VM creation with image, region, disk, network, size and estimated cost. Review requests and inspect inventory.
- [x] Start, stop, restart, resize, tag, protect, take snapshots, restore, roll back, delete and recover sample resources.
- [x] Compute fleet models Azure allocation and deallocation, hibernation or suspension, spot interruption, GPU pricing and capacity commitments.
- [ ] Provider-accurate state matrices, SKU eligibility and metered billing
- [x] Open a VM's Overview to attach a sample disk, inspect lsblk in the simulated terminal, capture configuration and request an approved clone.
- [x] Rehearse SSH commands, an RDP device panel, serial boot checks, image boot, disk lifecycle, scheduled tasks and load-driven fleet resizing.
- [ ] Interactive remote sessions, actual bootable disk images and unattended schedules

A demo recovery is a local undo. EC2 termination is permanent. Azure distinguishes stopped allocated and deallocated VMs. Do not use the demo state machine for billing decisions.

### Phase 13 — Storage

- [x] Browse buckets, search, drop a file, upload, download, copy, move, version, restore, delete and review public access
- [x] Create a browser-local bucket, prevent non-empty removal, preview the first 16 KB as text and remove selected versions after confirmation.
- [x] Object vault has single-level folder groups, image and browser-dependent PDF preview, 256 KiB parts, progress, retry from the start and IndexedDB persistence.
- [ ] Nested folders, resumable transfers and cross-browser PDF verification
- [x] Rehearse tier changes, expiry, local expiring downloads, verified replication, holds and file/block byte counts. The vault encrypts file payloads with AES-GCM on save. The practice key is in the same local database. Metadata and SQLite checkpoints are separate from encrypted file payloads.
- [ ] Provider-managed encryption, transferable signed URLs and automatic expiration

### Phase 14 — Database studio

- [x] Create sample tables, import simple comma-separated records, browse columns and time SELECT queries with filters, counts and limits
- [x] Run SQLite writes, joins, ordering, aggregation, transactions, query plans and indexes. The practice worker has its own fixtures, reloads the saved checkpoint on navigation or timeout and caps output at 100 rows.
- [x] Save SQLite checkpoints, select PostgreSQL, SQL Server or MySQL sample invocation syntax and try the built-in list_customers routine.
- [ ] General provider dialect execution and stored procedure authoring
- [x] Database cluster models user role, TLS target, replica promotion, document migration, simulated scan latency and timestamped JSON versions.
- [ ] Continuous database replication, arbitrary time recovery and measured server diagnostics

### Phase 15 — Networking

- [x] Inspect topology, check private ranges and simulate port, route, firewall and identity-based connectivity
- [x] Network routes evaluates ordered rules, a sample public IP, NAT, internet gateway, peer, VPN and storage endpoint paths.
- [ ] Dynamic address allocation and real network transport
- [x] Publish a sample alias and blue/green split. Disable a health probe to reroute requests or disable both to trigger 503.
- [x] DNS and edge models a zone, record edits, sample certificate issuance and revocation, origin lists, cache hits, blocked paths and flood responses. Network routes records flow logs.
- [ ] Authoritative DNS and certificate validation, full CDN and WAF semantics

### Phase 16 — Kubernetes and serverless

- [x] Edit the sample manifest, scale, restart, inspect pods, revert, scan images and block quarantined releases
- [x] Invoke numeric sum, min and max handlers and review results. No arbitrary code execution.
- [x] Resize the node pool and apply a CPU-based scaling decision. Inspect scheduled and pending pods in Kubernetes and Cloud shell.
- [x] Chart release accepts ingress, service, PVC size, config and a secret reference. Install a local release, run a ticking autoscaler, inspect pod command outputs and view the dependency chain.
- [ ] Helm chart parsing, real secret mounts and terminal sessions
- [x] Function runtime supports HTTP, timer and queue test inputs, environment prefix, throttling and Python or JavaScript handler templates.
- [ ] Runtime execution and autonomous event triggers

### Phase 17 — IAM and security

- [x] Owner and viewer scenarios, team roles, sample inheritance, permission simulation, approvals, decline, history and storage remediation
- [x] Rotate key metadata and exercise sample compliance controls
- [x] Edit allow and deny lists in the sample JSON policy, evaluate explicit denial and download the decision. Search and export local activity.
- [x] Access review generates sample provider policy fragments, accepts role names and scopes, applies device and parent conditions, requires two simulated reviews and allows session revocation.
- [ ] Complete provider policy languages, independent approver identities and timed privileged access
- [x] Rehearse SSO and second-factor outcomes, inherited denial, threat containment and evidence download.
- [ ] Actual identity federation, MFA challenges and certified compliance evidence

### Phase 18 — Observability

- [x] Simulated stream, latency, severity filters, alert acknowledgment, request traces, incident ownership, resolution notes and reopening
- [x] Change latency thresholds and calculate a rolling error budget. Inject an application timeout, inspect sample spans, reset the connection pool and export the drill.
- [x] Uptime records named samples with history filtering, span charts, day and night responders, escalation and a status preview.
- [ ] External probes, trace ingestion and a published status page

### Phase 19 — FinOps

- [x] Cross-cloud spend, budgets, alerts, recommendations, approved savings, deployment estimates and six-month illustrative forecasts
- [x] CSV, print-to-PDF and a local weekly schedule preference
- [x] Scenario billing exports a sample invoice, supports USD, EUR and INR, flags large changes, compares a forecast and tracks reserved hours.
- [ ] Actual invoices, current exchange rates and real commitment purchases
- [x] Filter approved changes by project and owner tag, export monthly impact and estimate cost per thousand requests for a migration. This excludes historical account spend.
- [x] Calculate a department split, cluster cost and illustrative emissions using editable compute hours.
- [ ] Metered workload attribution and verified carbon data

### Phase 20 — DevOps and infrastructure

- [x] Place components, validate dependencies, export Terraform JSON, inspect local plan differences, apply simulated state and reuse modules
- [x] Rehearse builds, failures, quarantine and previous version restore
- [x] Release pipeline models GitHub or GitLab authorization, two editable files, PR review, ordered step checks, secret references, artifact export and promotion.
- [ ] External repositories, OAuth, actual secret injection and build runners
- [x] Configuration drift generates HCL, CloudFormation, Bicep and Pulumi count snippets and reconciles a local desired count.
- [ ] Full language support, infrastructure execution and production traffic management

### Phase 21 — Assistant

- [x] Guided cost, security, budget, deployment and troubleshooting questions with local question history and service links
- [x] Mention an approved application's name to see its request, provider, cost and status. A follow-up using “it” can reference the previous question.
- [x] Agent desk routes free-text questions to three deterministic specialists, remembers the previous specialist, animates response text and counts characters.
- [ ] Generative conversations, provider streaming, model selection and token accounting

### Phase 22 — Recovery

- [x] Configuration recovery points, expiry, retention limits, drills, approvals, replication targets, failover and failback
- [x] Object vault copies file bytes, verifies SHA-256 and blocks backup changes in the demo UI. Recovery planner projects dates, orders restore steps and reports drill duration and simulated recovery point age.
- [ ] Provider-enforced immutability, scheduled jobs and measured recovery against production data

### Phases 23–24 — Integration and ML

- [x] Publish a sample order, pause the consumer, fail twice, replay the dead letter and verify the delivered total.
- [x] Train a local least-squares regression, inspect training error, serve a version in the browser, predict cost and remove the endpoint.
- [x] Event workflows accepts local API paths, named queues and editable transformation stages with invalid-step recovery.
- [ ] Arbitrary workflow engines and deployed gateway endpoints
- [x] Model registry retains local regression versions, evaluates a supplied holdout pair and promotes a version for local inference.
- [ ] Remote training, managed generative models and provider endpoints

### Phases 25–27 — Portability, enterprise and UX

- [x] Approve a second deployment with a reserved name and network. Verify replica count, shift simulated traffic to 10% and 100%, then return to the origin. Remove the target before removing the source.
- [x] Create, escalate, close and reopen local tickets.
- [x] Copy and verify local object payloads across provider folders. Application migration shows network and database dependencies, verifies replica counts and supports simulated traffic reversal.
- [ ] Native cross-cloud transfer, automatic discovery and real traffic cutover
- [x] Provider services models quota requests, sample listing purchases and outages. Support handles escalation. Access review models parent policy inheritance.
- [ ] Provider transactions, arbitrary tenant hierarchy and authoritative health feeds
- [x] Exercise pinned pages, named overview dashboards, notification switches and mobile dialog navigation.
- [ ] Independent accessibility certification

### Phase 28 — Verification

From apps/web with the Bun development server running on localhost:3000, run:

```sh
bun test tests/lifecycle.test.mjs
node tests/demo.mjs
node tests/catalog.mjs
node tests/workflows.mjs
node tests/center.mjs
node tests/labs.mjs
node tests/accessibility.mjs
bunx tsc --noEmit
bunx eslint src/features/demo src/app/demo
```

The catalog test checks navigation and plan submission. It does not certify full service parity. Test provider actions only with mock adapters. See [demo guide](demo.md).

## Customer walkthrough

1. Open Deployments, select the project and provider and request an application. Approve it and inspect Resources.
2. Open Operations center from the page header. Compare the three sample monthly rates for the approved application.
3. Request a migration copy and approve it. Return to Migration, verify the target and shift traffic. Both copies count toward the local estimate.
4. Return traffic to the origin. In Reliability, save a checkpoint, inject a timeout, reset the connection pool and export the report.
5. Inspect Chargeback and Activity. Roll back the copy in Approvals, then roll back the original if desired.
6. Open Events, Model playground and Support for independent scenarios. These scenarios do not require an application.

## Reference documentation

- [Cloud service mappings](https://docs.cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison)
- [EC2 lifecycle](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html)
- [Azure states and billing](https://learn.microsoft.com/en-us/azure/virtual-machines/states-billing)
- [Compute Engine lifecycle](https://docs.cloud.google.com/compute/docs/instances/instance-lifecycle)
