$ErrorActionPreference = "Stop"

Write-Host "=== Career OS Windows 11 Setup & Installer ===" -ForegroundColor Cyan

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker Desktop is not installed or not in PATH. Install Docker Desktop (WSL 2 enabled) first."
}

$dockerInfo = docker info 2>$null
if (-not $?) {
    Write-Error "Docker Desktop is not running. Please open Docker Desktop, wait until it is ready, and re-run this script."
}

if (-not (Test-Path "backups")) { New-Item -ItemType Directory -Path "backups" | Out-Null }

function New-RandomHex([int]$bytes = 24) {
    $buf = New-Object byte[] $bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    return ([System.BitConverter]::ToString($buf) -replace '-', '').ToLowerInvariant()
}

function Test-LocalPortAvailable([int]$port) {
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
        $listener.Start()
        $listener.Stop()
        return $true
    } catch {
        return $false
    }
}

function Find-AvailableAppPort([int]$preferred = 3017) {
    if (Test-LocalPortAvailable $preferred) { return $preferred }
    for ($p = $preferred + 1; $p -le $preferred + 50; $p++) {
        if (Test-LocalPortAvailable $p) { return $p }
    }
    return 0
}

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    $instanceSlug = Split-Path -Leaf (Get-Location)
    $safeSlug = ($instanceSlug.ToLowerInvariant() -replace '[^a-z0-9]+', '-')
    if ([string]::IsNullOrWhiteSpace($safeSlug)) { $safeSlug = "career-os-local" }
    $projectName = "careeros-$safeSlug-$(Get-Random -Minimum 100 -Maximum 999)"
    $pgPass = New-RandomHex 18
    $secretKey = New-RandomHex 32
    $sessionSecret = New-RandomHex 24
    $appPort = Find-AvailableAppPort 3017
    if ($appPort -ne 3017) {
        Write-Warning "Port 3017 is already in use; assigning conflict-free localhost port $appPort for this instance."
    }

    $geminiPrompt = Read-Host "Optional: Paste your Google Gemini API key now (or press Enter to set it inside the app UI later)"
    $tzPrompt = Read-Host "Default time zone [Asia/Singapore] (examples: Asia/Kolkata, Asia/Kuala_Lumpur, Australia/Sydney)"
    if ([string]::IsNullOrWhiteSpace($tzPrompt)) { $tzPrompt = "Asia/Singapore" }

    $content = Get-Content ".env" -Raw
    $content = $content -replace 'COMPOSE_PROJECT_NAME="career-os-local"', "COMPOSE_PROJECT_NAME=`"$projectName`""
    $content = $content -replace 'APP_PORT="3017"', "APP_PORT=`"$appPort`""
    if ($appPort -gt 0) {
        $content = $content -replace 'APP_URL="http://127\.0\.0\.1:3017"', "APP_URL=`"http://127.0.0.1:$appPort`""
        $content = $content -replace 'GOOGLE_OAUTH_REDIRECT_URI="http://127\.0\.0\.1:3017/api/oauth/google/callback"', "GOOGLE_OAUTH_REDIRECT_URI=`"http://127.0.0.1:$appPort/api/oauth/google/callback`""
    }
    $content = $content -replace 'POSTGRES_PASSWORD=""', "POSTGRES_PASSWORD=`"$pgPass`""
    $content = $content -replace 'CAREER_OS_SECRET_KEY=""', "CAREER_OS_SECRET_KEY=`"$secretKey`""
    $content = $content -replace 'SESSION_SECRET=""', "SESSION_SECRET=`"$sessionSecret`""
    $content = $content -replace 'CAREER_OS_TIMEZONE="Asia/Singapore"', "CAREER_OS_TIMEZONE=`"$tzPrompt`""
    if (-not [string]::IsNullOrWhiteSpace($geminiPrompt)) {
        $content = $content -replace 'GEMINI_API_KEY="YOUR_GEMINI_API_KEY"', "GEMINI_API_KEY=`"$geminiPrompt`""
    }
    Set-Content ".env" $content -Encoding UTF8
    Write-Host "Generated isolated .env (project: $projectName, port: $appPort, random DB password, session secret & AES encryption key)." -ForegroundColor Green
}

Write-Host "Building Career OS Docker containers (PostgreSQL 16 + App)..." -ForegroundColor Cyan
docker compose build
if ($LASTEXITCODE -ne 0) { Write-Error "Docker build failed." }

Write-Host "Starting Career OS..." -ForegroundColor Cyan
docker compose up -d
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to start Docker containers." }

$portLine = docker compose port career-os-app 3000 2>$null
if (-not $portLine) {
    Write-Error "Could not determine localhost port for career-os-app."
}
$appUrl = "http://$($portLine.Trim())"

Write-Host "Waiting for Career OS health check at $appUrl/api/health ..." -ForegroundColor Yellow
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    try {
        $resp = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 3
        if ($resp.ok -eq $true) { $ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 2
}

if ($ready) {
    Write-Host "Career OS is healthy and running at: $appUrl" -ForegroundColor Green
    Start-Process $appUrl
} else {
    Write-Warning "Containers started, but health check is still warming up. Open $appUrl in your browser shortly."
}

$shortcutAnswer = Read-Host "Create a Desktop shortcut to launch Career OS? (Y/N)"
if ($shortcutAnswer -match '^[Yy]') {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut("$desktop\Career OS.lnk")
    $sc.TargetPath = (Resolve-Path "deploy\windows\CareerOS-Launcher.bat").Path
    $sc.WorkingDirectory = (Get-Location).Path
    $sc.Description = "Start and open local Career OS"
    $sc.Save()
    Write-Host "Created Desktop shortcut: $desktop\Career OS.lnk" -ForegroundColor Green
}
