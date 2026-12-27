# Local AWS pilot

Start in an isolated AWS account with temporary credentials for a non-root operator. Keep the local API and worker on localhost. A personal AWS console login alone cannot authenticate Docker.

1. In AWS CloudFormation create a standard stack by uploading [inframesh-worker.yaml](../infra/aws/inframesh-worker.yaml). Use your exact IAM operator ARN (the underlying IAM role ARN for a federated session) and the target 12-digit account ID. Review trust and permissions before creating the stack. The operator needs permission to assume the worker role. Save the WorkerArn output.
2. Create a dedicated directory outside the repository accessible only to your OS account and Docker. Set INFRAMESH_AWS_PILOT_DIR to its absolute path. In that directory create a file named config with these entries, replacing the ARN.

```ini
[profile inframesh-worker]
role_arn = <WorkerArn>
source_profile = pilot-source
role_session_name = InfraMeshLocal
duration_seconds = 3600
region = us-east-1
```

3. In the same directory, create credentials. Copy the temporary AWS shared credentials block for the trusted operator from your AWS access portal. Rename the section to [pilot-source]. It must contain aws_access_key_id, aws_secret_access_key and aws_session_token. Never paste those values into chat. Replace them when the session expires and restart the worker.
4. Follow [AWS browser setup](cloud-browser-onboarding.md) to publish the discovery template and configure AWS_ONBOARDING_TEMPLATE_URL and AWS_ONBOARDING_PRINCIPAL. Use the WorkerArn output as the principal. Keep ALLOW_LIVE_CLOUDS=false until you have reviewed all previously authorized connections. Set all write flags to false.
5. Use this Compose file order for the pilot. After approval, enable ALLOW_LIVE_CLOUDS on the isolated deployment and recreate the services using the same command.

```powershell
docker compose -f compose.yaml -f compose.api.yaml -f compose.aws-pilot.yaml up -d --build api aws-worker
```

6. In Cloud accounts choose Connect with AWS and review the discovery stack. Verify the account, worker principal and requested permissions before creating it. Open the ReturnToInfraMesh output and choose the regions to inventory. Approve sync only after review. The worker can assume discovery roles matching the generated InfraMesh UUID naming pattern in the specified account. Tighten its policy to the exact discovery role ARN after setup.
7. When finished, disable live sync and recreate the services, remove the connection, delete both pilot stacks and remove the temporary credential files.
