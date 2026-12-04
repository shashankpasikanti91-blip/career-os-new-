# Career OS — A product by SRP AI LABS

> **Your career. Your opportunities. Your next move.**

**Career OS** is an intelligent career management platform by **SRP AI LABS**. It is an independent product within the **SRP AI LABS** portfolio, built as a local-first, privacy-respecting career workbench for job seekers across **India (`IN` · `INR`)**, **Malaysia (`MY` · `MYR`)**, **Singapore (`SG` · `SGD`)**, and **Australia (`AU` · `AUD`, multi-timezone)**.

- **Official Website:** <https://www.srpailabs.com> · **Support:** `support@srpailabs.com`
- **Official GitHub Repository:** <https://github.com/shashankpasikanti/Career-OS>
- **GitHub Repository Description:** `Career OS is an intelligent career management platform by SRP AI LABS — multi-country job discovery, evidence-based matching, resume/cover-letter studios, Gmail/Calendar sync, and 18-column application tracking (AGPL-3.0).`
- **Maintainer:** Shashank Pasikanti (`@shashankpasikanti`) · **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`)

> **Experimental Open-Source Notice**: Career OS is an independently developed, experimental career-management platform provided on an **AS-IS** basis without guarantees of accuracy, uninterrupted availability, job placement, or employment outcomes. Read [`DISCLAIMER.md`](./DISCLAIMER.md) before sending live applications or enabling automated actions.

---

## Product Screenshots

> Captured from a clean synthetic workspace running local discovery and tracker fixtures (no personal resumes, real emails, or private credentials).

| Command Center Dashboard | Job Discovery & Screening |
| --- | --- |
| ![Career OS Dashboard](./docs/screenshots/dashboard.png) | ![Job Discovery and Screening](./docs/screenshots/discovery.png) |

| Single 18-Column Application Tracker | Calendar & Gmail Application Engine |
| --- | --- |
| ![Single 18-Column Application Tracker](./docs/screenshots/tracker.png) | ![Calendar and Gmail Console](./docs/screenshots/calendar-mail.png) |

---

## What Career OS Does

- **Multi-Country Job Discovery (`IN`, `MY`, `SG`, `AU`)**: Searches configured markets with automatic currency/timezone support and excludes US-restricted roles unless you explicitly allow them.
- **Honest Source Integration (No Fake Direct Portal APIs)**: Combines genuinely supported ingestion channels into **one central database**:
  - **Official Public APIs**: MyCareersFuture Singapore (`SG`, no key required).
  - **Licensed Job Aggregators**: JSearch (`IN`, `MY`, `SG`, `AU` via `JSEARCH_RAPIDAPI_KEY`) and Adzuna (`IN`, `SG`, `AU` via `ADZUNA_APP_ID` / `ADZUNA_APP_KEY`).
  - **Remote / Regional Public Feeds & Company Career Pages**: Remotive, Arbeitnow (country-filtered), public RSS feeds, and direct ATS feeds (Greenhouse/Lever/Workday JSON/feeds).
  - **Authorized Apify Actors (Optional)**: User-configured Apify actors (`APIFY_API_TOKEN`) for boards such as Naukri, Foundit, Indeed, LinkedIn, SEEK, or JobStreet subject to your token and portal terms.
  - **Read-Only Gmail Job-Alert Ingestion**: Parses job alerts sent to your own Gmail inbox without deleting messages or marking them read.
- **Evidence-Based 100-Point Screening**: Compares real job descriptions (inside `<UNTRUSTED_JOB_DESCRIPTION>` safety fences) against your **actual uploaded resume**—calculating weighted scores, identifying strengths, weaknesses, missing skills, work-authorization constraints, and hiring risks without inventing qualifications.
- **Tailored Resumes & Natural Cover Letters**: Preserves your original uploaded file intact while helping you edit sections naturally (with Original vs. Revised diff preview, Undo stack, PDF/DOCX export, and optional Google Drive / Docs export).
- **Recruiter Email Preparation & Real Gmail Sending**: Prepares recruiter emails with PDF/DOCX attachments, shows an explicit confirmation preview, and sends through your authorized Google account using RFC 2822 / `multipart/mixed` formatting and thread reply tracking.
- **Single 18-Column Application Tracker & Audit Trail**: Consolidates all 16 application lifecycle stages, linked resumes/cover letters, application links, recruiter email threads, interview dates, follow-up dates, Google Calendar events, and activity audit logs into one authoritative table.
- **Job-Search Analytics & Reports**: Visualizes pipeline bottlenecks, country coverage, response rates, follow-up queues, and source provenance inside the Dashboard and Sources & Health tabs.

---

## Installation Options (Windows 11)

> **Important for End Users:** Do **not** click GitHub's **`Code -> Download ZIP`** (that ~1.1 MB ZIP is only developer source code). Instead, download the ready-to-run Windows installer from **Releases** (or **Actions -> Build Windows 11 Self-Contained Installer -> Artifacts -> `CareerOS-Windows-x64-Distribution`**).

### Option 1 — Self-Contained Windows 11 Installer (Recommended for Everyone)
No Docker, PostgreSQL, Git, Node.js, or administrator rights required. Everything runs locally on `http://127.0.0.1:3017` using embedded SQLite.
1. Download **`CareerOS-Setup-x64.exe`** from the repository **Releases** page (or from the **Actions** `CareerOS-Windows-x64-Distribution` artifact).
2. Double-click **`CareerOS-Setup-x64.exe`**, accept the Terms & Privacy notice, choose shortcuts, and click **Install** -> **Finish** to launch Career OS automatically.
3. **Portable ZIP Alternative:** Download **`CareerOS-Windows-Portable.zip`**, extract it anywhere, and double-click **`Setup-CareerOS.cmd`** (in the extracted root folder or inside `deploy\windows\`).

### Which file to click inside `deploy\windows\` (if running from extracted ZIP/source)
Inside `deploy\windows\`, there are helper scripts—you only ever need these **3 files**:
- **`Setup-CareerOS`** (`Setup-CareerOS.cmd`) — **Double-click THIS ONE to install and launch Career OS.**
- **`CareerOS-Local-Launcher`** (`CareerOS-Local-Launcher.bat`) — Double-click later to start Career OS (your Desktop shortcut also runs this).
- **`Uninstall-CareerOS`** (`Uninstall-CareerOS.ps1`) — Uninstalls Career OS cleanly while keeping your personal database and resumes safe by default.
*(Source fallback PowerShell command: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass; .\deploy\windows\install-local.ps1`, stop cleanly: `.\deploy\windows\stop-local.ps1`, backup SQLite DB: `.\deploy\windows\backup-local.ps1`.)*

### Option 2 — Windows 11 + Docker Desktop + PostgreSQL 16 (Advanced / Multi-Workspace)
1. **Install Prerequisites**: Install [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/) (with WSL 2 enabled) and start Docker Desktop until it shows green/running.
2. **Clone Repository**: Run `git clone https://github.com/shashankpasikanti/Career-OS.git` (or your fork/repository URL).
3. **Run the Installer** (from PowerShell inside the Career OS folder):
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\deploy\windows\install.ps1
   ```
4. **What `install.ps1` Does**: Copies `.env.example` to `.env`, generates random `POSTGRES_PASSWORD`, `CAREER_OS_SECRET_KEY`, and `SESSION_SECRET`, picks free loopback port `3017` (or next free port), runs `docker compose build` and `docker compose up -d`, waits for `/api/health`, opens `http://127.0.0.1:3017`, and offers to create a Desktop shortcut (`deploy\windows\CareerOS-Launcher.bat`).
5. **Start / Stop / Backup**:
   - Start: `.\deploy\windows\start.ps1` (or Desktop shortcut)
   - Stop: `.\deploy\windows\stop.ps1`
   - Backup PostgreSQL + JSON: `.\deploy\windows\backup.ps1`

---

## Recommended First-Time Journey (New Users)

You do **not** have to configure API keys or Google OAuth to start using your Profile, Resume Vault, and 18-Column Application Tracker. Follow this sequence inside the app:
1. Set up your career profile (**Documents -> Career Profile**).
2. Upload your original base resume (PDF, DOC, DOCX, or TXT).
3. Select target countries (**Markets & Portals**: India, Malaysia, Singapore, Australia) and job preferences.
4. Configure an economical AI provider key (**Settings -> Encrypted API Keys**, e.g. OpenRouter, Gemini, or OpenAI).
5. Connect your Google Workspace account (**Calendar & Mail -> Connect Google Account**) if you want Gmail/Calendar/Drive features.
6. Configure optional job sources (**Settings / Markets & Portals**: RSS feeds, JSearch, Adzuna, Apify).
7. Run **Discover Jobs** in **Discovery**.
8. Review 100-point AI match reports and shortlist strong fits.
9. Prepare tailored resumes, cover letters, and recruiter emails.
10. Review every detail carefully and submit via Gmail or open the official employer portal to apply.
11. Track deadlines, statuses, and follow-ups in the **18-Column Tracker**.
12. Schedule and prepare for interviews in **Calendar & Mail** and **Tracker -> Interview Prep**.

For a complete beginner walkthrough of all steps and every Tracker column, read [`USER_GUIDE.md`](./USER_GUIDE.md).

---

## Configuration & Support Docs
- [`USER_GUIDE.md`](./USER_GUIDE.md) — Step-by-step non-technical guide (Profile -> AI -> Google -> Discovery -> Screening -> Studios -> 18-Column Tracker -> Calendar -> Autopilot)
- [`docs/WINDOWS_INSTALLATION.md`](./docs/WINDOWS_INSTALLATION.md) — Detailed Docker & No-Docker SQLite Windows instructions
- [`docs/GOOGLE_OAUTH_SETUP.md`](./docs/GOOGLE_OAUTH_SETUP.md) — Creating a Google Cloud Desktop PKCE or Web OAuth 2.0 client (`http://127.0.0.1:3017/api/oauth/google/callback`)
- [`docs/API_INTEGRATIONS.md`](./docs/API_INTEGRATIONS.md) — Gemini, OpenRouter, OpenAI, JSearch, Adzuna, and Apify setup
- [`docs/BACKUP_AND_RESTORE.md`](./docs/BACKUP_AND_RESTORE.md) & [`DEPLOYMENT.md`](./DEPLOYMENT.md)

## Known Limitations & Operational Warnings
- **SQLite vs. PostgreSQL Concurrency**: Embedded SQLite is ideal for single-user Windows desktop runs; PostgreSQL 16 via Docker Compose is recommended for concurrent multi-workspace use and frequent background schedules.
- **External ATS / Job Portal Walls**: Third-party sites requiring login, CAPTCHAs, or restricted multi-step forms route automatically to the **Manual-Exception Queue** for safe manual browser submission and receipt capture (`confirm-portal`).
- **Gmail API Acceptance vs. Delivery**: Sending via Gmail records `ACCEPTED_BY_GMAIL_API` (`messageId` + `threadId`); inbox placement depends on recipient mail servers. Permanent email deletion (`messages.delete`) is permanently disabled.
- **Google OAuth Testing Mode**: Self-hosted Google Cloud apps in **Testing** mode limit access to listed **Test Users** (`Audience -> Test Users`) and expire unverified refresh tokens every 7 days until re-authorized or verified by Google.

## Troubleshooting
- **Port `3017` already in use**: Check `.env` (`APP_PORT`, `PORT`, `APP_URL`, `GOOGLE_OAUTH_REDIRECT_URI`) to confirm which localhost port the installer selected.
- **Google OAuth `access_denied` / Unverified App**: Confirm your Gmail address is added under **Google Cloud Console -> Google Auth Platform -> Audience -> Test Users**, then retry in **Calendar & Mail -> Google Connection Wizard**.
- **Google OAuth `redirect_uri_mismatch`**: Use a **Desktop app** OAuth client for Windows localhost / Docker (recommended), or copy the exact callback URI shown in Wizard Step 1 (`http://127.0.0.1:<APP_PORT>/api/oauth/google/callback`).
- **`INSUFFICIENT_SCOPE` or `Reconnection required`**: Authorize the specific incremental card (Steps 3–6) or click **Reconnect Google Account** in the **Google Connection Wizard**.
- **No jobs returned in Production Mode**: Toggle **Test Mode** in **Discovery** to preview safely locally, or verify target market keywords and free public feeds (`MyCareersFuture SG` / RSS) under **Markets & Portals**.

---

## Security, Privacy, Legal & Support Governance
- **In-App Help & Support Centre**: Navigate to **Help & Support** inside Career OS for walkthroughs, diagnostics export, Support Ticket submission, Email Transparency Audit, and legal links.
- [`TERMS_OF_USE.md`](./TERMS_OF_USE.md) — Terms of Use, license boundaries, and user responsibilities
- [`DISCLAIMER.md`](./DISCLAIMER.md) — Experimental software notice, AI limitations, and user responsibilities
- [`PRIVACY.md`](./PRIVACY.md) — Self-hosted data ownership, Google OAuth privacy, and optional metadata consent (OFF by default)
- [`DATA_PROCESSING_NOTICE.md`](./DATA_PROCESSING_NOTICE.md) — Local storage and direct third-party integration data flows
- [`ACCEPTABLE_USE_POLICY.md`](./ACCEPTABLE_USE_POLICY.md) — No-Misuse Policy and responsible automation rules
- [`SECURITY.md`](./SECURITY.md) — Encryption controls (`AES-256-GCM`), path/SSRF guards, and private vulnerability reporting
- [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) · [`CONTRIBUTING.md`](./CONTRIBUTING.md) · [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) · [`CHANGELOG.md`](./CHANGELOG.md)

## Brand Architecture, Ownership & Open-Source Licensing

- **Brand Hierarchy**: **Career OS** (`Your career. Your opportunities. Your next move.`) is an independent product within the **SRP AI LABS** portfolio (`Career OS — A product by SRP AI LABS`). **Career OS** remains the primary product identity.
- **Copyright Attribution**: Original architectural design, four-country market engine (`IN`, `MY`, `SG`, `AU`), evidence-based AI screening & Decision Engine, 18-column Application Tracker enhancements, Gmail job-alert ingestion, installation-once Google OAuth/Gmail/Calendar/Drive engine, credential vault encryption, workspace isolation, Windows installers, and documentation are **Copyright (c) 2026 Shashank Pasikanti** (maintained by Shashank Pasikanti / `@shashankpasikanti` unless legally assigned).
- **Upstream & Third-Party Licensing**: Career OS builds upon open-source concepts and structural foundations derived from **AienTech/Dossier** and is released under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. Third-party dependencies (including `react`, `vite`, `express`, `pg`, `pdfkit`, `docx`, `@google/genai`, `apify-client`, `firebase`, `mammoth`, `lucide-react`) retain their respective MIT, Apache-2.0, BSD-2-Clause, and ISC licenses. See [`LICENSE`](./LICENSE) and [`NOTICE.md`](./NOTICE.md) for full details.

