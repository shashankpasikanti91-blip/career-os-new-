# Contributing to Career OS

Thank you for helping improve **Career OS**! All contributions are licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** ([`LICENSE`](./LICENSE)).

## Development Setup
1. **Node.js 22+**: Run `npm ci` (or `npm install`), copy `.env.example` to `.env`, and set a strong `CAREER_OS_SECRET_KEY`.
2. **Type Check & Build**:
   ```bash
   npm run lint
   npm run build
   ```
3. **Run Tests**:
   ```bash
   npx tsx --test tests/career-os.test.ts
   ```
4. **Local Dev Server**:
   ```bash
   npm run dev
   ```
   Opens on `http://127.0.0.1:3000` (Docker Compose binds host `127.0.0.1:3017 -> 3000`).

## Pull Request Checklist
- **No Secrets**: Never commit `.env`, API tokens, Google OAuth secrets, `firebase-applet-config.json`, SQLite files, or personal resumes. Run the CI secret checks before pushing.
- **No Unnecessary Duplication**: Career OS uses a **single 18-column Excel-style Application Tracker** (`src/components/TrackerView.tsx`) and a central **Decision Engine** (`src/server/decisionEngine.ts`). Keep status and relational IDs (`jobId`, `sourceListingId`, `matchReportId`, `gmailThreadId`, `calendarEventId`, `portalConfirmationId`) intact.
- **Preserve Cross-Market & Safety Controls**: Maintain IN/MY/SG/AU market support, Production vs. Test Mode separation, and explicit user confirmation before external email dispatch.
- **Add Tests**: Include or update automated checks in `tests/career-os.test.ts` for any backend or integration changes.
