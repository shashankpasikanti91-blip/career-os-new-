$ErrorActionPreference = "Stop"

Write-Host "=== Career OS Container Status ===" -ForegroundColor Cyan
docker compose ps

$portLine = docker compose port career-os-app 3000 2>$null
if ($portLine) {
    $appUrl = "http://$($portLine.Trim())"
    Write-Host "Local URL: $appUrl" -ForegroundColor Green
    try {
        $health = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 3
        Write-Host "Database Engine: $($health.database.engine) | Healthy: $($health.database.ok)" -ForegroundColor Green
    } catch {
        Write-Warning "App port mapped at $appUrl, health endpoint not responding yet."
    }
} else {
    Write-Host "Career OS is currently stopped." -ForegroundColor Yellow
}
