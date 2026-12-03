[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$expectedId = 'matchhai-stateful-e2e-2026-12-02'
$expectedDeployment = 'anonymous:anonymous-qa-stateful-disposable'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Stateful QA requires the dedicated disposable source root.'
}

$envFile = Join-Path $repoRoot '.env.local'
$envValues = @{}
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

$listeners = @(Get-NetTCPConnection -State Listen -LocalPort 3220, 3221 -ErrorAction Stop)
if ($listeners.Count -lt 2 -or @($listeners.OwningProcess | Sort-Object -Unique).Count -ne 1) {
    throw 'Disposable Convex ports are not owned by one local backend process.'
}
$processId = [int]$listeners[0].OwningProcess
$backend = Get-CimInstance Win32_Process -Filter ('ProcessId = {0}' -f $processId)
if ($backend.Name -ne 'convex-local-backend.exe') { throw 'Disposable ports are owned by an unexpected process.' }
$commandLine = $backend.CommandLine
$storageArgument = [regex]::Match($commandLine, '--local-storage\s+(\S+)').Groups[1].Value
$databaseArgument = [regex]::Match($commandLine, '(?:[A-Z]:\\[^\s"]+convex_local_backend\.sqlite3)').Value
$validProcess = $commandLine -match '--port 3220' -and $commandLine -match '--site-proxy-port 3221' -and $commandLine -match '--instance-name anonymous-qa-stateful-disposable' -and $storageArgument -and $databaseArgument
if ($validProcess) {
    $validProcess = ([IO.Path]::GetFullPath($storageArgument)).StartsWith($repoRoot, [StringComparison]::OrdinalIgnoreCase) -and ([IO.Path]::GetFullPath($databaseArgument)).Equals($resolvedDatabase, [StringComparison]::OrdinalIgnoreCase)
}
if (-not $validProcess) {
    throw 'Live Convex process identity does not match the isolated root and database.'
}

$convexStatus = (Invoke-WebRequest -Uri 'http://127.0.0.1:3220/version' -TimeoutSec 8 -UseBasicParsing).StatusCode
$authStatus = (Invoke-WebRequest -Uri 'http://127.0.0.1:3221/api/auth/get-session' -TimeoutSec 8 -UseBasicParsing).StatusCode
if ($convexStatus -ne 200 -or $authStatus -ne 200) { throw 'Disposable backend health checks failed.' }

$convexCli = Join-Path $repoRoot 'node_modules\.bin\convex.cmd'
$savedLocation = Get-Location
try {
    Set-Location -LiteralPath $repoRoot
    foreach ($name in @('CONVEX_DEPLOYMENT', 'CONVEX_DEPLOY_KEY', 'CONVEX_SELF_HOSTED_URL', 'CONVEX_AGENT_MODE')) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $identityOutput = (& $convexCli run qaStatefulIdentity:getEnvironment 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'Convex server identity query failed.' }
    $identity = $identityOutput | ConvertFrom-Json
    if ($identity.deploymentId -ne $expectedId -or $identity.environment -ne 'disposable-local' -or $identity.sitePort -ne 3221) {
        throw 'Convex server marker does not match the disposable environment.'
    }
    $fixtureOutput = (& $convexCli run qaStatefulSeed:getFixtureStatus 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'Fixture identity query failed.' }
    $fixtures = $fixtureOutput | ConvertFrom-Json
    if ($fixtures.deploymentId -ne $expectedId) { throw 'Fixture manifest points at another deployment.' }
}
finally {
    Set-Location -LiteralPath $savedLocation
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
