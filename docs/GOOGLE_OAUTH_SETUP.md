# Google OAuth 2.0 Setup Guide (Installation Admin & Users)

Career OS separates **installation OAuth setup** (done once by whoever installs Career OS) from **per-user account connection** (done individually by each workspace user inside the **6-step Google Connection Wizard** in **Calendar & Mail**).

Career OS never triggers Firebase preview OAuth projects (`gen-lang-client-*`) or browser-only Implicit tokens for Google Workspace APIs.

---

## Supported Environments

| Environment Mode | Recommended OAuth Client Type | Client Secret | Redirect / Callback URI |
| --- | --- | --- | --- |
| **Windows 11 + Docker Desktop / Local SQLite (`DESKTOP_LOOPBACK`)** | **Desktop app** (PKCE `S256`) *(Recommended)* or Web application | **Optional** for Desktop app (required for Web app) | `http://127.0.0.1:3017/api/oauth/google/callback` |
| **Hosted HTTPS Web Server (`HOSTED_WEB`)** | **Web application** | **Required** (stored encrypted server-side) | `https://your-domain.example/api/oauth/google/callback` |
| **AI Studio Cloud Preview (`AI_STUDIO_PREVIEW`)** | Dedicated **Web application** with HTTPS callback (Firebase fallback blocked) | **Required** if connecting from preview | Exact `https://<preview-host>/api/oauth/google/callback` |

---

## Step 1 — Create Your Google Cloud OAuth Client (Beginner Walkthrough)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project (e.g., `Career OS Personal`).
2. Under **APIs & Services -> Library**, enable the APIs you plan to use:
   - **Gmail API**
   - **Google Calendar API**
   - **Google Drive API** and **Google Docs API** *(optional, only for Drive/Docs export)*
3. Open **Google Auth Platform -> Overview / Branding**:
   - **App name**: e.g., `Career OS Local`
   - **User support email** and **Developer contact information**: your Gmail address.
   - **Audience / User type**: Choose **External** (for personal Gmail accounts) or **Internal** (Google Workspace organization only).
4. **CRITICAL — Add Test Users (Avoids `Error 403: access_denied`)**:
   - Keep **Publishing Status** in **Testing** for personal/friend self-hosted use.
   - Open **Google Auth Platform -> Audience -> Test Users -> Add Users**.
   - Add every exact Gmail address that will click **Connect Google Account** (up to 100 test users; avoids needing a paid CASA Tier 2 security assessment for personal self-hosted use).
5. Open **Data Access -> Scopes** and add only the narrow least-privilege scopes Career OS requests incrementally:
   - `https://www.googleapis.com/auth/gmail.readonly` (Read job alerts & recruiter replies; never marks read or deletes mail)
   - `https://www.googleapis.com/auth/gmail.send` & `https://www.googleapis.com/auth/gmail.compose` (Draft & dispatch confirmed emails)
   - `https://www.googleapis.com/auth/gmail.modify` (Optional mailbox organization; permanent email deletion stays disabled)
   - `https://www.googleapis.com/auth/calendar.events` (Conflict check, interview scheduling, reschedule, cancel)
   - `https://www.googleapis.com/auth/drive.file` & `https://www.googleapis.com/auth/documents` (App-created files/Docs only)
   - Plus standard `openid` and `https://www.googleapis.com/auth/userinfo.email`.
6. Open **Clients -> Create Client**:
   - **Windows 11 / Docker Desktop Localhost (Recommended)**: Select **Desktop app**. Copy the **Client ID** (`.apps.googleusercontent.com`). Client Secret is optional with PKCE `S256`.
   - **Hosted HTTPS Web Server**: Select **Web application**, add your exact **Authorized Redirect URI** (e.g. `https://your-domain/api/oauth/google/callback`), and copy both **Client ID** and **Client Secret**.

---

## Step 2 — Save Installation OAuth Client Once

Choose either method:

- **Option A — 6-Step Google Connection Wizard (UI, Easiest)**:
  1. Open **Calendar & Mail -> Google Connection Wizard -> Step 1: Google Connection Configuration**.
  2. Pick **Desktop App** (for localhost/Docker) or **Web Application** (for hosted HTTPS).
  3. Paste your **Client ID** (and **Client Secret** if using Web App) and click **Save Installation OAuth Client**.
- **Option B — `.env` File**:
  ```env
  GOOGLE_OAUTH_CLIENT_TYPE="DESKTOP"
  GOOGLE_OAUTH_CLIENT_ID="YOUR_CLIENT_ID.apps.googleusercontent.com"
  GOOGLE_OAUTH_CLIENT_SECRET=""
  GOOGLE_OAUTH_REDIRECT_URI="http://127.0.0.1:3017/api/oauth/google/callback"
  ```
  *(Set `GOOGLE_OAUTH_CLIENT_TYPE="WEB"` and populate `GOOGLE_OAUTH_CLIENT_SECRET` if hosting on HTTPS.)* Restart Career OS after editing `.env`.

---

## Step 3 — Connect Individual User Accounts

1. Switch to your desired Career OS workspace (`user-1`, `user-2`, or `user-3`).
2. Open **Calendar & Mail** and follow **Steps 2–6** of the **Google Connection Wizard**.
3. Authorize only the incremental permissions you want (`GMAIL_READ`, `GMAIL_COMPOSE_SEND`, `GMAIL_MODIFY`, `CALENDAR`, `DRIVE_DOCS`).
4. OAuth tokens are encrypted at rest with **AES-256-GCM** in `google_oauth_tokens` strictly scoped by `user_id`. Tokens are never written to browser `localStorage`, exported in JSON backups, or printed in logs.

---

## Step 4 — Troubleshooting OAuth Errors

| Error Condition | Meaning & How to Fix |
| --- | --- |
| `missing_credentials` | Complete **Step 1 (Google Connection Configuration)** with your Google Cloud Client ID before connecting. |
| `app_not_verified` / `test_user_not_authorized` / `access_denied` | Google blocked an unapproved tester or unverified project, or sign-in was cancelled. Add your exact Gmail under **Google Cloud Console -> Google Auth Platform -> Audience -> Test Users**, then retry. |
| `redirect_uri_mismatch` | Copy the exact callback URI shown in **Step 1** into Google Cloud Console (or switch to a **Desktop app** client on Windows/Docker localhost). |
| `invalid_client` | Verify the Client ID ends with `.apps.googleusercontent.com` and re-save any Web Client Secret cleanly. |
| `invalid_grant` / `revoked_access` | Refresh token expired (7 days in Testing mode) or was revoked in Google Account Security. Click **Reconnect Google Account**. |
| `insufficient_scope` | Grant the requested incremental permission card in Steps 3–6 of the Wizard. |
| `access_not_configured` | Enable **Gmail API**, **Google Calendar API**, **Google Drive API**, and **Google Docs API** in Google Cloud Console -> APIs & Services -> Library. |

---

## Public Rollout & Google Verification Policy
- Gmail (`gmail.readonly`, `gmail.send`, `gmail.compose`, `gmail.modify`) uses **Restricted Scopes**; Calendar and Docs use **Sensitive Scopes**.
- **Personal / Friends Self-Hosted**: Keep the OAuth consent screen in **Testing** mode with listed Test Users (or each user configures their own free Desktop OAuth Client). No Google CASA security audit is needed.
- **Public Multi-Tenant Hosting**: Any public SaaS hosting a single shared OAuth Client in **Production** status must pass Google OAuth App Verification and annual CASA Tier 2 assessment before unverified external Gmail users can connect.
