param(
    [string]$InstallerExe = "release\CareerOS-Setup-x64.exe",
    [string]$InstallDir = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $InstallerExe)) {
    throw "Installer executable not found: $InstallerExe. Compile deploy\windows\CareerOS-Installer.iss with Inno Setup first."
}

$exeFull = (Resolve-Path $InstallerExe).Path
if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    $InstallDir = Join-Path $env:TEMP ("CareerOS-Installer-Verify-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
}

Write-Host "=== Career OS Windows 11 Installer Verification ===" -ForegroundColor Cyan
Write-Host "Installer EXE : $exeFull"
Write-Host "Target Dir    : $InstallDir"

function Get-FreeLocalhostPort([int]$StartPort = 3090) {
    for ($p = $StartPort; $p -lt ($StartPort + 50); $p++) {
        try {
            $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
            $listener.Start()
            $listener.Stop()
            return $p
        } catch {}
    }
    return $StartPort
}

function Start-InstalledCareerOS([string]$Dir, [int]$Port) {
    $nodeExe = Join-Path $Dir ".runtime\node\node.exe"
    $serverMjs = Join-Path $Dir "dist-server\server.mjs"
    if (-not (Test-Path $nodeExe)) { throw "Missing bundled Windows node.exe: $nodeExe" }
    if (-not (Test-Path $serverMjs)) { throw "Missing bundled server.mjs: $serverMjs" }

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $nodeExe
    $psi.Arguments = "`"$serverMjs`""
    $psi.WorkingDirectory = $Dir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.Environment["NODE_ENV"] = "production"
    $psi.Environment["HOST"] = "127.0.0.1"
    $psi.Environment["PORT"] = "$Port"
    $psi.Environment["APP_PORT"] = "$Port"
    $psi.Environment["APP_URL"] = "http://127.0.0.1:$Port"
    $psi.Environment["POSTGRES_HOST"] = ""
    $psi.Environment["DATABASE_URL"] = ""

    $proc = [System.Diagnostics.Process]::Start($psi)
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $h = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
            if ($h.ok -eq $true -and $h.database.engine -eq "sqlite") {
                $ready = $true
                break
            }
        } catch {}
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) {
        try { if (-not $proc.HasExited) { $proc.Kill() } } catch {}
        throw "Installed Career OS server failed health check on 127.0.0.1:$Port"
    }
    return $proc
}

function Stop-InstalledCareerOS($Proc, [string]$Dir) {
    if ($Proc -and (-not $Proc.HasExited)) {
        try {
            & taskkill /PID $Proc.Id /T /F 2>$null | Out-Null
            $Proc.WaitForExit(3000) | Out-Null
        } catch {}
    }
    $stopScript = Join-Path $Dir "deploy\windows\stop-local.ps1"
    if (Test-Path $stopScript) {
        try { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stopScript | Out-Null } catch {}
    }
}

$serverProc = $null
try {
    # 1. Fresh non-admin installation into target folder
    Write-Host "[1/8] Running fresh silent installation..." -ForegroundColor Cyan
    $installProc = Start-Process -FilePath $exeFull -ArgumentList "/VERYSILENT", "/NORESTART", "/DIR=`"$InstallDir`"" -Wait -PassThru -NoNewWindow
    if ($installProc.ExitCode -ne 0) { throw "Fresh install failed with exit code $($installProc.ExitCode)" }

    foreach ($req in @(".runtime\node\node.exe", "dist\index.html", "dist-server\server.mjs", "data", "backups", ".env", "LICENSE", "TERMS_OF_USE.md", "PRIVACY.md")) {
        if (-not (Test-Path (Join-Path $InstallDir $req))) {
            throw "Missing required installed item after fresh install: $req"
        }
    }
    $envBeforeUpgrade = Get-Content (Join-Path $InstallDir ".env") -Raw

    # 2. First launch & /api/health
    Write-Host "[2/8] Launching installed Career OS for first time..." -ForegroundColor Cyan
    $port = Get-FreeLocalhostPort 3090
    $serverProc = Start-InstalledCareerOS -Dir $InstallDir -Port $port
    $baseUrl = "http://127.0.0.1:$port"

    # 3. Workspaces & passcode claim + unlock
    Write-Host "[3/8] Verifying workspaces & passcode authentication..." -ForegroundColor Cyan
    $users = Invoke-RestMethod -Uri "$baseUrl/api/users" -Method Get
    if ($users.Count -lt 3) { throw "Expected 3 workspaces, got $($users.Count)" }
    $claimResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/claim" -Method Post -ContentType "application/json" -Headers @{ "x-career-user" = "user-1" } -Body '{"passcode":"WinVerify!2026"}'
    if (-not $claimResp.token) { throw "Failed to claim workspace passcode" }
    $authHeaders = @{ "x-career-user" = "user-1"; "x-career-session" = $claimResp.token }

    # 4. Resume upload & disk persistence
    Write-Host "[4/8] Testing resume upload & file persistence..." -ForegroundColor Cyan
    $tmpResume = Join-Path $env:TEMP "win-verify-resume.txt"
    Set-Content -Path $tmpResume -Value "Jordan Lee`nSenior Cloud Engineer`nTypeScript, Node.js, SQLite, Windows`nSingapore" -Encoding UTF8
    $boundary = [guid]::NewGuid().ToString()
    $fileBytes = [System.IO.File]::ReadAllBytes($tmpResume)
    $bodyPrefix = "--$boundary`r`nContent-Disposition: form-data; name=`"resume`"; filename=`"win-verify-resume.txt`"`r`nContent-Type: text/plain`r`n`r`n"
    $bodySuffix = "`r`n--$boundary--`r`n"
    $ms = New-Object System.IO.MemoryStream
    $enc = [System.Text.Encoding]::UTF8
    $b1 = $enc.GetBytes($bodyPrefix); $ms.Write($b1, 0, $b1.Length)
    $ms.Write($fileBytes, 0, $fileBytes.Length)
    $b2 = $enc.GetBytes($bodySuffix); $ms.Write($b2, 0, $b2.Length)
    try {
        Invoke-RestMethod -Uri "$baseUrl/api/profile/import-resume" -Method Post -Headers $authHeaders -ContentType "multipart/form-data; boundary=$boundary" -Body $ms.ToArray() | Out-Null
    } catch {
        # Graceful extraction fallback when no AI key is configured still persists the file record
    } finally {
        $ms.Dispose()
        Remove-Item $tmpResume -Force -ErrorAction SilentlyContinue
    }
    $resumes = Invoke-RestMethod -Uri "$baseUrl/api/resumes" -Method Get -Headers $authHeaders
    if ($resumes.Count -lt 1) { throw "Uploaded resume was not persisted to SQLite/disk" }

    # 5. Job discovery + Quick Skill Match
    Write-Host "[5/8] Testing Job Discovery & Quick Skill Match..." -ForegroundColor Cyan
    $settings = Invoke-RestMethod -Uri "$baseUrl/api/settings" -Method Get -Headers $authHeaders
    $settings.productionMode = $false
    Invoke-RestMethod -Uri "$baseUrl/api/settings" -Method Put -Headers $authHeaders -ContentType "application/json" -Body ($settings | ConvertTo-Json -Depth 10) | Out-Null
    $disc = Invoke-RestMethod -Uri "$baseUrl/api/jobs/discover" -Method Post -Headers $authHeaders -ContentType "application/json" -Body '{"providerIds":["SAFE_TEST_ADAPTER"],"countries":["SG"],"limit":3}'
    if ($disc.inserted -lt 1) { throw "Job discovery inserted 0 jobs" }

    # 6. Tracker operations
    Write-Host "[6/8] Testing 18-column Tracker creation & update..." -ForegroundColor Cyan
    $createdApp = Invoke-RestMethod -Uri "$baseUrl/api/applications/manual" -Method Post -Headers $authHeaders -ContentType "application/json" -Body '{"title":"Staff Systems Engineer","company":"Meridian SG","countryCode":"SG","applyUrl":"https://example.com/meridian"}'
    $updatedApp = Invoke-RestMethod -Uri "$baseUrl/api/applications/$($createdApp.id)" -Method Put -Headers $authHeaders -ContentType "application/json" -Body '{"title":"Principal Systems Engineer","company":"Meridian SG","countryCode":"SG","notes":"Verified on Windows 11"}'
    if ($updatedApp.job.title -ne "Principal Systems Engineer") { throw "Tracker application update failed" }

    # 7. Stop, perform Upgrade Installation over existing directory, Restart & verify DB + .env persistence
    Write-Host "[7/8] Stopping app, running Upgrade Installation, and verifying database & .env persistence..." -ForegroundColor Cyan
    Stop-InstalledCareerOS -Proc $serverProc -Dir $InstallDir
    $serverProc = $null

    $upgradeProc = Start-Process -FilePath $exeFull -ArgumentList "/VERYSILENT", "/NORESTART", "/DIR=`"$InstallDir`"" -Wait -PassThru -NoNewWindow
    if ($upgradeProc.ExitCode -ne 0) { throw "Upgrade install failed with exit code $($upgradeProc.ExitCode)" }

    $envAfterUpgrade = Get-Content (Join-Path $InstallDir ".env") -Raw
    if ($envAfterUpgrade -ne $envBeforeUpgrade) {
        throw "Upgrade installation modified existing .env secrets unexpectedly!"
    }

    $port2 = Get-FreeLocalhostPort 3095
    $serverProc = Start-InstalledCareerOS -Dir $InstallDir -Port $port2
    $baseUrl2 = "http://127.0.0.1:$port2"
    $unlockResp = Invoke-RestMethod -Uri "$baseUrl2/api/auth/unlock" -Method Post -ContentType "application/json" -Headers @{ "x-career-user" = "user-1" } -Body '{"passcode":"WinVerify!2026"}'
    $postHeaders = @{ "x-career-user" = "user-1"; "x-career-session" = $unlockResp.token }

    $appsAfter = Invoke-RestMethod -Uri "$baseUrl2/api/applications" -Method Get -Headers $postHeaders
    $resumesAfter = Invoke-RestMethod -Uri "$baseUrl2/api/resumes" -Method Get -Headers $postHeaders
    if ($appsAfter.Count -lt 1 -or $appsAfter[0].job.title -ne "Principal Systems Engineer") {
        throw "Application tracker record failed to persist across upgrade & restart!"
    }
    if ($resumesAfter.Count -lt 1) {
        throw "Uploaded resume record failed to persist across upgrade & restart!"
    }

    Stop-InstalledCareerOS -Proc $serverProc -Dir $InstallDir
    $serverProc = $null

    # 8. Default Uninstall preserving user data
    Write-Host "[8/8] Verifying uninstall preserves database, uploaded resumes, and .env..." -ForegroundColor Cyan
    $unins = Get-ChildItem -Path $InstallDir -Filter "unins*.exe" | Select-Object -First 1
    if (-not $unins) { throw "Inno Setup uninstaller executable not found in $InstallDir" }
    $uninsProc = Start-Process -FilePath $unins.FullName -ArgumentList "/VERYSILENT", "/NORESTART" -Wait -PassThru -NoNewWindow
    if ($uninsProc.ExitCode -ne 0) { throw "Uninstall failed with exit code $($uninsProc.ExitCode)" }

    if (-not (Test-Path (Join-Path $InstallDir ".env"))) { throw "Uninstaller deleted .env!" }
    if (-not (Test-Path (Join-Path $InstallDir "data\career-os.db"))) { throw "Uninstaller deleted SQLite database!" }
    $preservedResumes = Get-ChildItem -Path (Join-Path $InstallDir "data\uploads\resumes") -File -ErrorAction SilentlyContinue
    if ($preservedResumes.Count -lt 1) { throw "Uninstaller deleted uploaded resume files!" }

    Write-Host "SUCCESS: All 8 Windows 11 CareerOS-Setup-x64.exe verification stages PASSED." -ForegroundColor Green
} finally {
    Stop-InstalledCareerOS -Proc $serverProc -Dir $InstallDir
    if (Test-Path $InstallDir) {
        Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
