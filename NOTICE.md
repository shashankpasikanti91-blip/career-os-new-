# Legal Notices, Brand Hierarchy, Copyright & Third-Party Attribution

- **Parent Brand / Organization:** **SRP AI LABS** (<https://www.srpailabs.com> · `support@srpailabs.com`)
- **Product:** **Career OS** (`Career OS — A product by SRP AI LABS.`)
- **Tagline:** *Your career. Your opportunities. Your next move.*
- **Official Repository:** <https://github.com/shashankpasikanti/Career-OS>
- **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`) — see [`LICENSE`](./LICENSE)
- **Additional Legal Notices:** [`TERMS_OF_USE.md`](./TERMS_OF_USE.md), [`PRIVACY.md`](./PRIVACY.md), [`DATA_PROCESSING_NOTICE.md`](./DATA_PROCESSING_NOTICE.md), [`ACCEPTABLE_USE_POLICY.md`](./ACCEPTABLE_USE_POLICY.md), [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

> **Product Statement:** Career OS is an intelligent career management platform by SRP AI LABS.

---

## 1. Copyright Attribution & Legal Distinction

Copyright (c) 2026 **Shashank Pasikanti** (`@shashankpasikanti`)

**Copyright Distinction:** While **Career OS** is published as a product under the **SRP AI LABS** parent brand, original source enhancements and product contributions listed below remain attributed to **Copyright (c) 2026 Shashank Pasikanti** unless ownership is legally assigned to SRP AI LABS. Shashank Pasikanti directed and contributed original architecture, workflows, branding, backend integrations, and user-experience enhancements layered over the AGPL-3.0 foundation, including:

- **Career OS Product Architecture & Coral-Orange UX** (`src/App.tsx`, `src/components/CareerOsLogo.tsx`, compact responsive viewport architecture with independent sidebar & workspace scrolling)
- **Four-Country Job Market Engine (`IN`, `MY`, `SG`, `AU`)** (`src/server/discovery.ts`, `src/components/MarketsView.tsx`, `src/components/DiscoveryView.tsx`, US-restriction filtering, Australian multi-timezone handling, Safe Test Mode separation)
- **Intelligent Job Evaluation & Decision Engine** (`src/server/ai.ts`, `src/server/decisionEngine.ts`, 100-point weighted evaluation with mandatory requirement checks, P1–P4 tiers, freshness gates, and channel routing)
- **Single 18-Column Application Tracker & Reconciliation** (`src/components/TrackerView.tsx`, `src/server/reconciliation.ts`, `src/server/db.ts`, 16 lifecycle statuses, actor-attributed audit logs, portal confirmation capture, and manual/batch import)
- **Read-Only Gmail Job-Alert Processing & Real Gmail Application Engine** (`src/server/gmailAlerts.ts`, `src/server/workspace.ts`, RFC 2822 / `multipart/mixed` PDF/DOCX attachments, reply thread matching, confirmation gates)
- **Installation-Once Server-Side Google OAuth & Google Workspace Sync** (`src/server/googleOAuth.ts`, PKCE `S256`, incremental scopes, AES-256-GCM token encryption, revocation handling, Google Calendar interview sync, Drive/Docs workflows)
- **Natural Prose Resume & Cover Letter Studios** (`src/components/ProfileDocumentsView.tsx`, `src/components/CoverLetterStudioView.tsx`, `src/server/exporter.ts`, section rewriting diffs, Undo history, PDF/DOCX export)
- **AI Provider Routing, Low-Cost Allowlist & Encrypted Credential Vault** (`src/server/credentials.ts`, `src/server/crypto.ts`, per-workspace OpenRouter/OpenAI/Gemini routing, AES-256-GCM vault encryption)
- **Per-User Workspace Isolation & Passcode Authentication** (`src/server/auth.ts`, `src/server/userContext.ts`, 3 isolated workspaces, scrypt passcodes, HMAC-SHA256 sessions)
- **Windows 11 Deployment, Migration & Documentation Suite** (`deploy/windows/install.ps1`, `deploy/windows/install-local.ps1`, Docker + PostgreSQL 16 schema, SQLite migration scripts, `USER_GUIDE.md`, `DEPLOYMENT.md`, `SECURITY.md`, `PRIVACY.md`, `DISCLAIMER.md`)

---

## 2. Upstream Open-Source Attribution (AGPL-3.0)

Career OS builds upon open-source concepts and structural foundations derived from:

- **AienTech/Dossier** — Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. All inherited and modified derivative files remain governed by AGPL-3.0.

No inherited upstream code is claimed as solely original, and all derivative distribution obligations under AGPL-3.0 are preserved.

---

## 3. Third-Party Open-Source Components

Career OS uses unmodified open-source packages resolved from npm (with source/binary distributions subject to each package's upstream license):

| Package | Version (`package.json`) | License | Role |
| --- | --- | --- | --- |
| `react`, `react-dom` | `^19.0.1` | MIT | Frontend UI library |
| `vite`, `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | MIT | Frontend dev server & bundler |
| `tailwindcss`, `@tailwindcss/vite`, `autoprefixer` | `^4.3.3` / `^10.4.21` | MIT | Utility CSS styling framework |
| `express`, `multer` | `^4.21.2` / `^2.5.0` | MIT | Backend HTTP server & upload middleware |
| `pg` | `^8.23.1` | MIT | PostgreSQL client driver |
| `pdfkit`, `docx` | `^0.21.0` / `^9.16.2` | MIT | PDF and DOCX document exporters |
| `mammoth` | `^1.13.0` | BSD-2-Clause | DOCX resume text extraction |
| `dotenv` | `^17.2.3` | BSD-2-Clause | `.env` configuration loader |
| `lucide-react` | `^0.546.0` | ISC | UI icon set |
| `motion` | `^12.23.24` | MIT | UI transitions |
| `@google/genai` | `^3.6.1` | Apache-2.0 | Google Gemini TypeScript SDK |
| `apify-client` | `^2.26.1` | Apache-2.0 | Optional Apify job actor client |
| `firebase` | `^13.4.0` | Apache-2.0 | Optional client Firebase Auth helper |
| `typescript` | `^7.0.2` | Apache-2.0 | Static type checking |
| `tsx`, `esbuild` | `^4.21.0` / `^0.25.0` | MIT | TypeScript execution & bundling |

> Docker image deployments also pull official base images (`node:22-alpine`, `postgres:16-alpine`) subject to their respective upstream open-source licenses.
