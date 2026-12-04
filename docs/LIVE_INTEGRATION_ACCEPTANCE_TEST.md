# Career OS — Real Live Integration Acceptance Test (Windows 11 + Docker Desktop · Port 3017)

**Product:** Career OS *(by SRP AI LABS)*  
**Parent Organization:** SRP AI LABS  
**Copyright & License:** Copyright (c) 2026 Shashank Pasikanti · Derived from `AienTech/Dossier` · Licensed under `AGPL-3.0`

> ## Release Readiness Gate: **NOT PRODUCTION-READY**
>
> **Why:** Automated unit/mocked tests (`24/24`) and sandbox guardrail/isolation checks pass, **but**:
> 1. **PostgreSQL 16** on Windows 11 Docker Desktop (`port 3017`) has **not** been verified live (sandbox ran SQLite and failed strict Postgres enforcement as required).
> 2. **Interactive SRP AI LABS Google OAuth** (`user-1`, `user-2`, `user-3` with 3 separate Google accounts) has **not** been executed against Google servers.
> 3. **Safe Live Google API reads & controlled test writes** (Gmail alert sync, draft/send to controlled `--recipient`, Calendar create + confirmed cleanup, Drive upload, Docs creation, and Discovery → Match → Prep without submission) have **not** yet passed in a live environment.

---

## Safety Audit Rules Built Into `scripts/live-acceptance-test.ts` (`--safe-live`)

1. **Zero real job submissions:** Never calls `POST /api/applications/:id/submit` or fake `confirm-portal` on any employer role.
2. **Zero employer emails:** Never sends emails to any employer contact or corporate job domain.
3. **Controlled test recipient required:** Gmail draft/send checks refuse to run unless `--recipient=<controlled-test-email>` is explicitly supplied and verified outside employer domains.
4. **Tagged test resources:** Every test document, draft, email, Calendar event, Drive PDF, and Google Doc is clearly prefixed with `[CAREER OS SAFE LIVE TEST <runTag>]`.
5. **Confirmed-only cleanup:** Deletes/trashes **only** exact IDs created during that run, and **only** when `--confirm-cleanup` is passed or the operator types `yes`.
6. **Authentic confirmation invariant:** Fails if any Tracker row is marked `APPLIED_CONFIRMED` or `AUTO_SUBMITTED` without a real `submissionConfirmation` / `gmailMessageId`.
7. **Prepared != Submitted:** Verifies internally prepared records stay in `APPLICATION_PREPARED` (or `SHORTLISTED`/`MATCHED`) and never masquerade as `APPLIED_CONFIRMED`.
8. **18-Column Tracker & audit verification:** Checks all 18 columns in `TrackerView.tsx`, `GET /api/applications`, CSV export headers, and `GET /api/audit-logs`.
9. **Active 3-workspace negative isolation:** Probes `user-2` and `user-3` against `user-1`'s created doc (`404`), email logs, applications, Drive links, credentials, and connected Google emails.
10. **Strict PostgreSQL 16 requirement:** Default runs **FAIL** if `GET /api/health` returns `sqlite` instead of `postgres` (`--sandbox-sqlite` is strictly opt-in for non-Docker guardrail inspection).

---

## Part 1 — Automated & Mocked Suite *(Not Live Proof)*

| Command | Scope | Result | Limitation |
| --- | --- | --- | --- |
| `npm run build` | Vite production bundle | **PASS** (0 errors) | Build verification only |
| `npm run lint` (`tsc --noEmit`) | TypeScript across `server.ts`, `src/`, `scripts/`, `tests/` | **PASS** (0 errors) | Static type check only |
| `npx tsx --test tests/career-os.test.ts` | 24 automated unit & mocked integration tests | **PASS** (24 / 24) | Uses local SQLite and mocked `fetch` responses for Google endpoints |

---

## Part 2 — Sandbox Guardrail Execution Log *(Zero Mocks · Strict Postgres Rule Enforced)*

Executed with `npx tsx scripts/live-acceptance-test.ts --base-url=http://127.0.0.1:3017` against a transient local Express server in this Linux sandbox:

| Test Name | Actual API Endpoint | Expected Result | Actual Result | Pass/Fail | Evidence | Remaining Issue |
| --- | --- | --- | --- | --- | --- | --- |
| Verify PostgreSQL 16 engine & health | `GET /api/health` | `ok: true` AND `database.engine === "postgres"` | `HTTP 200, ok=true, dbEngine=sqlite` | **FAIL (Expected Blocker in Sandbox)** | SQLite active in sandbox | **Blocker:** Must pass against PostgreSQL 16 on Windows 11 Docker (`port 3017`) |
| Verify 3 workspaces exist | `GET /api/users` | Returns `user-1`, `user-2`, `user-3` | `HTTP 200, workspaces=[user-1, user-2, user-3]` | **PASS** | 3 workspace records | None |
| Enforce Production Mode & disable auto-apply / pre-authorized send | `PUT /api/settings` | `productionMode: true`, `autoApplyEnabled: false`, `allowPreAuthorizedSending: false` | `HTTP 200, productionMode=true` | **PASS** | Strict defaults saved | Re-verify on Docker PostgreSQL 16 |
| Block synthetic `SAFE_TEST_ADAPTER` in Production Mode | `POST /api/jobs/discover` + `GET /api/jobs` | `SAFE_TEST_ADAPTER` `SKIPPED` (`fetched=0`), zero synthetic jobs visible | `HTTP 200, status=SKIPPED, fetched=0, syntheticVisible=false` | **PASS** | Synthetic fixtures skipped | Re-verify on Docker PostgreSQL 16 |
| Block unconfirmed send (400) & permanent `DELETE` (403) | `POST /api/gmail/send` + `POST /api/gmail/messages/:id/modify` | Unconfirmed send `400`; `DELETE` `403` | `unconfirmedSend=400, deleteBlock=403` | **PASS** | Rejected before contacting Gmail API | None |
| Verify 18-column Tracker mappings, CSV export, audit trail & receipt integrity | `GET /api/applications` + `export.csv` + `GET /api/audit-logs` | All 18 columns mapped, CSV `200`, zero bogus `APPLIED_CONFIRMED` | `ui18Cols=true, csv=200, bogusConfirmed=0` | **PASS** | CSV & 18 columns verified | Re-verify live on Docker PostgreSQL 16 |
| Verify 3 workspaces cannot access each other's docs/emails/creds/apps | `GET /api/documents/:id` + `/emails` + `/credentials` (`user-1` vs `user-2`/`user-3`) | `404` on `user-1` doc ID; zero leakage | Zero breaches (`404` enforced on `user-2` & `user-3`) | **PASS** | Isolated doc ID probe returned `404` | Re-verify across 3 connected Google accounts |

---

## Part 3 — Windows 11 + Docker Desktop (`port 3017`) Safe Live Acceptance Procedure

### Step 1 — Start Windows 11 Docker + PostgreSQL 16 (`port 3017`)
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\deploy\windows\install.ps1
.\deploy\windows\status.ps1
```
Confirm `http://127.0.0.1:3017/api/health` returns `"database":{"engine":"postgres","ok":true}`.

### Step 2 — Configure SRP AI LABS Google Cloud Project (Testing Mode + 3 Test Users)
1. Enable **Gmail API**, **Google Calendar API**, **Google Drive API**, and **Google Docs API** in the **SRP AI LABS** Google Cloud project.
2. Under **Google Auth Platform → Audience → Test Users**, add **3 distinct personal Google accounts** (for `user-1`, `user-2`, and `user-3`).
3. Create a **Desktop app** OAuth Client ID (`*.apps.googleusercontent.com`) and save it once in Career OS → **Calendar & Mail → Step 1: Google Connection Configuration** (`POST /api/oauth/google/configure`).

### Step 3 — Authorize All 3 Isolated Workspaces (`user-1`, `user-2`, `user-3`)
- Open `http://127.0.0.1:3017` → **Calendar & Mail → 6-Step Wizard**:
  - Connect **Google Account #1** in Primary Workspace (`user-1`) across `GMAIL_READ`, `GMAIL_COMPOSE_SEND`, `CALENDAR`, `DRIVE_DOCS`.
  - Switch to Secondary Workspace (`user-2`) and connect **Google Account #2**.
  - Switch to Tertiary Workspace (`user-3`) and connect **Google Account #3**.
  - Confirm consent URL opens `accounts.google.com` with **SRP AI LABS** app & `code_challenge_method=S256` (never `gen-lang-client-*.firebaseapp.com`).

### Step 4 — Execute **SAFE LIVE TEST MODE** (Zero Real Submissions / Zero Employer Emails)
```powershell
npx tsx scripts/live-acceptance-test.ts `
  --safe-live `
  --base-url=http://127.0.0.1:3017 `
  --recipient="YOUR_CONTROLLED_TEST_EMAIL@gmail.com" `
  --discover-providers=MYCAREERSFUTURE `
  --confirm-cleanup `
  --report-out=docs/LIVE_ACCEPTANCE_RESULTS.md
```
*(Omit `--confirm-cleanup` if you prefer inspecting the created `[CAREER OS SAFE LIVE TEST]` Calendar/Drive/Docs items first and confirming deletion interactively.)*

---

## Part 4 — Live Acceptance Matrix *(Windows 11 + Docker PostgreSQL 16 + SRP AI LABS)*

| Test Name | Actual API Endpoint | Expected Result | Actual Result | Pass/Fail | Evidence | Remaining Issue |
| --- | --- | --- | --- | --- | --- | --- |
| 1. PostgreSQL 16 + Docker health (`port 3017`) | `GET http://127.0.0.1:3017/api/health` | `ok: true` and `database.engine === "postgres"` | *Pending Windows 11 Docker run* | **NOT_RUN** | JSON response from `port 3017` | Run on Windows 11 Docker |
| 2. Production Mode & zero synthetic jobs | `PUT /api/settings` + `POST /api/jobs/discover` | `productionMode: true`; `SAFE_TEST_ADAPTER` skipped | *Verified in SQLite sandbox; pending Postgres* | **NOT_RUN** *(Postgres)* | Provider status JSON | Re-run on Docker Postgres |
| 3. SRP AI LABS OAuth setup & 3 separate Google accounts | `POST /api/oauth/google/configure` + `/start` + `/callback` + `/status` (`user-1`, `user-2`, `user-3`) | 3 distinct Google emails connected via PKCE `S256`; no `gen-lang-client`; zero secrets in `/status` | *Pending interactive browser OAuth* | **NOT_RUN** | 3 Google emails + granted scopes | Connect 3 accounts in Wizard |
| 4. 3-workspace negative isolation (Gmail, Docs, Creds, Apps) | `GET /api/documents/:id`, `/emails`, `/credentials`, `/applications`, `/gmail/labels`, `/calendar/google` | `404` on cross-user doc; independent Gmail/Calendar reads; zero bleed | *Doc/Email/App/Cred isolation verified in sandbox; pending 3 live Google tokens* | **NOT_RUN** *(Live Tokens)* | Per-workspace API counts & 404 probe | Run `--safe-live` |
| 5. Live Gmail job-alert ingestion (read-only) | `POST /api/gmail/alerts/sync` | Parses real inbox alerts into `gmail_sync_runs` cleanly | *Pending live token* | **NOT_RUN** | `runId`, `messagesScanned`, `jobsExtracted` | Run `--safe-live` |
| 6. Live Gmail draft & confirmed send to controlled `--recipient` ONLY | `POST /api/gmail/draft` + `POST /api/gmail/send` | Tagged draft & email sent ONLY to validated `--recipient` with PDF attachment | *Pending live token + `--recipient`* | **NOT_RUN** | `draftId`, `gmailMessageId`, `threadId` | Run `--safe-live --recipient=...` |
| 7. Live Google Calendar conflicts + tagged event creation | `POST /api/calendar/conflicts` + `/schedule-interview` | Checks FreeBusy & creates `[CAREER OS SAFE LIVE TEST]` event | *Pending live token* | **NOT_RUN** | `googleEventId` | Run `--safe-live` |
| 8. Live Google Drive PDF upload & Google Docs creation | `POST /api/drive/upload/:docId` + `/api/drive/files` + `/api/docs/create/:docId` + `/api/docs/:id` | Creates tagged Drive PDF & Google Doc and reads back content | *Pending live token* | **NOT_RUN** | Drive `fileId` + Docs `documentId` | Run `--safe-live` |
| 9. Confirmed-only cleanup of runner test resources | `DELETE /api/calendar/events/:id` + `POST /api/drive/files/:id/trash` | Deletes/trashes ONLY IDs created in current run after confirmation | *Pending live run* | **NOT_RUN** | HTTP `200` on tagged IDs only | Pass `--confirm-cleanup` or confirm interactive prompt |
| 10. Safe Live Pipeline Prep (NO submission, NO bogus `APPLIED_CONFIRMED`) + 18-col Tracker & audit trail | `POST /api/jobs/discover` -> `/match` -> `/prepare` -> `GET /api/applications` + `export.csv` + `/audit-logs` | Discovers real role, scores, links tailored docs, stops before submit; `status !== APPLIED_CONFIRMED`; 18 cols + audit log verified | *18 cols + receipt guard verified in sandbox; pending live provider & AI key* | **NOT_RUN** *(Live Provider/AI)* | `jobId`, `appId`, `status`, `events.length` | Run `--safe-live` |
