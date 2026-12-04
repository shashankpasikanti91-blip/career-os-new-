# Career OS — Complete Beginner's User Guide

**Career OS — A product by SRP AI LABS.**  
*Your career. Your opportunities. Your next move.*

**Career OS** is an intelligent career management platform by **SRP AI LABS** (<https://www.srpailabs.com> · `support@srpailabs.com`).  
**Repository:** <https://github.com/shashankpasikanti/Career-OS> · **Copyright (c) 2026 Shashank Pasikanti** · Licensed under **AGPL-3.0** ([`LICENSE`](./LICENSE), [`NOTICE.md`](./NOTICE.md))

Welcome to **Career OS**! This step-by-step guide is written for everyday job seekers—no software-engineering background required. Follow these steps from installation through interview tracking.

> **Important:** You do **not** need to set up every API key or Google account on day one. You can immediately build your Career Profile, upload resumes, search free feeds (or try **Test Mode**), and track applications in the 18-column Tracker right away.

---

## Quick Map: Your 12-Step Journey

1. Set up your career profile (**Documents -> Career Profile**)
2. Upload your original base resume (`PDF`, `DOCX`, or `TXT`)
3. Select target countries (**India, Malaysia, Singapore, Australia**) and preferences
4. Configure an economical AI provider key (**Settings -> API Keys**) *(optional for manual tracking)*
5. Connect your personal Google account (**Calendar & Mail**) *(optional)*
6. Configure job sources (**Markets & Portals** / **Settings**)
7. Run **Discover Jobs**
8. Review 100-point AI match scores and shortlist good matches
9. Prepare tailored resumes, cover letters, and recruiter emails
10. Carefully review and submit applications (via Gmail or official employer portals)
11. Track deadlines, statuses, and follow-ups in the **18-Column Application Tracker**
12. Prepare for interviews using **Tracker -> Interview Prep** and **Google Calendar**

---

## Step 1: First-Time Setup

### 1.1 Install Career OS on Windows 11
- **Option A (Beginner Quick Start — Recommended):** Download **`CareerOS-Setup-x64.exe`** (or **`CareerOS-Windows-Portable.zip`**) from the repository **Releases** page (or **Actions -> Build Windows 11 Self-Contained Installer -> Artifacts**). Do **not** use GitHub's `Code -> Download ZIP` (which is only developer source code). Both packages bundle Node.js 22, dependencies, and embedded SQLite (`http://127.0.0.1:3017`)—no Docker, PostgreSQL, or global Node.js required.
- **If running from an extracted folder (`deploy\windows\`):** Double-click **`Setup-CareerOS`** (`Setup-CareerOS.cmd`) to install, **`CareerOS-Local-Launcher`** (`CareerOS-Local-Launcher.bat`) to launch later, and **`Uninstall-CareerOS`** (`Uninstall-CareerOS.ps1`) to uninstall cleanly while keeping your personal data safe by default.
- **Option B (Docker Desktop + PostgreSQL 16):** Install Docker Desktop (WSL 2), clone/extract Career OS, run `.\deploy\windows\install.ps1` in PowerShell, and wait for your browser to open `http://127.0.0.1:3017`.

### 1.2 Create or Claim Your Private Workspace
- Career OS provides **3 isolated workspaces** (`user-1`, `user-2`, `user-3`) selectable from the top bar so family members or profiles never mix resumes or trackers.
- To lock your workspace with a private passcode, open **Settings -> Workspace Passcode Lock** (or claim on first run) and set a passcode of at least 6 characters.

### 1.3 Complete Your Career Profile & Upload Original Resume
1. Click **Documents** in the left sidebar (or use the 6-step **Setup Wizard**).
2. Upload your existing resume (`PDF`, `DOC`, `DOCX`, or `TXT`). Your original upload is preserved permanently inside `data/uploads/resumes/` and is never overwritten when creating tailored versions.
3. Review and complete your verified profile fields:
   - Contact details, current city/country
   - **Education**, **Technical & Domain Skills**, **Work Experience** (dates, roles, achievements), **Certifications**, and **Projects**
   - **Target Countries** (`IN`, `MY`, `SG`, `AU`) and **Preferred Job Titles**
   - **Years of Experience**, **Expected Salary** (in local currency `INR`, `MYR`, `SGD`, `AUD`), **Location Flexibility** (Remote / Hybrid / Onsite), and **Work Authorization / Visa Status** per country.

---

## Step 2: Connect AI Providers (Optional & Cost-Controlled)

AI keys unlock automated resume parsing, deep AI match scoring, natural resume rewriting, and cover letter drafting. **Note:** Even with zero AI keys configured, **Quick Skill Match (No AI Key)** lets you run a transparent deterministic skills and eligibility check on any listing.

1. Open **Settings -> Multi-Provider AI Routing & API Keys**.
2. Create an API key from **any one** provider you prefer:
   - **OpenRouter (`OPENROUTER_API_KEY`)** — Single key supporting multiple low-cost and free models (recommended models: `openai/gpt-4.1-mini`, `openai/gpt-4.1-nano`, `google/gemini-2.5-flash-lite`, or `meta-llama/llama-3.3-70b-instruct:free`).
   - **OpenAI Direct (`OPENAI_API_KEY`)** — Approved low-cost models (`gpt-5.4-mini`, `gpt-4o-mini`, `gpt-6-luna`).
   - **Google Gemini (`GEMINI_API_KEY`)** — Approved models (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`).
3. Paste your key and click **Save & Test**.

### How Career OS Controls Costs & Protects Keys
- **Low-Cost Allowlist Only**: Expensive flagship/Pro/reasoning models are blocked by policy so routine job screening does not burn your budget.
- **No Silent Switching**: Career OS never switches providers behind your back unless you explicitly enable **Allow Explicit Fallback** and budget caps.
- **Encrypted Vault Storage**: Every API key is encrypted at rest in your database using **AES-256-GCM** backed by your server's `CAREER_OS_SECRET_KEY` (generated automatically inside `.env` by `install.ps1` / `install-local.ps1`). Never commit `.env` or share `CAREER_OS_SECRET_KEY`.

---

## Step 3: Connect Google Workspace (Each User Connects Their Own Gmail)

> **Important:** The repository author's Google credentials are **never** included. Whoever installs Career OS configures their Google Cloud OAuth Client **once** per installation inside the **Google Connection Wizard**, and then each workspace user connects their own Google account.

### Setup Summary (Full Steps in [`docs/GOOGLE_OAUTH_SETUP.md`](./docs/GOOGLE_OAUTH_SETUP.md))
1. Create a free project in [Google Cloud Console](https://console.cloud.google.com/) and enable **Gmail API** and **Google Calendar API** (plus Drive/Docs APIs if desired).
2. Configure **OAuth Consent Screen** (**App name**: e.g. `Career OS Local`, **User type**: External).
3. While in **Testing Mode**, open **Google Auth Platform -> Audience -> Test Users** and add every Gmail address that will sign in (up to 100 test users; avoids public app verification requirements for personal self-hosted use—note unverified testing refresh tokens expire every 7 days and simply require clicking Reconnect).
4. Under **Clients -> Create Client**:
   - **Windows 11 / Docker Localhost (Recommended):** Choose **Desktop app** (PKCE `S256`; Client Secret optional).
   - **Hosted HTTPS Server:** Choose **Web application**, enter the exact HTTPS callback URL (`https://your-domain/api/oauth/google/callback`), and copy both Client ID and Client Secret.
5. Open **Calendar & Mail -> Google Connection Wizard -> Step 1** and paste your **Client ID** (or set `GOOGLE_OAUTH_CLIENT_ID` in `.env`).
6. Follow **Steps 2–6** in the **Google Connection Wizard** to authorize only the permissions you want:
   - **Gmail Job Alerts (`gmail.readonly`)**: Reads job-alert emails & recruiter replies without deleting mail or marking messages read.
   - **Gmail Compose & Send (`gmail.compose`, `gmail.send`)**: Creates drafts and sends approved emails after your preview confirmation.
   - **Gmail Modify (`gmail.modify`, optional)**: Archive/read/trash with confirmation (permanent email deletion stays disabled).
   - **Google Calendar (`calendar.events`)**: Checks conflicts and creates, updates, or cancels confirmed interview events.
   - **Google Drive & Docs (`drive.file`, `documents`, optional)**: Exports tailored documents cleanly without reading unrelated Drive files.

### Important Distinction: What Gmail Authorization Does vs. Does Not Do
- **Reading Job Alerts**: Scans alert emails sent to your Gmail (e.g., Naukri, National Career Service, Foundit, LinkedIn, Indeed, SEEK, Workforce Australia, JobStreet, MYFutureJobs alerts) cleanly in read-only mode.
- **Preparing Drafts**: Saves drafts or prepares preview emails inside Career OS.
- **Sending Recruiter Emails**: Only dispatches via Gmail API when you review and confirm **Send**, or when authorized email-only automation rules pass your guardrails.
- **External Job Portals**: Connecting Gmail **never** logs into or submits forms on LinkedIn, Naukri, Indeed, SEEK, JobStreet, or Workday. Those portals open for your manual review via the **Manual-Exception Queue**.

---

## Step 4: Configure Four-Country Job Discovery

Open **Markets & Portals**, **Sources & Health**, and **Discovery**:

| Country | Currency | Time Zone Example | Example Job Titles & Locations | Free & Optional Sources |
| --- | --- | --- | --- | --- |
| **India (`IN`)** | `INR` | `Asia/Kolkata` | `Senior Backend Engineer`, `Product Manager` — Bengaluru, Hyderabad, Pune, Remote India | Free: **Remote OK**, **Jobicy**, **Remotive**, **Arbeitnow**, **Company Watchlist** (Greenhouse/Lever/Ashby/RSS), Gmail Alerts (`Naukri`, `National Career Service`, `Foundit`, `LinkedIn`). Optional: JSearch, Adzuna, Apify |
| **Malaysia (`MY`)** | `MYR` | `Asia/Kuala_Lumpur` | `Full Stack Engineer`, `Data Analyst` — Kuala Lumpur, Penang, Remote MY | Free: **Remote OK**, **Jobicy**, **Remotive**, **Arbeitnow**, **Company Watchlist**, Gmail Alerts (`JobStreet MY`, `MYFutureJobs`, `LinkedIn`). Optional: JSearch, Apify |
| **Singapore (`SG`)** | `SGD` | `Asia/Singapore` | `Platform Engineer`, `Cloud Architect` — Singapore | Free: **MyCareersFuture SG**, **Remote OK**, **Jobicy**, **Remotive**, **Arbeitnow**, **Company Watchlist**, Gmail Alerts (`JobStreet SG`, `LinkedIn`). Optional: JSearch, Adzuna, Apify |
| **Australia (`AU`)** | `AUD` | `Australia/Sydney`, `Melbourne`, `Brisbane`, `Perth` | `Site Reliability Engineer`, `Engineering Manager` — Sydney, Melbourne, Remote AU | Free: **Remote OK**, **Jobicy**, **Remotive**, **Arbeitnow**, **Company Watchlist**, Gmail Alerts (`SEEK`, `Workforce Australia`, `Indeed AU`, `LinkedIn`). Optional: JSearch, Adzuna, Apify |

- **Company Career Watchlist**: In **Sources & Health**, add target companies using their public Greenhouse, Lever, Ashby, or official RSS feed slug/URL to fetch openings directly with zero API cost.
- **Finding Where Any Job Came From**: Open **Discovery**, select a listing, and click **How Did We Find This Job?** (or open **Sources & Health**) to inspect the **Original Source**, **Collection Method**, **Technical Provider**, duplicate observations, and live freshness check.
- **Safe Test Mode**: Toggle **Test Mode** in **Discovery** to practice scoring, resume tailoring, and tracker workflows with synthetic fixtures labeled `TEST DATA` before connecting real API keys.

---

## Step 5: Intelligent Job Screening (Quick Skill Match + 100-Point AI Evaluation)

Click **Quick Skill Match (No AI Key)** for instant zero-key local matching, or **AI Match Unscored** / **Evaluate Fit** to score jobs with AI against your **actual profile and uploaded resume**:
- **8 Weighted Dimensions (100 Points)**: Technical Skills, Core Responsibilities, Experience Depth, Domain/Industry Context, Tools & Platforms, Location & Work Authorization Fit, Education, and Role Alignment. Missing/omitted criteria redistribute cleanly without penalizing unfairly.
- **Mandatory Requirement Gates**: Marks each core requirement `Met`, `Not Evidenced`, or `Critical Mismatch` with a top alert banner when eligibility gates need attention.
- **Transparent Screening Report**: Explains **Matching Skills**, **Missing Skills & Gaps**, **Candidate Strengths**, **Candidate Weaknesses**, **Risk Factor**, **Reward Factor**, and an **Evidence-Based Recommendation**. Career OS **never** fabricates missing experience to boost a score.

---

## Step 6: Resume & Cover Letter Studio

1. **Documents (Resume Studio)**:
   - Choose your base uploaded resume and click to tailor for a target role, or select any section to refine (`Fix Grammar`, `Sound More Natural`, `Make Concise`, `Technical Polish`, `Remove Clichés`, `Rewrite Intro`, or custom instruction).
   - Inspect the **Original vs. Revised** side-by-side diff, click **Undo** anytime, run the **Prose Quality Check** (flags robotic/cliché wording), approve the version, and export cleanly to **PDF** or **DOCX** (or upload to Google Drive / Google Docs).
2. **Cover Letters & Recruiter Emails**:
   - Open **Cover Letters**, pick a job, select a regional business-letter tone (`IN`, `MY`, `SG`, `AU` + `Standard Professional`, `Technical Achievement`, or `Concise & Direct`), edit naturally, and export PDF/DOCX.
   - Generate tailored recruiter emails in Discovery / Tracker / Calendar & Mail—**always read every word and attachment** before confirming send.

---

## Step 7: Single 18-Column Application Tracker

Career OS maintains **one authoritative 18-column Excel-style Application Tracker** (`Tracker` in the sidebar, plus Kanban/Board toggle and Manual `+ Add Application` / CSV-JSON Batch Import).

### Every Column Explained
| # | Column | What It Tracks |
| --- | --- | --- |
| 1 | **Application ID** | Unique numeric ID plus linked Job ID & Match Report ID |
| 2 | **Job Title** | Role title (click row to inspect screening report, tailored docs, emails & audit trail) |
| 3 | **Company** | Employer name & city/location |
| 4 | **Country** | Market code (`IN`, `MY`, `SG`, `AU`) |
| 5 | **Job Source** | Original discovery source (preserved across duplicate merges, e.g., `LinkedIn`, `MyCareersFuture SG`, `SEEK`) |
| 6 | **Discovery Method** | How it entered (`OFFICIAL_API`, `GMAIL_ALERT`, `APIFY_ACTOR`, `RSS_FEED`, `MANUAL_ENTRY`) |
| 7 | **Match Score** | 100-point alignment score & shortlist priority |
| 8 | **Shortlist Date** | Timestamp when shortlisted |
| 9 | **Resume** | Linked tailored/base resume version (`PDF`/`DOCX` / Drive link) |
| 10 | **Cover Letter** | Linked cover letter version (`PDF`/`DOCX`) |
| 11 | **Application Channel** | Decision Engine route (`EMAIL_APPLICATION`, `OFFICIAL_PORTAL`, `JOB_BOARD`, `RECRUITER_CONTACT`, `MANUAL_REVIEW`) |
| 12 | **Applied Date** | Timestamp when Gmail dispatched or external portal receipt was confirmed |
| 13 | **Current Status** | Active lifecycle status across all 16 stages (`NEW`, `MATCHED`, `SHORTLISTED`, `APPLICATION_PREPARED`, `READY_TO_APPLY`, `AUTO_SUBMITTED`, `APPLIED_CONFIRMED`, `AWAITING_RECRUITER_RESPONSE`, `RECRUITER_RESPONDED`, `INTERVIEW_SCHEDULED`, `INTERVIEW_COMPLETED`, `OFFER_RECEIVED`, `REJECTED`, `WITHDRAWN`, `MANUAL_ACTION_REQUIRED`, `APPLICATION_FAILED`) |
| 14 | **Last Activity** | Last status change, email, or calendar update timestamp |
| 15 | **Next Follow-up** | Scheduled reminder date for polite follow-up |
| 16 | **Interview Date** | Linked interview date/time from **Calendar & Mail** |
| 17 | **Application Link** | Safe validated `https://` job/portal link (shows `Link unavailable` if missing/unsafe) |
| 18 | **Actions** | Quick actions: Update status (`REJECTED`, `WITHDRAWN`, `OFFER_RECEIVED`, etc.), Send/Open Portal, **Confirm Portal Receipt** (`confirm-portal`), Interview Prep, and Export |

### How Audit History, CSV Exports & Backups Work
- Every status transition, email send, portal confirmation, and calendar update writes an immutable audit entry (`actorUserId`, `actionSource`, timestamp, notes) visible inside the Tracker detail drawer.
- Click **Export CSV** in Dashboard or Tracker for an Excel-compatible spreadsheet, or go to **Settings -> Database & Backups** to export a **22-table JSON backup** (API keys and OAuth tokens are excluded automatically).

---

## Step 8: Gmail & Google Calendar Console

Open **Calendar & Mail**:
- **Gmail Job Alerts**: Click **Sync Job Alerts** to parse alert emails (read-only), deduplicate against existing jobs, and automatically screen newly discovered roles into your pipeline.
- **Inbox Replies & Confirmations**: Click **Sync Inbox Replies** to match recruiter replies by Gmail `threadId` or employer domain and update linked Tracker rows (`RECRUITER_RESPONDED` / `INTERVIEW_SCHEDULED`—ambiguous links ask for confirmation before updating).
- **Send Approved Emails**: Compose or open a prepared application email, review recipient + PDF/DOCX attachments + body text, and confirm sending (`ACCEPTED_BY_GMAIL_API`).
- **Google Calendar Interviews**: Create confirmed interviews (checks conflicts first, optionally adds a 45-minute prep block), reschedule times, or cancel events (with confirmation) while staying synced with the Application Tracker's **Interview Date** and status.

---

## Step 9: Autopilot & Responsible Applications

Open **Autopilot** to understand and control automation safely:

1. **Discovery -> Screening -> Resume/Email Prep** can run automatically on schedules you enable without contacting any employer.
2. **Email Applications (`EMAIL_APPLICATION`)** use your authorized Gmail account **only** when a valid human/recruiter address (`!= noreply`) exists and your confirmation/daily caps allow it.
3. **Official Portals & Job Boards (`OFFICIAL_PORTAL`, `JOB_BOARD`)** always route to the **Manual-Exception Queue** (`MANUAL_ACTION_REQUIRED`) because third-party portals require manual login, form fields, CAPTCHAs, or Terms compliance. Click the job link to apply on the company site, then click **Confirm Portal Receipt** to record your confirmation ID in the Tracker.
4. **Automatic Submission Stays OFF by Default**: Keep **Auto-Apply** disabled until you have tested your profile, filters, and document quality thoroughly. Click **Activate Emergency Stop** (bottom-left sidebar guard card) anytime to halt all automated dispatches immediately.

---

## Step 10: Help & Support, Email Transparency & Privacy Controls

Open **Help & Support** in the sidebar (or **Settings -> Legal & Privacy**):
- **Support Tickets & Diagnostics**: Create a tracked support ticket (`SRP-YYYY-NNNNN`), optionally export a secret-stripped **Safe Support Diagnostics** bundle, download your ticket report, or draft a message to `support@srpailabs.com`.
- **Email Transparency & Activity Audit**: Inspect every Career OS-initiated outbound email (application sends, follow-ups, calendar notifications, support reports), filter by category or application, jump directly to related applications, and export reports.
- **Legal Documents & Optional Metadata Consent**: Read [`TERMS_OF_USE.md`](./TERMS_OF_USE.md), [`PRIVACY.md`](./PRIVACY.md), [`DISCLAIMER.md`](./DISCLAIMER.md), [`DATA_PROCESSING_NOTICE.md`](./DATA_PROCESSING_NOTICE.md), [`ACCEPTABLE_USE_POLICY.md`](./ACCEPTABLE_USE_POLICY.md), [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md), and manage **"Share Career OS Activity Metadata with SRP AI LABS"** (strictly **OFF by default**).

