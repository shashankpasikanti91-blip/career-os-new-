@echo off
cd /d "%~dp0\..\.."
powershell -ExecutionPolicy Bypass -File "deploy\windows\start-local.ps1"
if errorlevel 1 (
    echo.
    echo Career OS (Local SQLite) encountered an error starting. Press any key to close...
    pause >nul
)
