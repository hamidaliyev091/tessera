$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repoRoot '.env'
$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"

$gateKey = 'tessera-local-dev'
if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
        if ($line -match '^\s*DEMO_GATE_KEY\s*=\s*(.*)$') {
            $gateKey = $Matches[1].Trim().Trim('"').Trim("'")
        }
    }
}

$hasEntry = $false
if (Test-Path -LiteralPath $hostsPath) {
    $matches = Select-String -LiteralPath $hostsPath -Pattern '^\s*127\.0\.0\.1\s+.*\btessera\.local\b' -Quiet
    if ($matches) {
        $hasEntry = $true
    }
}

if (-not $hasEntry) {
    Write-Host "Hosts entry for 'tessera.local' not found in $hostsPath." -ForegroundColor Yellow
    Write-Host "Add the following line in an elevated (Administrator) PowerShell session:" -ForegroundColor Yellow
    Write-Host '  Add-Content -Path "$env:SystemRoot\System32\drivers\etc\hosts" -Value "`r`n127.0.0.1 tessera.local"' -ForegroundColor Cyan
} else {
    Write-Host "Found hosts entry for tessera.local in $hostsPath." -ForegroundColor Green
}

Push-Location $repoRoot
try {
    docker compose -f docker-compose.yml -f docker-compose.offline.yml up -d
    if ($LASTEXITCODE -ne 0) {
        throw "Offline Docker Compose startup failed with exit code $LASTEXITCODE"
    }
    Write-Host "Offline stack started. Unlock demo at: https://tessera.local/gate-unlock?key=$gateKey" -ForegroundColor Green
}
finally {
    Pop-Location
}
