# Run after interactive AWS CLI sign-in. Never persist operator credentials in Docker.
param(
    [Parameter(Mandatory)][string]$Profile,
    [Parameter(Mandatory)][ValidatePattern('^\d{12}$')][string]$Account,
    [Parameter(Mandatory)][guid]$Connection
)
$ErrorActionPreference = 'Stop'
$region = 'ap-south-1'
$worker = "arn:aws:iam::${Account}:role/InfraMeshMumbaiPilotWorker"
$reader = "arn:aws:iam::${Account}:role/InfraMeshMumbaiPilotReadOnly"
$identity = aws sts get-caller-identity --profile $Profile --region $region --output json | ConvertFrom-Json
if ($LASTEXITCODE -or $identity.Account -ne $Account) { throw 'Wrong AWS session' }
$check = "SELECT count(*) FROM cloud_connections WHERE id='$Connection' AND role_arn='$reader' AND NOT mock AND regions=ARRAY['ap-south-1']::text[] AND NOT EXISTS (SELECT FROM cloud_connections WHERE NOT mock AND authorized_at IS NOT NULL AND id<>'$Connection')"
$found = docker exec inframesh-postgres psql -U inframesh -d inframesh -Atc $check
if ($LASTEXITCODE -or $found -ne '1') { throw 'Unexpected account, region or other authorized connections' }
$session = aws sts assume-role --profile $Profile --region $region --role-arn $worker --role-session-name InfraMeshLocal --duration-seconds 3600 --output json | ConvertFrom-Json
if ($LASTEXITCODE -or !$session.Credentials.SessionToken) { throw 'Worker role unavailable' }
$folder = Join-Path $HOME '.inframesh-mumbai-worker'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
icacls $folder /inheritance:r /grant:r "*${me}:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE) { throw 'Could not restrict credential directory' }
$c = $session.Credentials
$credentials = @"
[inframesh-worker]
aws_access_key_id=$($c.AccessKeyId)
aws_secret_access_key=$($c.SecretAccessKey)
aws_session_token=$($c.SessionToken)
"@
Set-Content -LiteralPath (Join-Path $folder 'credentials') -Value $credentials -Encoding ascii
Set-Content -LiteralPath (Join-Path $folder 'config') -Value "[profile inframesh-worker]`nregion=$region" -Encoding ascii
$env:INFRAMESH_AWS_PILOT_DIR = $folder
$env:ALLOW_LIVE_CLOUDS = 'true'
$env:AWS_REGION = $region
foreach ($name in 'ALLOW_NATIVE_RECOVERY','ALLOW_NATIVE_SERVICES','ALLOW_PROVIDER_STACKS','ALLOW_SERVICE_OPERATIONS','ALLOW_LIVE_WRITES') {
    Set-Item "Env:$name" 'false'
}
docker compose -f compose.yaml -f compose.api.yaml -f compose.aws-pilot.yaml up -d --no-deps --force-recreate --build api aws-worker
if ($LASTEXITCODE) { throw 'Pilot startup failed' }
Write-Output "Worker session expires $($c.Expiration). Renew before the next sync."

