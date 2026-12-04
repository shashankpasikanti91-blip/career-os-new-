$ErrorActionPreference = "Stop"

if (-not (Test-Path "backups")) { New-Item -ItemType Directory -Path "backups" -Force | Out-Null }
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$dbFile = Join-Path (Get-Location).Path "data\career-os.db"

if (-not (Test-Path $dbFile)) {
    Write-Error "SQLite database not found at $dbFile."
}

$destFile = Join-Path (Get-Location).Path "backups\career-os-sqlite-$ts.db"
Copy-Item $dbFile $destFile -Force
Write-Host "Saved SQLite database snapshot: $destFile" -ForegroundColor Green

foreach ($ext in @("-wal", "-shm")) {
    if (Test-Path "$dbFile$ext") {
        Copy-Item "$dbFile$ext" "$destFile$ext" -Force
    }
}
Write-Host "For zero-credential portable backups, you can also export 22-table JSON inside Settings -> Database & Backups." -ForegroundColor Cyan
