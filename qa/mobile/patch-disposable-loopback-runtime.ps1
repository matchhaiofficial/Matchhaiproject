[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Runtime loopback patches are restricted to the disposable QA project.'
}

function Add-GuardedRuntimePatch([string]$Path, [string]$Needle, [string]$Replacement, [string]$Marker) {
    if (-not (Test-Path -LiteralPath $Path)) { throw "Expected installed runtime file is missing: $Path" }
    $content = [IO.File]::ReadAllText($Path)
    if ($content.Contains($Marker)) { return 'already-present' }
    $count = [regex]::Matches($content, [regex]::Escape($Needle)).Count
    if ($count -ne 1) { throw "Expected exactly one guarded patch point in $([IO.Path]::GetFileName($Path)); found $count." }
    $updated = $content.Replace($Needle, $Replacement)
    [IO.File]::WriteAllText($Path, $updated, (New-Object System.Text.UTF8Encoding($false)))
    return 'applied'
}

$newline = "`n"
$convexRuntime = Join-Path $repoRoot 'node_modules\convex\dist\esm\cli\lib\localDeployment\run.js'
$convexNeedle = 'const commandArgs = ['
$convexReplacement = $convexNeedle + $newline + '    "--interface",' + $newline + '    "127.0.0.1",'
$convexMarker = $convexReplacement
$convexStatus = Add-GuardedRuntimePatch $convexRuntime $convexNeedle $convexReplacement $convexMarker
$convexBundle = Join-Path $repoRoot 'node_modules\convex\dist\cli.bundle.cjs'
$bundleStatus = Add-GuardedRuntimePatch $convexBundle $convexNeedle $convexReplacement $convexMarker

$expoRuntime = Join-Path $repoRoot 'node_modules\@expo\cli\build\src\start\server\metro\instantiateMetro.js'
$expoNeedle = 'const { server, hmrServer, metro } = await (0, _runServerfork.runServer)(metroBundler, metroConfig, {'
$expoReplacement = $expoNeedle + "        host: process.env.MATCHHAI_STATEFUL_LOOPBACK === '1' ? '127.0.0.1' : undefined," + $newline
$expoMarker = 'process.env.MATCHHAI_STATEFUL_LOOPBACK'
$expoStatus = Add-GuardedRuntimePatch $expoRuntime $expoNeedle $expoReplacement $expoMarker

Write-Output "convexLoopbackPatch=$convexStatus"
Write-Output "convexBundleLoopbackPatch=$bundleStatus"
Write-Output "expoLoopbackPatch=$expoStatus"
