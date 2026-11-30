# Live Demo-Domain Verification Helper
#
# Run this against the *self-owned* classroom deployment domain after a VPS /
# Cloudflare Tunnel deploy. It verifies that the Demo Gate, TLS, stage panels
# and API are reachable exactly as expected. It does not run any offensive test.
#
# Usage (PowerShell 5.1):
#   & .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu
#   & .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu -GateKey "<key>"
#   & .\scripts\deploy-verify.ps1 -BaseUrl https://localhost -SkipCertificateCheck
#
# -Domain is accepted as a backwards-compatible alias for -BaseUrl.
# The gate key is read from .env (DEMO_GATE_KEY) when -GateKey is omitted.
# Never paste the key into chat or commit .env.

param(
    [Parameter(Mandatory = $true)]
    [Alias('Domain')]
    [string]$BaseUrl,
    [string]$GateKey = "",
    [switch]$SkipCertificateCheck
)

$ErrorActionPreference = "Continue"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repoRoot ".env"

function Get-DotEnvValue {
    param([string]$Name)
    if (-not (Test-Path -LiteralPath $envFile)) {
        return ""
    }
    foreach ($line in Get-Content -LiteralPath $envFile) {
        if ($line -match "^\s*$([regex]::Escape($Name))\s*=\s*(.*)$") {
            return $Matches[1].Trim().Trim('"').Trim("'")
        }
    }
    return ""
}

if ([string]::IsNullOrWhiteSpace($GateKey)) {
    $GateKey = Get-DotEnvValue "DEMO_GATE_KEY"
}
if ([string]::IsNullOrWhiteSpace($GateKey)) {
    Write-Error "DEMO_GATE_KEY not found in .env and -GateKey was not supplied."
    exit 1
}

$base = $BaseUrl.TrimEnd('/')
if ($base -notmatch '^https?://') {
    $base = "https://$base"
}

if (-not $SkipCertificateCheck) {
    $hostName = ""
    try {
        $hostName = ([System.Uri]$base).Host
    } catch {
        $hostName = ""
    }
    if (@('localhost', '127.0.0.1', '::1', 'tessera.local') -contains $hostName) {
        $SkipCertificateCheck = $true
        Write-Host "[INFO] Local/offline host detected; accepting the local Caddy self-signed CA (-k)."
    }
}

$script:failures = New-Object System.Collections.Generic.List[string]
$script:passes = 0

function Invoke-CurlStatus {
    param([string]$Url, [string[]]$Headers = @())
    $arguments = @('-s', '-o', 'NUL', '-w', '%{http_code}', '--max-time', '20')
    if ($SkipCertificateCheck) {
        $arguments += '-k'
    }
    foreach ($header in $Headers) {
        $arguments += @('-H', $header)
    }
    $arguments += $Url
    $status = & curl.exe @arguments 2>$null
    if ($null -eq $status) {
        return "000"
    }
    return ($status | Out-String).Trim()
}

function Invoke-CurlBody {
    param([string]$Url, [string[]]$Headers = @())
    $arguments = @('-s', '--max-time', '20')
    if ($SkipCertificateCheck) {
        $arguments += '-k'
    }
    foreach ($header in $Headers) {
        $arguments += @('-H', $header)
    }
    $arguments += $Url
    return (& curl.exe @arguments 2>$null | Out-String)
}

function Assert-Status {
    param([string]$Name, [string]$Expected, [string]$Url, [string[]]$Headers = @())
    $actual = Invoke-CurlStatus -Url $Url -Headers $Headers
    if ($actual -eq $Expected) {
        $script:passes++
        Write-Host ("[PASS] {0,-42} expected {1}, got {2}" -f $Name, $Expected, $actual)
    } else {
        $script:failures.Add("$Name (expected $Expected, got $actual)")
        Write-Host ("[FAIL] {0,-42} expected {1}, got {2}" -f $Name, $Expected, $actual)
    }
}

Write-Host "Demo-domain verification for $base"
Write-Host ("Certificate check: {0}" -f $(if ($SkipCertificateCheck) { 'SKIPPED (-k)' } else { 'ENABLED (real TLS)' }))
Write-Host ""

# 1. Demo Gate: unauthenticated scanner traffic must look like a plain 404.
Assert-Status "Gate blocks unauthenticated /" "404" "$base/"
Assert-Status "Gate blocks unauthenticated /api/health" "404" "$base/api/health"
Assert-Status "Gate blocks unauthenticated /capture/" "404" "$base/capture/"

# 2. Gate unlock + header passthrough for the classroom session.
Assert-Status "Gate unlock accepts valid key" "302" "$base/gate-unlock?key=$GateKey"
$gateHeaders = @("X-Demo-Gate: $GateKey")
Assert-Status "Storefront with gate header" "200" "$base/" $gateHeaders
Assert-Status "Health API with gate header" "200" "$base/api/health" $gateHeaders
Assert-Status "Telemetry panel with gate header" "200" "$base/telemetry/" $gateHeaders
Assert-Status "Capture panel with gate header" "200" "$base/capture/" $gateHeaders

# 3. Stage-panel content + security headers.
$captureBody = Invoke-CurlBody -Url "$base/capture/" -Headers $gateHeaders
if ($captureBody -match 'Attacker Capture Panel') {
    $script:passes++
    Write-Host "[PASS] Capture panel serves the expected projector page"
} else {
    $script:failures.Add("Capture panel content missing")
    Write-Host "[FAIL] Capture panel content missing"
}

$headersDump = & curl.exe -s -D - -o NUL --max-time 20 @(if ($SkipCertificateCheck) { '-k' }) -H "X-Demo-Gate: $GateKey" "$base/" 2>$null | Out-String
if ($headersDump -match 'Content-Security-Policy') {
    Write-Host "[INFO] Content-Security-Policy header present (hardened Module 03 state)."
} else {
    Write-Host "[INFO] No Content-Security-Policy header (expected in baseline teaching state)."
}
if ($headersDump -match 'Strict-Transport-Security') {
    Write-Host "[INFO] HSTS header present."
}

Write-Host ""
Write-Host ("RESULT: {0} passed, {1} failed" -f $script:passes, $script:failures.Count)
if ($script:failures.Count -gt 0) {
    Write-Host ""
    Write-Host "Failures:"
    foreach ($failure in $script:failures) {
        Write-Host "  - $failure"
    }
    Write-Host ""
    Write-Host "Checklist: is the stack running, is APP_DOMAIN/CADDY_TLS_DIRECTIVE correct,"
    Write-Host "is DEMO_GATE_KEY the same value in .env and in your browser/Burp rule?"
    exit 1
}

Write-Host ""
Write-Host "Deployment verification passed. Remaining manual checks:"
Write-Host "  1. Unlock in a real browser and confirm HTTPS shows a valid certificate."
Write-Host "  2. Burp Repeater request with X-Demo-Gate header passes the gate."
Write-Host "  3. Open /telemetry/ and /capture/ on the projector and resize for the back row."
exit 0
