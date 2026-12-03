[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+$')][string]$Alias,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+\.yaml$')][string]$Flow
)

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Stateful Maestro flows require the dedicated disposable source root.'
}
$null = & (Join-Path $PSScriptRoot 'verify-stateful-environment.ps1')
if ($LASTEXITCODE -ne 0) { throw 'Disposable environment verification failed.' }

$credentialPath = Join-Path $env:USERPROFILE '.codex\private\matchhai-stateful-e2e\credentials.json'
$credentials = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
$account = $credentials | Where-Object { $_.alias -ceq $Alias } | Select-Object -First 1
if (-not $account -or -not $account.email -or -not $account.password) { throw 'Requested private synthetic account was not found.' }
$flowPath = Join-Path $PSScriptRoot "stateful-flows\$Flow"
if (-not (Test-Path -LiteralPath $flowPath)) { throw 'Requested local QA flow is missing.' }

$adb = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\scrcpy\scrcpy-win64-v5.0.1\adb.exe'
$deviceRows = @(& $adb devices -l | Where-Object { $_ -match '^\S+\s+device\s+.*model:SM_A325F\b' })
if ($deviceRows.Count -ne 1) { throw 'Expected exactly one authorized Galaxy A32 in adb devices -l.' }
$serial = [regex]::Match($deviceRows[0], '^(\S+)').Groups[1].Value
if ($serial -notmatch '^\d{1,3}(?:\.\d{1,3}){3}:\d+$') {
    throw 'Stateful phone flows require the paired local Wireless ADB endpoint.'
}
$deviceState = (& $adb -s $serial get-state 2>$null | Out-String).Trim()
$bootState = (& $adb -s $serial shell getprop sys.boot_completed 2>$null | Out-String).Trim()
if ($deviceState -ne 'device' -or $bootState -ne '1') { throw 'Authorized QA phone is not ready.' }
foreach ($port in @(3220, 3221, 8082)) {
    $null = & $adb -s $serial reverse "tcp:$port" "tcp:$port"
    if ($LASTEXITCODE -ne 0) { throw 'Local-only ADB reverse setup failed.' }
}

$savedEnvironment = @{
    MAESTRO_EMAIL = $env:MAESTRO_EMAIL
    MAESTRO_PASSWORD = $env:MAESTRO_PASSWORD
    MAESTRO_ALIAS = $env:MAESTRO_ALIAS
    JAVA_HOME = $env:JAVA_HOME
    PATH = $env:PATH
}
$maestro = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\maestro\maestro\bin\maestro.bat'
$privateOutput = Join-Path $env:USERPROFILE '.codex\private\matchhai-stateful-e2e\maestro-debug'
New-Item -ItemType Directory -Force -Path $privateOutput | Out-Null
$debugDir = Join-Path $privateOutput ([DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
try {
    $env:MAESTRO_EMAIL = [string]$account.email
    $env:MAESTRO_PASSWORD = [string]$account.password
    $env:MAESTRO_ALIAS = [string]$account.alias
    $env:JAVA_HOME = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\jdk-17\jdk-17.0.21.1+2'
    $env:PATH = "$env:JAVA_HOME\bin;$($savedEnvironment.PATH)"
    $captured = & $maestro --udid $serial test --debug-output $debugDir $flowPath 2>&1 | Out-String
    $exitCode = $LASTEXITCODE
}
finally {
    foreach ($name in @('MAESTRO_EMAIL', 'MAESTRO_PASSWORD', 'MAESTRO_ALIAS', 'JAVA_HOME', 'PATH')) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process')
    }
}
$sanitized = $captured.Replace([string]$account.password, '[redacted]').Replace([string]$account.email, '[synthetic-account]')
if ($exitCode -ne 0) {
    $summary = ($sanitized -split "`r?`n" | Where-Object { $_ -match 'FAILED|COMPLETED|Assertion|failed|error|Check the UI hierarchy' } | Select-Object -Last 8) -join ' '
    throw "Maestro flow failed (exit $exitCode). Sanitized summary: $summary. Debug artifacts remain in the protected private QA directory."
}
Write-Output (ConvertTo-Json -Compress ([pscustomobject]@{ alias = $Alias; flow = $Flow; result = 'passed'; deploymentId = 'matchhai-stateful-e2e-2026-12-02' }))
