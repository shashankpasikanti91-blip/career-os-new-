$ErrorActionPreference = "Stop"

Write-Host "=== Career OS Safe Update ===" -ForegroundColor Cyan
& "$PSScriptRoot\backup.ps1"

if (Test-Path ".git") {
    Write-Host "Pulling latest updates from Git..." -ForegroundColor Cyan
    git pull
}

Write-Host "Rebuilding and restarting Career OS containers..." -ForegroundColor Cyan
docker compose build
docker compose up -d
& "$PSScriptRoot\status.ps1"
