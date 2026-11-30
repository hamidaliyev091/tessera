$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot

function Get-DotEnvValue {
    param([string]$Name, [string]$Default)
    $envFile = Join-Path $repoRoot '.env'
    if (Test-Path -LiteralPath $envFile) {
        foreach ($line in Get-Content -LiteralPath $envFile) {
            if ($line -match "^\s*$([regex]::Escape($Name))\s*=\s*(.*)$") {
                return $Matches[1].Trim().Trim('"').Trim("'")
            }
        }
    }
    return $Default
}

try {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()

    $pgUser = Get-DotEnvValue 'POSTGRES_USER' 'tessera'
    $pgDb = Get-DotEnvValue 'POSTGRES_DB' 'tessera_lab'
    $redisPassword = Get-DotEnvValue 'REDIS_PASSWORD' ''

    docker compose exec -T postgres psql -U $pgUser -d $pgDb -v ON_ERROR_STOP=1 -f /sql/schema.sql -f /sql/seed.sql
    if ($LASTEXITCODE -ne 0) {
        throw "PostgreSQL reset failed with exit code $LASTEXITCODE"
    }

    $redisArgs = @('compose', 'exec', '-T', 'redis', 'redis-cli')
    if (-not [string]::IsNullOrWhiteSpace($redisPassword)) {
        $redisArgs += @('--no-auth-warning', '-a', $redisPassword)
    }
    $redisArgs += 'FLUSHALL'
    & docker @redisArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Redis FLUSHALL failed with exit code $LASTEXITCODE"
    }

    # Restart Caddy so in-process edge rate-limit zones (login_edge) start clean
    # too. A config reload preserves those counters; a restart clears them. This
    # keeps reset-demo deterministic between rehearsal runs (~1-2s extra).
    $caddyId = & docker compose ps -q caddy 2>$null
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace(($caddyId | Out-String))) {
        $previousPreference = $ErrorActionPreference
        $ErrorActionPreference = 'SilentlyContinue'
        try {
            & docker compose restart caddy 2>&1 | Out-Null
            Start-Sleep -Milliseconds 1500
        } catch {
            # Caddy may not be healthy yet; Redis/DB reset is still authoritative.
        } finally {
            $ErrorActionPreference = $previousPreference
        }
    }

    $receiptsDir = Join-Path $repoRoot 'packages\backend\receipts'
    if (Test-Path -LiteralPath $receiptsDir) {
        Get-ChildItem -LiteralPath $receiptsDir -Filter 'receipt-*.txt' -File |
            Where-Object { $_.Name -notin @('receipt-1001.txt', 'receipt-1002.txt') } |
            Remove-Item -Force
    }

    $sw.Stop()
    Write-Output "Demo reset complete in $($sw.ElapsedMilliseconds) ms"
}
finally {
    Pop-Location
}
