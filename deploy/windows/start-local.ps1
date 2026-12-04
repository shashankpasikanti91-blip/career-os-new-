$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

if (-not (Test-Path ".env")) {
    Write-Error ".env file not found. Double-click deploy\windows\Setup-CareerOS.cmd or run .\deploy\windows\install-local.ps1 first."
}

$portableNodeExe = Join-Path $repoRoot ".runtime\node\node.exe"
$portableNpmCmd = Join-Path $repoRoot ".runtime\node\npm.cmd"
$nodeExe = if (Test-Path $portableNodeExe) { $portableNodeExe } else { (Get-Command node -ErrorAction Stop).Source }
$npmCmd = if (Test-Path $portableNpmCmd) { $portableNpmCmd } else { (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source }
if (-not $npmCmd) { $npmCmd = "npm" }

if (Test-Path (Join-Path $repoRoot ".runtime\node")) {
    $env:Path = "$(Join-Path $repoRoot ".runtime\node");$env:Path"
}

if (-not (Test-Path "dist\index.html")) {
    Write-Host "Frontend build output not found. Running npm run build..." -ForegroundColor Yellow
    & $npmCmd run build
    if ($LASTEXITCODE -ne 0) { Write-Error "Frontend build failed." }
}

foreach ($dir in @("data", "data\logs", "data\uploads\resumes")) {
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
}

$appPort = 3017
$envRaw = Get-Content ".env" -Raw
if ($envRaw -match '(?m)^APP_PORT="?(\d+)"?') {
    $appPort = [int]$Matches[1]
} elseif ($envRaw -match '(?m)^PORT="?(\d+)"?') {
    $appPort = [int]$Matches[1]
}
$appUrl = "http://127.0.0.1:$appPort"

try {
    $already = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 2
    if ($already.ok -eq $true) {
        Write-Host "Career OS (Local SQLite) is already running at $appUrl" -ForegroundColor Green
        Start-Process $appUrl
        exit 0
    }
} catch {}

$env:NODE_ENV = "production"
$env:HOST = "127.0.0.1"
$env:PORT = "$appPort"
$env:POSTGRES_HOST = ""
$env:DATABASE_URL = ""

$stdoutLog = Join-Path $repoRoot "data\logs\local-server.log"
$stderrLog = Join-Path $repoRoot "data\logs\local-server.err.log"
$pidFile = Join-Path $repoRoot "data\career-os-local.pid"

Write-Host "Starting Career OS (Embedded SQLite) on $appUrl ..." -ForegroundColor Cyan

$distServer = Join-Path $repoRoot "dist-server\server.mjs"
if (Test-Path $distServer) {
    $proc = Start-Process -FilePath $nodeExe `
        -ArgumentList "`"$distServer`"" `
        -WorkingDirectory $repoRoot `
        -RedirectStandardOutput $stdoutLog `
        -RedirectStandardError $stderrLog `
        -WindowStyle Hidden `
        -PassThru
} else {
    $npxCmd = if (Test-Path (Join-Path $repoRoot ".runtime\node\npx.cmd")) { Join-Path $repoRoot ".runtime\node\npx.cmd" } else { "npx.cmd" }
    $proc = Start-Process -FilePath $npxCmd `
        -ArgumentList "tsx", "server.ts" `
        -WorkingDirectory $repoRoot `
        -RedirectStandardOutput $stdoutLog `
        -RedirectStandardError $stderrLog `
        -WindowStyle Hidden `
        -PassThru
}

Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    try {
        $resp = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 2
        if ($resp.ok -eq $true) { $ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
}

if ($ready) {
    Write-Host "Career OS (Local SQLite) is healthy and running at $appUrl (PID: $($proc.Id))" -ForegroundColor Green
    Start-Process $appUrl
} else {
    Write-Warning "Server started (PID $($proc.Id)), but health check is still warming up. Check data\logs\local-server.err.log if $appUrl does not load."
    Start-Process $appUrl
}
