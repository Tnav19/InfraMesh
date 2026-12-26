# Public demo

See the [provider comparison and implementation checklist](demo-feature-comparison.md). Open Operations center from any demo page to compare migration targets for approved applications, rehearse incidents, inspect chargeback, process sample orders, train a small local model or manage practice tickets.

Open /demo without signing in. The dashboard uses two sample organizations. No account, credentials, AI provider, mail or cloud API is required. Projects, decisions, roles, notes and preferences persist in local browser storage until reset. Use sample names and non-sensitive data only. Two tabs in the same browser profile can share this state. The latest edit wins. This does not provide remote collaboration.

## All services

### Practice workspaces

Use **Customize workspace** to save a named overview, set dashboard number formatting, choose a theme and enable reminders. Pin page adds a shortcut. Use **Operations center → Workspace tool** to select a rehearsal. The service catalog still contains 61 entries.

| Try | Steps |
| --- | --- |
| Compute fleet | Compare allocated and deallocated costs on Azure, then rehearse a spot interruption. |
| Object vault | Upload a small synthetic file. Fail a part and retry. Lock a backup, inspect expiry restrictions and restore a copy. |
| Database cluster | Enable high availability and promote a replica. Save two document versions and restore the first. |
| Network routes and DNS and edge | Trace a denied packet, add the required gateways and test again. Create an alias, issue a sample certificate and test origin selection. |
| Chart release and Function runtime | Install a sample release and start the controller. Compare accepted and throttled function requests. |
| Access review | Verify the simulated sign-in conditions, approve both review stages and contain the account. |
| Uptime and Scenario billing | Probe a service and escalate a slow result. Compare the sample forecast with approved costs and export an illustrative invoice. |
| Release pipeline and Configuration drift | Authorize a fictional repository, review a change, build and promote. Reconcile a local replica count. |
| Agent desk and Recovery planner | Ask a guided specialist about the current budget. Restore dependencies in order and download the drill log. |
| Event workflows and Model registry | Publish a local event and transform its payload. Train in Model playground first, then register and compare a fit. |
| Provider services | Request and approve a quota change. Rehearse purchasing and canceling a sample listing. |

Browser storage is for sample data only. The original Storage explorer is temporary. Object vault persists uploads in IndexedDB with a 5 MB per-file limit, 20 MB total and at most 50 objects. SQLite saves only on explicit checkpoint. Commit SQL transactions before saving. Reset demo clears both stores. Reset also clears practice holds and simulated immutable copies. Remote consoles, certificates, provider commands, communication and billing are illustrations.

Green checks indicate a working demo view. The catalog separates 31 interactive views from 30 configuration previews. Previews use sample pricing and can create local approval requests. They never connect to a cloud provider or execute infrastructure changes. The shell accepts a fixed list of local commands. Database studio supports a small read-only SELECT syntax against fixture tables. Storage explorer holds files in tab memory and discards them on reload. The architecture export models dependencies using local terraform_data resources.

Open Workspace settings to change the card order, switch catalog layout, and leave a sample handoff note. Favorite services with the star on a catalog entry. Try a deployment with a failed readiness check to see why the approval button is disabled.

Press Ctrl+K or Command+K to find a page or resource. Search uses the current organization and provider filter. Arrow keys select a result and Enter opens it.

The Demo guide in the header links to the main workflows. Select a cloud account to filter inventory, then use the service menu to narrow the results. Open Team to preview roles. The demo keeps the owner and designated reviewer fixed.

Monitoring shows sample latency trends and alerts derived from the current budget and Azure storage settings. Acknowledging an alert records a review. Approving the storage access change clears the finding. Rolling it back reopens the finding.

## Walkthrough

1. As Acme Tech, ask the assistant where to save. Open recommendations and select the Azure storage tier recommendation. Request approval and preview the decision as Sarah. The savings estimate falls by $960 after approval. Historical spend stays unchanged.
2. Create a project, then open Deployments. Select the project, cloud, replicas, private address range and optional PostgreSQL. Compare the estimate before submitting. A pending or applied request reserves its service name and range for the selected provider.
3. Approve the simulated deployment. Find the new container in Resources, inspect the details and reopen the deployment. Roll it back to release its reservation and remove it from inventory.
4. Adjust the budget threshold. Review the alert on Overview and the projected impact in Budgets. Export a filtered report from Reports.
5. Request a recovery drill or review anonymous access under Security. Use Approvals to see the decision history, then switch to Orbit Labs to experience a separate viewer workspace.
6. Open Networking after approving an application with PostgreSQL. Test the private client on port 8080 and the application identity on port 5432. Compare both results with the public internet. The diagram illustrates the sample policy without sending traffic.

The guided assistant recognizes a small set of topics locally. Approval role changes, savings, deployments, and database checks are illustrations. The authenticated product enforces role separation on the server.

## Regression test

Run `bun test tests/lifecycle.test.mjs` and `node tests/workflows.mjs` from apps/web. The latter needs the local server and Chrome. It rejects external network traffic and backend API requests.

Start the Bun development server in apps/web. Run `node tests/demo.mjs` and `node tests/catalog.mjs` from that directory with Chrome installed. These Playwright tests block backend API calls, check approval workflows, visit every catalog entry and exercise phone navigation.

## Guided practice

- Select a resource and choose Manage resource. Stop before changing compute or network interfaces. Snapshot the configuration, resize, restore and compare the activity log. Deletion moves the resource to Recently deleted. Recovery leaves it stopped. Configuration backups contain metadata only.
- Save an architecture in Architecture designer and inspect the generated local model in Infrastructure workspaces. Compare the plan, save a module and apply locally. The editor understands a subset of terraform_data JSON. It never launches Terraform.
- In Container registry scan checkout:v2 with a legacy base. Run Source deployments to see quarantine block the release. Rescan with current and retry. In Kubernetes apply a new replica count and inspect it with kubectl get pods in Cloud shell.
- Open a latency incident from Monitoring. Take ownership in Incident response and record a resolution. Use sample notes only.
- Database studio accepts simple unquoted sample rows with lowercase column names. Storage files remain tab-local. Database samples, sandbox inputs and configuration changes persist in browser storage.
- Forecasts use illustrative growth assumptions. Weekly delivery, failover, identity grants, key rotation and compliance checks change local demo state only. The function runner supports numeric sum, min and max. It never evaluates uploaded code.
