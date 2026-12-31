$ErrorActionPreference = 'Stop'

$sender = Read-Host 'Gmail address used to send reset emails'
if ($sender -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
    throw 'Enter a valid Gmail sender email address.'
}

$securePassword = Read-Host 'Gmail App Password (input is hidden)' -AsSecureString
if ($securePassword.Length -eq 0) {
    throw 'A Gmail App Password is required.'
}

$configDirectory = Join-Path $env:LOCALAPPDATA 'DocFlow'
$configPath = Join-Path $configDirectory 'email-settings.xml'
if (-not (Test-Path -LiteralPath $configDirectory -PathType Container)) {
    New-Item -ItemType Directory -Path $configDirectory -Force | Out-Null
}

try {
    [PSCustomObject]@{
        Sender = $sender
        AppPassword = $securePassword
    } | Export-Clixml -LiteralPath $configPath
    Write-Host 'Password-reset email is set up for this Windows account. Restart DocFlow to use it.'
}
finally {
    $securePassword.Dispose()
}
