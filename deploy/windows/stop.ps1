$ErrorActionPreference = "Stop"

Write-Host "Stopping Career OS containers cleanly (data volumes preserved)..." -ForegroundColor Yellow
docker compose stop
Write-Host "Career OS stopped. Your PostgreSQL database and uploaded resumes remain intact in Docker volumes." -ForegroundColor Green
