import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileUp,
  Globe2,
  KeyRound,
  LayoutGrid,
  Mail,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AutomationSettings,
  CareerProfile,
  CredentialSummary,
  GoogleFeatureKey,
  GoogleOAuthStatus,
  MarketConfig,
} from '../types/career.ts';

interface OnboardingWizardProps {
  open: boolean;
  profile: CareerProfile;
  settings: AutomationSettings;
  credentials: CredentialSummary[];
  googleOAuthStatus: GoogleOAuthStatus | null;
  onClose: () => void;
  onComplete: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onGoogleSignIn: (features?: GoogleFeatureKey[]) => Promise<void>;
  onSaveProfile: (patch: Partial<CareerProfile>) => Promise<void>;
  onSaveMarkets: (markets: MarketConfig[]) => Promise<void>;
  onSaveCredential: (provider: string, values: Record<string, string>) => Promise<void>;
  onTestCredential: (provider: string) => Promise<void>;
  onDiscoverNow: () => Promise<void>;
  onSyncGmailAlerts: () => Promise<void>;
  onImportResume: (file: File | null, rawText: string) => Promise<void>;
}

const STEPS = [
  { id: 1, title: 'Welcome & Privacy', icon: ShieldCheck },
  { id: 2, title: 'Resume & Identity', icon: UserCheck },
  { id: 3, title: 'Target Markets & Roles', icon: Globe2 },
  { id: 4, title: 'Free Discovery Sources', icon: Compass },
  { id: 5, title: 'Optional AI & Google', icon: KeyRound },
  { id: 6, title: 'Launch Career OS', icon: LayoutGrid },
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  profile,
  settings,
  credentials,
  googleOAuthStatus,
  onClose,
  onComplete,
  onNavigateTab,
  onGoogleSignIn,
  onSaveProfile,
  onSaveMarkets,
  onSaveCredential,
  onTestCredential,
  onDiscoverNow,
  onSyncGmailAlerts,
  onImportResume,
}) => {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState(profile.fullName || '');
  const [email, setEmail] = useState(profile.email || '');
  const [location, setLocation] = useState(profile.currentLocation || '');
  const [yearsExperience, setYearsExperience] = useState(profile.yearsExperience || 0);
  const [rawResumeText, setRawResumeText] = useState(profile.baseResumeText || '');
  const [geminiKey, setGeminiKey] = useState('');
  const [marketsDraft, setMarketsDraft] = useState<MarketConfig[]>(settings.markets || []);
  const [jobTitlesDraft, setJobTitlesDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    setFullName(profile.fullName || '');
    setEmail(profile.email || '');
    setLocation(profile.currentLocation || '');
    setYearsExperience(profile.yearsExperience || 0);
    setRawResumeText(profile.baseResumeText || '');
  }, [profile]);

  useEffect(() => {
    const nextMarkets = settings.markets || [];
    setMarketsDraft(nextMarkets);
    const titleMap: Record<string, string> = {};
    for (const m of nextMarkets) {
      titleMap[m.countryCode] = m.jobTitles.join(', ');
    }
    setJobTitlesDraft(titleMap);
  }, [settings.markets]);

  if (!open) return null;

  const geminiCred = credentials.find((c) => c.provider === 'GEMINI');
  const openAiCred = credentials.find((c) => c.provider === 'OPENAI');
  const openRouterCred = credentials.find((c) => c.provider === 'OPENROUTER');
  const anyAiConfigured = Boolean(
    geminiCred?.configured || openAiCred?.configured || openRouterCred?.configured
  );
  const gmailAlertsReady = Boolean(
    googleOAuthStatus?.connected &&
      googleOAuthStatus.featureStates.find((f) => f.key === 'GMAIL_READ')?.status === 'CONNECTED'
  );

  const runBusy = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-[#FFFDFB]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#EA580C]">
              Career OS — A product by SRP AI LABS · Step {step} of {STEPS.length}
            </div>
            <h2 className="text-lg font-bold text-slate-900">{STEPS[step - 1].title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close setup wizard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 6-step Progress Strip */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#FF7A45] text-white'
                    : done
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span className="tabular-nums">{s.id}.</span>
                <span>{s.title}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Step Body (preserves overflow-y-auto invariant) */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {step === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFF6F0] border border-[#FFD6C2] text-sm text-slate-700 leading-relaxed">
                <strong>Career OS is an intelligent career management platform by SRP AI LABS.</strong>{' '}
                Your data stays local on your machine by default. No cloud account, paid job board, or AI API key is
                required just to start discovering opportunities and organizing applications.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <div className="font-semibold text-slate-900">Ready Out of the Box</div>
                  <div className="text-slate-600 leading-relaxed">
                    Zero-key job feeds (Remotive, Remote OK, Jobicy, Arbeitnow, MyCareersFuture SG), Company
                    Watchlists, Quick Skill Match, and the 18-column Application Tracker work locally right away.
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Strict Privacy &amp; Human Control
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    Nothing sends an email or submits an application without your confirmation. Optional keys stay
                    encrypted in your local database vault.
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Upload Your Resume (Recommended)</div>
                    <div className="text-slate-500">
                      PDF, DOC, DOCX, or TXT — your original file is preserved safely and extracts skills automatically.
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 cursor-pointer shrink-0">
                    <FileUp className="h-3.5 w-3.5" />
                    Choose File
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        if (file) void runBusy(() => onImportResume(file, rawResumeText));
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={rawResumeText}
                  onChange={(e) => setRawResumeText(e.target.value)}
                  placeholder="Or paste plain resume text here so Quick Skill Match and tailoring can inspect your exact skills and history..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl leading-relaxed"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy || !rawResumeText.trim()}
                    onClick={() => void runBusy(() => onImportResume(null, rawResumeText))}
                    className="px-3.5 py-1.5 font-semibold text-[#EA580C] bg-white border border-[#FFD6C2] rounded-xl hover:bg-[#FFF6F0] disabled:opacity-50"
                  >
                    Extract &amp; Save Resume Text
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Contact Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Current City &amp; Country</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Bengaluru, India or Singapore"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Years of Experience</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-slate-500">
                  Identity verified: <strong>{profile.verifiedByUser ? 'Yes' : 'Not yet'}</strong>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runBusy(() =>
                      onSaveProfile({
                        fullName,
                        email,
                        currentLocation: location,
                        yearsExperience,
                        verifiedByUser: true,
                      })
                    )
                  }
                  className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50 whitespace-nowrap"
                >
                  Save &amp; Verify Identity
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4 text-xs">
              <p className="text-slate-600">
                Select which markets you want Career OS to track and list comma-separated job titles for each active
                market. US-only remote listings are automatically filtered out unless you change market rules.
              </p>
              <div className="space-y-2.5">
                {marketsDraft.map((m, idx) => (
                  <div
                    key={m.countryCode}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      m.enabled ? 'border-[#FFD6C2] bg-[#FFFDFB]' : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) => {
                            const copy = [...marketsDraft];
                            copy[idx] = { ...m, enabled: e.target.checked };
                            setMarketsDraft(copy);
                          }}
                          className="rounded border-slate-300 text-[#FF7A45]"
                        />
                        {m.countryName} ({m.countryCode}) · {m.currency}
                      </label>
                      <span className="text-[11px] text-slate-500">{m.timeZone}</span>
                    </div>
                    {m.enabled && (
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Target Job Titles (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={jobTitlesDraft[m.countryCode] ?? m.jobTitles.join(', ')}
                          onChange={(e) =>
                            setJobTitlesDraft((prev) => ({ ...prev, [m.countryCode]: e.target.value }))
                          }
                          placeholder="e.g., Software Engineer, Backend Developer, Data Analyst"
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runBusy(() => {
                      const updated = marketsDraft.map((m) => ({
                        ...m,
                        jobTitles: (jobTitlesDraft[m.countryCode] ?? m.jobTitles.join(', '))
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }));
                      return onSaveMarkets(updated);
                    })
                  }
                  className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
                >
                  Save Target Markets &amp; Roles
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Free Built-In Discovery Sources Are Ready Now
                </div>
                <p className="text-emerald-900 leading-relaxed">
                  Career OS activates zero-key legal feeds by default: <strong>Remotive</strong>,{' '}
                  <strong>Remote OK</strong>, <strong>Jobicy</strong>, <strong>Arbeitnow</strong>, and{' '}
                  <strong>MyCareersFuture Singapore</strong>, plus direct <strong>Company Career Watchlist</strong>{' '}
                  monitoring for Greenhouse, Lever, Ashby, and official RSS career pages.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
                  <div className="font-semibold text-slate-900">Direct Company Watchlists</div>
                  <p className="text-slate-600 leading-relaxed">
                    Add your dream employers (using their Greenhouse, Lever, Ashby, or RSS career board link) in{' '}
                    <strong>Sources &amp; Health</strong> to pull openings directly with zero API cost.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
                  <div className="font-semibold text-slate-900">Portal Email Alerts</div>
                  <p className="text-slate-600 leading-relaxed">
                    Portals without public APIs (like Naukri, National Career Service India, JobStreet, MYFutureJobs,
                    SEEK, or Workforce Australia) ingest cleanly from your Gmail alerts when connected.
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateTab('sources');
                  }}
                  className="px-4 py-2 font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200"
                >
                  Open Sources &amp; Company Watchlist
                </button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      AI Scoring Key (Optional — Quick Skill Match Works Without It)
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      Add a free-tier or low-cost Gemini, OpenAI, or OpenRouter key for deep AI evaluations and resume
                      rewriting. Without a key, Career OS still runs deterministic <strong>Quick Skill Match</strong>.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg font-semibold ${
                      anyAiConfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {anyAiConfigured ? 'AI Key Ready' : 'Using Local Quick Match'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Optional: paste Gemini API Key (AIza...)"
                    className="flex-1 min-w-[220px] px-3 py-2 bg-white border border-slate-200 rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={busy || !geminiKey.trim()}
                    onClick={() =>
                      void runBusy(async () => {
                        await onSaveCredential('GEMINI', { apiKey: geminiKey.trim() });
                        await onTestCredential('GEMINI');
                        setGeminiKey('');
                      })
                    }
                    className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl disabled:opacity-50"
                  >
                    Save &amp; Test Gemini Key
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab('settings');
                    }}
                    className="px-3.5 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-100"
                  >
                    All AI &amp; Paid API Keys
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#FF7A45]" />
                    <div className="text-sm font-semibold text-slate-900">
                      Google Workspace (Optional: Gmail Alerts, Calendar &amp; Docs)
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg font-semibold ${
                      googleOAuthStatus?.connected
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {googleOAuthStatus?.connected
                      ? `Connected: ${googleOAuthStatus.googleEmail || 'Gmail'}`
                      : 'Not Connected'}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Connecting Gmail lets Career OS parse job alerts from Naukri, LinkedIn, Indeed, JobStreet, SEEK, and
                  government portals read-only, plus schedule interview reminders on Google Calendar.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !googleOAuthStatus?.canStartOAuth}
                    onClick={() =>
                      void runBusy(() => onGoogleSignIn(['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR']))
                    }
                    className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl disabled:opacity-45"
                  >
                    Connect Google Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab('communications');
                    }}
                    className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                  >
                    Open Google Connection Wizard
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
                <div className="font-semibold text-sm flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Your Career OS Workspace Is Ready
                </div>
                <p className="text-emerald-900">
                  Run your first live discovery cycle across free feeds now, then shortlist relevant roles in Discovery
                  to track them through your 18-column Application Tracker.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runBusy(onDiscoverNow)}
                  className="px-4 py-2.5 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
                >
                  Run First Discovery Now
                </button>
                {gmailAlertsReady && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runBusy(onSyncGmailAlerts)}
                    className="px-4 py-2.5 font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
                  >
                    Sync Gmail Job Alerts
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onComplete}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Finish Later
            </button>
            {step < STEPS.length ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700"
              >
                Complete Setup
                <CheckCircle2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
