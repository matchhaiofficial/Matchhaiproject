[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Serial,

    [Parameter(Mandatory = $true)]
    [string]$Flow
)

$ErrorActionPreference = 'Stop'

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$maestro = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\maestro\maestro\bin\maestro.bat'
$jdk = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools\jdk-17\jdk-17.0.21.1+2'
$java = Join-Path $jdk 'bin\java.exe'
$flowRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'flows')).TrimEnd('\')
$resolvedFlow = (Resolve-Path -LiteralPath $Flow).Path
$flowPrefix = $flowRoot + '\'

if (-not (Test-Path -LiteralPath $adb -PathType Leaf)) {
    throw "ADB executable not found: $adb"
}
if (-not (Test-Path -LiteralPath $maestro -PathType Leaf)) {
    throw "Maestro executable not found: $maestro"
}
if (-not (Test-Path -LiteralPath $java -PathType Leaf)) {
    throw "Configured JDK executable not found: $java"
}
if (-not $resolvedFlow.StartsWith($flowPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Only flow files inside qa/mobile/flows may be run by this read-only runner.'
}
if ([IO.Path]::GetExtension($resolvedFlow) -notin @('.yaml', '.yml')) {
    throw 'The flow must be a Maestro YAML file.'
}

$deviceState = (& $adb -s $Serial get-state 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $deviceState -ne 'device') {
    throw "ADB did not confirm the requested device as authorized. State: $deviceState"
}

# Do not start Maestro against Android's lock screen. Besides producing a false
# app failure, a lock-screen capture can contain unrelated notification data.
$windowState = (& $adb -s $Serial shell dumpsys window 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0 -or -not $windowState) {
    throw 'Could not verify Android keyguard state before starting Maestro.'
}
if ($windowState -match '(?im)^\s*isKeyguardShowing\s*=\s*true\s*$' -or
    $windowState -match '(?im)^\s*mDreamingLockscreen\s*=\s*true\s*$') {
    throw 'Android keyguard is showing. Unlock the phone before starting a Maestro flow; no flow was run.'
}

foreach ($port in @(3210, 3211)) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $connect = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        if (-not $connect.AsyncWaitHandle.WaitOne(2000)) {
            throw "Required local service port $port is not accepting connections."
        }
        $client.EndConnect($connect)
    }
    finally {
        $client.Dispose()
    }

    & $adb -s $Serial reverse "tcp:$port" "tcp:$port" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Could not add the authenticated local ADB reverse route for port $port."
    }
}

# Set the current process environment because a long-lived shell may not have
# inherited the user-level JDK and Android SDK PATH updates.
$env:JAVA_HOME = $jdk
$env:Path = "$(Join-Path $jdk 'bin');$(Split-Path -Parent $adb);$env:Path"

$runId = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$runDir = Join-Path $PSScriptRoot "evidence\runs\$runId"
New-Item -ItemType Directory -Path $runDir -Force | Out-Null
$startedAt = [DateTimeOffset]::Now.ToString('o')
$maestroDefaultRoot = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.maestro\tests')).TrimEnd('\')
if (-not (Test-Path -LiteralPath $maestroDefaultRoot -PathType Container)) {
    New-Item -ItemType Directory -Path $maestroDefaultRoot -Force | Out-Null
}
$maestroDefaultRootPrefix = $maestroDefaultRoot + '\'
$knownDefaultRunDirs = @{}
foreach ($defaultDir in Get-ChildItem -LiteralPath $maestroDefaultRoot -Directory) {
    $knownDefaultRunDirs[$defaultDir.Name] = $true
}
$testExitCode = 1

try {
    & $maestro test --device $Serial --test-output-dir $runDir $resolvedFlow
    $testExitCode = $LASTEXITCODE
}
finally {
    # Maestro can save device data and full accessibility trees, even for small
    # flows. Keep command metadata and screenshots for review, but clear raw logs
    # and hierarchies that may contain unrelated or account-specific content.
    $deviceLogFiles = @(Get-ChildItem -LiteralPath $runDir -Recurse -File -Filter 'device-logcat.txt')
    foreach ($logFile in $deviceLogFiles) {
        [IO.File]::WriteAllBytes($logFile.FullName, [byte[]]@())
    }
    $clearedDeviceLogCount = $deviceLogFiles.Count

    $maestroLogFiles = @(Get-ChildItem -LiteralPath $runDir -Recurse -File -Filter 'maestro.log')
    foreach ($logFile in $maestroLogFiles) {
        [IO.File]::WriteAllBytes($logFile.FullName, [byte[]]@())
    }
    $clearedMaestroLogCount = $maestroLogFiles.Count

    $hierarchyFiles = @(Get-ChildItem -LiteralPath $runDir -Recurse -File | Where-Object {
        $_.DirectoryName -match '[\\/]screen-hierarchy$'
    })
    foreach ($hierarchyFile in $hierarchyFiles) {
        [IO.File]::WriteAllBytes($hierarchyFile.FullName, [byte[]]@())
    }
    $clearedHierarchyCount = $hierarchyFiles.Count

    # Maestro also creates a timestamped directory under its default user
    # output root even when --test-output-dir is provided. Scrub only new
    # top-level directories created by this invocation. The task-specific run
    # directory above remains the authoritative evidence location.
    $defaultRunDirs = @(Get-ChildItem -LiteralPath $maestroDefaultRoot -Directory | Where-Object {
        -not $knownDefaultRunDirs.ContainsKey($_.Name)
    })
    $defaultDeviceLogCount = 0
    $defaultMaestroLogCount = 0
    $defaultHierarchyCount = 0
    $defaultScreenshotMetadataCount = 0
    $defaultScreenshotCount = 0
    $defaultFailureScreenshotCount = 0

    foreach ($defaultRunDir in $defaultRunDirs) {
        $resolvedDefaultRunDir = [IO.Path]::GetFullPath($defaultRunDir.FullName).TrimEnd('\')
        if (-not $resolvedDefaultRunDir.StartsWith($maestroDefaultRootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to scrub Maestro output outside its default run root: $resolvedDefaultRunDir"
        }

        $defaultDeviceLogs = @(Get-ChildItem -LiteralPath $resolvedDefaultRunDir -Recurse -File -Filter 'device-logcat.txt')
        foreach ($logFile in $defaultDeviceLogs) {
            [IO.File]::WriteAllBytes($logFile.FullName, [byte[]]@())
        }
        $defaultDeviceLogCount += $defaultDeviceLogs.Count

        $defaultMaestroLogs = @(Get-ChildItem -LiteralPath $resolvedDefaultRunDir -Recurse -File -Filter 'maestro.log')
        foreach ($logFile in $defaultMaestroLogs) {
            [IO.File]::WriteAllBytes($logFile.FullName, [byte[]]@())
        }
        $defaultMaestroLogCount += $defaultMaestroLogs.Count

        $defaultHierarchies = @(Get-ChildItem -LiteralPath $resolvedDefaultRunDir -Recurse -File | Where-Object {
            $_.DirectoryName -match '[\\/]screen-hierarchy$'
        })
        foreach ($hierarchyFile in $defaultHierarchies) {
            [IO.File]::WriteAllBytes($hierarchyFile.FullName, [byte[]]@())
        }
        $defaultHierarchyCount += $defaultHierarchies.Count

        $defaultScreenshotMetadata = @(Get-ChildItem -LiteralPath $resolvedDefaultRunDir -Recurse -File -Filter '*.json' | Where-Object {
            $_.DirectoryName -match '[\\/]screenshots$'
        })
        foreach ($metadataFile in $defaultScreenshotMetadata) {
            [IO.File]::WriteAllBytes($metadataFile.FullName, [byte[]]@())
        }
        $defaultScreenshotMetadataCount += $defaultScreenshotMetadata.Count

        $defaultScreenshots = @(Get-ChildItem -LiteralPath $resolvedDefaultRunDir -Recurse -File | Where-Object {
            $_.Extension -match '^\.(png|jpg|jpeg)$'
        })
        foreach ($screenshot in $defaultScreenshots) {
            # Preserve nonempty failure captures under ignored QA evidence for
            # manual review. Passing-run duplicates are discarded; explicit
            # flow screenshots already belong in --test-output-dir.
            if ($testExitCode -ne 0 -and $screenshot.Length -gt 0) {
                $relativeScreenshotPath = $screenshot.FullName.Substring($resolvedDefaultRunDir.Length).TrimStart('\')
                $screenshotDestination = Join-Path (Join-Path (Join-Path $runDir 'default-failure-screenshots') $defaultRunDir.Name) $relativeScreenshotPath
                $screenshotDestinationDir = Split-Path -Parent $screenshotDestination
                New-Item -ItemType Directory -Path $screenshotDestinationDir -Force | Out-Null
                Copy-Item -LiteralPath $screenshot.FullName -Destination $screenshotDestination -Force
                $defaultFailureScreenshotCount++
            }
            Remove-Item -LiteralPath $screenshot.FullName -Force
        }
        $defaultScreenshotCount += $defaultScreenshots.Count
    }

    $result = [ordered]@{
        flow = [IO.Path]::GetFileName($resolvedFlow)
        serial = $Serial
        startedAt = $startedAt
        completedAt = [DateTimeOffset]::Now.ToString('o')
        exitCode = $testExitCode
        adbReversePorts = @(3210, 3211)
        deviceLogcatFilesCleared = $clearedDeviceLogCount
        maestroLogsCleared = $clearedMaestroLogCount
        uiHierarchyFilesCleared = $clearedHierarchyCount
        defaultOutputRunDirsScrubbed = $defaultRunDirs.Count
        defaultDeviceLogcatFilesCleared = $defaultDeviceLogCount
        defaultMaestroLogsCleared = $defaultMaestroLogCount
        defaultUiHierarchyFilesCleared = $defaultHierarchyCount
        defaultScreenshotMetadataFilesCleared = $defaultScreenshotMetadataCount
        defaultScreenshotsRemoved = $defaultScreenshotCount
        defaultFailureScreenshotsCopiedToEvidence = $defaultFailureScreenshotCount
    }
    $result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runDir 'runner-summary.json') -Encoding UTF8
}

Write-Output "Maestro artifacts: $runDir"
exit $testExitCode
