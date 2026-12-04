param(
    [switch]$Silent,
    [switch]$SkipShortcuts,
    [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"

# Ensure we run from repository/bundle root even if invoked from deploy\windows
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

foreach ($dir in @("backups", "data", "data\logs", "data\uploads\resumes", ".runtime")) {
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
}

$logFile = Join-Path $repoRoot ("data\logs\install-{0}.log" -f (Get-Date -Format "yyyyMMdd-HHmmss"))
$stateFile = Join-Path $repoRoot "data\.install-state.json"

function Write-InstallLog([string]$message, [string]$level = "INFO") {
    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $level, $message
    Add-Content -Path $logFile -Value $line -Encoding UTF8
    if ($level -eq "WARN") {
        Write-Warning $message
    } elseif ($level -eq "ERROR") {
        Write-Host $message -ForegroundColor Red
    } elseif ($level -eq "OK") {
        Write-Host $message -ForegroundColor Green
    } else {
        Write-Host $message -ForegroundColor Cyan
    }
}

function Save-InstallCheckpoint([string]$stage, [string]$status = "IN_PROGRESS") {
    $payload = @{
        stage = $stage
        status = $status
        updatedAt = (Get-Date).ToString("o")
        appVersion = "1.2.0"
    } | ConvertTo-Json
    Set-Content -Path $stateFile -Value $payload -Encoding UTF8
}

Write-InstallLog "=== Career OS Windows 11 Easy Setup (Standalone SQLite Edition) ==="

# 1. Check free disk space (>= 500 MB required for runtime + database + uploads)
try {
    $driveRoot = [System.IO.Path]::GetPathRoot($repoRoot).TrimEnd('\')
    $driveLetter = $driveRoot.Substring(0, 1)
    $psDrive = Get-PSDrive -Name $driveLetter -ErrorAction Stop
    $freeMb = [math]::Round($psDrive.Free / 1MB, 0)
    if ($freeMb -lt 500) {
        Write-InstallLog "Only ${freeMb} MB free on drive ${driveLetter}:. Career OS needs at least 500 MB free space." "ERROR"
        throw "Insufficient disk space (${freeMb} MB free, 500 MB minimum required)."
    }
    Write-InstallLog "Disk space check passed (${freeMb} MB free on ${driveLetter}:)." "OK"
} catch {
    if ($_.Exception.Message -match "Insufficient disk space") { throw }
    Write-InstallLog "Could not query drive free space; continuing carefully." "WARN"
}

Save-InstallCheckpoint "preflight_checked"

# 2. Prefer bundled portable Windows x64 Node.js 22 LTS runtime inside .runtime\node
$nodeExe = $null
$npmCmd = $null
$portableNodeDir = Join-Path $repoRoot ".runtime\node"
$portableNodeExe = Join-Path $portableNodeDir "node.exe"
$portableNpmCmd = Join-Path $portableNodeDir "npm.cmd"

function Test-NodeBinaryMeetsMinimum([string]$exePath) {
    if (-not $exePath -or -not (Test-Path $exePath)) { return $false }
    try {
        $verRaw = (& $exePath -v).Trim()
        if ($verRaw -match '^v?(\d+)\.') {
            $nodeMajor = [int]$Matches[1]
            if ($nodeMajor -lt 22) { return $false }
            return $true
        }
    } catch {}
    return $false
}

if (Test-NodeBinaryMeetsMinimum $portableNodeExe) {
    $nodeExe = $portableNodeExe
    $npmCmd = $portableNpmCmd
    Write-InstallLog "Using bundled portable Node.js runtime at .runtime\node ($(& $nodeExe -v))." "OK"
} else {
    $sysNode = Get-Command node -ErrorAction SilentlyContinue
    if ($sysNode -and (Test-NodeBinaryMeetsMinimum $sysNode.Source)) {
        $nodeExe = $sysNode.Source
        $sysNpm = Get-Command npm.cmd -ErrorAction SilentlyContinue
        if (-not $sysNpm) { $sysNpm = Get-Command npm -ErrorAction SilentlyContinue }
        if ($sysNpm) { $npmCmd = $sysNpm.Source }
        Write-InstallLog "Using system Node.js ($(& $nodeExe -v))." "OK"
    }
}

function Download-WithRetries([string]$url, [string]$destPath, [int]$maxRetries = 3) {
    for ($attempt = 1; $attempt -le $maxRetries; $attempt++) {
        try {
            Write-InstallLog "Downloading $url (attempt $attempt/$maxRetries)..."
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $url -OutFile $destPath -UseBasicParsing -TimeoutSec 120
            if (Test-Path $destPath) { return }
        } catch {
            Write-InstallLog "Download attempt $attempt failed: $($_.Exception.Message)" "WARN"
            if ($attempt -eq $maxRetries) { throw }
            Start-Sleep -Seconds (2 * $attempt)
        }
    }
}

if (-not $nodeExe) {
    Save-InstallCheckpoint "downloading_portable_node"
    $arch = if ([Environment]::Is64BitOperatingSystem) { "x64" } else { "x86" }
    $nodeDistBase = "https://nodejs.org/dist/latest-v22.x"
    $tmpDir = Join-Path $repoRoot ".runtime\tmp"
    if (-not (Test-Path $tmpDir)) { New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null }

    $shasumFile = Join-Path $tmpDir "SHASUMS256.txt"
    Download-WithRetries "$nodeDistBase/SHASUMS256.txt" $shasumFile 3

    $zipPattern = "node-v22\.\d+\.\d+-win-$arch\.zip"
    $shaLine = Get-Content $shasumFile | Where-Object { $_ -match "^([0-9a-fA-F]{64})\s+($zipPattern)$" } | Select-Object -First 1
    if (-not $shaLine) {
        throw "Could not resolve official Node.js 22 LTS Windows $arch archive from SHASUMS256.txt."
    }
    $shaLine -match "^([0-9a-fA-F]{64})\s+($zipPattern)$" | Out-Null
    $expectedHash = $Matches[1].ToLowerInvariant()
    $zipName = $Matches[2]
    $zipPath = Join-Path $tmpDir $zipName
    $extractRoot = Join-Path $tmpDir "extract"

    Download-WithRetries "$nodeDistBase/$zipName" $zipPath 3

    $actualHash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
        throw "SHA-256 verification failed for $zipName (expected $expectedHash, got $actualHash)."
    }
    Write-InstallLog "Verified SHA-256 checksum for $zipName." "OK"

    if (Test-Path $extractRoot) { Remove-Item $extractRoot -Recurse -Force }
    Expand-Archive -Path $zipPath -DestinationPath $extractRoot -Force
    $innerDir = Get-ChildItem -Path $extractRoot -Directory | Select-Object -First 1
    if (-not $innerDir) { throw "Extracted Node.js archive appears empty." }

    if (Test-Path $portableNodeDir) { Remove-Item $portableNodeDir -Recurse -Force }
    Move-Item -Path $innerDir.FullName -Destination $portableNodeDir
    Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue

    $nodeExe = $portableNodeExe
    $npmCmd = $portableNpmCmd
    Write-InstallLog "Portable Node.js $(& $nodeExe -v) installed into .runtime\node." "OK"
}

$env:Path = "$(Split-Path -Parent $nodeExe);$env:Path"
Save-InstallCheckpoint "runtime_ready"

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
    return $preferred
}

# 3. Create .env safely without ever overwriting existing user secrets, keys, or settings on upgrades
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    $secretKey = New-RandomHex 32
    $sessionSecret = New-RandomHex 24
    $appPort = Find-AvailableAppPort 3017
    if ($appPort -ne 3017) {
        Write-InstallLog "Port 3017 is already in use; assigning localhost port $appPort for this instance." "WARN"
    }

    $tzPrompt = "Asia/Singapore"
    if (-not $Silent) {
        $tzInput = Read-Host "Default time zone [Asia/Singapore] (examples: Asia/Kolkata, Asia/Kuala_Lumpur, Australia/Sydney)"
        if (-not [string]::IsNullOrWhiteSpace($tzInput)) { $tzPrompt = $tzInput.Trim() }
    }

    $content = Get-Content ".env" -Raw
    $content = $content -replace 'APP_PORT="3017"', "APP_PORT=`"$appPort`""
    $content = $content -replace 'APP_URL="http://127\.0\.0\.1:3017"', "APP_URL=`"http://127.0.0.1:$appPort`""
    $content = $content -replace 'GOOGLE_OAUTH_REDIRECT_URI="http://127\.0\.0\.1:3017/api/oauth/google/callback"', "GOOGLE_OAUTH_REDIRECT_URI=`"http://127.0.0.1:$appPort/api/oauth/google/callback`""
    $content = $content -replace 'CAREER_OS_SECRET_KEY=""', "CAREER_OS_SECRET_KEY=`"$secretKey`""
    $content = $content -replace 'SESSION_SECRET=""', "SESSION_SECRET=`"$sessionSecret`""
    $content = $content -replace 'CAREER_OS_TIMEZONE="Asia/Singapore"', "CAREER_OS_TIMEZONE=`"$tzPrompt`""
    $content = $content -replace 'POSTGRES_HOST=".*"', 'POSTGRES_HOST=""'
    $content = $content -replace 'DATABASE_URL=".*"', 'DATABASE_URL=""'
    if ($content -notmatch '(?m)^HOST=') {
        $content = $content.TrimEnd() + "`r`n" + 'HOST="127.0.0.1"'
    }
    if ($content -notmatch '(?m)^PORT=') {
        $content = $content.TrimEnd() + "`r`nPORT=`"$appPort`"`r`nNODE_ENV=`"production`"`r`n"
    }
    Set-Content ".env" $content -Encoding UTF8
    Write-InstallLog "Generated local SQLite .env (127.0.0.1:$appPort, random AES-256 key, user data stored in data\career-os.db)." "OK"
} else {
    Write-InstallLog "Existing .env preserved cleanly (database, uploaded resumes, encryption keys, and settings untouched)." "OK"
}

Save-InstallCheckpoint "env_configured"

# 4. Self-contained prebuilt check — skip downloads/builds completely when bundled runtime & prod dependencies are present
$hasBundledRuntime = Test-Path ".runtime\node\node.exe"
$hasPrebuiltUi = Test-Path "dist\index.html"
$hasPrebuiltServer = Test-Path "dist-server\server.mjs"
$hasProdDeps = (Test-Path "node_modules\express\package.json") -and (Test-Path "node_modules\dotenv\package.json")

if ($hasPrebuiltUi -and $hasPrebuiltServer -and $hasProdDeps) {
    Write-InstallLog "Verified self-contained production bundle (dist/ + dist-server/ + node_modules/). Offline setup ready." "OK"
} else {
    if (-not $npmCmd -or -not (Test-Path $npmCmd)) {
        throw "Offline production dependencies missing and npm could not be located."
    }
    Write-InstallLog "Installing production Node.js dependencies (source fallback)..."
    if (Test-Path "package-lock.json") {
        & $npmCmd ci --no-audit --no-fund
    } else {
        & $npmCmd install --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed (see $logFile)." }

    Write-InstallLog "Building Career OS production UI bundle..."
    & $npmCmd run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed (see $logFile)." }

    if (Test-Path "node_modules\.bin\esbuild.cmd") {
        Write-InstallLog "Bundling Career OS backend server..."
        & $npmCmd run build:server
    }
}

Save-InstallCheckpoint "build_complete"

# 5. Start Career OS locally and verify health (unless deferred by Inno Setup postinstall checkbox via -NoLaunch)
if (-not $NoLaunch) {
    & "$PSScriptRoot\start-local.ps1"
    Save-InstallCheckpoint "service_started"
} else {
    Write-InstallLog "First-run directories and encryption keys prepared; server launch deferred to Finish screen." "OK"
}

# 6. Create Desktop and Start Menu shortcuts cleanly
if (-not $SkipShortcuts) {
    $createShortcuts = $true
    if (-not $Silent) {
        $shortcutAnswer = Read-Host "Create Desktop and Start Menu shortcuts for Career OS? (Y/n)"
        if ($shortcutAnswer -match '^[Nn]') { $createShortcuts = $false }
    }
    if ($createShortcuts) {
        $ws = New-Object -ComObject WScript.Shell
        $launcherPath = (Resolve-Path "deploy\windows\CareerOS-Local-Launcher.bat").Path
        $uninstallScript = (Resolve-Path "deploy\windows\Uninstall-CareerOS.ps1").Path

        $desktop = [Environment]::GetFolderPath("Desktop")
        $sc = $ws.CreateShortcut("$desktop\Career OS.lnk")
        $sc.TargetPath = $launcherPath
        $sc.WorkingDirectory = $repoRoot
        $sc.Description = "Career OS by SRP AI LABS (Local Private Edition)"
        $sc.Save()

        $startMenuDir = Join-Path ([Environment]::GetFolderPath("Programs")) "Career OS"
        if (-not (Test-Path $startMenuDir)) { New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null }

        $smLaunch = $ws.CreateShortcut("$startMenuDir\Career OS.lnk")
        $smLaunch.TargetPath = $launcherPath
        $smLaunch.WorkingDirectory = $repoRoot
        $smLaunch.Description = "Launch Career OS"
        $smLaunch.Save()

        $smUninstall = $ws.CreateShortcut("$startMenuDir\Uninstall Career OS (Keep Data).lnk")
        $smUninstall.TargetPath = "powershell.exe"
        $smUninstall.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$uninstallScript`""
        $smUninstall.WorkingDirectory = $repoRoot
        $smUninstall.Description = "Uninstall Career OS while preserving database, resumes, and .env"
        $smUninstall.Save()

        $smErase = $ws.CreateShortcut("$startMenuDir\Uninstall Career OS (Erase All Personal Data).lnk")
        $smErase.TargetPath = "powershell.exe"
        $smErase.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$uninstallScript`" -RemoveUserData"
        $smErase.WorkingDirectory = $repoRoot
        $smErase.Description = "Uninstall Career OS and permanently erase database, resumes, backups, and .env"
        $smErase.Save()

        Write-InstallLog "Created Desktop and Start Menu shortcuts under $startMenuDir." "OK"
    }
}

Save-InstallCheckpoint "completed" "SUCCEEDED"
Write-InstallLog "Career OS setup completed cleanly! Logs saved to $logFile" "OK"
