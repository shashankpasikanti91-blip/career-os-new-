param(
    [Parameter(Mandatory = $true)]
    [string]$BackupSqlFile
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupSqlFile)) {
    Write-Error "Backup file not found: $BackupSqlFile"
}

$dbUser = "career_os"
$dbName = "career_os"
if (Test-Path ".env") {
    Get-Content ".env" | ForEach-Object {
        if ($_ -match '^POSTGRES_USER="?([^"]+)"?$') { $dbUser = $matches[1] }
        if ($_ -match '^POSTGRES_DB="?([^"]+)"?$') { $dbName = $matches[1] }
    }
}

Write-Host "Restoring PostgreSQL backup from $BackupSqlFile ..." -ForegroundColor Yellow
Get-Content $BackupSqlFile -Raw | docker compose exec -T career-os-db psql -U $dbUser -d $dbName
Write-Host "Restore complete! Restarting app container..." -ForegroundColor Cyan
docker compose restart career-os-app
Write-Host "Career OS restored cleanly." -ForegroundColor Green
