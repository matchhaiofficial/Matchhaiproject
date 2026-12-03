[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+$')][string]$Alias,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+\.yaml$')][string]$Flow,
    [switch]$PreserveCurrentAppState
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
$credentialDocument = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
if ($credentialDocument -is [System.Array]) {
    $credentials = @($credentialDocument)
} elseif ($credentialDocument.value -is [System.Array]) {
    # PowerShell may serialize an array passed positionally as { value, Count }.
    $credentials = @($credentialDocument.value)
} else {
    throw 'The protected synthetic credential handover has an unsupported structure.'
}
$account = $credentials | Where-Object { $_.alias -ceq $Alias } | Select-Object -First 1
if (-not $account) { throw 'Requested private synthetic account was not found.' }
$flowPath = Join-Path $PSScriptRoot "stateful-flows\$Flow"
if (-not (Test-Path -LiteralPath $flowPath)) { throw 'Requested local QA flow is missing.' }
$flowContent = Get-Content -LiteralPath $flowPath -Raw
$needsEmail = $flowContent.Contains('${MAESTRO_EMAIL}')
$needsCurrentPassword = $flowContent.Contains('${MAESTRO_PASSWORD}')
$needsNewPassword = $flowContent.Contains('${MAESTRO_NEW_PASSWORD}')
$needsExpectedName = $flowContent.Contains('${MAESTRO_EXPECTED_NAME}')
if (($needsEmail -or $needsCurrentPassword) -and (-not $account.email -or -not $account.password)) {
    throw 'Requested private synthetic account is missing required login credentials.'
}
if ($needsNewPassword -and -not $env:MAESTRO_NEW_PASSWORD) {
    throw 'The requested password-change flow needs a process-injected new password.'
}
if ($needsExpectedName -and -not $account.fullName) {
    throw 'The requested role-verification flow needs the synthetic account display name.'
}
$identityFlowPath = Join-Path $PSScriptRoot 'stateful-flows\verify-disposable-environment.yaml'
if (-not (Test-Path -LiteralPath $identityFlowPath)) { throw 'The disposable app identity preflight flow is missing.' }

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
if (-not $PreserveCurrentAppState) {
    $null = & $adb -s $serial shell am start -a android.intent.action.VIEW -d 'exp://127.0.0.1:8082' 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Could not open the disposable Expo Go project through its loopback ADB route.' }
    Start-Sleep -Seconds 3
}

$savedEnvironment = @{
    MAESTRO_EMAIL = $env:MAESTRO_EMAIL
    MAESTRO_PASSWORD = $env:MAESTRO_PASSWORD
    MAESTRO_ALIAS = $env:MAESTRO_ALIAS
    MAESTRO_NEW_PASSWORD = $env:MAESTRO_NEW_PASSWORD
    MAESTRO_EXPECTED_NAME = $env:MAESTRO_EXPECTED_NAME
    JAVA_HOME = $env:JAVA_HOME
    PATH = $env:PATH
    DEBUG = $env:DEBUG
}
$providedNewPassword = [string]$env:MAESTRO_NEW_PASSWORD
$providedExpectedName = [string]$account.fullName
$maestro = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\maestro\maestro\bin\maestro.bat'
$privateOutput = Join-Path $env:USERPROFILE '.codex\private\matchhai-stateful-e2e\maestro-debug'
New-Item -ItemType Directory -Force -Path $privateOutput | Out-Null
$debugDir = Join-Path $privateOutput ([DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Force -Path $debugDir | Out-Null

function Redact-PrivateArtifacts([string]$Root, [string[]]$Secrets, [bool]$RemoveScreenshots) {
    $textExtensions = @('.log', '.txt', '.json', '.yaml', '.yml', '.xml', '.csv', '.html')
    foreach ($file in Get-ChildItem -LiteralPath $Root -Recurse -File -ErrorAction SilentlyContinue) {
        if ($file.Extension.ToLowerInvariant() -notin $textExtensions) { continue }
        try {
            $contents = [IO.File]::ReadAllText($file.FullName)
            $original = $contents
            foreach ($secret in $Secrets) {
                if ($secret.Length -ge 4) { $contents = $contents.Replace($secret, '[redacted]') }
            }
            if ($contents -cne $original) {
                [IO.File]::WriteAllText($file.FullName, $contents, (New-Object System.Text.UTF8Encoding($false)))
            }
        } catch {
            throw "Could not sanitize private Maestro text artifact $($file.Name)."
        }
    }
    if ($RemoveScreenshots) {
        Get-ChildItem -LiteralPath $Root -Recurse -File -Include '*.png', '*.jpg', '*.jpeg' -ErrorAction SilentlyContinue |
            Remove-Item -Force -ErrorAction SilentlyContinue
    }
}

function Redact-Text([string]$Text, [string[]]$Secrets) {
    foreach ($secret in $Secrets) {
        if ($secret.Length -ge 4) { $Text = $Text.Replace($secret, '[redacted]') }
    }
    return $Text
}

function Invoke-BoundedMaestro([string]$Path, [string]$OutputDirectory, [string]$Name) {
    New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
    $stdoutPath = Join-Path $OutputDirectory "$Name.stdout.txt"
    $stderrPath = Join-Path $OutputDirectory "$Name.stderr.txt"
    $arguments = @('/d', '/c', 'call', $maestro, '--udid', $serial, 'test', '--debug-output', $OutputDirectory, $Path)
    $process = Start-Process -FilePath $env:ComSpec -ArgumentList $arguments -WorkingDirectory $repoRoot -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    if (-not $process.WaitForExit(180000)) {
        try { & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID $process.Id /T /F 2>$null | Out-Null } catch { }
        $null = $process.WaitForExit(5000)
        return [pscustomobject]@{ exitCode = 124; output = "Maestro $Name timed out after 180 seconds." }
    }
    $process.Refresh()
    $output = (Get-Content -LiteralPath $stdoutPath -Raw -ErrorAction SilentlyContinue) + "`n" +
        (Get-Content -LiteralPath $stderrPath -Raw -ErrorAction SilentlyContinue)
    return [pscustomobject]@{ exitCode = [int]$process.ExitCode; output = $output }
}

function Test-MaestroFlowSummary([string]$Output, [string]$ExpectedFlow) {
    $flowName = [IO.Path]::GetFileNameWithoutExtension($ExpectedFlow)
    $flowStarted = $Output -match ('(?m)^\s*> Flow ' + [regex]::Escape($flowName) + '\s*$')
    $nonEmptyLines = @($Output -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $lastLine = if ($nonEmptyLines.Count) { $nonEmptyLines[-1].Trim() } else { '' }
    # Maestro streams one status per action. A prior COMPLETED line is not a
    # flow result: the process can time out or be interrupted on a later step.
    $flowCompleted = $lastLine -match '\bCOMPLETED$'
    $flowFailed = $Output -match '(?m)\bFAILED\s*$'
    $timedOut = $Output -match '(?i)timed out|timeout|interrupted'
    return $flowStarted -and $flowCompleted -and -not $flowFailed -and -not $timedOut
}

$captured = ''
$exitCode = 1
try {
    foreach ($name in @('MAESTRO_EMAIL', 'MAESTRO_PASSWORD', 'MAESTRO_ALIAS', 'MAESTRO_NEW_PASSWORD', 'MAESTRO_EXPECTED_NAME')) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    [Environment]::SetEnvironmentVariable('DEBUG', $null, 'Process')
    $env:JAVA_HOME = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\jdk-17\jdk-17.0.21.1+2'
    $env:PATH = "$env:JAVA_HOME\bin;$($savedEnvironment.PATH)"
    if ($Flow -ne 'verify-disposable-environment.yaml') {
        $preflightDir = Join-Path $debugDir 'preflight'
        $preflight = Invoke-BoundedMaestro $identityFlowPath $preflightDir 'identity-preflight'
        $captured += $preflight.output
        if ($preflight.exitCode -ne 0 -or -not (Test-MaestroFlowSummary $preflight.output 'verify-disposable-environment.yaml')) {
            Redact-PrivateArtifacts $debugDir @([string]$account.password, [string]$account.email, $providedNewPassword) $true
            $preflightSummary = Redact-Text $preflight.output @([string]$account.password, [string]$account.email, $providedNewPassword)
            $summary = ($preflightSummary -split "`r?`n" | Where-Object { $_ -match 'FAILED|COMPLETED|Assertion|failed|error|Check the UI hierarchy|timed out' } | Select-Object -Last 8) -join ' '
            throw "Disposable app identity preflight failed (exit $($preflight.exitCode)); target flow was not started. Sanitized summary: $summary."
        }
    }
    if ($needsEmail) { $env:MAESTRO_EMAIL = [string]$account.email }
    if ($needsCurrentPassword) { $env:MAESTRO_PASSWORD = [string]$account.password }
    if ($needsNewPassword) { $env:MAESTRO_NEW_PASSWORD = $providedNewPassword }
    if ($needsExpectedName) { $env:MAESTRO_EXPECTED_NAME = $providedExpectedName }
    $targetDir = Join-Path $debugDir 'target'
    $target = Invoke-BoundedMaestro $flowPath $targetDir 'target-flow'
    $captured += $target.output
    $exitCode = $target.exitCode
    if (-not (Test-MaestroFlowSummary $target.output $Flow)) { $exitCode = 1 }
}
finally {
    foreach ($name in @('MAESTRO_EMAIL', 'MAESTRO_PASSWORD', 'MAESTRO_ALIAS', 'MAESTRO_NEW_PASSWORD', 'MAESTRO_EXPECTED_NAME', 'JAVA_HOME', 'PATH', 'DEBUG')) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process')
    }
    $authFlow = $needsEmail -or $needsCurrentPassword -or $needsNewPassword
    Redact-PrivateArtifacts $debugDir @([string]$account.password, [string]$account.email, $providedNewPassword, $providedExpectedName) $authFlow
}
$sanitized = Redact-Text $captured @([string]$account.password, [string]$account.email, $providedNewPassword, $providedExpectedName)
if ($exitCode -ne 0) {
    $summary = ($sanitized -split "`r?`n" | Where-Object { $_ -match 'FAILED|COMPLETED|Assertion|failed|error|Check the UI hierarchy|timed out' } | Select-Object -Last 8) -join ' '
    throw "Maestro flow failed (exit $exitCode). Sanitized summary: $summary. Debug artifacts remain in the protected private QA directory."
}
Write-Output (ConvertTo-Json -Compress ([pscustomobject]@{ alias = $Alias; flow = $Flow; result = 'passed'; deploymentId = 'matchhai-stateful-e2e-2026-12-02' }))
