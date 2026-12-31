$ErrorActionPreference = 'Stop'

$phpPath = (Get-Command php -ErrorAction SilentlyContinue).Source
if ([string]::IsNullOrWhiteSpace($phpPath)) {
    $phpPath = 'C:\xampp\php\php.exe'
}
if (-not (Test-Path -LiteralPath $phpPath -PathType Leaf)) {
    throw 'PHP was not found. Install XAMPP, then double-click Start DocFlow.bat again.'
}

$phpVersion = (& $phpPath -r 'echo PHP_VERSION_ID;').Trim()
if ($LASTEXITCODE -ne 0 -or [int]$phpVersion -lt 80000) {
    throw 'DocFlow needs PHP 8.0 or newer. Install a current version of XAMPP.'
}
if (-not ((& $phpPath -m) -contains 'openssl')) {
    throw 'PHP was found, but its OpenSSL extension is unavailable. Use the PHP included with XAMPP.'
}

$configDirectory = Join-Path $env:LOCALAPPDATA 'DocFlow'
$configPath = Join-Path $configDirectory 'email-settings.xml'
$emailSettings = $null
if (Test-Path -LiteralPath $configPath -PathType Leaf) {
    try {
        $emailSettings = Import-Clixml -LiteralPath $configPath
    }
    catch {
        Write-Warning 'Saved email setup could not be read. DocFlow will still start for sign-in; run Configure DocFlow Email.bat to set it up again.'
    }
}
if ($null -ne $emailSettings -and ([string]::IsNullOrWhiteSpace([string]$emailSettings.Sender) -or $null -eq $emailSettings.AppPassword)) {
    Write-Warning 'Saved email setup is incomplete. DocFlow will still start for sign-in; run Configure DocFlow Email.bat to set it up again.'
    $emailSettings = $null
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$appUrl = "http://127.0.0.1:$port"
$passwordPointer = [IntPtr]::Zero
$previousSmtpUser = $env:DOCFLOW_SMTP_USER
$previousAppPassword = $env:DOCFLOW_SMTP_APP_PASSWORD
$previousBaseUrl = $env:DOCFLOW_BASE_URL
$server = $null

try {
    if ($null -ne $emailSettings) {
        $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($emailSettings.AppPassword)
        $env:DOCFLOW_SMTP_USER = [string]$emailSettings.Sender
        $env:DOCFLOW_SMTP_APP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    }
    $env:DOCFLOW_BASE_URL = $appUrl

    $serverArguments = '-S 127.0.0.1:{0} -t "{1}"' -f $port, $PSScriptRoot
    $server = Start-Process -FilePath $phpPath -ArgumentList $serverArguments `
        -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru

    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if ($server.HasExited) {
            throw 'The PHP server stopped before DocFlow could open.'
        }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri "$appUrl/" -TimeoutSec 1
            if ($response.StatusCode -eq 200) {
                $ready = $true
                break
            }
        }
        catch {
            Start-Sleep -Milliseconds 500
        }
    }
    if (-not $ready) {
        throw 'The local PHP server did not start in time. Close any other DocFlow window and try again.'
    }

    $chromePaths = @(
        (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    $chromePath = $chromePaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if ($chromePath) {
        Start-Process -FilePath $chromePath -ArgumentList $appUrl
    }
    else {
        Start-Process -FilePath $appUrl
    }

    Write-Host "DocFlow is running at $appUrl. Leave this window open while using the app."
    if ($null -eq $emailSettings -and [string]::IsNullOrWhiteSpace($env:DOCFLOW_SMTP_USER)) {
        Write-Host 'Sign-in works now. For reset emails, run Configure DocFlow Email.bat, then restart DocFlow.'
    }
    Write-Host 'Close this window to stop DocFlow.'
    Wait-Process -Id $server.Id
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    if ($null -ne $server -and -not $server.HasExited) {
        Stop-Process -Id $server.Id
    }
    if ($null -eq $previousSmtpUser) { Remove-Item Env:\DOCFLOW_SMTP_USER -ErrorAction SilentlyContinue } else { $env:DOCFLOW_SMTP_USER = $previousSmtpUser }
    if ($null -eq $previousAppPassword) { Remove-Item Env:\DOCFLOW_SMTP_APP_PASSWORD -ErrorAction SilentlyContinue } else { $env:DOCFLOW_SMTP_APP_PASSWORD = $previousAppPassword }
    if ($null -eq $previousBaseUrl) { Remove-Item Env:\DOCFLOW_BASE_URL -ErrorAction SilentlyContinue } else { $env:DOCFLOW_BASE_URL = $previousBaseUrl }
    if ($null -ne $emailSettings -and $emailSettings.AppPassword -is [System.Security.SecureString]) {
        $emailSettings.AppPassword.Dispose()
    }
}
