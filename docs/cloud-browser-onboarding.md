# Connect Azure and AWS from Cloud accounts

Use a non-sandbox organization and an Owner or Admin session. The pilot must use a dedicated database, worker identity and frontend origin. Keep live writes, provider stack execution, native services and service operations disabled. The AWS onboarding stack itself is created by the customer in the AWS console and grants persistent read access.

## Configure the deployment once

Set FRONTEND_URL to the actual public origin, including the port. For local development use http://localhost:3000 consistently. Use HTTPS in staging and production. Apply migrations through 0022 before starting the worker. The API and worker require ALLOW_LIVE_CLOUDS=true for live use. Enabling this may resume previously authorized syncs, so check existing connections first. Testing deployments always reject live onboarding.

### Microsoft Azure

1. Register a single-tenant Entra web application for the organization. Set the Web redirect URI to FRONTEND_URL followed by /cloud-return. Add the Azure Service Management delegated user_impersonation permission. The browser flow uses an authorization code with PKCE. The API uses the delegated token only to list subscriptions and does not persist it.
2. Assign the enterprise application Reader and Cost Management Reader only on approved development subscriptions. Review the assignment scope with the customer. The worker authenticates separately with this app for recurring reads.
3. Point INFRAMESH_AZURE_IDENTITIES at an absolute directory outside the checkout. Mount the same directory read-only at /run/inframesh-azure in both containers. Provision <organization-uuid>/identity.json from a secret manager, readable by the service identities. Use this schema with canonical lowercase UUIDs and an injected secret.

```json
{
  "provider": "Azure",
  "tenant_id": "<directory-uuid>",
  "client_id": "<application-uuid>",
  "client_secret": "<injected-by-secret-manager>",
  "accounts": ["<allowed-subscription-uuid>"]
}
```

4. In Cloud accounts select Connect with Microsoft. Review the delegated permission, sign in, and pick an enabled subscription. Only subscriptions returned by Azure in the configured tenant and included in accounts are shown. Repeat for another subscription. This browser flow uses one tenant per organization. Existing manual connections retain their own identity files.

### Amazon Web Services

1. Publish [the reviewed template](../infra/aws/inframesh-read-only.yaml) as a versioned HTTPS S3 object accessible to CloudFormation. Set AWS_ONBOARDING_TEMPLATE_URL to the object URL. Avoid credentials and expiring secrets in the URL.
2. Set AWS_ONBOARDING_PRINCIPAL to the exact IAM role ARN used by the worker. Grant the worker sts:AssumeRole only for approved customer role ARNs. The role name is InfraMesh- followed by the generated external ID. Use a workload identity or temporary operator credentials. Enable Cost Explorer in the customer account.
3. Choose Connect with AWS. Sign in to the intended account, verify the template, trusted principal and external ID, acknowledge named IAM resources and create the stack. Wait for CREATE_COMPLETE. Open Outputs → ReturnToInfraMesh in the same browser profile. The output supplies AWS::AccountId automatically. Verify the account and enter the AWS regions to inventory. Repeat per AWS account.
4. The output link is a proposed account, not proof of ownership. On the first authorized sync the worker checks the role trust with missing and incorrect external IDs, then assumes the role and verifies the account via STS. A failed check must be investigated before relying on data.

## Review and verify

Add account saves a pending connection. The initial flow expires in 30 minutes and the selection expires in 10 minutes. Choose Authorize and sync to begin recurring reads, including potentially billable calls. Check the status, inventory, costs and sync history. Compare against both provider consoles. With the [pilot check environment](live-pilot-checklist.md) set for just AWS and Azure, run `bun tests/authorized-inventory.mjs --aws-azure` on staging.

Disconnect in InfraMesh and separately revoke cloud-side access when finished. Delete unused onboarding stacks, including abandoned or expired attempts, and remove unneeded Azure role assignments. Disconnecting alone does not revoke cloud permissions.
