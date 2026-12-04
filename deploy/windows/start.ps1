$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
    Write-Error ".env file not found. Run .\deploy\windows\install.ps1 first."
}

docker compose up -d
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to start Career OS containers." }

$portLine = docker compose port career-os-app 3000 2>$null
if (-not $portLine) {
    Write-Error "Could not resolve localhost port for career-os-app (check APP_PORT in .env)."
}

$appUrl = "http://$($portLine.Trim())"
for ($i = 0; $i -lt 20; $i++) {
    try {
        $resp = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 2
        if ($resp.ok -eq $true) { break }
    } catch {}
    Start-Sleep -Seconds 1
}

Write-Host "Career OS running at $appUrl" -ForegroundColor Green
Start-Process $appUrl
