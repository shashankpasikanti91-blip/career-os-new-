# Privacy Policy (Self-Hosted & Windows Local Edition)

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)  
**Website:** <https://www.srpailabs.com> · **Support:** `support@srpailabs.com` · **Copyright (c) 2026 Shashank Pasikanti**

> **Privacy Summary:** Career OS runs **locally on your computer or your own private Docker server**. SRP AI LABS does not host a hidden cloud database of your resumes, emails, OAuth tokens, or API keys.

---

## 1. Local Data Stored on Your Machine

When you run Career OS locally (Windows 11 SQLite edition or Docker + PostgreSQL 16), your data stays inside your local database and `data/` folder:

- Career profile fields, uploaded resumes (`data/uploads/resumes/`), generated resume/cover letter versions, and document exports
- Discovered job listings, weighted match evaluations, 18-column Application Tracker rows, and immutable audit trails
- Inbound job-alert/recruiter email logs, outbound Career OS email activity audit records, and calendar event records
- Local support tickets and Safe Diagnostics reports (if generated)
- **AES-256-GCM** encrypted personal API keys (`encrypted_credentials`) and Google OAuth tokens (`google_oauth_tokens`), locked with your local `CAREER_OS_SECRET_KEY`
- Explicit timestamps recording your acceptance of Legal Agreements, Personal API Key Notice, and optional Metadata Sharing preference

## 2. Third-Party Services You Connect Directly

When **you** explicitly configure keys or connect an account, requests travel directly from your local Career OS server to:

- **Google Workspace APIs** (OAuth 2.0 PKCE `S256`, Gmail, Google Calendar, Google Drive, Google Docs) for the specific scopes you authorize
- **AI Providers You Configure** (Google Gemini, OpenRouter, OpenAI) using **your own API key**—subject to that provider's privacy terms and billing policies
- **Public Job Feeds & Watchlist Boards** (MyCareersFuture SG, Remote OK, Jobicy, Remotive, Arbeitnow, Greenhouse, Lever, Ashby, RSS feeds)

## 3. Google Account Connection Privacy

- Career OS requests granular Google scopes (`gmail.readonly`, `gmail.compose`, `gmail.send`, `gmail.modify`, `calendar.events`, `drive.file`, `documents`).
- Before authorization is completed, Career OS has zero access to your Gmail, Calendar, or Drive.
- Once you authorize scopes in Google's consent screen, Career OS accesses **only** what is required for the authorized features you enable and never deletes emails permanently or reads unrelated Google Drive files outside `drive.file`.
- You can disconnect inside **Calendar & Mail** (`Disconnect Google Account`) or revoke access anytime at <https://myaccount.google.com/permissions>.

## 4. Personal API Keys

- Personal API keys are optional. Core job tracking, manual applications, Quick Skill Match, and public discovery work without any AI key.
- Before saving your first AI provider key, you must review and acknowledge the **Personal API Key Notice**. Your keys remain encrypted locally and are never shared with SRP AI LABS or included in Safe Diagnostics or standard backups.

## 5. Optional Anonymous Product Diagnostics (OFF by Default)

- **"Help improve Career OS by sharing anonymous product diagnostics."** is strictly **OFF by default** (opt-in only).
- Product Insights tracks only aggregate, privacy-safe operational counts (application launches, feature usage counts for Discovery/Resume Studio/Cover Letter Studio/Tracker, feature latency, version, and non-sensitive error categories).
- **Never collected for SRP AI LABS analytics:** personal Gmail inbox contents, recruiter correspondence, email subjects/recipients, attachments, job descriptions, resume text, API keys, or OAuth tokens.
- When disabled (or when no centralized reporting endpoint is configured), diagnostics stay strictly local on your machine. You may withdraw consent at any time in **Settings -> Legal & Privacy** or **Help & Support**.

## 6. Data Retention, Upgrades & Safe Uninstall

- Upgrading Career OS preserves your `data/`, `backups/`, and `.env` configuration automatically.
- Standard uninstall preserves personal data by default so accidental removal never erases your career history unless you explicitly choose to erase personal data.
