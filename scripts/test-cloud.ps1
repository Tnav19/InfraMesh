# Requires the development Compose build and the Next.js dev server.
$ErrorActionPreference = "Stop"
$env:TEST_SIGNING_KEY = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:TEST_IDP_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
function Invoke-CloudTest {
    param([scriptblock] $Command)
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Test command failed with code $LASTEXITCODE" }
}
try {
    Invoke-CloudTest { docker compose -f compose.test.yaml up -d --build }
    $ready = $false
    foreach ($attempt in 1..45) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:58081/health' -TimeoutSec 2
            if ($health.status -eq "healthy") { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (!$ready) { throw "Testing API did not start" }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_providers.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_operations.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_imports.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_releases.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_native.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_blueprints.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_recovery.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_services.py }
    Invoke-CloudTest { docker compose -f compose.test.yaml exec -T worker python test_sync.py }
    Invoke-CloudTest { Get-Content -Raw tests/finops.sql | docker compose -f compose.test.yaml exec -T db psql -U postgres -v ON_ERROR_STOP=1 }
    Invoke-CloudTest { Get-Content -Raw tests/agents.sql | docker compose -f compose.test.yaml exec -T db psql -U postgres -v ON_ERROR_STOP=1 }
    Invoke-CloudTest { Get-Content -Raw tests/tenancy.sql | docker compose -f compose.test.yaml exec -T db psql -U postgres -v ON_ERROR_STOP=1 }
    Invoke-CloudTest { bun tests/phase1.mjs }
    Invoke-CloudTest { bun tests/security.mjs }
    Invoke-CloudTest { bun tests/load.mjs }
    Push-Location apps/web
    try {
        $env:TEST_AWS = "1"
        Invoke-CloudTest { node tests/workspace.mjs }
        Invoke-CloudTest { node tests/demo.mjs }
        Invoke-CloudTest { node tests/catalog.mjs }
        Invoke-CloudTest { bun test tests/lifecycle.test.mjs }
        Invoke-CloudTest { node tests/workflows.mjs }
        Invoke-CloudTest { node tests/center.mjs }
        Invoke-CloudTest { node tests/labs.mjs }
        Invoke-CloudTest { node tests/accessibility.mjs }
    } finally { Pop-Location }
} catch {
    docker compose -f compose.test.yaml logs --tail 250 backend db worker 2>&1 |
        Select-String 'Database operation failed|ERROR:|Worker retry:|Monitoring retry|Operations retry' |
        Select-Object -Last 10 | ForEach-Object { Write-Warning $_.Line }
    throw
} finally {
    docker compose -f compose.test.yaml down
    Remove-Item Env:TEST_SIGNING_KEY,Env:TEST_IDP_SECRET,Env:TEST_AWS -ErrorAction SilentlyContinue
}
