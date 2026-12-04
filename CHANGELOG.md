# Changelog

All notable changes to **Career OS** are documented in this file.

## [1.2.0] - 2026-12-01
### Added
- **Brand Hierarchy Alignment (`SRP AI LABS` -> `Career OS`)**: Established **SRP AI LABS** as the parent brand with **Career OS** as an independent product (`Career OS — A product by SRP AI LABS. Your career. Your opportunities. Your next move.`) across Login/Claim, Onboarding, Dashboard, Sidebar, Footer, About & Legal Notices, HTML metadata, screenshots, and release docs while preserving **Copyright (c) 2026 Shashank Pasikanti** and **AGPL-3.0** (`AienTech/Dossier`).
- **No-Docker Local Windows SQLite Installer & Launcher**: Added `deploy\windows\install-local.ps1`, `start-local.ps1`, `stop-local.ps1`, `backup-local.ps1`, and `CareerOS-Local-Launcher.bat` (checks Node.js 22+, generates isolated SQLite `.env`, builds bundle, starts background server on `APP_PORT=3017`, and opens the browser).
- **Automatic Gmail Job-Alert AI Screening**: `syncGmailJobAlerts` now automatically forwards newly ingested and market-filtered alert jobs through `screenJobsIntoPipeline`, unifying Gmail Alerts into the exact same scoring and shortlist pipeline as Apify, JSearch, Adzuna, MyCareersFuture, and RSS.
- **Cross-Source URL & Employer Normalization**: Enhanced `canonicalizeJobUrl` (including LinkedIn `/comm/jobs/view/` normalization and alert tracker param stripping) and corporate legal-suffix normalization (`Pte Ltd`, `Sdn Bhd`, `Pty Ltd`, `Inc`, etc.) so duplicate listings across Gmail Alerts and Apify merge into a single canonical job while preserving `originalSource` and multi-source observations.
- **Public Release Ownership, Legal Compliance & Beginner Documentation**: Added `NOTICE.md` (`Copyright (c) 2026 Shashank Pasikanti` alongside preserved `AienTech/Dossier` & AGPL-3.0 attribution), updated `LICENSE`, expanded `DISCLAIMER.md`, rewrote `README.md` and `USER_GUIDE.md` (Steps 1–9 + 18-column Tracker reference + 12-step onboarding guide), and added clean-workspace UI screenshots under `docs/screenshots/`.

### Security, Documentation & Reliability
- Enforced explicit `path.resolve` + `path.sep` confinement on resume uploads (`UPLOADS_DIR`) and filename sanitization on Drive downloads.
- Linked direct Calendar & Mail Gmail dispatches (`POST /api/gmail/send` with `applicationId`) directly to the single 18-column Application Tracker lifecycle and event trail.
- Corrected OAuth callback URL documentation (`/api/oauth/google/callback`) across `README.md` and `USER_GUIDE.md`.


## [1.1.0] - 2026-12-01
### Added
- **Installation-Simple Server-Side Google OAuth (`src/server/googleOAuth.ts`)**: Admin configures Google OAuth Client ID/Secret once per installation (`.env` or Settings vault); individual users connect via **Connect Google Account** with PKCE S256, AES-256-GCM token encryption, automatic refresh, `invalid_grant` revocation detection, and clean disconnect.
- **5 Incremental Least-Privilege Scopes**: Explicit permission toggles and enforcement for `GMAIL_READ`, `GMAIL_COMPOSE_SEND`, `GMAIL_MODIFY`, `CALENDAR`, and `DRIVE_DOCS`.
- **Real Gmail Application Engine**: Full RFC 2822 / RFC 2047 UTF-8 `multipart/mixed` email composer with PDF/DOCX resume and cover letter attachments, reply headers (`threadId`, `In-Reply-To`, `References`), duplicate-send guard, live preview + confirmation gate, and deterministic inbound thread matching.
- **Deterministic Decision Engine (`src/server/decisionEngine.ts`)**: Classifies roles into `EMAIL_APPLICATION`, `OFFICIAL_PORTAL`, `JOB_BOARD`, `RECRUITER_CONTACT`, or `MANUAL_REVIEW`, plus `confirm-portal` receipt capture and Calendar <-> Application bidirectional status syncing.
- **Public Release & Self-Hosted Readiness**: Added `DISCLAIMER.md`, `SECURITY.md`, `PRIVACY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `docs/*`, optional Firebase config loading, and first-run per-user workspace passcode claim (`POST /api/auth/claim`).

### Changed
- **Compact ~80% Visual UI Density (`src/index.css`)**: Scaled root typography (`13px`) and restored sticky top bar, independently scrollable sidebar, and independently scrollable main workspace pane.
- **Single 18-Column Application Tracker (`src/components/TrackerView.tsx`)**: Consolidated tracker views with full relational IDs (`jobId`, `sourceListingId`, `matchReportId`, `gmailThreadId`, `calendarEventId`, `portalConfirmationId`), actor audit attribution (`actorUserId`, `actionSource`), and authenticated blob downloads.
- **Safe Test Mode Discovery (`src/server/discovery.ts`)**: Auto-includes `SAFE_TEST_ADAPTER` across IN/MY/SG/AU when Test Mode is enabled without needing manual provider overrides.
