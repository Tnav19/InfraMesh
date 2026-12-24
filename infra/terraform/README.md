# InfraMesh Terraform Baseline

Starter infrastructure for staging/production on AWS:

- Dedicated VPC with public and private subnets
- Encrypted, private PostgreSQL 17 RDS instance with automated backups and CPU/storage alarms
- Secrets Manager placeholders for `JWT_SECRET`, `MFA_ENCRYPTION_KEY`, `METRICS_TOKEN`, runtime DB URLs, and SMTP password
- CloudWatch log groups for `api`, `web`, and `worker`
- Least-privilege `worker` IAM role (only assumes explicit `customer_role_arns` when `allow_live_clouds = true`)

## Bootstrap

1. Configure remote state in `versions.tf`.
2. Run:
   ```powershell
   terraform -chdir=infra/terraform init
   terraform -chdir=infra/terraform plan
   terraform -chdir=infra/terraform apply
   ```
3. Run migrations with the RDS admin login, then run `scripts/provision-db-roles.sql` to create `inframesh_api_login`, `inframesh_jobs_login`, and `inframesh_sync_login`.
4. Populate the Secrets Manager entries out-of-band (never commit secrets in `.tfvars`).
5. Deploy the images built from `apps/api/Dockerfile`, `apps/web/Dockerfile`, and `apps/worker/Dockerfile` (see `compose.prod.yaml` for required env vars and healthchecks).
6. Scrape `/metrics` with `Authorization: Bearer <METRICS_TOKEN>` and alert on `inframesh_mail_queue_failed > 0`, `inframesh_cloud_sync_failed > 0`, and elevated `inframesh_http_errors_5xx_total`.
