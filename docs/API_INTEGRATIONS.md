# AI & Job Market API Integrations Guide

All API keys in Career OS are **optional** for basic local exploration and manual tracking, and **AES-256-GCM encrypted at rest** per workspace when added under **Settings -> API Keys**.

## 1. AI Providers (Low-Cost Allowlist Routing)
Career OS restricts AI requests to vetted low-cost models, logs SHA-256 prompt cache hits, and tracks token telemetry without silent provider fallbacks.

| Provider | Accepted Key Env Var / Vault ID | Allowed Models | Notes |
| --- | --- | --- | --- |
| **Google Gemini** | `GEMINI_API_KEY` (`GEMINI`) | `gemini-4-hydrogen`, `gemini-3.1-flash-lite` | Recommended primary provider for match scoring & prose rewriting |
| **OpenRouter** | `OPENROUTER_API_KEY` (`OPENROUTER`) | `openai/gpt-4.1-mini`, `openai/gpt-4.1-nano`, `google/gemini-2.5-flash-lite`, `meta-llama/llama-3.3-70b-instruct:free` | Great single-key alternative with free-tier model option |
| **OpenAI Direct** | `OPENAI_API_KEY` (`OPENAI`) | `gpt-5.4-mini`, `gpt-6-luna`, `gpt-4o-mini` | Optional direct OpenAI integration |

## 2. Four-Country Job Market Providers (`IN`, `MY`, `SG`, `AU`)
- **MyCareersFuture Singapore (`SG`)**: Built-in public API adapter (no key required).
- **Remotive & Arbeitnow**: Public remote/regional feeds with strict IN/MY/SG/AU filtering (no key required).
- **Custom RSS & Direct Company ATS**: Configure public RSS/Greenhouse/Lever/Workday feeds in **Markets & Portals / Sources & Health** (validated against SSRF rules).
- **JSearch (`JSEARCH_RAPIDAPI_KEY`)**: Covers `in`, `my`, `sg`, `au` via RapidAPI.
- **Adzuna (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`)**: Covers `in`, `sg`, `au` via Adzuna Developer Portal.
- **Apify (`APIFY_API_TOKEN`)**: Optional Apify actors for custom company portals.
- **Safe Test Adapter (Test Mode Only)**: Generates deterministic local synthetic roles across IN/MY/SG/AU; blocked automatically whenever **Production Mode** is active.
