# Third-Party Open-Source Notices

**Career OS — A product by SRP AI LABS.** (*Your career. Your opportunities. Your next move.*)  
**Copyright (c) 2026 Shashank Pasikanti** · Licensed under **GNU AGPL-3.0**

Career OS incorporates or depends upon third-party open-source software and upstream project architecture listed below. All third-party components remain subject to their respective upstream licenses and copyright notices.

## 1. Upstream Derivative Architecture

- **AienTech/Dossier**
  - **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`)
  - **Scope:** Core multi-stage career tracking concepts and structural heritage, extended and customized by **Shashank Pasikanti** under **SRP AI LABS** (`NOTICE.md`).

## 2. Direct Runtime & Build Dependencies (`package.json`)

| Package | Version Range | License | Purpose |
| --- | --- | --- | --- |
| `react`, `react-dom` | `^19.0.1` | MIT | User interface rendering |
| `vite`, `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | MIT | Frontend asset bundling |
| `tailwindcss`, `@tailwindcss/vite`, `autoprefixer` | `^4.3.3` / `^10.4.21` | MIT | Utility CSS framework |
| `express`, `multer` | `^4.21.2` / `^2.5.0` | MIT | Local HTTP API server & upload parsing |
| `pg` | `^8.23.1` | MIT | Optional PostgreSQL 16 driver |
| `pdfkit`, `docx` | `^0.21.0` / `^9.16.2` | MIT | PDF and DOCX resume/cover-letter export |
| `mammoth` | `^1.13.0` | BSD-2-Clause | DOCX text extraction |
| `dotenv` | `^17.2.3` | BSD-2-Clause | Local `.env` loader |
| `lucide-react` | `^0.546.0` | ISC | Monochrome UI icons |
| `motion` | `^12.23.24` | MIT | UI transitions |
| `@google/genai` | `^3.6.1` | Apache-2.0 | Google Gemini SDK |
| `apify-client` | `^2.26.1` | Apache-2.0 | Optional Apify integration client |
| `typescript` | `^7.0.2` | Apache-2.0 | TypeScript compiler |
| `tsx`, `esbuild` | `^4.21.0` / `^0.27.0` | MIT | TypeScript execution & server bundling |

## 3. Bundled Portable Windows Runtime & Containers

- **Node.js 22 LTS (Windows x64 portable ZIP)** — OpenJS Foundation / Node.js Contributors (MIT & bundled V8/OpenSSL/libuv notices included inside `.runtime/node/LICENSE`).
- **Docker Base Images (Docker deployment only):** `node:22-alpine`, `postgres:16-alpine` (PostgreSQL License & Alpine MIT/GPL base packages).

## 4. Full License Text

Refer to [`LICENSE`](./LICENSE) for the complete GNU Affero General Public License v3.0 text and [`NOTICE.md`](./NOTICE.md) for contributor attribution.
