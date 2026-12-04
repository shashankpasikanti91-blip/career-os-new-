@echo off
setlocal
title Career OS Setup - SRP AI LABS
cd /d "%~dp0\..\.."
echo ============================================================================
echo   Career OS by SRP AI LABS - Easy Windows 11 Setup
echo   No Docker, PostgreSQL, or Git required. Data stays local on this PC.
echo ============================================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "deploy\windows\install-local.ps1" %*
if errorlevel 1 (
    echo.
    echo Setup encountered an issue. Check data\logs\install-*.log for details.
    pause
    exit /b 1
)
echo.
echo Career OS setup finished successfully.
pause
