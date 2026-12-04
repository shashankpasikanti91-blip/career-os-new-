# Windows 11 Installation Guide (One-Click EXE / Portable SQLite OR Docker + PostgreSQL 16)

> **Where to Download:** Download **`CareerOS-Setup-x64.exe`** (or **`CareerOS-Windows-Portable.zip`**) from GitHub **Releases** or **Actions -> Build Windows 11 Self-Contained Installer -> Artifacts (`CareerOS-Windows-x64-Distribution`)**. Do **not** click `Code -> Download ZIP` unless you want raw source code.

Career OS supports two Windows 11 installation paths:
- **Option A (Beginner Quick Start — No Docker Required): Self-Contained Windows 11 x64 Edition** — Fastest one-click `.exe` or Portable ZIP setup with zero Docker, PostgreSQL, or global Node.js required.
- **Option B (Docker Desktop + PostgreSQL 16)** — Best for multi-workspace concurrency, strong relational integrity, and clean isolated upgrades.

---

## Option B (Advanced): Docker Desktop + PostgreSQL 16

### Prerequisites
1. **Windows 11** with WSL 2 enabled (`wsl --install` if not already set up).
2. **Docker Desktop for Windows** running with the **WSL 2 engine** enabled.
3. Optional: **Git for Windows** to clone/update the repository.

### First-Time Setup
1. Open PowerShell inside your repository folder and run:
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\deploy\windows\install.ps1
   ```
2. The installer validates Docker Desktop, generates a unique `.env` (`APP_PORT=3017`, random `POSTGRES_PASSWORD`, `CAREER_OS_SECRET_KEY`, and `SESSION_SECRET`), builds `career-os-db` (`postgres:16-alpine`) and `career-os-app` (`node:22-alpine`), waits for `/api/health`, opens `http://127.0.0.1:3017`, and offers to create the **Career OS** Desktop shortcut (`deploy\windows\CareerOS-Launcher.bat`).

### Daily Commands (Docker)
| Script | Purpose |
| --- | --- |
| `.\deploy\windows\start.ps1` | Start PostgreSQL 16 + Career OS containers and open the browser |
| `.\deploy\windows\stop.ps1` | Stop containers while preserving all Docker volumes |
| `.\deploy\windows\status.ps1` | Check container status, mapped port, and `/api/health` |
| `.\deploy\windows\update.ps1` | Create pre-update backup, rebuild containers, and verify health |
| `.\deploy\windows\backup.ps1` | Export timestamped PostgreSQL `.sql` dump + optional JSON backup to `backups\` |
| `.\deploy\windows\restore.ps1 -BackupSqlFile backups\<file>.sql` | Restore a PostgreSQL `.sql` dump cleanly |

---

## Option A (Beginner Quick Start — No Docker): Self-Contained Windows 11 x64 Edition

### Prerequisites
- **None required beforehand!** Both **`CareerOS-Setup-x64.exe`** and **`CareerOS-Windows-Portable.zip`** bundle the official SHA-256 verified **Node.js 22 LTS Windows x64 runtime**, pre-installed **production dependencies**, compiled frontend/backend, and embedded **SQLite** database engine.
- Works on standard **non-administrator Windows 11 accounts** (`%LocalAppData%\SRP-AI-LABS\Career-OS`).

### First-Time Setup
1. **Recommended:** Download **`CareerOS-Setup-x64.exe`**, run it, accept the installation, and click **Finish** — Career OS initializes SQLite, generates unique per-PC `.env` encryption keys, configures `127.0.0.1:3017` (or next free port), creates your Desktop shortcut, and opens your browser automatically.
2. **Portable ZIP Alternative:** Extract **`CareerOS-Windows-Portable.zip`** anywhere and double-click **`Setup-CareerOS.cmd`** (at the extracted root or inside `deploy\windows\`), or run in PowerShell:
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\deploy\windows\install-local.ps1
   ```
   *(Inside `deploy\windows\`, users only ever need **`Setup-CareerOS`** to install, **`CareerOS-Local-Launcher`** to start later, and **`Uninstall-CareerOS`** to uninstall.)*

### Daily Commands & Safe Uninstall (Local SQLite)
| Script | Purpose |
| --- | --- |
| `.\deploy\windows\Setup-CareerOS.cmd` | Double-click beginner installer / repair entry point |
| `.\deploy\windows\start-local.ps1` | Start local server (prefers bundled `.runtime\node` & `dist-server\server.mjs`) and open browser |
| `.\deploy\windows\stop-local.ps1` | Stop background local server cleanly (preserves `data\career-os.db`) |
| `.\deploy\windows\backup-local.ps1` | Copy timestamped SQLite snapshot (`data\career-os.db`) into `backups\` |
| `.\deploy\windows\Uninstall-CareerOS.ps1` | Clean uninstall removing shortcuts & runtime while preserving `data\`, `backups\`, and `.env` (pass `-RemoveUserData` to delete data intentionally) |
| `deploy\windows\CareerOS-Installer.iss` | Inno Setup template compiling `CareerOS-Setup-x64.exe` (`iscc deploy\windows\CareerOS-Installer.iss`) |
| `npm run smoke:win` | Run automated Windows smoke & data-preservation verification (`scripts/windows-smoke-test.mjs`) |

### SQLite vs. PostgreSQL 16 Limitations (Local Mode)
- **Single-writer concurrency**: SQLite permits one write transaction at a time (`WAL` mode enabled), whereas PostgreSQL 16 handles concurrent multi-workspace writes and scheduled background jobs without writer lock contention.
- **No `pg_dump` snapshots**: Local backups use `.\deploy\windows\backup-local.ps1` (`data\career-os.db`) or in-app **Settings → Full Data Backup** (22-table JSON).
- **Upgrading later**: You can migrate any existing `data\career-os.db` into PostgreSQL 16 without losing records using:
  ```bash
  npx tsx scripts/migrate-sqlite-to-postgres.ts ./data/career-os.db
  ```

---

## First-Run Setup in the Browser
1. Open `http://127.0.0.1:3017` (or your assigned `APP_PORT`).
2. Acknowledge the **Experimental Testing Disclaimer**.
3. Optionally claim a workspace passcode under **Settings → Workspace Passcode Lock**.
4. Configure **Google OAuth** once per installation (see [`GOOGLE_OAUTH_SETUP.md`](./GOOGLE_OAUTH_SETUP.md)) and any optional AI / Job API keys in **Settings → API Keys**.

## Troubleshooting
- **`Docker Desktop is not running`**: Start Docker Desktop and wait for the green engine status before re-running `start.ps1`.
- **Node version error in `install-local.ps1`**: Install Node.js 22+ from <https://nodejs.org/> and open a fresh PowerShell window.
- **Port `3017` conflict**: Edit `APP_PORT`, `PORT`, `APP_URL`, and `GOOGLE_OAUTH_REDIRECT_URI` in `.env`, then restart with `stop.ps1`/`start.ps1` or `stop-local.ps1`/`start-local.ps1`.
- **Local SQLite server logs**: Inspect `data\logs\local-server.log` and `data\logs\local-server.err.log` (never share `.env` or secret values).
