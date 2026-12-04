import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Eye,
  KeyRound,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/workspaceAuth.ts';
import type {
  ActivityMetadataConsent,
  ActivityShareHistoryRecord,
  AIProviderId,
  AIRoutingSettings,
  AIUsageSummary,
  ApiKeyConsentStatus,
  ApifyActorConfig,
  ApifyRunRecord,
  AutomationSettings,
  CredentialClassification,
  CredentialSummary,
  ErrorLogRecord,
  LowCostModelSpec,
  ShortlistThresholdConfig,
  UserWorkspace,
} from '../types/career.ts';

interface SettingsViewProps {
  settings: AutomationSettings;
  errors: ErrorLogRecord[];
  credentials: CredentialSummary[];
  apifyRuns: ApifyRunRecord[];
  aiUsage: AIUsageSummary | null;
  dbHealth: { engine: string; ok: boolean; error?: string } | null;
  passcodeActive: boolean;
  users?: UserWorkspace[];
  activeUserId?: string;
  onUpdateUserWorkspace?: (
    userId: string,
    patch: { displayName?: string; email?: string; roleLabel?: string }
  ) => Promise<void>;
  onToggleCredentialEnabled?: (provider: string, enabled: boolean) => Promise<void>;
  onSaveSettings: (patch: Partial<AutomationSettings>) => Promise<void>;
  onSaveCredential: (provider: string, values: Record<string, string>) => Promise<void>;
  onTestCredential: (provider: string) => Promise<void>;
  onDeleteCredential: (provider: string) => Promise<void>;
  onRunApifyActor: (actorConfigId?: string) => Promise<void>;
  onResolveError: (id: number) => Promise<void>;
  onSetupPasscode: (enabled: boolean, passcode?: string) => Promise<void>;
  onExportBackup: () => void;
  onExportConfig: () => void;
  onRequestRestoreBackup: (snapshot: Record<string, unknown>) => void;
  onOpenDisclaimer?: () => void;
  onOpenSupportLegal?: () => void;
}

const CLASSIFICATION_BADGES: Record<CredentialClassification, string> = {
  REQUIRED: 'bg-rose-50 text-rose-700 border border-rose-200',
  OPTIONAL: 'bg-sky-50 text-sky-700 border border-sky-200',
  UNUSED: 'bg-slate-100 text-slate-600 border border-slate-200',
  DUPLICATE: 'bg-amber-50 text-amber-800 border border-amber-200',
  UNKNOWN: 'bg-purple-50 text-purple-800 border border-purple-200',
  EXPIRED: 'bg-red-100 text-red-800 border border-red-200',
  INVALID: 'bg-red-100 text-red-800 border border-red-200',
  NEEDS_REVIEW: 'bg-amber-100 text-amber-900 border border-amber-300',
};

// Strict Low-Cost / Mini / Nano / Lite Model Allowlist ONLY (No Pro, flagship, or deep-reasoning models)
const LOW_COST_MODELS_BY_PROVIDER: Record<AIProviderId, LowCostModelSpec[]> = {
  OPENROUTER: [
    {
      provider: 'OPENROUTER',
      id: 'openai/gpt-4.1-mini',
      label: 'OpenAI GPT-4.1 Mini (OpenRouter Default)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.4,
      outputPer1MTokensUsd: 1.6,
      description: 'Default low-cost model via OpenRouter.',
    },
    {
      provider: 'OPENROUTER',
      id: 'openai/gpt-4.1-nano',
      label: 'OpenAI GPT-4.1 Nano (Ultra Low-Cost)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.1,
      outputPer1MTokensUsd: 0.4,
      description: 'Lowest-cost classification and extraction.',
    },
    {
      provider: 'OPENROUTER',
      id: 'google/gemini-2.5-flash-lite',
      label: 'Gemini 2.5 Flash Lite (OpenRouter)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.1,
      outputPer1MTokensUsd: 0.4,
      description: 'Ultra-low-cost Gemini Flash Lite route.',
    },
    {
      provider: 'OPENROUTER',
      id: 'meta-llama/llama-3.3-70b-instruct:free',
      label: 'Llama 3.3 70B Instruct (OpenRouter Free)',
      tier: 'FREE',
      inputPer1MTokensUsd: 0,
      outputPer1MTokensUsd: 0,
      description: 'Free rate-limited OpenRouter community model.',
    },
  ],
  OPENAI: [
    {
      provider: 'OPENAI',
      id: 'gpt-5.4-mini',
      label: 'OpenAI GPT-5.4 Mini (Low-Cost)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.25,
      outputPer1MTokensUsd: 1.0,
      description: 'Preferred direct OpenAI low-cost model.',
    },
    {
      provider: 'OPENAI',
      id: 'gpt-6-luna',
      label: 'OpenAI GPT-6 Luna (Cost-Optimized)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.12,
      outputPer1MTokensUsd: 0.48,
      description: 'Cost-optimized direct OpenAI model.',
    },
    {
      provider: 'OPENAI',
      id: 'gpt-4o-mini',
      label: 'OpenAI GPT-4o Mini',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.15,
      outputPer1MTokensUsd: 0.6,
      description: 'Lightweight OpenAI direct model.',
    },
  ],
  GEMINI: [
    {
      provider: 'GEMINI',
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen (Fast & Low-Cost)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.15,
      outputPer1MTokensUsd: 0.6,
      description: 'Cost-optimized Gemini 4 model.',
    },
    {
      provider: 'GEMINI',
      id: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite (Ultra Low-Cost)',
      tier: 'LOW_COST',
      inputPer1MTokensUsd: 0.075,
      outputPer1MTokensUsd: 0.3,
      description: 'Lowest-cost Gemini model.',
    },
  ],
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  errors,
  credentials,
  apifyRuns,
  aiUsage,
  dbHealth,
  passcodeActive,
  users = [],
  activeUserId = 'user-1',
  onUpdateUserWorkspace,
  onToggleCredentialEnabled,
  onSaveSettings,
  onSaveCredential,
  onTestCredential,
  onDeleteCredential,
  onRunApifyActor,
  onResolveError,
  onSetupPasscode,
  onExportBackup,
  onExportConfig,
  onRequestRestoreBackup,
  onOpenDisclaimer,
  onOpenSupportLegal,
}) => {
  const [aiRouting, setAiRouting] = useState<AIRoutingSettings>(
    settings.aiRouting || {
      activeProvider: 'GEMINI',
      allowExplicitFallback: false,
      fallbackProvider: 'OPENROUTER',
      fallbackModel: 'openai/gpt-4.1-mini',
      responseCachingEnabled: true,
      monthlyBudgetUsd: 10,
    }
  );
  const [aiModels, setAiModels] = useState(settings.aiModels);
  const [maxFreshnessDays, setMaxFreshnessDays] = useState(settings.maxFreshnessDays || 30);
  const [thresholds, setThresholds] = useState<ShortlistThresholdConfig>(
    settings.shortlistThresholds || { priorityMin: 90, strongMin: 85, qualifiedMin: 80, secondaryMin: 70 }
  );
  const [timeZone, setTimeZone] = useState(settings.timeZone);
  const [newPasscode, setNewPasscode] = useState('');
  const [credDrafts, setCredDrafts] = useState<Record<string, Record<string, string>>>({});
  const [credFilter, setCredFilter] = useState<'ALL' | 'REQUIRED' | 'OPTIONAL' | 'UNUSED' | 'DUPLICATE'>('ALL');
  const [confirmDeleteCred, setConfirmDeleteCred] = useState<CredentialSummary | null>(null);
  const [apiKeyConsent, setApiKeyConsent] = useState<ApiKeyConsentStatus | null>(null);
  const [pendingCredSave, setPendingCredSave] = useState<{ provider: string; draft: Record<string, string> } | null>(null);
  const [apiConsentBusy, setApiConsentBusy] = useState(false);
  const [activityConsent, setActivityConsent] = useState<ActivityMetadataConsent | null>(null);
  const [shareHistory, setShareHistory] = useState<ActivityShareHistoryRecord[]>([]);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [usageModalData, setUsageModalData] = useState<{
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
  } | null>(null);
  const [userDrafts, setUserDrafts] = useState<
    Record<string, { displayName: string; email: string; roleLabel: string }>
  >({});
  const [newActorName, setNewActorName] = useState('');
  const [newActorId, setNewActorId] = useState('');
  const [newActorInput, setNewActorInput] = useState('{"country":"SG","maxItems":20}');
  const [orVerify, setOrVerify] = useState<{ ok: boolean; callableIds: string[]; error?: string } | null>(null);
  const [verifyingOr, setVerifyingOr] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [kConsent, actConsent, actHist] = await Promise.all([
          apiFetch<ApiKeyConsentStatus>('/api/privacy/api-key-consent'),
          apiFetch<ActivityMetadataConsent>('/api/privacy/activity-consent'),
          apiFetch<ActivityShareHistoryRecord[]>('/api/privacy/activity-history'),
        ]);
        setApiKeyConsent(kConsent);
        setActivityConsent(actConsent);
        setShareHistory(actHist);
      } catch {
        // non-blocking
      }
    })();
  }, [activeUserId]);

  const handleToggleActivityDiagnostics = async (enabled: boolean) => {
    setPrivacyBusy(true);
    try {
      const updated = await apiFetch<ActivityMetadataConsent>('/api/privacy/activity-consent', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      setActivityConsent(updated);
      const hist = await apiFetch<ActivityShareHistoryRecord[]>('/api/privacy/activity-history');
      setShareHistory(hist);
    } finally {
      setPrivacyBusy(false);
    }
  };

  const handleAcceptApiKeyConsent = async () => {
    setApiConsentBusy(true);
    try {
      const updated = await apiFetch<ApiKeyConsentStatus>('/api/privacy/api-key-consent', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setApiKeyConsent(updated);
      if (pendingCredSave) {
        const { provider, draft } = pendingCredSave;
        setPendingCredSave(null);
        await onSaveCredential(provider, draft);
        setCredDrafts((prev) => ({ ...prev, [provider]: {} }));
      }
    } finally {
      setApiConsentBusy(false);
    }
  };

  const catalogCredentials = credentials.filter((c) => !c.isUnknownEnvKey);
  const unknownEnvCredentials = credentials.filter((c) => c.isUnknownEnvKey);
  const filteredCatalogCredentials = catalogCredentials.filter((c) => {
    if (credFilter === 'ALL') return true;
    if (credFilter === 'UNUSED') return c.classification === 'UNUSED' || c.classification === 'NEEDS_REVIEW';
    return c.classification === credFilter;
  });

  const handleOpenUsageModal = async (provider: string) => {
    const res = await apiFetch<{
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
    }>(`/api/credentials/${provider}/usage`);
    setUsageModalData(res);
  };

  const activeProviderModels = LOW_COST_MODELS_BY_PROVIDER[aiRouting.activeProvider] || LOW_COST_MODELS_BY_PROVIDER.GEMINI;
  const fallbackProviderModels =
    LOW_COST_MODELS_BY_PROVIDER[aiRouting.fallbackProvider || 'OPENROUTER'] || LOW_COST_MODELS_BY_PROVIDER.OPENROUTER;

  const handleProviderChange = (nextProvider: AIProviderId) => {
    const allowed = LOW_COST_MODELS_BY_PROVIDER[nextProvider];
    const defaultId = allowed[0].id;
    const secondaryId = allowed[1]?.id || defaultId;
    setAiRouting((prev) => ({ ...prev, activeProvider: nextProvider }));
    setAiModels({
      jobMatching: defaultId,
      resumeGeneration: defaultId,
      coverLetterGeneration: defaultId,
      recruiterEmailAnalysis: secondaryId,
      interviewPreparation: defaultId,
    });
  };

  const handleVerifyOpenRouter = async () => {
    setVerifyingOr(true);
    try {
      const res = await apiFetch<{ openRouterVerification: { ok: boolean; callableIds: string[]; error?: string } }>(
        '/api/ai/models?verifyOpenRouter=1'
      );
      setOrVerify(res.openRouterVerification);
    } finally {
      setVerifyingOr(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    onRequestRestoreBackup(parsed);
    e.target.value = '';
  };

  const setCredField = (provider: string, key: string, value: string) => {
    setCredDrafts((prev) => ({
      ...prev,
      [provider]: { ...(prev[provider] || {}), [key]: value },
    }));
  };

  const addApifyActor = async () => {
    if (!newActorName.trim() || !newActorId.trim()) return;
    const actor: ApifyActorConfig = {
      id: `apify-${Date.now()}`,
      name: newActorName.trim(),
      actorId: newActorId.trim(),
      enabled: true,
      countries: ['IN', 'MY', 'SG', 'AU'],
      maxItemsPerRun: 25,
      inputJson: newActorInput,
      scheduleMinutes: 1440,
    };
    await onSaveSettings({ apifyActors: [...(settings.apifyActors || []), actor] });
    setNewActorName('');
    setNewActorId('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Settings, Low-Cost AI Routing &amp; Encrypted Keys
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure OpenRouter, OpenAI, and Gemini low-cost models, monitor AI spend, manage encrypted credentials, set shortlist/freshness rules, and handle PostgreSQL/SQLite backups.
          </p>
        </div>
        {onOpenDisclaimer && (
          <button
            type="button"
            onClick={onOpenDisclaimer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 shrink-0"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            About &amp; Testing Notice
          </button>
        )}
      </div>

      {/* Multi-Provider Low-Cost AI Model Routing & Cost Telemetry */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Multi-Provider Low-Cost AI Model Policy &amp; Routing
              </h2>
              <p className="text-xs text-slate-500">
                Strictly restricted to fast, low-cost mini/nano/lite models. Expensive flagship, Pro, and deep-reasoning models are blocked, and silent provider fallbacks are disabled unless explicitly opted in below.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={verifyingOr}
            onClick={handleVerifyOpenRouter}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#EA580C] bg-[#FFF2EC] rounded-xl hover:bg-[#FFE5D6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {verifyingOr ? 'Checking Catalogue...' : 'Verify OpenRouter Catalogue'}
          </button>
        </div>

        {orVerify && (
          <div
            className={`rounded-xl p-3 text-xs border ${
              orVerify.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {orVerify.ok ? (
              <span>
                OpenRouter live catalogue verified callable low-cost IDs:{' '}
                <strong className="font-mono">{orVerify.callableIds.join(', ') || 'None matched'}</strong>
              </span>
            ) : (
              <span>OpenRouter check: {orVerify.error}</span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-600 mb-1">Active AI Provider</label>
            <select
              value={aiRouting.activeProvider}
              onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
            >
              <option value="OPENROUTER">OpenRouter (Multi-Model Low-Cost)</option>
              <option value="OPENAI">OpenAI Direct (gpt-5.4-mini / gpt-6-luna)</option>
              <option value="GEMINI">Google Gemini (Hydrogen / Flash Lite)</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Monthly AI Spend Cap (USD)</label>
            <input
              type="number"
              min={1}
              step={1}
              value={aiRouting.monthlyBudgetUsd}
              onChange={(e) => setAiRouting({ ...aiRouting, monthlyBudgetUsd: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Local Time Zone</label>
            <input
              type="text"
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {(
            [
              ['jobMatching', 'Job Matching & Screening'],
              ['resumeGeneration', 'Tailored Resume & Rewrite'],
              ['coverLetterGeneration', 'Cover Letter Studio'],
              ['recruiterEmailAnalysis', 'Recruiter Email & Alert Parsing'],
              ['interviewPreparation', 'Interview Preparation'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className="block font-medium text-slate-600 mb-1">{label}</label>
              <select
                value={aiModels[key]}
                onChange={(e) => setAiModels({ ...aiModels, [key]: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                {activeProviderModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} (${m.inputPer1MTokensUsd}/1M in)
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        {/* Explicit Fallback & Caching Opt-In */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={aiRouting.responseCachingEnabled}
                onChange={(e) => setAiRouting({ ...aiRouting, responseCachingEnabled: e.target.checked })}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Enable SHA-256 prompt response caching (reduces duplicate token spend)
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={aiRouting.allowExplicitFallback}
                onChange={(e) => setAiRouting({ ...aiRouting, allowExplicitFallback: e.target.checked })}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Allow Explicit Fallback Provider (OFF by default — fails loudly if disabled)
            </label>
          </div>

          {aiRouting.allowExplicitFallback && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-slate-600 mb-1">Explicit Fallback Provider</label>
                <select
                  value={aiRouting.fallbackProvider || 'OPENROUTER'}
                  onChange={(e) => {
                    const fp = e.target.value as AIProviderId;
                    setAiRouting({
                      ...aiRouting,
                      fallbackProvider: fp,
                      fallbackModel: LOW_COST_MODELS_BY_PROVIDER[fp][0].id,
                    });
                  }}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="OPENROUTER">OpenRouter</option>
                  <option value="OPENAI">OpenAI Direct</option>
                  <option value="GEMINI">Google Gemini</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Explicit Fallback Low-Cost Model</label>
                <select
                  value={aiRouting.fallbackModel || fallbackProviderModels[0].id}
                  onChange={(e) => setAiRouting({ ...aiRouting, fallbackModel: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                >
                  {fallbackProviderModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* AI Usage Telemetry */}
        {aiUsage && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-3">
              <div className="text-slate-500">Total AI Calls</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">{aiUsage.totalCalls}</div>
            </div>
            <div className="rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-3">
              <div className="text-slate-500">Cache Hits Saved</div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums">{aiUsage.cacheHits}</div>
            </div>
            <div className="rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-3">
              <div className="text-slate-500">Total Tokens Used</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {aiUsage.totalTokens.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-3">
              <div className="text-slate-500">Estimated Cost</div>
              <div className="text-lg font-bold text-[#EA580C] tabular-nums">
                ${aiUsage.totalEstimatedCostUsd.toFixed(4)}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onSaveSettings({ aiRouting, aiModels, timeZone })}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
          >
            Save AI Routing &amp; Timezone
          </button>
        </div>
      </div>

      {/* Shortlist Thresholds & Freshness Policy */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-[#FF7A45]" />
          <h2 className="text-base font-semibold text-slate-900">
            Shortlisting Tiers (100-Pt Weighted) &amp; Job Freshness Window
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-600 mb-1">P1 Priority Min</label>
            <input
              type="number"
              min={70}
              max={100}
              value={thresholds.priorityMin}
              onChange={(e) => setThresholds({ ...thresholds, priorityMin: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">P2 Strong Min</label>
            <input
              type="number"
              min={60}
              max={95}
              value={thresholds.strongMin}
              onChange={(e) => setThresholds({ ...thresholds, strongMin: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">P3 Qualified Min</label>
            <input
              type="number"
              min={50}
              max={90}
              value={thresholds.qualifiedMin}
              onChange={(e) => setThresholds({ ...thresholds, qualifiedMin: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">P4 Secondary Min</label>
            <input
              type="number"
              min={40}
              max={85}
              value={thresholds.secondaryMin}
              onChange={(e) => setThresholds({ ...thresholds, secondaryMin: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">Max Job Age (Days)</label>
            <input
              type="number"
              min={7}
              max={90}
              value={maxFreshnessDays}
              onChange={(e) => setMaxFreshnessDays(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onSaveSettings({ shortlistThresholds: thresholds, maxFreshnessDays })}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
          >
            Save Shortlist &amp; Freshness Policy
          </button>
        </div>
      </div>

      {/* Integration & Credential Management Centre */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Integration &amp; Credential Management Centre
              </h2>
              <p className="text-xs text-slate-500">
                Workspace-isolated AES-256-GCM encrypted credentials ({activeUserId}). Plaintext secrets never leave the server.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-50 border border-slate-200 rounded-xl text-[11px]">
            {(['ALL', 'REQUIRED', 'OPTIONAL', 'UNUSED', 'DUPLICATE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setCredFilter(tab)}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  credFilter === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL'
                  ? `All (${catalogCredentials.length})`
                  : tab === 'UNUSED'
                  ? 'Unused / Review'
                  : tab}
              </button>
            ))}
          </div>
        </div>

        {/* Personal API Key Responsibility Notice */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-600 max-w-3xl">
            <strong className="text-slate-900">Personal API Key Responsibility:</strong>{' '}
            Your AI and third-party API keys are encrypted with AES-256-GCM in your local Career OS workspace. Usage charges, rate limits, and third-party provider terms remain your responsibility. SRP AI LABS never collects or reads your keys.
          </div>
          {apiKeyConsent?.accepted ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5" /> Key Notice Acknowledged
            </span>
          ) : (
            <button
              type="button"
              disabled={apiConsentBusy}
              onClick={() => void handleAcceptApiKeyConsent()}
              className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 shrink-0"
            >
              Acknowledge Key Responsibility
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCatalogCredentials.map((cred) => {
            const draft = credDrafts[cred.provider] || {};
            const hasDraftInput = Object.values(draft).some((v) => String(v || '').trim().length > 0);
            const storedInDb = cred.sourceType === 'DATABASE' || cred.sourceType === 'BOTH';
            return (
              <div
                key={cred.provider}
                className={`rounded-xl border p-4 space-y-3 text-xs ${
                  !cred.enabled && cred.configured
                    ? 'border-slate-200 bg-slate-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">{cred.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          CLASSIFICATION_BADGES[cred.classification] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {cred.classification}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                        {cred.sourceType === 'BOTH'
                          ? 'DB + Env'
                          : cred.sourceType === 'DATABASE'
                          ? 'Encrypted DB'
                          : cred.sourceType === 'ENV_FALLBACK'
                          ? 'Env Var'
                          : 'Unset'}
                      </span>
                    </div>
                    <p className="text-slate-500 mt-1">{cred.description}</p>
                  </div>
                  <span
                    className={`font-semibold shrink-0 ${
                      !cred.enabled && cred.configured
                        ? 'text-slate-500'
                        : cred.lastTestStatus === 'CONNECTED'
                        ? 'text-emerald-700'
                        : cred.lastTestStatus === 'FAILED'
                        ? 'text-rose-600'
                        : cred.configured
                        ? 'text-[#EA580C]'
                        : 'text-slate-400'
                    }`}
                  >
                    {!cred.enabled && cred.configured
                      ? 'Disabled'
                      : cred.lastTestStatus === 'CONNECTED'
                      ? 'Connected'
                      : cred.lastTestStatus === 'FAILED'
                      ? 'Failed'
                      : cred.configured
                      ? 'Configured'
                      : 'Not Set'}
                  </span>
                </div>

                {/* Feature dependency & impact metadata */}
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5 space-y-1 text-[11px] text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-700">Used For:</span> {cred.requiredFor}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">If Missing / Disabled:</span>{' '}
                    {cred.impactWhenMissing}
                  </div>
                  {cred.hasEnvDuplicate && (
                    <div className="text-amber-800 font-medium">
                      Duplicate notice: Key exists in both encrypted DB and server .env (DB value takes priority).
                    </div>
                  )}
                </div>

                {cred.fields.map((field) => (
                  <div key={field.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-slate-700">{field.label}</label>
                      {cred.maskedValues[field.key] && (
                        <span className="font-mono text-[11px] text-slate-500">
                          Saved: {cred.maskedValues[field.key]}
                        </span>
                      )}
                    </div>
                    <input
                      type={field.isSecret ? 'password' : 'text'}
                      placeholder={field.placeholder}
                      value={draft[field.key] || ''}
                      onChange={(e) => setCredField(cred.provider, field.key, e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                  <span>{cred.lastTestMessage}</span>
                  <span>
                    Calls: <strong>{cred.usageCount}</strong>
                    {cred.lastUsedAt ? ` · Last used ${new Date(cred.lastUsedAt).toLocaleDateString()}` : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!hasDraftInput}
                      onClick={async () => {
                        if (apiKeyConsent && !apiKeyConsent.accepted) {
                          setPendingCredSave({ provider: cred.provider, draft });
                          return;
                        }
                        await onSaveCredential(cred.provider, draft);
                        setCredDrafts((prev) => ({ ...prev, [cred.provider]: {} }));
                      }}
                      className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg disabled:opacity-40"
                    >
                      Save Key
                    </button>
                    <button
                      type="button"
                      onClick={() => onTestCredential(cred.provider)}
                      className="px-3 py-1.5 font-semibold text-[#EA580C] bg-[#FFF2EC] rounded-lg hover:bg-[#FFE5D6]"
                    >
                      Test
                    </button>
                    {storedInDb && onToggleCredentialEnabled && (
                      <button
                        type="button"
                        onClick={() => onToggleCredentialEnabled(cred.provider, !cred.enabled)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold rounded-lg border ${
                          cred.enabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {cred.enabled ? 'Disable' : 'Enable'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenUsageModal(cred.provider)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                      <Eye className="h-3 w-3" /> Usage
                    </button>
                  </div>
                  {storedInDb && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCred(cred)}
                      className="inline-flex items-center gap-1 text-rose-600 hover:underline font-medium"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Unknown / Unmapped Server Environment Variables (Read-Only & Masked) */}
        {unknownEnvCredentials.length > 0 && (
          <div className="rounded-xl bg-purple-50/50 border border-purple-200 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-purple-950">
                Detected Unmapped Server Environment Keys ({unknownEnvCredentials.length})
              </div>
              <span className="text-[11px] font-medium text-purple-800">
                Read-only &amp; masked — never auto-deleted
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {unknownEnvCredentials.map((unk) => (
                <div key={unk.provider} className="rounded-lg bg-white border border-purple-100 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">{unk.fields[0]?.label || unk.provider}</span>
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                      UNKNOWN
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-600">
                    Masked value: {unk.maskedValues.value || '••••••••'}
                  </div>
                  <div className="text-[11px] text-slate-500">{unk.lastTestMessage}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Multi-User Isolated Workspace Management */}
      {users.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Isolated User Workspaces ({users.length})
              </h2>
              <p className="text-xs text-slate-500">
                Each workspace maintains strictly isolated profiles, jobs, applications, documents, credentials, and passcode locks. Switch active workspace from the top header bar.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {users.map((u) => {
              const draft = userDrafts[u.id] || {
                displayName: u.displayName,
                email: u.email,
                roleLabel: u.roleLabel,
              };
              const isCurrent = u.id === activeUserId;
              return (
                <div
                  key={u.id}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    isCurrent ? 'border-[#FF7A45] bg-[#FFF8F5]' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-800">{u.id}</span>
                    <div className="flex items-center gap-1.5">
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded bg-[#FF7A45] text-white text-[10px] font-bold">
                          ACTIVE
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        {u.hasPasscode ? 'Passcode On' : 'Open'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Display Name</label>
                    <input
                      type="text"
                      value={draft.displayName}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({ ...prev, [u.id]: { ...draft, displayName: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Role / Track Label</label>
                    <input
                      type="text"
                      value={draft.roleLabel}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({ ...prev, [u.id]: { ...draft, roleLabel: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Contact Email</label>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({ ...prev, [u.id]: { ...draft, email: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  {onUpdateUserWorkspace && (
                    <button
                      type="button"
                      onClick={() => onUpdateUserWorkspace(u.id, draft)}
                      className="w-full py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      Save Workspace Details
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Google Workspace Testing Mode, Desktop Loopback & DPAPI Guide */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#FF7A45]" />
          <h2 className="text-base font-semibold text-slate-900">
            Google Workspace OAuth Guide, Desktop Loopback &amp; Windows DPAPI
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-slate-600 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
            <div className="font-semibold text-slate-900">1. OAuth Testing Mode (Private Personal Use)</div>
            <p>
              Keep your Google Cloud OAuth consent screen in <strong>Testing</strong> status and list your Gmail under <strong>Google Auth Platform → Audience → Test Users</strong>. No Google App Verification is required for up to 100 personal test accounts.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
            <div className="font-semibold text-slate-900">2. Desktop PKCE vs. Hosted Web OAuth</div>
            <p>
              On Windows localhost / Docker Desktop, the administrator enters a <strong>Desktop App</strong> Client ID once in <strong>Calendar &amp; Mail → Google Connection Wizard</strong> or in <code>.env</code> / <code>GOOGLE_CLIENT</code> (PKCE <code>S256</code>, Client Secret optional). Hosted HTTPS servers require a confidential <strong>Web Application</strong> Client Secret and HTTPS callback URI.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
            <div className="font-semibold text-slate-900">3. Windows 11 Secret Key Isolation</div>
            <p>
              API keys are never logged or exported in backups. On Windows 11 Docker installs, <code>install.ps1</code> generates a unique per-folder <code>CAREER_OS_SECRET_KEY</code>, or you can wrap the master key via Windows DPAPI in local host deployments.
            </p>
          </div>
        </div>
      </div>

      {/* Optional Apify Actor Runner */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Apify Legal Job Feed Integration (Optional)</h2>
              <p className="text-xs text-slate-500">
                Requires your Apify API token above. All fetched items are automatically validated, capped, throttled (15 min), and filtered through IN · MY · SG · AU rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRunApifyActor()}
            disabled={!(settings.apifyActors || []).some((a) => a.enabled)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" /> Run Enabled Actors
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <input
            type="text"
            placeholder="Label (e.g. SG Tech Feed)"
            value={newActorName}
            onChange={(e) => setNewActorName(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl"
          />
          <input
            type="text"
            placeholder="Actor ID (e.g. username/actor-name)"
            value={newActorId}
            onChange={(e) => setNewActorId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl"
          />
          <input
            type="text"
            placeholder='Input JSON (e.g. {"country":"SG"})'
            value={newActorInput}
            onChange={(e) => setNewActorInput(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl font-mono"
          />
          <button
            type="button"
            disabled={!newActorName.trim() || !newActorId.trim()}
            onClick={addApifyActor}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-slate-900 rounded-xl disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add Actor
          </button>
        </div>

        {(settings.apifyActors || []).length > 0 && (
          <div className="divide-y divide-slate-100 text-xs">
            {(settings.apifyActors || []).map((actor, idx) => (
              <div key={actor.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">
                    {actor.name} · <span className="font-mono text-slate-600">{actor.actorId}</span>
                  </div>
                  <div className="text-slate-500">Markets: {actor.countries.join(', ')}</div>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={actor.enabled}
                      onChange={(e) => {
                        const next = [...(settings.apifyActors || [])];
                        next[idx] = { ...actor, enabled: e.target.checked };
                        void onSaveSettings({ apifyActors: next });
                      }}
                      className="rounded border-slate-300 text-[#FF7A45]"
                    />
                    Enabled
                  </label>
                  <button
                    type="button"
                    onClick={() => onRunApifyActor(actor.id)}
                    className="px-2.5 py-1 font-semibold text-[#EA580C] bg-[#FFF2EC] rounded-lg"
                  >
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveSettings({
                        apifyActors: (settings.apifyActors || []).filter((a) => a.id !== actor.id),
                      })
                    }
                    className="text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {apifyRuns.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100 pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100">
                  <th className="py-1.5 pr-3">Actor</th>
                  <th className="py-1.5 px-3">Status</th>
                  <th className="py-1.5 px-3 text-right">Fetched</th>
                  <th className="py-1.5 px-3 text-right">Saved</th>
                  <th className="py-1.5 pl-3 text-right">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {apifyRuns.slice(0, 6).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-mono text-slate-800">{r.actorId}</td>
                    <td className="py-2 px-3 font-semibold">{r.status}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{r.itemsFetched}</td>
                    <td className="py-2 px-3 text-right font-semibold text-emerald-700 tabular-nums">{r.jobsSaved}</td>
                    <td className="py-2 pl-3 text-right text-slate-500 tabular-nums">
                      {new Date(r.startedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Privacy & Anonymous Product Diagnostics Consent */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4 text-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Privacy &amp; Anonymous Product Diagnostics
              </h2>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Off by default. When enabled, Career OS counts only non-personal app launches, feature usage counts, latency, and non-sensitive error categories. Career OS <strong>never</strong> accesses, forwards, or collects personal Gmail emails, resumes, cover letters, job descriptions, OAuth tokens, or API keys.
            </p>
            {activityConsent && <p className="text-[11px] text-slate-500">{activityConsent.note}</p>}
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                disabled={privacyBusy}
                checked={Boolean(activityConsent?.enabled)}
                onChange={(e) => void handleToggleActivityDiagnostics(e.target.checked)}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Help improve Career OS by sharing anonymous product diagnostics.
            </label>
            {onOpenSupportLegal && (
              <button
                type="button"
                onClick={onOpenSupportLegal}
                className="px-3 py-2 text-xs font-semibold text-[#EA580C] bg-[#FFF2EC] rounded-xl hover:bg-[#FFE5D6] whitespace-nowrap"
              >
                Open Insights &amp; Legal Hub
              </button>
            )}
          </div>
        </div>

        {shareHistory.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
            <div className="font-semibold text-slate-700">Consent &amp; Withdrawal Audit History</div>
            <div className="divide-y divide-slate-200/60 max-h-32 overflow-y-auto">
              {shareHistory.slice(0, 5).map((item) => (
                <div key={item.id} className="py-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600">
                    <strong className="font-mono text-slate-800">{item.action}</strong> — {item.summary}
                  </span>
                  <span className="text-slate-400 tabular-nums shrink-0">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Backup & Restore + Passcode Lock */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#FF7A45]" />
              <h2 className="text-base font-semibold text-slate-900">Database &amp; Backups</h2>
            </div>
            {dbHealth && (
              <span className="text-xs font-semibold text-emerald-700">
                {dbHealth.engine.toUpperCase()} {dbHealth.ok ? 'Healthy' : 'Error'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            All backup exports strip encrypted API keys and secrets cleanly so you can back up or share configuration safely.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F]"
            >
              <Download className="h-3.5 w-3.5" />
              Full Data Backup
            </button>
            <button
              type="button"
              onClick={onExportConfig}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Config Only (No Secrets)
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Restore JSON
              <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
            </label>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#FF7A45]" />
              <h2 className="text-base font-semibold text-slate-900">Workspace Passcode Lock ({activeUserId})</h2>
            </div>
            <span className="text-xs font-semibold text-slate-600">
              {passcodeActive ? 'Active' : 'Unlocked'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Protect the active Career OS workspace ({activeUserId}) with a local scrypt-hashed passcode.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="password"
              placeholder="New passcode (min 4 chars)"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <button
              type="button"
              disabled={newPasscode.length < 4}
              onClick={async () => {
                await onSetupPasscode(true, newPasscode);
                setNewPasscode('');
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl disabled:opacity-50"
            >
              Enable Lock
            </button>
            {passcodeActive && (
              <button
                type="button"
                onClick={() => onSetupPasscode(false)}
                className="px-3 py-2 text-xs font-medium text-rose-600 bg-rose-50 rounded-xl"
              >
                Disable
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error Logs Console */}
      <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Error Management Log ({errors.filter((e) => !e.resolved).length} open)
            </h2>
          </div>
        </div>
        {errors.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No errors recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {errors.map((err) => (
              <div key={err.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800">
                    {err.category} · {err.source}
                  </div>
                  <div className="text-slate-600 mt-0.5">{err.message}</div>
                  <div className="text-slate-400 mt-0.5 tabular-nums">{new Date(err.createdAt).toLocaleString()}</div>
                </div>
                {err.resolved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-medium shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Resolved
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onResolveError(err.id)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 shrink-0"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Confirm Credential Deletion Modal */}
      {confirmDeleteCred && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Delete {confirmDeleteCred.label} Key?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteCred(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-slate-600 leading-relaxed">
              This removes the encrypted secret stored for workspace <strong>{confirmDeleteCred.ownerUserId}</strong>.
            </p>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
              <strong>Impact:</strong> {confirmDeleteCred.impactWhenMissing}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteCred(null)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteCred.provider;
                  setConfirmDeleteCred(null);
                  await onDeleteCredential(target);
                }}
                className="px-4 py-2 font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credential Usage Details Modal */}
      {usageModalData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#FF7A45]" />
                <h3 className="text-base font-bold text-slate-900">
                  {usageModalData.provider} Usage &amp; Impact
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUsageModalData(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-slate-700">
              <div>
                <strong>Workspace Owner:</strong> {usageModalData.ownerUserId}
              </div>
              <div>
                <strong>Classification:</strong> {usageModalData.classification}
              </div>
              <div>
                <strong>Used For:</strong> {usageModalData.requiredFor}
              </div>
              <div>
                <strong>Dependencies:</strong> {usageModalData.dependencies.join(', ') || 'None'}
              </div>
              <div>
                <strong>Impact When Missing:</strong> {usageModalData.impactWhenMissing}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-400">Key Uses</div>
                  <div className="font-bold text-slate-900 tabular-nums">{usageModalData.usageCount}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-400">AI Calls</div>
                  <div className="font-bold text-slate-900 tabular-nums">{usageModalData.recentAiCalls}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] text-slate-400">Discovery Runs</div>
                  <div className="font-bold text-slate-900 tabular-nums">{usageModalData.recentSourceRuns}</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-500">
                Last used: {usageModalData.lastUsedAt ? new Date(usageModalData.lastUsedAt).toLocaleString() : 'Never'}
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setUsageModalData(null)}
                className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Personal API Key Responsibility Consent Modal */}
      {pendingCredSave && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Personal API Key Responsibility Notice
              </h3>
              <button
                type="button"
                onClick={() => setPendingCredSave(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Before saving your <strong>{pendingCredSave.provider}</strong> API credential locally:
            </p>
            <ul className="list-disc list-inside text-slate-600 space-y-1">
              <li>Credentials are encrypted locally with AES-256-GCM inside your Career OS database.</li>
              <li>You remain solely responsible for provider API billing, quotas, and third-party terms of service.</li>
              <li>SRP AI LABS has zero access to your API keys or third-party AI payloads.</li>
            </ul>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingCredSave(null)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={apiConsentBusy}
                onClick={() => void handleAcceptApiKeyConsent()}
                className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
              >
                {apiConsentBusy ? 'Saving...' : 'I Understand & Save Key'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
