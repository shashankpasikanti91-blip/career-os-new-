$ErrorActionPreference = "Stop"

if (-not (Test-Path "backups")) { New-Item -ItemType Directory -Path "backups" | Out-Null }
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

$dbUser = "career_os"
$dbName = "career_os"
if (Test-Path ".env") {
    Get-Content ".env" | ForEach-Object {
        if ($_ -match '^POSTGRES_USER="?([^"]+)"?$') { $dbUser = $matches[1] }
        if ($_ -match '^POSTGRES_DB="?([^"]+)"?$') { $dbName = $matches[1] }
    }
}

$sqlFile = "backups\career-os-pg-$stamp.sql"
Write-Host "Exporting PostgreSQL 16 dump to $sqlFile ..." -ForegroundColor Cyan
docker compose exec -T career-os-db pg_dump -U $dbUser -d $dbName --clean --if-exists | Out-File -FilePath $sqlFile -Encoding UTF8

$portLine = docker compose port career-os-app 3000 2>$null
if ($portLine) {
    $jsonFile = "backups\career-os-json-$stamp.json"
    $appUrl = "http://$($portLine.Trim())"
    try {
        Invoke-WebRequest -Uri "$appUrl/api/backup/export" -OutFile $jsonFile -TimeoutSec 15
        Write-Host "Saved JSON snapshot to $jsonFile" -ForegroundColor Green
    } catch {
        Write-Warning "JSON snapshot skipped (if Passcode Lock is active, export JSON inside Settings UI)."
    }
}

Write-Host "Backup complete: $sqlFile" -ForegroundColor Green
