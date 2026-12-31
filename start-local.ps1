$ErrorActionPreference = 'Stop'

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()

$appUrl = "http://127.0.0.1:$port/"
$httpListener = New-Object System.Net.HttpListener
$httpListener.Prefixes.Add($appUrl)

$contentTypes = @{
    '.css' = 'text/css; charset=utf-8'
    '.html' = 'text/html; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.png' = 'image/png'
    '.svg' = 'image/svg+xml'
    '.jpg' = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.ico' = 'image/x-icon'
}

$rootPath = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
$httpListener.Start()

try {
    Start-Process $appUrl
    Write-Host "DocFlow is running at $appUrl. Leave this window open while using the app."
    Write-Host 'Close this window to stop DocFlow.'

    while ($httpListener.IsListening) {
        $context = $httpListener.GetContext()
        try {
            if ($context.Request.HttpMethod -notin @('GET', 'HEAD')) {
                $context.Response.StatusCode = 405
                $context.Response.Close()
                continue
            }

            $relativePath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))
            if ([string]::IsNullOrWhiteSpace($relativePath)) {
                $relativePath = 'index.html'
            }
            $filePath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot $relativePath))
            if (-not $filePath.StartsWith($rootPath, [System.StringComparison]::OrdinalIgnoreCase)) {
                $context.Response.StatusCode = 403
                $context.Response.Close()
                continue
            }
            if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
                $context.Response.StatusCode = 404
                $context.Response.Close()
                continue
            }

            $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
            $contentType = $contentTypes[$extension]
            if (-not $contentType) {
                $contentType = 'application/octet-stream'
            }

            $bytes = [System.IO.File]::ReadAllBytes($filePath)
            $context.Response.StatusCode = 200
            $context.Response.ContentType = $contentType
            $context.Response.ContentLength64 = $bytes.Length
            if ($context.Request.HttpMethod -ne 'HEAD') {
                $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
            }
            $context.Response.Close()
        }
        catch {
            Write-Warning "Could not serve request: $($_.Exception.Message)"
            if ($context.Response.OutputStream.CanWrite) {
                $context.Response.StatusCode = 500
                $context.Response.Close()
            }
        }
    }
}
finally {
    $httpListener.Close()
}
