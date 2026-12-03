[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$InformationPreference = 'Continue'
$stage = 'initialization'
function Set-VerificationStage([string]$Name) {
    $script:stage = $Name
    Write-Host "[stateful-env] $Name"
}

$expectedId = 'matchhai-stateful-e2e-2026-12-02'
$expectedDeployment = 'anonymous:anonymous-qa-stateful-disposable'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
Set-VerificationStage 'source-root'
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Stateful QA requires the dedicated disposable source root.'
}

$envFile = Join-Path $repoRoot '.env.local'
$envValues = @{}
Set-VerificationStage 'disposable-environment-config'
foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*([^#=\s]+)\s*=\s*(.*?)\s*$') {
        $key = $Matches[1]
        if ($envValues.ContainsKey($key)) { throw "Duplicate environment key in the disposable config: $key" }
        $envValues[$key] = $Matches[2]
    }
}
$expectedValues = @{
    CONVEX_DEPLOYMENT = $expectedDeployment
    EXPO_PUBLIC_ENV = 'local'
    EXPO_PUBLIC_CONVEX_DEPLOYMENT_CLASS = 'local'
    EXPO_PUBLIC_CONVEX_URL = 'http://127.0.0.1:3220'
    EXPO_PUBLIC_CONVEX_SITE_URL = 'http://127.0.0.1:3221'
    EXPO_PUBLIC_QA_DEPLOYMENT_ID = $expectedId
    EXPO_PUBLIC_SKIP_PHONE_OTP = '0'
    EXPO_PUBLIC_SKIP_KYC_VERIFICATION = '0'
}
foreach ($key in $expectedValues.Keys) {
    if ($envValues[$key] -cne $expectedValues[$key]) { throw "Disposable config mismatch for $key." }
}

$configPath = Join-Path $repoRoot '.convex\local\default\config.json'
$databasePath = Join-Path $repoRoot '.convex\local\default\convex_local_backend.sqlite3'
$storagePath = Join-Path $repoRoot '.convex\local\default\convex_local_storage'
foreach ($path in @($configPath, $databasePath, $storagePath)) {
    if (-not (Test-Path -LiteralPath $path)) { throw 'Disposable Convex state is incomplete.' }
}
$config = Get-Content -LiteralPath $configPath | ConvertFrom-Json
$validConfig = $config.deploymentName -eq 'anonymous-qa-stateful-disposable' -and $config.ports.cloud -eq 3220 -and $config.ports.site -eq 3221
if (-not $validConfig) {
    throw 'Convex local config does not match the disposable deployment identity.'
}
$resolvedDatabase = (Resolve-Path -LiteralPath $databasePath).Path
$persistentDatabase = [IO.Path]::GetFullPath('D:\matchhai_payfast\.convex\local\default\convex_local_backend.sqlite3')
if ($resolvedDatabase.Equals($persistentDatabase, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Persistent Convex database path selected; refusing stateful QA.'
}

Set-VerificationStage 'listener-ownership'
$listeners = @(Get-NetTCPConnection -State Listen -LocalPort 3220, 3221 -ErrorAction Stop)
if ($listeners.Count -lt 2 -or @($listeners.OwningProcess | Sort-Object -Unique).Count -ne 1) {
    throw 'Disposable Convex ports are not owned by one local backend process.'
}
$listenerPorts = @($listeners | Select-Object -ExpandProperty LocalPort | Sort-Object -Unique)
$expectedListenerPorts = @(3220, 3221)
if (@($expectedListenerPorts | Where-Object { $_ -notin $listenerPorts }).Count -gt 0) {
    throw 'Both disposable Convex endpoints must be listening.'
}
if (@($listeners | Where-Object { $_.LocalAddress -notin @('127.0.0.1', '::1', '::ffff:127.0.0.1') }).Count -gt 0) {
    throw 'Disposable Convex must bind only to loopback; a firewall rule is not an acceptable substitute.'
}
$processId = [int]$listeners[0].OwningProcess
Set-VerificationStage 'backend-process-command-line'
$backend = Get-CimInstance Win32_Process -Filter ('ProcessId = {0}' -f $processId) -OperationTimeoutSec 8
if ($backend.Name -ne 'convex-local-backend.exe') { throw 'Disposable ports are owned by an unexpected process.' }
$commandLine = $backend.CommandLine
$storageArgument = [regex]::Match($commandLine, '--local-storage\s+(\S+)').Groups[1].Value
$databaseArgument = [regex]::Match($commandLine, '(?:[A-Z]:\\[^\s"]+convex_local_backend\.sqlite3)').Value
$validProcess = $commandLine -match '--interface 127\.0\.0\.1' -and $commandLine -match '--port 3220' -and $commandLine -match '--site-proxy-port 3221' -and $commandLine -match '--instance-name anonymous-qa-stateful-disposable' -and $storageArgument -and $databaseArgument
if ($validProcess) {
    $validProcess = ([IO.Path]::GetFullPath($storageArgument)).StartsWith($repoRoot, [StringComparison]::OrdinalIgnoreCase) -and ([IO.Path]::GetFullPath($databaseArgument)).Equals($resolvedDatabase, [StringComparison]::OrdinalIgnoreCase)
}
if (-not $validProcess) {
    throw 'Live Convex process identity does not match the isolated root and database.'
}

Set-VerificationStage 'disposable-metro-ownership'
$metroListeners = @(Get-NetTCPConnection -State Listen -LocalPort 8082 -ErrorAction Stop)
if ($metroListeners.Count -eq 0 -or @($metroListeners.OwningProcess | Sort-Object -Unique).Count -ne 1) {
    throw 'Disposable Metro must have exactly one listener process on port 8082.'
}
if (@($metroListeners | Where-Object { $_.LocalAddress -notin @('127.0.0.1', '::1', '::ffff:127.0.0.1') }).Count -gt 0) {
    throw 'Disposable Metro must bind only to loopback; a firewall rule is not an acceptable substitute.'
}
$metro = Get-CimInstance Win32_Process -Filter ('ProcessId = {0}' -f [int]$metroListeners[0].OwningProcess) -OperationTimeoutSec 8
if ($metro.Name -ne 'node.exe' -or $metro.CommandLine -notmatch [regex]::Escape($repoRoot) -or $metro.CommandLine -notmatch '--localhost' -or $metro.CommandLine -notmatch '(?:--port\s+8082|--port=8082)') {
    throw 'Metro port 8082 is not owned by the disposable project source tree.'
}

Set-VerificationStage 'authorized-phone-and-adb-reverse'
$adb = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\scrcpy\scrcpy-win64-v5.0.1\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { throw 'The installed local ADB executable is missing.' }
function Invoke-BoundedAdb([string[]]$Arguments, [string]$Action) {
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $adb
    $startInfo.Arguments = $Arguments -join ' '
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $child = New-Object System.Diagnostics.Process
    $child.StartInfo = $startInfo
    if (-not $child.Start()) { throw "Could not start ADB $Action." }
    $stdoutTask = $child.StandardOutput.ReadToEndAsync()
    $stderrTask = $child.StandardError.ReadToEndAsync()
    if (-not $child.WaitForExit(10000)) {
        try { $child.Kill() } catch { }
        $null = $child.WaitForExit(5000)
        throw "ADB $Action timed out after 10 seconds."
    }
    $stdout = $stdoutTask.Result
    $stderr = $stderrTask.Result.Trim()
    if ($child.ExitCode -ne 0) {
        $detail = (($stderr -split "`r?`n" | Select-Object -Last 3) -join ' ').Trim()
        throw "ADB $Action exited $($child.ExitCode): $detail"
    }
    return @($stdout -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
}
$deviceOutput = Invoke-BoundedAdb @('devices', '-l') 'device discovery'
$deviceRows = @($deviceOutput | Where-Object { $_ -match '^\S+\s+device\s+.*model:SM_A325F\b' })
if ($deviceRows.Count -ne 1) { throw 'Expected exactly one authorized Galaxy A32 in adb devices -l.' }
$serial = [regex]::Match($deviceRows[0], '^(\S+)').Groups[1].Value
if ($serial -notmatch '^\d{1,3}(?:\.\d{1,3}){3}:\d+$') { throw 'The Galaxy A32 is not connected over local Wireless ADB.' }
$reverseRows = @(Invoke-BoundedAdb @('-s', $serial, 'reverse', '--list') 'reverse-route inspection')
$reversePorts = @($reverseRows | ForEach-Object {
    if ($_ -match '\btcp:(\d+)\s+tcp:\1\s*$') { [int]$Matches[1] }
} | Sort-Object -Unique)
foreach ($port in @(3220, 3221, 8082)) {
    if ($port -notin $reversePorts) { throw "Required disposable ADB reverse route tcp:$port is missing." }
}
$persistentPorts = @(3210, 3211)
if (@($persistentPorts | Where-Object { $_ -in $reversePorts }).Count -gt 0) {
    throw 'A persistent backend ADB reverse route is still installed on the phone.'
}

Set-VerificationStage 'bounded-health-checks'
$convexStatus = (Invoke-WebRequest -Uri 'http://127.0.0.1:3220/version' -TimeoutSec 8 -UseBasicParsing).StatusCode
$authStatus = (Invoke-WebRequest -Uri 'http://127.0.0.1:3221/api/auth/get-session' -TimeoutSec 8 -UseBasicParsing).StatusCode
if ($convexStatus -ne 200 -or $authStatus -ne 200) { throw 'Disposable backend health checks failed.' }

$convexCli = Join-Path $repoRoot 'node_modules\convex\bin\main.js'
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
function Invoke-BoundedConvexQuery([string]$FunctionName) {
    if ($FunctionName -notmatch '^[A-Za-z][A-Za-z0-9]*:[A-Za-z][A-Za-z0-9]*$') {
        throw 'Refusing an unexpected Convex verifier function name.'
    }
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $nodeExe
    $startInfo.Arguments = ('"{0}" run {1}' -f $convexCli, $FunctionName)
    $startInfo.WorkingDirectory = $repoRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $child = New-Object System.Diagnostics.Process
    $child.StartInfo = $startInfo
    if (-not $child.Start()) { throw "Could not start bounded Convex verifier query $FunctionName." }
    $stdoutTask = $child.StandardOutput.ReadToEndAsync()
    $stderrTask = $child.StandardError.ReadToEndAsync()
    if (-not $child.WaitForExit(30000)) {
        try { $child.Kill() } catch { }
        $null = $child.WaitForExit(5000)
        throw "Convex verifier query $FunctionName timed out after 30 seconds."
    }
    $stdout = $stdoutTask.Result.Trim()
    $stderr = $stderrTask.Result.Trim()
    if ($child.ExitCode -ne 0) {
        $detail = (($stderr -split "`r?`n" | Select-Object -Last 4) -join ' ').Trim()
        if (-not $detail) { $detail = (($stdout -split "`r?`n" | Select-Object -Last 2) -join ' ').Trim() }
        throw "Convex verifier query $FunctionName exited $($child.ExitCode): $detail"
    }
    return $stdout
}
$savedLocation = Get-Location
$environmentNames = @('CONVEX_DEPLOYMENT', 'CONVEX_DEPLOY_KEY', 'CONVEX_SELF_HOSTED_URL', 'CONVEX_AGENT_MODE')
$savedEnvironment = @{}
foreach ($name in $environmentNames) { $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
    Set-VerificationStage 'server-deployment-identity'
    Set-Location -LiteralPath $repoRoot
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $identityOutput = Invoke-BoundedConvexQuery 'qaStatefulIdentity:getEnvironment'
    $identity = $identityOutput | ConvertFrom-Json
    if ($identity.deploymentId -ne $expectedId -or $identity.environment -ne 'disposable-local' -or $identity.sitePort -ne 3221) {
        throw 'Convex server marker does not match the disposable environment.'
    }
    Set-VerificationStage 'fixture-deployment-identity'
    $fixtureOutput = Invoke-BoundedConvexQuery 'qaStatefulSeed:getFixtureStatus'
    $fixtures = $fixtureOutput | ConvertFrom-Json
    if ($fixtures.deploymentId -ne $expectedId) { throw 'Fixture manifest points at another deployment.' }
}
finally {
    Set-Location -LiteralPath $savedLocation
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process')
    }
}

[pscustomobject]@{
    deploymentId = $expectedId
    convexDeployment = $expectedDeployment
    databasePath = $resolvedDatabase
    cloudPort = 3220
    sitePort = 3221
    convexHttpStatus = $convexStatus
    authHttpStatus = $authStatus
    fixtureSeeded = [bool]$fixtures.seeded
    fixtureVersion = $fixtures.fixtureVersion
} | ConvertTo-Json -Compress
