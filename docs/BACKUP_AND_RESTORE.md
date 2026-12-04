# Backup & Restore Guide

Career OS supports two complementary backup mechanisms so you can migrate cleanly or recover from hardware failure.

## 1. Automated Windows 11 Backup (PostgreSQL 16 + JSON)
Run from the project root in PowerShell:
```powershell
.\deploy\windows\backup.ps1
```
This creates inside `backups/` (git-ignored):
- `career-os-pg-<timestamp>.sql` — Full PostgreSQL schema + data dump (`pg_dump --clean --if-exists`)
- `career-os-json-<timestamp>.json` — 22-table portable JSON snapshot (when the workspace is unlocked)

## 2. Restore PostgreSQL Backup on Windows 11
```powershell
.\deploy\windows\restore.ps1 -BackupSqlFile backups\career-os-pg-<timestamp>.sql
```

## 3. UI JSON Export & Restore (`Settings -> Backup & Restore`)
- **JSON Export (`GET /api/backup/export`)**: Exports all 22 non-secret application tables (`users`, `career_profiles`, `jobs`, `match_reports`, `applications`, `application_events`, `email_logs`, `calendar_events`, etc.).
- **Security Guarantee**: `exportFullBackup(true)` explicitly **excludes** `encrypted_credentials`, `auth_config`, and `google_oauth_tokens` so sharing a JSON backup never exposes plaintext or encrypted API keys, passcode hashes, or Gmail/Calendar refresh tokens.
- Keep `.env` (specifically `CAREER_OS_SECRET_KEY`) backed up in your own password manager if migrating PostgreSQL volumes, since encrypted secrets in `encrypted_credentials` and `google_oauth_tokens` depend on `CAREER_OS_SECRET_KEY`.
