param(
  [Parameter(Position = 0)]
  [string]$Action = "",
  [Parameter(Position = 1)]
  [string]$Target = ""
)

$ErrorActionPreference = "Continue"

$OrderedKeys = @("01", "02", "03", "04", "05", "06", "07", "08", "09")
$PatchMap = @{
  "01" = "01-auth-rate-limiting.patch"
  "02" = "02-parameterized-sql.patch"
  "03" = "03-output-encoding-csp-cookies.patch"
  "04" = "04-invoice-ownership.patch"
  "05" = "05-outbound-url-validation.patch"
  "06" = "06-strict-jwt-rbac.patch"
  "07" = "07-path-containment.patch"
  "08" = "08-dto-field-allowlist.patch"
  "09" = "09-atomic-checkout.patch"
}

function Show-Usage {
  Write-Host "Usage:"
  Write-Host "  .\scripts\patch.ps1 apply <01..09|all>"
  Write-Host "  .\scripts\patch.ps1 revert <01..09|all>"
  Write-Host "  .\scripts\patch.ps1 status"
}

function Get-TargetKeys {
  param(
    [string]$Arg,
    [bool]$Descending
  )
  if ($Arg -eq "all") {
    if ($Descending) {
      return @("09", "08", "07", "06", "05", "04", "03", "02", "01")
    }
    return $OrderedKeys
  }
  if ($PatchMap.ContainsKey($Arg)) {
    return @($Arg)
  }
  return $null
}

function Get-PatchState {
  param([string]$PatchPath)
  if (-not (Test-Path -LiteralPath $PatchPath)) {
    return "MISSING"
  }
  $null = & git apply --reverse --check $PatchPath 2>$null
  if ($LASTEXITCODE -eq 0) {
    return "APPLIED"
  }
  $null = & git apply --check $PatchPath 2>$null
  if ($LASTEXITCODE -eq 0) {
    return "BASELINE"
  }
  return "CONFLICT"
}

function Test-PatchTouchesCaddy {
  param(
    [string]$Key,
    [string]$PatchPath
  )
  if ($Key -eq "01" -or $Key -eq "03") {
    return $true
  }
  if (Test-Path -LiteralPath $PatchPath) {
    $match = Select-String -Path $PatchPath -Pattern "docker/caddy/Caddyfile" -SimpleMatch -Quiet
    if ($match) {
      return $true
    }
  }
  return $false
}

function Invoke-CaddyReloadIfRunning {
  $caddyId = & docker compose ps -q caddy 2>$null
  if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace(($caddyId | Out-String))) {
    Write-Host "[CADDY] Reloading Caddyfile in running caddy container..."
    & docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "[CADDY] Caddy reload exited with code $LASTEXITCODE"
    } else {
      Write-Host "[CADDY] Reload complete."
    }
  } else {
    Write-Host "[CADDY] Container not running; skipping live Caddy reload."
  }
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

try {
  switch ($Action.ToLowerInvariant()) {
    "status" {
      foreach ($key in $OrderedKeys) {
        $fileName = $PatchMap[$key]
        $patchPath = Join-Path $RepoRoot ("patches\" + $fileName)
        $state = Get-PatchState -PatchPath $patchPath
        Write-Host ("{0}  {1,-8}  {2}" -f $key, $state, $fileName)
      }
      exit 0
    }
    "apply" {
      $keys = Get-TargetKeys -Arg $Target -Descending $false
      if ($null -eq $keys) {
        Show-Usage
        exit 1
      }
      $caddyTouched = $false
      foreach ($key in $keys) {
        $fileName = $PatchMap[$key]
        $patchPath = Join-Path $RepoRoot ("patches\" + $fileName)
        if (-not (Test-Path -LiteralPath $patchPath)) {
          Write-Host "[ERROR] Missing patch file: patches\$fileName"
          exit 1
        }
        $null = & git apply --reverse --check $patchPath 2>$null
        if ($LASTEXITCODE -eq 0) {
          Write-Host "[SKIP] $key ($fileName) already applied"
          continue
        }
        & git apply --whitespace=nowarn $patchPath
        if ($LASTEXITCODE -ne 0) {
          Write-Host "[ERROR] Failed to apply $key ($fileName)"
          exit 1
        }
        Write-Host "[APPLIED] $key ($fileName)"
        if (Test-PatchTouchesCaddy -Key $key -PatchPath $patchPath) {
          $caddyTouched = $true
        }
      }
      if ($caddyTouched) {
        Invoke-CaddyReloadIfRunning
      }
      exit 0
    }
    "revert" {
      $keys = Get-TargetKeys -Arg $Target -Descending $true
      if ($null -eq $keys) {
        Show-Usage
        exit 1
      }
      $caddyTouched = $false
      foreach ($key in $keys) {
        $fileName = $PatchMap[$key]
        $patchPath = Join-Path $RepoRoot ("patches\" + $fileName)
        if (-not (Test-Path -LiteralPath $patchPath)) {
          Write-Host "[ERROR] Missing patch file: patches\$fileName"
          exit 1
        }
        $null = & git apply --check $patchPath 2>$null
        if ($LASTEXITCODE -eq 0) {
          Write-Host "[SKIP] $key ($fileName) already reverted"
          continue
        }
        & git apply -R --whitespace=nowarn $patchPath
        if ($LASTEXITCODE -ne 0) {
          Write-Host "[ERROR] Failed to revert $key ($fileName)"
          exit 1
        }
        Write-Host "[REVERTED] $key ($fileName)"
        if (Test-PatchTouchesCaddy -Key $key -PatchPath $patchPath) {
          $caddyTouched = $true
        }
      }
      if ($caddyTouched) {
        Invoke-CaddyReloadIfRunning
      }
      exit 0
    }
    default {
      Show-Usage
      exit 1
    }
  }
} finally {
  Pop-Location
}
