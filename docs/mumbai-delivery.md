# Running InfraMesh in Mumbai

The local pilot role is for inventory and billing only. Infrastructure bootstrap requires a separate authorized operator. Keep the deployment identity and the ECS customer discovery role separate. Do not copy the development database, verification messages or browser credentials to AWS.

## Local AWS discovery

Use an AWS CLI temporary login profile for the operator trusted by the worker. With the dedicated pilot stack present, run scripts/start-mumbai-pilot.ps1 in a fresh PowerShell process with -Profile, -Account and -Connection (the cloud connection UUID, not the link ID). Only the one-hour STS worker session is mounted into Docker. Renew before each run. In the local pilot organization authorize the account and check timestamps and counts. The pilot role omits optional ECS, EKS, ELB, Lambda and DynamoDB listing so the worker can report partial results. Disable live access and recreate services when finished.

## Bootstrap a separate staging environment

1. Use a dedicated account or explicitly verify the deployment account with aws sts get-caller-identity. Obtain the cost owner's approval. This configuration has recurring charges for PostgreSQL, two Fargate tasks, IPv4, load balancing, secrets, logs, storage and network traffic. Configure billing alerts separately.
2. Set up an encrypted remote Terraform backend with state locking in infra/terraform/versions.tf. The state contains passwords. Restrict access to trusted operators. Use a fresh state. Configure an AWS GitHub OIDC provider with audience sts.amazonaws.com. Protect GitHub environment mumbai with main-only deployments and required reviewers before trusting it.
3. Configure these Terraform variables in a private deployment workspace. Supply the SMTP host, sender and username for a verified STARTTLS service on port 587. Use environment=staging, aws_region=ap-south-1, github_oidc_provider_arn, db_multi_az=false for the single-AZ pilot, allow_live_clouds=false, images={} and start_services=false. Both staging and production use hardened production application settings and require distinct databases. Use separate state and deployment roles per environment.
4. Run tofu init, validate and plan from infra/terraform. Review and apply the saved plan. Set the smtp_password secret version in Secrets Manager outside Terraform. The application uses CloudFront HTTPS with caching disabled and a private VPC origin to the internal ALB. Inside the VPC the ALB forwards HTTP. RDS requires encrypted connections. Fargate uses public IPs for egress and allows inbound traffic only from the ALB to Next.js. Axum binds to loopback in the same task. The worker runs separately.
5. Configure repository variable MUMBAI_ENABLED=true and environment variables MUMBAI_ACCOUNT, MUMBAI_DEPLOY_ROLE (github_role output), MUMBAI_ORIGIN (app_url output without trailing slash). Run InfraMesh Mumbai delivery manually on main with deploy off. Record the three ECR digests from the job summary in the images map. Review and apply the updated plan with start_services still false.
6. Run the one-off migration from the Terraform working directory. The migration container receives the database owner URL and separate login passwords. The service tasks receive only their dedicated runtime credentials.

```bash
set -euo pipefail
export AWS_REGION=ap-south-1
cluster=inframesh-staging
task=$(aws ecs run-task --cluster "$cluster" --launch-type FARGATE --task-definition "$cluster-migrate" --network-configuration "$(tofu output -json migration_network)" --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task"
test "$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)" = 0
```

7. Set start_services=true and apply the reviewed plan. Verify both services reach steady state and the HTTPS /ready route returns ready and database ok. Verify signup and delivery to a real pilot mailbox. For cloud sync configure separate discovery trust for the deployed worker and a fresh administrator-approved connection. The local IAM trust does not automatically extend to the new environment.
8. Subsequent successful main checks trigger builds. Set MUMBAI_AUTO_DEPLOY=true only after pilot acceptance. The delivery role registers revisions, runs the migration task and checks both services and HTTPS readiness. It can deploy code with database owner access through the migration task. Keep environment reviewers enabled. The rollback restores previous task definitions only. Require backwards compatible migrations and reconcile current digests in Terraform before future applies to avoid reverting a release.

CloudFront VPC origins do not support every streaming protocol. Verify long-lived operations screens on the live distribution before wider use. A healthy load balancer does not independently prove cloud sync works.
