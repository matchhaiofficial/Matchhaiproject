[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$expectedRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Matchhai\qa-stateful-e2e\qa-stateful-disposable'))
if (-not $repoRoot.Equals($expectedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'This password workflow is restricted to the disposable stateful QA project.'
}

$stage = 'deployment verification'
$null = & (Join-Path $PSScriptRoot 'verify-stateful-environment.ps1')
$credentialPath = Join-Path $env:USERPROFILE '.codex\private\matchhai-stateful-e2e\credentials.json'
$credentialDocument = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
if ($credentialDocument -is [System.Array]) {
    $credentials = @($credentialDocument)
} elseif ($credentialDocument.value -is [System.Array]) {
    $credentials = @($credentialDocument.value)
} else {
    throw 'The protected synthetic credential handover has an unsupported structure.'
}
$records = @($credentials | Where-Object { $_.alias -ceq 'super-admin-02' })
if ($records.Count -ne 1 -or -not $records[0].email -or -not $records[0].password -or
    -not ([string]$records[0].email).ToLowerInvariant().EndsWith('@stateful.matchhai.invalid')) {
    throw 'The protected disposable Super Admin 02 credential record is missing or ambiguous.'
}
$record = $records[0]
$resumePending = [bool]$record.PSObject.Properties['pendingPassword']

$stage = 'mandatory password gate verification'
& (Join-Path $PSScriptRoot 'run-stateful-flow.ps1') -Alias 'super-admin-02' -Flow 'verify-super-admin02-password-gate.yaml'

$upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
$lower = 'abcdefghijkmnopqrstuvwxyz'
$digits = '23456789'
$special = '!@#%*-_+'
$alphabet = $upper + $lower + $digits + $special
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
if ($resumePending) {
    $newPassword = [string]$record.pendingPassword
    if ($newPassword.Length -lt 8 -or $newPassword -cnotmatch '[A-Z]' -or $newPassword -cnotmatch '[a-z]' -or
        $newPassword -cnotmatch '[0-9]' -or $newPassword -cnotmatch '[^A-Za-z0-9]' -or $newPassword -ceq [string]$record.password) {
        throw 'The protected pending credential does not satisfy the application password rules; no replacement was generated.'
    }
} else {
    do {
        $randomBytes = New-Object byte[] 64
        $rng.GetBytes($randomBytes)
        $characters = New-Object char[] 32
        $characters[0] = $upper[[int]($randomBytes[0] % $upper.Length)]
        $characters[1] = $lower[[int]($randomBytes[1] % $lower.Length)]
        $characters[2] = $digits[[int]($randomBytes[2] % $digits.Length)]
        $characters[3] = $special[[int]($randomBytes[3] % $special.Length)]
        for ($index = 4; $index -lt $characters.Length; $index++) {
            $characters[$index] = $alphabet[[int]($randomBytes[$index] % $alphabet.Length)]
        }
        for ($index = $characters.Length - 1; $index -gt 0; $index--) {
            $swapIndex = [int]($randomBytes[32 + ($characters.Length - 1 - $index)] % ($index + 1))
            $temporary = $characters[$index]
            $characters[$index] = $characters[$swapIndex]
            $characters[$swapIndex] = $temporary
        }
        $newPassword = -join $characters
    } while ($newPassword -ceq [string]$record.password)
}

$privateDirectory = Split-Path -Parent $credentialPath
function Save-ProtectedCredentials([object[]]$Value) {
    $temporaryPath = Join-Path $privateDirectory ('credentials.' + [Guid]::NewGuid().ToString('N') + '.tmp')
    $json = ConvertTo-Json -InputObject @($Value) -Depth 10
    [IO.File]::WriteAllText($temporaryPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temporaryPath -Destination $credentialPath -Force
}

if (-not $resumePending) {
    $record | Add-Member -NotePropertyName pendingPassword -NotePropertyValue $newPassword
    Save-ProtectedCredentials -Value $credentials
}
$oldInjectedPassword = $env:MAESTRO_NEW_PASSWORD
try {
    $stage = 'authorized UI password change'
    $env:MAESTRO_NEW_PASSWORD = $newPassword
    & (Join-Path $PSScriptRoot 'run-stateful-flow.ps1') -Alias 'super-admin-02' -Flow 'complete-super-admin02-password-change.yaml'

    $stage = 'protected credential handover update'
    $record.password = $newPassword
    $record.PSObject.Properties.Remove('pendingPassword')
    Save-ProtectedCredentials $credentials

    $env:MAESTRO_NEW_PASSWORD = $null
    $stage = 'normal UI sign-out'
    & (Join-Path $PSScriptRoot 'run-stateful-flow.ps1') -Alias 'super-admin-02' -Flow 'logout-admin.yaml'

    $stage = 'subsequent authentication and Super Admin navigation'
    & (Join-Path $PSScriptRoot 'run-stateful-flow.ps1') -Alias 'super-admin-02' -Flow 'login-super-admin.yaml'

    $stage = 'final normal UI sign-out'
    & (Join-Path $PSScriptRoot 'run-stateful-flow.ps1') -Alias 'super-admin-02' -Flow 'logout-admin.yaml'
}
catch {
    $failureMessage = [string]$_.Exception.Message
    $pending = $false
    try {
        $currentDocument = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
        $currentRecords = if ($currentDocument -is [System.Array]) { @($currentDocument) } elseif ($currentDocument.value -is [System.Array]) { @($currentDocument.value) } else { @() }
        $currentRecord = @($currentRecords | Where-Object { $_.alias -ceq 'super-admin-02' }) | Select-Object -First 1
        $pending = [bool]$currentRecord.PSObject.Properties['pendingPassword']
    } catch { }
    $pendingText = if ($pending) { 'The pending credential remains only in the protected handover for recovery.' } else { 'The protected handover contains the active credential.' }
    $safeDetail = if ($failureMessage) { $failureMessage } else { 'No additional error detail was available.' }
    foreach ($secret in @([string]$record.password, [string]$record.pendingPassword, [string]$record.email, [string]$newPassword)) {
        if ($secret.Length -ge 4) { $safeDetail = $safeDetail.Replace($secret, '[redacted]') }
    }
    throw "Disposable Super Admin 02 workflow stopped during $stage. $pendingText Sanitized error: $safeDetail"
}
finally {
    $rng.Dispose()
    [Environment]::SetEnvironmentVariable('MAESTRO_NEW_PASSWORD', $oldInjectedPassword, 'Process')
}

Write-Output (ConvertTo-Json -Compress ([pscustomobject]@{
    deploymentId = 'matchhai-stateful-e2e-2026-12-02'
    alias = 'super-admin-02'
    forcedPasswordChange = 'passed'
    protectedCredentialUpdated = $true
    subsequentLoginAndRoleRoute = 'passed'
    normalUiSignOut = 'passed'
    finalSignedInSession = $false
}))
