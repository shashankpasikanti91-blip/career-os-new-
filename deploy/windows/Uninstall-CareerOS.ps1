param(
    [switch]$RemoveUserData,
    [switch]$Silent
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

Write-Host "=== Career OS Uninstaller (SRP AI LABS) ===" -ForegroundColor Yellow

$stopScript = Join-Path $PSScriptRoot "stop-local.ps1"
if (Test-Path $stopScript) {
    try { & $stopScript } catch {}
}

$desktop = [Environment]::GetFolderPath("Desktop")
if (-not [string]::IsNullOrWhiteSpace($desktop)) {
    $desktopShortcut = Join-Path $desktop "Career OS.lnk"
    $legacyShortcut = Join-Path $desktop "Career OS (Local SQLite).lnk"
    foreach ($lnk in @($desktopShortcut, $legacyShortcut)) {
        if (Test-Path $lnk) {
            Remove-Item $lnk -Force -ErrorAction SilentlyContinue
            Write-Host "Removed shortcut: $lnk"
        }
    }
}

$programsDir = [Environment]::GetFolderPath("Programs")
if (-not [string]::IsNullOrWhiteSpace($programsDir)) {
    $startMenuDir = Join-Path $programsDir "Career OS"
    if (Test-Path $startMenuDir) {
        Remove-Item $startMenuDir -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host "Removed Start Menu folder: $startMenuDir"
    }
}

foreach ($dirName in @(".runtime", "dist", "dist-server", "node_modules")) {
    $targetPath = Join-Path $repoRoot $dirName
    if (Test-Path $targetPath) {
        Remove-Item $targetPath -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host "Removed application runtime/build folder: $dirName"
    }
}

$doRemoveData = $false
if ($RemoveUserData) {
    if ($Silent) {
        $doRemoveData = $true
    } else {
        Write-Host ""
        Write-Host "WARNING: You selected complete personal data removal." -ForegroundColor Red
        $confirm = Read-Host "Type ERASE to permanently delete your database (data\career-os.db), uploaded resumes, backups, and .env keys (press Enter to preserve data)"
        if ($confirm -eq "ERASE") {
            $doRemoveData = $true
        } else {
            Write-Host "Confirmation not entered — preserving all user data." -ForegroundColor Cyan
        }
    }
}

if ($doRemoveData) {
    Write-Host "Removing local user data, backups, and .env as explicitly confirmed..." -ForegroundColor Red
    foreach ($p in @("data", "backups", ".env")) {
        $full = Join-Path $repoRoot $p
        for ($try = 0; $try -lt 5 -and (Test-Path $full); $try++) {
            try {
                Remove-Item $full -Recurse -Force -ErrorAction Stop
            } catch {
                Start-Sleep -Milliseconds 250
            }
        }
    }
    Write-Host "Local Career OS runtime and personal data removed cleanly." -ForegroundColor Green
} else {
    Write-Host "Career OS application runtime and shortcuts removed cleanly." -ForegroundColor Green
    Write-Host "PRESERVED your personal data (SQLite database, resumes, backups, .env encryption keys) in:" -ForegroundColor Cyan
    Write-Host "  $repoRoot\data"
    Write-Host "  $repoRoot\backups"
    Write-Host "  $repoRoot\.env"
    Write-Host "To erase personal data intentionally, run with -RemoveUserData."
}
