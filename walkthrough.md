# Career OS Public Release Audit & Engineering Walkthrough

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)

This walkthrough summarizes the security audit, brand hierarchy alignment (**SRP AI LABS** -> **Career OS**), AGPL-3.0 & ownership compliance (`NOTICE.md` + `LICENSE`), beginner user documentation (`README.md`, `USER_GUIDE.md`, `DISCLAIMER.md`), and verification status for **Career OS** (`https://github.com/shashankpasikanti/Career-OS`).

# Security Summary

**Reviewed Files**: 52 (application code, server modules, Windows scripts, Docker config, workflows, and documentation)  
**Issues Resolved**: 0 (verified clean on latest pass; prior hardening checks preserved and confirmed across source, dependencies, and upstream Git commit history)

### Safeguards Verified
| Area | File(s) | How It's Protected |
| --- | --- | --- |
| Secret & Git History Hygiene | `.gitignore`, `.env.example`, `.github/workflows/security.yml` | Excludes `.env`, `.env.*`, `firebase-applet-config.json`, `data/`, `backups/`, `.aistudio/`, `.playwright-cli/`, `*.db`, `*.sqlite*`, `*.pem`, `*.key`, and service-account JSONs. Read-only audit of upstream Git history (`f9f9d6a`, `a4a5372`) confirmed zero committed API keys, tokens, databases, or personal files. |
| Workspace Passcode & Sessions | `src/server/auth.ts`, `server.ts` | Per-user scrypt passcode hashing, timing-safe comparison, stateless HMAC-SHA256 session tokens, logout token revocation tracking, first-run passcode claim (`POST /api/auth/claim`), and `403` ownership checks on workspace updates. |
| Credential Vault & Backups | `src/server/crypto.ts`, `src/server/credentials.ts`, `src/server/db.ts` | Encrypts API keys and Google OAuth tokens at rest using AES-256-GCM backed by `CAREER_OS_SECRET_KEY`. Masked readbacks never return plaintext secrets, and `exportFullBackup(true)` excludes `encrypted_credentials`, `auth_config`, and `google_oauth_tokens`. |
| Installation-Once Google OAuth | `src/server/googleOAuth.ts` | Supports one-time admin client configuration (`GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`), PKCE (`S256`) authorization, CSRF state binding, incremental least-privilege scopes (`GMAIL_READ`, `GMAIL_COMPOSE_SEND`, `GMAIL_MODIFY`, `CALENDAR`, `DRIVE_DOCS`), token refresh, `invalid_grant` revocation detection, and clean disconnect deletion. |
| File Upload & Download Paths | `server.ts` | Resume uploads normalize paths with `path.resolve` + `path.sep` confinement checks inside `UPLOADS_DIR`, and Drive downloads sanitize `Content-Disposition` filenames. |
| External Fetch & Prompt Boundaries | `src/server/discovery.ts`, `src/server/gmailAlerts.ts`, `src/server/ai.ts` | Restricts external job fetches to HTTP/HTTPS and blocks loopback, private, link-local, and cloud metadata addresses; wraps third-party job listings and email alert text inside `<UNTRUSTED_JOB_DESCRIPTION>` fences. |
| Dependency Audit | `package.json`, `bun.lock` | Read-only `bun audit` flagged 5 transitive advisories from upstream SDK packages (`firebase` -> `@grpc/grpc-js < 1.13.6`; `apify-client` -> `basic-ftp <= 6.2.3`). Neither Firestore gRPC transport nor Apify FTP paths are invoked by Career OS server routes. |

## PoC Verification

### Verification Status Matrix
- **Verified (Executed Locally)**:
  - TypeScript type checking (`npm run lint` / `tsc --noEmit`)
  - Production frontend bundle (`npm run build` / `compile_applet`)
  - Automated integration suite (`npx tsx --test tests/career-os.test.ts` — 20/20 tests)
  - Static secret-pattern scan across source, scripts, workflows, and documentation (`SECRET_SCAN_CLEAN`)
  - Upstream Git repository history inspection (`a4a5372`, `f9f9d6a`) and license compatibility check (`LICENSE`, `NOTICE.md`, `package.json` runtime packages)
- **Verified with Mocks**:
  - Google OAuth PKCE S256 URL generation, `INSUFFICIENT_SCOPE` (`403`), token refresh, and `invalid_grant` revocation flows (`Test 16`)
  - RFC 2822 UTF-8 `multipart/mixed` email encoding with PDF/DOCX attachments, `ACCEPTED_BY_GMAIL_API` dispatch, inbound reply matching (`Test 17`), cross-source Gmail Alert + Apify deduplication + AI match screening (`Test 19`), and Calendar create/reschedule/cancel lifecycle sync (`Test 18`)
- **Requires User Credentials (Not Live-Executed in Sandbox)**:
  - Interactive Google Cloud OAuth consent in a real browser, live Gmail API sending/receiving, live Google Calendar/Drive requests, and live paid job/AI provider queries (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `JSEARCH_RAPIDAPI_KEY`, `ADZUNA_APP_ID`, `APIFY_API_TOKEN`)
- **Not Executed Live on Physical Windows Host**:
  - Docker Compose container runtime and PowerShell installer execution (`install.ps1`, `install-local.ps1`) were validated structurally/syntactically in Linux; native Windows 11 PowerShell execution remains for host verification.
