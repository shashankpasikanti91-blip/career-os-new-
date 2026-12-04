$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

$pidFile = Join-Path $repoRoot "data\career-os-local.pid"
$stoppedAny = $false

if (Test-Path $pidFile) {
    $pidText = (Get-Content $pidFile -Raw).Trim()
    if ($pidText -match '^\d+$') {
        $targetPid = [int]$pidText
        Write-Host "Stopping Career OS (Local SQLite) process tree (PID: $targetPid)..." -ForegroundColor Yellow
        try {
            & taskkill /PID $targetPid /T /F 2>$null | Out-Null
            $stoppedAny = $true
        } catch {}
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

# Also ensure no stray bundled node.exe running from this install directory holds locks during upgrade/uninstall
try {
    $escapedRoot = [regex]::Escape($repoRoot)
    $strays = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match $escapedRoot -or $_.ExecutablePath -match $escapedRoot }
    foreach ($proc in $strays) {
        Write-Host "Stopping Career OS background Node process (PID: $($proc.ProcessId))..." -ForegroundColor Yellow
        Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
        $stoppedAny = $true
    }
} catch {}

if (-not $stoppedAny) {
    Write-Host "No active Career OS local server process found." -ForegroundColor Yellow
} else {
    Start-Sleep -Milliseconds 400
    Write-Host "Career OS (Local SQLite) stopped cleanly. Your SQLite database remains intact at data\career-os.db." -ForegroundColor Green
}
