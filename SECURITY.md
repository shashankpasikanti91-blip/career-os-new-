# Security Policy

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)  
**Website:** <https://www.srpailabs.com> · **Security & Support:** `support@srpailabs.com`

## Supported Versions
Security patches and dependency updates are applied to the latest `main` branch and tagged releases of **Career OS**.

## Reporting a Vulnerability
Please **do not** open a public GitHub issue for suspected security vulnerabilities, secret exposures, authentication bypasses, or SSRF/XSS bugs.

Instead, report vulnerabilities privately via GitHub Security Advisories (**Security -> Advisories -> Report a vulnerability**) on the repository, including:
- Affected file path(s) or API endpoint(s)
- Reproduction steps or proof-of-concept request
- Impact assessment (e.g., workspace isolation, OAuth token handling, local privilege scope)

## Security Architecture Highlights
- **Per-User Workspace Isolation & Passcode Authentication**: Signed HMAC-SHA256 `x-career-session` cookies/tokens (`src/server/auth.ts`), scrypt passcode hashing (`N=16384`), and workspace ownership checks on user updates (`PATCH /api/users/:id`) and private workspace routes.
- **Encrypted Secret Vault & OAuth Token Storage**: API keys (`encrypted_credentials`) and server-side Google OAuth tokens (`google_oauth_tokens`) are encrypted at rest with **AES-256-GCM** using `CAREER_OS_SECRET_KEY`. `exportFullBackup(true)` excludes credential vaults, passcode hashes, and OAuth tokens.
- **PKCE OAuth 2.0 & Revocation Handling**: Server-side Google OAuth (`src/server/googleOAuth.ts`) enforces S256 PKCE challenges, state binding (`userId` + CSRF nonce), automatic refresh, and `invalid_grant` revocation detection.
- **Upload Path Confinement & Download Header Sanitization (`server.ts`)**: Uploaded resume temp paths are verified with `path.resolve` + `path.sep` confinement inside `UPLOADS_DIR`, and Google Drive download `Content-Disposition` filenames are sanitized to strip CR/LF, quotes, and path separators.
- **SSRF & Prompt-Injection Defenses**: External ATS/JD URL fetching (`src/server/gmailAlerts.ts`, `src/server/discovery.ts`) blocks loopback/private/link-local CIDRs and cloud metadata hosts, restricts protocols to HTTP/HTTPS, and wraps untrusted job descriptions in `<UNTRUSTED_JOB_DESCRIPTION>` prompt fences.
- **Loopback Binding by Default**: Docker Compose binds `127.0.0.1:${APP_PORT:-3017}:3000` so unproxied LAN exposure does not occur unintentionally.

## Pre-Release Secret Hygiene Rules
- `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `firebase-applet-config.json`, `data/`, `backups/`, `.aistudio/`, `.playwright-cli/`, `public/assets/aistudio/`, `*.db`, `*.sqlite*`, `*.sql` (except `deploy/postgres-schema.sql`), `*.pem`, `*.key`, and service-account JSONs.
- CI runs automated secret-pattern scanning (`gitleaks` + regex checks) alongside TypeScript lint and integration tests in `.github/workflows/security.yml`.
- **Dependency Notes**: A read-only `bun audit` check highlights 5 transitive upstream advisories (`firebase` -> `@grpc/grpc-js < 1.13.6`, `apify-client` -> `basic-ftp <= 6.2.3`); neither Firestore gRPC transport nor Apify FTP paths are invoked by Career OS server routes.

