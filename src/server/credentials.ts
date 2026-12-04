import { ApifyClient } from 'apify-client';
import type { CredentialClassification, CredentialSummary } from '../types/career.ts';
import { decryptSecret, encryptSecret, maskSecretValue } from './crypto.ts';
import { DB_ENGINE, dbAll, dbGet, dbRun, getAutomationSettings } from './db.ts';
import { getActiveUserId } from './userContext.ts';

export interface ProviderCredentialMeta {
  provider: string;
  label: string;
  description: string;
  requiredFor: string;
  dependencies: string[];
  impactWhenMissing: string;
  defaultClassification: CredentialClassification;
  fields: Array<{ key: string; label: string; placeholder: string; isSecret: boolean }>;
}

export const CREDENTIAL_CATALOG: ProviderCredentialMeta[] = [
  {
    provider: 'GEMINI',
    label: 'Google Gemini API Key',
    description:
      'Powers AI resume extraction, matching, tailored documents, email intelligence, and interview prep via Gemini low-cost models (gemini-4-hydrogen / gemini-3.1-flash-lite).',
    requiredFor: 'AI Job Matching, Tailored Resumes & Cover Letters, Resume PDF/DOCX Extraction',
    dependencies: ['AI Routing (GEMINI provider)', 'Cover Letter Studio', 'Onboarding Resume Parser'],
    impactWhenMissing: 'AI features fall back to OpenRouter/OpenAI if configured, or deterministic local scoring.',
    defaultClassification: 'REQUIRED',
    fields: [{ key: 'apiKey', label: 'Gemini API Key', placeholder: 'AIza...', isSecret: true }],
  },
  {
    provider: 'OPENROUTER',
    label: 'OpenRouter API Key (Low-Cost Routing)',
    description:
      'Routes AI matching, CV writing, and cover letters through your own OpenRouter key using allowlisted low-cost models (default: openai/gpt-4.1-mini).',
    requiredFor: 'Alternative AI Provider Routing (OPENROUTER)',
    dependencies: ['AI Routing (OPENROUTER provider)'],
    impactWhenMissing: 'No impact unless OpenRouter is selected as your active AI provider or fallback.',
    defaultClassification: 'OPTIONAL',
    fields: [{ key: 'apiKey', label: 'OpenRouter API Key', placeholder: 'sk-or-v1-...', isSecret: true }],
  },
  {
    provider: 'OPENAI',
    label: 'OpenAI Direct API Key (Mini / Luna)',
    description:
      'Direct OpenAI key restricted strictly to cost-optimized models (gpt-5.4-mini, gpt-6-luna, gpt-4o-mini). Never uses flagship reasoning models.',
    requiredFor: 'Alternative AI Provider Routing (OPENAI)',
    dependencies: ['AI Routing (OPENAI provider)'],
    impactWhenMissing: 'No impact unless OpenAI Direct is selected as your active AI provider.',
    defaultClassification: 'OPTIONAL',
    fields: [{ key: 'apiKey', label: 'OpenAI API Key', placeholder: 'sk-...', isSecret: true }],
  },
  {
    provider: 'JSEARCH',
    label: 'JSearch (RapidAPI)',
    description: 'Searches aggregated jobs across LinkedIn, Indeed, Glassdoor, and regional boards in IN, MY, SG, and AU.',
    requiredFor: 'Multi-country live job discovery across India, Malaysia, Singapore, and Australia',
    dependencies: ['Job Discovery Engine (JSEARCH provider)'],
    impactWhenMissing: 'JSearch discovery runs are skipped; free public boards (MyCareersFuture SG, Remotive, Arbeitnow) still operate.',
    defaultClassification: 'OPTIONAL',
    fields: [{ key: 'apiKey', label: 'RapidAPI Key', placeholder: 'Your RapidAPI key', isSecret: true }],
  },
  {
    provider: 'ADZUNA',
    label: 'Adzuna Jobs API',
    description: 'Official regional job search API with dedicated country indexes for India (in), Singapore (sg), and Australia (au).',
    requiredFor: 'Official regional salary-tagged job listings in IN, SG, and AU',
    dependencies: ['Job Discovery Engine (ADZUNA provider)'],
    impactWhenMissing: 'Adzuna discovery runs are skipped; other configured sources remain unaffected.',
    defaultClassification: 'OPTIONAL',
    fields: [
      { key: 'appId', label: 'Adzuna App ID', placeholder: 'App ID', isSecret: false },
      { key: 'appKey', label: 'Adzuna App Key', placeholder: 'App Key', isSecret: true },
    ],
  },
  {
    provider: 'APIFY',
    label: 'Apify API Token (Optional)',
    description: 'Runs user-configured Apify actors against public job sources on demand or schedule using official datasets.',
    requiredFor: 'Scheduled or manual Apify dataset actor imports',
    dependencies: ['Apify Actor Runner', 'APIFY_SYNC Schedule'],
    impactWhenMissing: 'Apify actor runs cannot execute; all official API and Gmail alert channels work normally.',
    defaultClassification: 'OPTIONAL',
    fields: [{ key: 'apiToken', label: 'Apify Personal API Token', placeholder: 'apify_api_...', isSecret: true }],
  },
  {
    provider: 'SEEK_PARTNER',
    label: 'SEEK Partner API (Optional)',
    description: 'Official SEEK Partner OAuth credentials (requires employer/partner approval; AU/MY/SG markets).',
    requiredFor: 'Official SEEK Partner API integration (AU/MY/SG)',
    dependencies: ['Source Registry (SEEK_PARTNER)'],
    impactWhenMissing: 'SEEK listings can still be discovered via Gmail Job Alert ingestion.',
    defaultClassification: 'OPTIONAL',
    fields: [
      { key: 'clientId', label: 'SEEK Client ID', placeholder: 'Partner Client ID', isSecret: false },
      { key: 'clientSecret', label: 'SEEK Client Secret', placeholder: 'Partner Client Secret', isSecret: true },
    ],
  },
  {
    provider: 'OCR',
    label: 'Document / OCR Fallback API (Optional)',
    description: 'Optional external OCR endpoint for image-only resumes when local text or Gemini PDF parsing is unavailable.',
    requiredFor: 'Scanned legacy .DOC / image-only resume OCR fallback',
    dependencies: ['Resume Import (/api/profile/import-resume)'],
    impactWhenMissing: 'Standard PDF, DOCX, TXT, and Gemini PDF parsing remain fully operational.',
    defaultClassification: 'OPTIONAL',
    fields: [
      { key: 'endpoint', label: 'OCR Endpoint URL', placeholder: 'https://...', isSecret: false },
      { key: 'apiKey', label: 'OCR API Key', placeholder: 'Secret token', isSecret: true },
    ],
  },
  {
    provider: 'GOOGLE_CLIENT',
    label: 'Google OAuth Client (Installation Admin)',
    description:
      'Installation-wide Google Cloud OAuth 2.0 Client for self-hosted Gmail, Calendar, Drive, and Docs access. Use Desktop App (PKCE Loopback) for localhost/Docker, or Web Application for HTTPS hosted domains. Configure once as administrator.',
    requiredFor: 'Self-hosted server-side Google OAuth 2.0 (Gmail, Calendar, Drive, Docs)',
    dependencies: ['Google Workspace OAuth (Self-Hosted Server Mode)'],
    impactWhenMissing:
      'Google Workspace integration remains unconfigured until an installation Google OAuth Client ID is saved (or set via GOOGLE_OAUTH_CLIENT_ID in .env).',
    defaultClassification: 'OPTIONAL',
    fields: [
      { key: 'clientId', label: 'OAuth Client ID', placeholder: '123456-abc.apps.googleusercontent.com', isSecret: false },
      { key: 'clientSecret', label: 'OAuth Client Secret (Optional for Desktop PKCE, Required for Web)', placeholder: 'GOCSPX-...', isSecret: true },
      { key: 'clientType', label: 'Client Type (DESKTOP or WEB)', placeholder: 'DESKTOP', isSecret: false },
    ],
  },
];

const KNOWN_ENV_SECRET_NAMES = new Set([
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'OPENAI_API_KEY',
  'JSEARCH_RAPIDAPI_KEY',
  'ADZUNA_APP_ID',
  'ADZUNA_APP_KEY',
  'APIFY_API_TOKEN',
  'SEEK_CLIENT_ID',
  'SEEK_CLIENT_SECRET',
  'OCR_API_KEY',
  'OCR_ENDPOINT',
  'SESSION_SECRET',
  'CAREER_OS_PASSCODE',
  'CAREER_OS_SECRET_KEY',
  'CREDENTIAL_ENCRYPTION_KEY',
  'POSTGRES_PASSWORD',
  'DATABASE_URL',
  'VITE_GOOGLE_CLIENT_ID',
  'GOOGLE_OAUTH_CLIENT_ID',
  'GOOGLE_OAUTH_CLIENT_SECRET',
  'GOOGLE_OAUTH_CLIENT_TYPE',
  'GOOGLE_OAUTH_REDIRECT_URI',
  'GOOGLE_CLOUD_PROJECT',
  'GOOGLE_API_KEY',
]);

function getEnvFallback(provider: string): Record<string, string> {
  if (provider === 'OPENROUTER' && process.env.OPENROUTER_API_KEY) {
    return { apiKey: process.env.OPENROUTER_API_KEY.trim() };
  }
  if (provider === 'OPENAI' && process.env.OPENAI_API_KEY) {
    return { apiKey: process.env.OPENAI_API_KEY.trim() };
  }
  if (provider === 'GEMINI' && process.env.GEMINI_API_KEY) {
    return { apiKey: process.env.GEMINI_API_KEY.trim() };
  }
  if (provider === 'JSEARCH' && process.env.JSEARCH_RAPIDAPI_KEY) {
    return { apiKey: process.env.JSEARCH_RAPIDAPI_KEY.trim() };
  }
  if (provider === 'ADZUNA' && process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    return { appId: process.env.ADZUNA_APP_ID.trim(), appKey: process.env.ADZUNA_APP_KEY.trim() };
  }
  if (provider === 'APIFY' && process.env.APIFY_API_TOKEN) {
    return { apiToken: process.env.APIFY_API_TOKEN.trim() };
  }
  if (provider === 'SEEK_PARTNER' && process.env.SEEK_CLIENT_ID && process.env.SEEK_CLIENT_SECRET) {
    return { clientId: process.env.SEEK_CLIENT_ID.trim(), clientSecret: process.env.SEEK_CLIENT_SECRET.trim() };
  }
  if (provider === 'OCR' && process.env.OCR_API_KEY && process.env.OCR_ENDPOINT) {
    return { apiKey: process.env.OCR_API_KEY.trim(), endpoint: process.env.OCR_ENDPOINT.trim() };
  }
  if (provider === 'GOOGLE_CLIENT' && process.env.GOOGLE_OAUTH_CLIENT_ID) {
    return {
      clientId: process.env.GOOGLE_OAUTH_CLIENT_ID.trim(),
      clientSecret: (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(),
      clientType: (process.env.GOOGLE_OAUTH_CLIENT_TYPE || 'DESKTOP').trim().toUpperCase(),
    };
  }
  return {};
}

export async function getProviderSecrets(provider: string): Promise<Record<string, string>> {
  const userId = getActiveUserId();
  const row = await dbGet<{ encrypted_blob: string; enabled?: unknown }>(
    'SELECT encrypted_blob, enabled FROM encrypted_credentials WHERE user_id = ? AND provider = ?',
    [userId, provider]
  );

  if (row) {
    const isEnabled = row.enabled === undefined || row.enabled === null ? true : Boolean(row.enabled);
    if (!isEnabled) {
      return {};
    }
    if (row.encrypted_blob) {
      try {
        const parsed = JSON.parse(decryptSecret(row.encrypted_blob)) as Record<string, string>;
        if (Object.values(parsed).some((v) => String(v || '').trim().length > 0)) {
          await dbRun(
            'UPDATE encrypted_credentials SET last_used_at = ?, usage_count = COALESCE(usage_count, 0) + 1 WHERE user_id = ? AND provider = ?',
            [new Date().toISOString(), userId, provider]
          );
          return parsed;
        }
      } catch {
        // Corrupt or mismatched encryption key -> do not crash; inspect env fallback
      }
    }
  }

  return getEnvFallback(provider);
}

function classifyCredential(params: {
  meta: ProviderCredentialMeta;
  configured: boolean;
  enabled: boolean;
  hasDb: boolean;
  hasEnv: boolean;
  lastTestStatus: 'UNVERIFIED' | 'CONNECTED' | 'FAILED';
  usageCount: number;
  activeAiProvider: string;
  enabledDiscoveryProviders: string[];
  hasApifyActors: boolean;
}): CredentialClassification {
  const {
    meta,
    configured,
    enabled,
    hasDb,
    hasEnv,
    lastTestStatus,
    usageCount,
    activeAiProvider,
    enabledDiscoveryProviders,
    hasApifyActors,
  } = params;

  if (configured && lastTestStatus === 'FAILED') return 'INVALID';
  if (hasDb && hasEnv) return 'DUPLICATE';

  // Dynamic classification based on active settings
  if (meta.provider === activeAiProvider) return 'REQUIRED';
  if (['GEMINI', 'OPENROUTER', 'OPENAI'].includes(meta.provider)) {
    if (configured && enabled && meta.provider !== activeAiProvider && usageCount === 0) return 'UNUSED';
    return 'OPTIONAL';
  }
  if (meta.provider === 'JSEARCH' || meta.provider === 'ADZUNA') {
    if (enabledDiscoveryProviders.includes(meta.provider)) return 'REQUIRED';
    return configured && usageCount === 0 ? 'UNUSED' : 'OPTIONAL';
  }
  if (meta.provider === 'APIFY') {
    return hasApifyActors ? 'OPTIONAL' : configured ? 'UNUSED' : 'OPTIONAL';
  }
  if (meta.provider === 'SEEK_PARTNER' || meta.provider === 'OCR' || meta.provider === 'GOOGLE_CLIENT') {
    return configured && lastTestStatus === 'UNVERIFIED' && !enabled ? 'NEEDS_REVIEW' : meta.defaultClassification;
  }
  return meta.defaultClassification;
}

export function detectUnknownEnvCredentials(): CredentialSummary[] {
  const userId = getActiveUserId();
  const unknowns: CredentialSummary[] = [];
  for (const [key, rawVal] of Object.entries(process.env)) {
    if (!rawVal || !String(rawVal).trim()) continue;
    if (KNOWN_ENV_SECRET_NAMES.has(key)) continue;
    // Ignore standard OS/Cloud runtime variables
    if (/^(PATH|HOME|USER|SHELL|PWD|TERM|LANG|NODE_|NPM_|VITE_|PORT|APP_|PG|POSTGRES|CLOUD_|GOOGLE_APPLICATION|XDG_|SSH_|DBUS_|GIT_)/i.test(key)) {
      continue;
    }
    if (/(API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|RAPIDAPI|OPENAI|ANTHROPIC|GROQ|MISTRAL|DEEPSEEK|COHERE|SERPAPI|APIFY|TOKEN|SECRET|PASSWORD)/i.test(key)) {
      unknowns.push({
        provider: `ENV:${key}`,
        label: `Detected Environment Variable: ${key}`,
        description:
          'Found in server process environment variables outside the standard Career OS credential catalog. Shown read-only and masked for security review — never auto-deleted.',
        fields: [{ key: 'value', label: key, placeholder: '', isSecret: true }],
        configured: true,
        enabled: false,
        classification: 'UNKNOWN',
        requiredFor: 'Not mapped to a known Career OS feature',
        dependencies: [],
        impactWhenMissing: 'Career OS does not read this variable unless explicitly mapped.',
        sourceType: 'ENV_FALLBACK',
        hasEnvDuplicate: false,
        ownerUserId: 'SERVER_ENV',
        lastUsedAt: null,
        usageCount: 0,
        isUnknownEnvKey: true,
        maskedValues: { value: maskSecretValue(String(rawVal)) },
        lastTestedAt: null,
        lastTestStatus: 'UNVERIFIED',
        lastTestMessage: `Detected in server environment (active workspace: ${userId}). Review before removing from .env.`,
      });
    }
  }
  return unknowns;
}

export async function listCredentialSummaries(): Promise<CredentialSummary[]> {
  const userId = getActiveUserId();
  const settings = await getAutomationSettings();
  const rows = await dbAll<{
    provider: string;
    masked_values_json: unknown;
    enabled: unknown;
    last_tested_at: unknown;
    last_test_status: string;
    last_test_message: string;
    last_used_at: unknown;
    usage_count: unknown;
  }>(
    'SELECT provider, masked_values_json, enabled, last_tested_at, last_test_status, last_test_message, last_used_at, usage_count FROM encrypted_credentials WHERE user_id = ?',
    [userId]
  );

  const rowMap = new Map(rows.map((r) => [r.provider, r]));

  const catalogEntries: CredentialSummary[] = CREDENTIAL_CATALOG.map((meta) => {
    const dbRow = rowMap.get(meta.provider);
    const envFallback = getEnvFallback(meta.provider);
    const hasDb = Boolean(dbRow);
    const hasEnv = Object.keys(envFallback).length > 0;
    let maskedValues: Record<string, string> = {};

    if (dbRow) {
      maskedValues =
        typeof dbRow.masked_values_json === 'string'
          ? JSON.parse(dbRow.masked_values_json || '{}')
          : ((dbRow.masked_values_json || {}) as Record<string, string>);
    } else if (hasEnv) {
      for (const f of meta.fields) {
        if (envFallback[f.key]) {
          maskedValues[f.key] = f.isSecret ? maskSecretValue(envFallback[f.key]) : envFallback[f.key];
        }
      }
    }

    const configured = hasDb || hasEnv;
    const enabled = dbRow ? dbRow.enabled !== 0 && dbRow.enabled !== false : hasEnv;
    const lastTestStatus = (dbRow?.last_test_status as CredentialSummary['lastTestStatus']) || 'UNVERIFIED';
    const usageCount = Number(dbRow?.usage_count || 0);
    const sourceType: CredentialSummary['sourceType'] =
      hasDb && hasEnv ? 'BOTH' : hasDb ? 'DATABASE' : hasEnv ? 'ENV_FALLBACK' : 'NONE';

    const classification = classifyCredential({
      meta,
      configured,
      enabled,
      hasDb,
      hasEnv,
      lastTestStatus,
      usageCount,
      activeAiProvider: settings.aiRouting.activeProvider,
      enabledDiscoveryProviders: settings.enabledProviders,
      hasApifyActors: (settings.apifyActors || []).some((a) => a.enabled),
    });

    return {
      provider: meta.provider,
      label: meta.label,
      description: meta.description,
      fields: meta.fields,
      configured,
      enabled,
      classification,
      requiredFor: meta.requiredFor,
      dependencies: meta.dependencies,
      impactWhenMissing: meta.impactWhenMissing,
      sourceType,
      hasEnvDuplicate: hasDb && hasEnv,
      ownerUserId: userId,
      lastUsedAt: dbRow?.last_used_at ? String(dbRow.last_used_at) : null,
      usageCount,
      isUnknownEnvKey: false,
      maskedValues,
      lastTestedAt: dbRow?.last_tested_at ? String(dbRow.last_tested_at) : null,
      lastTestStatus,
      lastTestMessage: !enabled && hasDb
        ? 'Disabled by user (encrypted key preserved)'
        : dbRow?.last_test_message ||
          (hasDb
            ? 'Saved (encrypted AES-256-GCM)'
            : hasEnv
            ? 'Loaded from server environment secret'
            : 'Not configured'),
    };
  });

  return [...catalogEntries, ...detectUnknownEnvCredentials()];
}

export async function saveProviderCredentials(
  provider: string,
  values: Record<string, string>
): Promise<CredentialSummary> {
  const userId = getActiveUserId();
  const meta = CREDENTIAL_CATALOG.find((m) => m.provider === provider);
  if (!meta) throw new Error(`Unsupported credential provider: ${provider}`);

  const existing = await getProviderSecrets(provider);
  const merged: Record<string, string> = { ...existing };
  for (const field of meta.fields) {
    const rawVal = values[field.key];
    if (typeof rawVal === 'string' && rawVal.trim() && !rawVal.includes('••••')) {
      merged[field.key] = rawVal.trim();
    }
  }

  const hasAny = meta.fields.some((f) => Boolean(merged[f.key]?.trim()));
  if (!hasAny) {
    throw new Error(`Please provide valid values for ${meta.label}.`);
  }

  const masked: Record<string, string> = {};
  for (const f of meta.fields) {
    const val = merged[f.key] || '';
    masked[f.key] = f.isSecret ? maskSecretValue(val) : val;
  }

  const encryptedBlob = encryptSecret(JSON.stringify(merged));
  const now = new Date().toISOString();

  await dbRun(
    `INSERT INTO encrypted_credentials (user_id, provider, encrypted_blob, masked_values_json, enabled, last_tested_at, last_test_status, last_test_message, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, 'UNVERIFIED', 'Saved (encrypted AES-256-GCM)', ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       encrypted_blob = excluded.encrypted_blob,
       masked_values_json = excluded.masked_values_json,
       enabled = excluded.enabled,
       last_test_status = 'UNVERIFIED',
       last_test_message = 'Updated (run connection test)',
       updated_at = excluded.updated_at`,
    [userId, provider, encryptedBlob, JSON.stringify(masked), DB_ENGINE === 'postgres' ? true : 1, now]
  );

  const list = await listCredentialSummaries();
  return list.find((item) => item.provider === provider)!;
}

export async function toggleProviderCredentialEnabled(provider: string, enabled: boolean): Promise<CredentialSummary> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT provider FROM encrypted_credentials WHERE user_id = ? AND provider = ?', [
    userId,
    provider,
  ]);
  if (!row) {
    throw new Error(`Save a credential for ${provider} in this workspace before toggling it.`);
  }
  await dbRun(
    'UPDATE encrypted_credentials SET enabled = ?, updated_at = ? WHERE user_id = ? AND provider = ?',
    [DB_ENGINE === 'postgres' ? enabled : enabled ? 1 : 0, new Date().toISOString(), userId, provider]
  );
  const list = await listCredentialSummaries();
  const found = list.find((item) => item.provider === provider);
  if (!found) throw new Error(`Provider ${provider} not found.`);
  return found;
}

export async function getProviderUsageDetails(provider: string): Promise<{
  provider: string;
  ownerUserId: string;
  classification: CredentialClassification;
  requiredFor: string;
  dependencies: string[];
  impactWhenMissing: string;
  lastUsedAt: string | null;
  usageCount: number;
  recentAiCalls: number;
  recentSourceRuns: number;
}> {
  const userId = getActiveUserId();
  const summaries = await listCredentialSummaries();
  const summary = summaries.find((s) => s.provider === provider);
  if (!summary) throw new Error(`Unknown provider: ${provider}`);

  const aiRow = await dbGet<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM ai_usage_logs WHERE user_id = ? AND provider = ?',
    [userId, provider]
  );
  const runRow = await dbGet<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM job_source_runs WHERE user_id = ? AND provider_id = ?',
    [userId, provider]
  );

  return {
    provider,
    ownerUserId: summary.ownerUserId,
    classification: summary.classification,
    requiredFor: summary.requiredFor,
    dependencies: summary.dependencies,
    impactWhenMissing: summary.impactWhenMissing,
    lastUsedAt: summary.lastUsedAt,
    usageCount: summary.usageCount,
    recentAiCalls: Number(aiRow?.cnt || 0),
    recentSourceRuns: Number(runRow?.cnt || 0),
  };
}

export async function deleteProviderCredentials(provider: string): Promise<void> {
  const userId = getActiveUserId();
  await dbRun('DELETE FROM encrypted_credentials WHERE user_id = ? AND provider = ?', [userId, provider]);
}

async function updateTestStatus(
  provider: string,
  status: 'CONNECTED' | 'FAILED',
  message: string
): Promise<void> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT provider FROM encrypted_credentials WHERE user_id = ? AND provider = ?', [
    userId,
    provider,
  ]);
  const now = new Date().toISOString();
  if (row) {
    await dbRun(
      'UPDATE encrypted_credentials SET last_tested_at = ?, last_test_status = ?, last_test_message = ? WHERE user_id = ? AND provider = ?',
      [now, status, message, userId, provider]
    );
  }
}

export async function verifyOpenRouterModels(apiKey?: string): Promise<{
  ok: boolean;
  callableIds: string[];
  error?: string;
}> {
  const secrets = await getProviderSecrets('OPENROUTER');
  const key = (apiKey || secrets.apiKey || '').trim();
  if (!key) {
    return { ok: false, callableIds: [], error: 'OpenRouter API key not configured.' };
  }
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { ok: false, callableIds: [], error: `OpenRouter returned HTTP ${res.status}.` };
    }
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    const allowlist = [
      'openai/gpt-4.1-mini',
      'openai/gpt-4.1-nano',
      'google/gemini-2.5-flash-lite',
      'meta-llama/llama-3.3-70b-instruct:free',
    ];
    const allIds = new Set((data.data || []).map((m) => m.id));
    const callableIds = allowlist.filter((id) => allIds.has(id));
    return { ok: true, callableIds };
  } catch (err: any) {
    return { ok: false, callableIds: [], error: err.message || 'Failed to query OpenRouter catalogue.' };
  }
}

export async function testProviderConnection(provider: string): Promise<{
  ok: boolean;
  status: 'CONNECTED' | 'FAILED';
  message: string;
}> {
  const userId = getActiveUserId();
  const row = await dbGet<{ enabled?: unknown; encrypted_blob?: string }>(
    'SELECT enabled, encrypted_blob FROM encrypted_credentials WHERE user_id = ? AND provider = ?',
    [userId, provider]
  );
  if (row && (row.enabled === 0 || row.enabled === false)) {
    return {
      ok: false,
      status: 'FAILED',
      message: `${provider} credential is currently disabled. Enable it first to test connectivity.`,
    };
  }

  const secrets = await getProviderSecrets(provider);
  const timeoutSignal = AbortSignal.timeout(10000);

  try {
    if (provider === 'OPENROUTER') {
      const apiKey = secrets.apiKey;
      if (!apiKey) throw new Error('OpenRouter API key is not configured.');
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: timeoutSignal,
      });
      if (!res.ok) throw new Error(`OpenRouter API rejected the key (HTTP ${res.status}).`);
      const catalogue = await res.json();
      const ids = new Set((catalogue?.data || []).map((m: any) => String(m.id)));
      const hasDefault = ids.has('openai/gpt-4.1-mini');
      const msg = hasDefault
        ? 'Verified OpenRouter connectivity; openai/gpt-4.1-mini confirmed in live model catalogue.'
        : 'Verified OpenRouter key; select a confirmed low-cost model from catalogue.';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'OPENAI') {
      const apiKey = secrets.apiKey;
      if (!apiKey) throw new Error('OpenAI API key is not configured.');
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: timeoutSignal,
      });
      if (!res.ok) throw new Error(`OpenAI API rejected the key (HTTP ${res.status}).`);
      const msg = 'Verified OpenAI Direct API access (restricted to low-cost mini/luna allowlist).';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'GEMINI') {
      const apiKey = secrets.apiKey;
      if (!apiKey) throw new Error('Gemini API key is not configured.');
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(apiKey)}`,
        { signal: timeoutSignal }
      );
      if (!res.ok) throw new Error(`Gemini API rejected the key (HTTP ${res.status}).`);
      const msg = 'Verified Gemini API access (low-cost models: gemini-4-hydrogen / gemini-3.1-flash-lite).';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'JSEARCH') {
      const apiKey = secrets.apiKey;
      if (!apiKey) throw new Error('JSearch RapidAPI key is not configured.');
      const res = await fetch('https://jsearch.p.rapidapi.com/search?query=software%20engineer%20Singapore&num_pages=1', {
        headers: {
          'X-RapidAPI-Key': apiKey,
          'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
        },
        signal: timeoutSignal,
      });
      if (!res.ok) throw new Error(`JSearch returned HTTP ${res.status}.`);
      const msg = 'Verified JSearch RapidAPI connectivity.';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'ADZUNA') {
      const { appId, appKey } = secrets;
      if (!appId || !appKey) throw new Error('Adzuna App ID and App Key are required.');
      const res = await fetch(
        `https://api.adzuna.com/v1/api/jobs/sg/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=1&what=software`,
        { signal: timeoutSignal }
      );
      if (!res.ok) throw new Error(`Adzuna returned HTTP ${res.status}.`);
      const msg = 'Verified Adzuna SG/IN/AU API credentials.';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'APIFY') {
      const token = secrets.apiToken;
      if (!token) throw new Error('Apify API token is not configured.');
      const client = new ApifyClient({ token });
      const user = await client.user('me').get();
      if (!user) throw new Error('Unable to authenticate Apify account.');
      const msg = `Connected to Apify account (${user.username || 'verified'}).`;
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'SEEK_PARTNER') {
      if (!secrets.clientId || !secrets.clientSecret) {
        throw new Error('SEEK Partner API requires approved Client ID and Client Secret.');
      }
      const msg = 'SEEK Partner credentials saved (partner token exchange occurs during AU/NZ/MY/SG partner runs).';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'OCR') {
      if (!secrets.endpoint || !secrets.apiKey) throw new Error('OCR endpoint and API key are required.');
      const parsed = new URL(secrets.endpoint);
      if (parsed.protocol !== 'https:') throw new Error('OCR endpoint must use HTTPS.');
      const msg = `Configured HTTPS OCR endpoint (${parsed.hostname}).`;
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    if (provider === 'GOOGLE_CLIENT') {
      if (!secrets.clientId) throw new Error('Google OAuth Client ID is empty.');
      if (!secrets.clientId.includes('.apps.googleusercontent.com')) {
        throw new Error('Google OAuth Client ID should end with .apps.googleusercontent.com.');
      }
      const cType = String(secrets.clientType || 'DESKTOP').trim().toUpperCase() === 'WEB' ? 'WEB' : 'DESKTOP';
      if (cType === 'WEB' && !secrets.clientSecret) {
        throw new Error('Web Application OAuth clients require a server-side Client Secret.');
      }
      const msg =
        cType === 'WEB'
          ? 'Hosted Web Google OAuth Client ID & Secret saved (encrypted server-side).'
          : secrets.clientSecret
          ? 'Desktop PKCE Google OAuth Client ID & optional Secret saved (encrypted server-side).'
          : 'Desktop PKCE Google OAuth Client ID saved (encrypted server-side).';
      await updateTestStatus(provider, 'CONNECTED', msg);
      return { ok: true, status: 'CONNECTED', message: msg };
    }

    throw new Error(`Unknown provider: ${provider}`);
  } catch (err: any) {
    const safeMessage = String(err.message || 'Connection failed').slice(0, 220);
    await updateTestStatus(provider, 'FAILED', safeMessage);
    return { ok: false, status: 'FAILED', message: safeMessage };
  }
}
