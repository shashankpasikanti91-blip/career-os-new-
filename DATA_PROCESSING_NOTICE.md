# Data Processing Notice

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)  
**Website:** <https://www.srpailabs.com> · **Support:** `support@srpailabs.com`

> Notice: Prior to commercial multi-tenant SaaS or regulated enterprise distribution, obtain formal jurisdiction-specific legal review.

---

## 1. Local-First Processing Architecture

Career OS executes on your own Windows 11 workstation or private Docker host:

- **Primary Database (`data/career-os.db` or local PostgreSQL 16):** Stores your career profile, uploaded resume metadata, tailored document versions, job listings, weighted match evaluations, application tracker rows, email audit logs, calendar records, and support tickets locally.
- **Uploaded Resumes (`data/uploads/resumes/`):** Original PDF/DOC/DOCX/TXT files stay inside your local installation folder.
- **Server-Side Encryption Vault (`encrypted_credentials` & `google_oauth_tokens`):** Personal AI API keys and Google OAuth tokens are encrypted at rest with **AES-256-GCM** using your local `CAREER_OS_SECRET_KEY`.

## 2. Data Flows Triggered Directly by You

When you explicitly configure and trigger integrations, Career OS sends **only the data required for that action** directly from your machine to the selected external service:

| Integration | Trigger | Data Sent Externally |
| --- | --- | --- |
| **AI Providers (Gemini, OpenRouter, OpenAI)** | Resume extraction, AI match scoring, document rewrite, cover letter draft, interview prep | Resume/profile text, job description wrapped in `<UNTRUSTED_JOB_DESCRIPTION>`, prompt instructions, using **your own personal API key** |
| **Google Gmail API** | Sync Job Alerts / Inbox Replies, Drafts, or Confirmed Send | OAuth bearer token, search queries (`gmail.readonly`), email subject/body/attachments on confirmed send (`gmail.send`) |
| **Google Calendar API** | Conflict checks, scheduling, rescheduling, cancellation | Interview title, company, time range, timezone, meeting link, optional attendees |
| **Google Drive & Docs APIs** | Export document to Drive or Google Docs | Selected resume/cover letter content or exported PDF/DOCX file |
| **Free Public Job Boards & Watchlist** | Run Job Discovery / Refresh Job Details / Watchlist Check | Standard HTTPS GET requests to public feeds (MyCareersFuture SG, Remote OK, Jobicy, Remotive, Arbeitnow, Greenhouse/Lever/Ashby/RSS) |
| **Support Tickets, Feedback & Project Enquiries** | Submitting a ticket (`SRP-YYYY-NNNNN`), feedback (`SRP-FB-YYYY-NNNNN`), or voluntary SRP AI LABS project enquiry (`SRP-ENQ-YYYY-NNNNN`) | Title, category, description, and optional contact/diagnostics you choose (**only** sent externally if `SUPPORT_WEBHOOK_URL` is configured; otherwise saved strictly locally) |
| **Optional Anonymous Product Diagnostics** | **"Help improve Career OS by sharing anonymous product diagnostics."** (**OFF by default**) | Aggregate feature usage counts, launch counts, latency ms, app version, and non-sensitive error category counts. **Never** resumes, job descriptions, Gmail contents, subjects, recipients, attachments, tokens, or API keys |

## 3. Your Controls & Deletion Rights

- You may inspect your own local outbound emails in **Help & Support -> Email Transparency & Activity Audit** (never transmitted to SRP AI LABS).
- You may enable or disable optional anonymous product diagnostics at any time in **Settings -> Legal & Privacy** or **Help & Support -> Product Insights**.
- You may disconnect Google OAuth (`POST /api/oauth/google/disconnect`), delete individual API keys, archive/delete applications and documents, or erase local data cleanly via uninstall.
