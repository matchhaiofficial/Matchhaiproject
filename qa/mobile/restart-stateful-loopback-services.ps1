[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Loopback service restart is restricted to the disposable QA project.'
}

$configPath = Join-Path $repoRoot '.convex\local\default\config.json'
$databasePath = Join-Path $repoRoot '.convex\local\default\convex_local_backend.sqlite3'
$storagePath = Join-Path $repoRoot '.convex\local\default\convex_local_storage'
foreach ($path in @($configPath, $databasePath, $storagePath)) {
    if (-not (Test-Path -LiteralPath $path)) { throw 'Existing disposable Convex state is incomplete; refusing to initialize or replace it.' }
}
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
if ($config.deploymentName -ne 'anonymous-qa-stateful-disposable' -or $config.ports.cloud -ne 3220 -or $config.ports.site -ne 3221) {
    throw 'Existing Convex local configuration is not the expected disposable deployment.'
}

function Get-Listener([int]$Port) {
    return @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}
function Get-CommandLine([int]$ProcessId) {
    $processInfo = Get-CimInstance Win32_Process -Filter ('ProcessId = {0}' -f $ProcessId) -OperationTimeoutSec 8
    if (-not $processInfo) { throw "Could not verify process $ProcessId before restart." }
    return $processInfo
}

$persistentOwners = @{}
foreach ($port in @(3210, 3211, 8081)) {
    $listeners = @(Get-Listener $port)
    if ($listeners.Count -eq 0) { throw "Persistent service port $port is not listening; refusing to disturb the environment." }
    $owners = @($listeners.OwningProcess | Sort-Object -Unique)
    if ($owners.Count -ne 1) { throw "Persistent service port $port has ambiguous owners." }
    $persistentOwners[$port] = [int]$owners[0]
}

$backendListeners = @(Get-Listener 3220) + @(Get-Listener 3221)
$metroListeners = @(Get-Listener 8082)
if ($backendListeners.Count -lt 2 -or $metroListeners.Count -eq 0) { throw 'The existing disposable services are incomplete; refusing a repair restart.' }
$backendOwners = @($backendListeners.OwningProcess | Sort-Object -Unique)
$metroOwners = @($metroListeners.OwningProcess | Sort-Object -Unique)
if ($backendOwners.Count -ne 1 -or $metroOwners.Count -ne 1) { throw 'Disposable service listener ownership is ambiguous.' }
$backend = Get-CommandLine ([int]$backendOwners[0])
$backendRoot = [regex]::Match($backend.CommandLine, '--local-storage\s+(\S+)').Groups[1].Value
$backendDb = [regex]::Match($backend.CommandLine, '(?:[A-Z]:\\[^\s"]+convex_local_backend\.sqlite3)').Value
if ($backend.Name -ne 'convex-local-backend.exe' -or -not $backendRoot -or -not $backendDb -or
    -not ([IO.Path]::GetFullPath($backendRoot)).StartsWith($repoRoot, [StringComparison]::OrdinalIgnoreCase) -or
    -not ([IO.Path]::GetFullPath($backendDb)).Equals([IO.Path]::GetFullPath($databasePath), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Live backend does not own the disposable database and storage paths.'
}
$convexCli = Get-CommandLine ([int]$backend.ParentProcessId)
if ($convexCli.Name -ne 'node.exe' -or $convexCli.CommandLine -notmatch [regex]::Escape($repoRoot) -or
    $convexCli.CommandLine -notmatch 'dev --local-cloud-port 3220 --local-site-port 3221') {
    throw 'The backend is not supervised by the expected disposable Convex CLI process.'
}
$metro = Get-CommandLine ([int]$metroOwners[0])
if ($metro.Name -ne 'node.exe' -or $metro.CommandLine -notmatch [regex]::Escape($repoRoot) -or
    $metro.CommandLine -notmatch 'start --go --localhost --port 8082') {
    throw 'Port 8082 is not owned by the expected disposable Expo project.'
}

$null = & (Join-Path $PSScriptRoot 'patch-disposable-loopback-runtime.ps1')

# Stop only the processes whose live command lines were verified above.
foreach ($processId in @([int]$backendOwners[0], [int]$convexCli.ProcessId, [int]$metroOwners[0])) {
    Stop-Process -Id $processId -Force -ErrorAction Stop
}
$stopDeadline = [DateTime]::UtcNow.AddSeconds(15)
while ((@(Get-Listener 3220).Count + @(Get-Listener 3221).Count + @(Get-Listener 8082).Count) -gt 0) {
    if ([DateTime]::UtcNow -ge $stopDeadline) { throw 'Verified disposable service processes did not release all three ports within 15 seconds.' }
    Start-Sleep -Milliseconds 250
}
foreach ($port in @(3210, 3211, 8081)) {
    $owners = @(Get-Listener $port | Select-Object -ExpandProperty OwningProcess | Sort-Object -Unique)
    if ($owners.Count -ne 1 -or [int]$owners[0] -ne $persistentOwners[$port]) {
        throw "Persistent service ownership changed while repairing disposable services on port $port."
    }
}

$privateLogs = Join-Path $env:USERPROFILE '.codex\private\matchhai-stateful-e2e\runtime-logs'
New-Item -ItemType Directory -Force -Path $privateLogs | Out-Null
$stamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$convexMain = Join-Path $repoRoot 'node_modules\convex\bin\main.js'
$expoMain = Join-Path $repoRoot 'node_modules\expo\bin\cli'
$savedEnvironment = @{}
foreach ($name in @('CONVEX_DEPLOYMENT', 'CONVEX_DEPLOY_KEY', 'CONVEX_SELF_HOSTED_URL', 'CONVEX_AGENT_MODE', 'MATCHHAI_STATEFUL_LOOPBACK')) {
    $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
try {
    foreach ($name in @('CONVEX_DEPLOYMENT', 'CONVEX_DEPLOY_KEY', 'CONVEX_SELF_HOSTED_URL', 'CONVEX_AGENT_MODE')) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $convexArgs = @($convexMain, 'dev', '--local-cloud-port', '3220', '--local-site-port', '3221', '--tail-logs', 'disable', '--typecheck', 'enable')
    $convexProcess = Start-Process -FilePath $nodeExe -ArgumentList $convexArgs -WorkingDirectory $repoRoot -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $privateLogs "convex-$stamp.out.log") -RedirectStandardError (Join-Path $privateLogs "convex-$stamp.err.log")
    [Environment]::SetEnvironmentVariable('MATCHHAI_STATEFUL_LOOPBACK', '1', 'Process')
    $expoArgs = @($expoMain, 'start', '--go', '--localhost', '--port', '8082')
    $metroProcess = Start-Process -FilePath $nodeExe -ArgumentList $expoArgs -WorkingDirectory $repoRoot -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $privateLogs "metro-$stamp.out.log") -RedirectStandardError (Join-Path $privateLogs "metro-$stamp.err.log")
}
finally {
    foreach ($name in $savedEnvironment.Keys) { [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process') }
}

$deadline = [DateTime]::UtcNow.AddSeconds(90)
do {
    Start-Sleep -Seconds 1
    $backendNow = @(Get-Listener 3220) + @(Get-Listener 3221)
    $metroNow = @(Get-Listener 8082)
    $ready = $backendNow.Count -ge 2 -and $metroNow.Count -gt 0
} while (-not $ready -and [DateTime]::UtcNow -lt $deadline)
if (-not $ready) { throw "Disposable services did not become ready within 90 seconds; sanitized logs are in $privateLogs." }
if (@($backendNow | Where-Object { $_.LocalAddress -notin @('127.0.0.1', '::1', '::ffff:127.0.0.1') }).Count -gt 0 -or
    @($metroNow | Where-Object { $_.LocalAddress -notin @('127.0.0.1', '::1', '::ffff:127.0.0.1') }).Count -gt 0) {
    throw "A disposable service still listens beyond loopback; inspect the sanitized private logs at $privateLogs."
}
Write-Output (ConvertTo-Json -Compress ([pscustomobject]@{
    result = 'loopback-services-restarted'
    convexPorts = @(3220, 3221)
    metroPort = 8082
    persistentPortsUnchanged = $true
    startupTimeoutSeconds = 90
    logsStoredPrivately = $true
}))
