# Career OS — Production & Local Deployment Guide

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)

Career OS is an intelligent career management platform by SRP AI LABS and runs identically from one codebase in two modes:
1. **Docker Desktop + PostgreSQL 16** (recommended production setup on `APP_PORT=3017`).
2. **Local Node.js 22+ & Embedded SQLite** (zero-Docker single-user desktop setup on `APP_PORT=3017`).

## Architecture Summary
- **PostgreSQL 16 Engine (Docker Compose)**: `career-os-db` (`postgres:16-alpine`, `512m` RAM cap) on an internal Docker network (`5432` stays private). Full schema in `deploy/postgres-schema.sql` covers 26 user-scoped tables including `users`, `job_source_runs`, `raw_job_records`, `job_source_observations`, `job_merge_candidates`, `shortlist_decisions`, `application_attempts`, `ai_usage_logs`, `ai_analysis_cache`, `encrypted_credentials`, `google_oauth_tokens`, and `drive_document_links`.
- **Embedded SQLite Engine (Local Node 22+)**: Uses `node:sqlite` (`WAL` mode + foreign keys) stored at `data/career-os.db` when both `POSTGRES_HOST` and `DATABASE_URL` are empty.
- **Multi-User Workspace Isolation**: Supports 3 isolated workspaces (`user-1`, `user-2`, `user-3`) with per-workspace career profiles, discovery feeds, single 18-column Application Trackers, encrypted API keys, Google OAuth tokens, and optional workspace passcode locks.
- **Loopback Binding & Standard Port**: Docker Compose binds `127.0.0.1:${APP_PORT:-3017}:3000`; native Windows scripts set `PORT` and `APP_PORT` to `3017` (or the next free localhost port).
- **Fail-Loud Safety**: Whenever `POSTGRES_HOST` or `DATABASE_URL` is configured, Career OS connects strictly to PostgreSQL and stops startup cleanly if PostgreSQL is unreachable rather than silently falling back to SQLite.

## Docker vs. Local SQLite Comparison & Limitations

| Capability | Docker + PostgreSQL 16 (`install.ps1`) | No-Docker Embedded SQLite (`install-local.ps1`) |
| --- | --- | --- |
| Required prerequisites | Docker Desktop (WSL 2) | Node.js 22+ only |
| Concurrency & locking | Full multi-connection row locking across parallel schedules | Single-writer lock (`WAL` mode); keep heavy background schedules serialized |
| Backup tooling | `pg_dump` `.sql` + 22-table JSON (`backup.ps1`) | File snapshot (`backup-local.ps1`) + 22-table JSON |
| Multi-user isolation | Strong DB isolation across 3 workspaces | Supported cleanly for solo/household desktop use |
| Resource footprint | ~3 GB WSL2 recommendation on 8 GB Windows 11 machines | ~150–250 MB Node process |

## Recommended Windows 11 Memory Configuration (8 GB RAM + Docker Desktop)
Create or edit `%UserProfile%\.wslconfig` before installing if running alongside other WSL 2 apps:
```ini
[wsl2]
memory=3GB
swap=2GB
```

## Credential Encryption, Windows DPAPI & OAuth Modes
- **AES-256-GCM Server Key**: Every installation receives a random 64-hex `CAREER_OS_SECRET_KEY` encrypting `OPENROUTER`, `OPENAI`, `GEMINI`, `JSEARCH`, `ADZUNA`, `APIFY`, `SEEK_PARTNER`, `OCR`, and `GOOGLE_CLIENT` credentials in `encrypted_credentials` and OAuth tokens in `google_oauth_tokens`. Plaintext secrets are never returned by APIs or included in backups.
- **Windows DPAPI (Native Windows Mode)**: On native Windows deployments, store `CAREER_OS_SECRET_KEY` safely under user-scoped Windows permissions / DPAPI protection.
- **Google OAuth Testing Mode & Desktop Loopback OAuth**:
  - Enable Gmail (`gmail.readonly`, `gmail.modify`, `gmail.compose`, `gmail.send`), Calendar (`calendar.events`), Drive (`drive.file`), and Docs (`documents`) in Google Cloud Console.
  - While in **Testing Mode**, register each operator Gmail under **Audience → Test users** (refresh tokens expire every 7 days until verified/published).
  - For standalone local setups, register `http://127.0.0.1:3017/api/oauth/google/callback` (matching your `APP_PORT`) as an authorized redirect URI.

## No-Docker Quick Start (Windows 11)
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\deploy\windows\install-local.ps1
```
Stop anytime with `.\deploy\windows\stop-local.ps1`, start with `.\deploy\windows\start-local.ps1` (or double-click `deploy\windows\CareerOS-Local-Launcher.bat`), and back up `data\career-os.db` with `.\deploy\windows\backup-local.ps1`.

## Migrating Existing SQLite Data (`./data/career-os.db`) to PostgreSQL 16
```bash
npx tsx scripts/migrate-sqlite-to-postgres.ts ./data/career-os.db
```
All primary keys, `user_id` workspace partitions, JSON payloads, and PostgreSQL `SERIAL` sequences (`setval`) are preserved idempotently.

## Backup, Restore & Safe Updates (Docker)
- **Backup**: `.\deploy\windows\backup.ps1` creates timestamped PostgreSQL dumps and full JSON snapshots in `backups\`.
- **Restore PostgreSQL**: `.\deploy\windows\restore.ps1 -BackupSqlFile backups\career-os-pg-YYYYMMDD-HHMMSS.sql`
- **Update safely**: `.\deploy\windows\update.ps1` creates an automatic pre-update backup, pulls updates, rebuilds containers, and verifies `/api/health`.
