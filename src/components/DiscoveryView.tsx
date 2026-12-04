import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Cpu,
  ExternalLink,
  FileText,
  Filter,
  FlaskConical,
  Globe2,
  HelpCircle,
  Mail,
  PenLine,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/workspaceAuth.ts';
import type {
  ApplicationChannelMethod,
  AutomationSettings,
  JobApplication,
  JobSourceObservation,
  JobWithMatch,
  TargetCountryCode,
} from '../types/career.ts';

interface DiscoveryViewProps {
  jobs: JobWithMatch[];
  applications?: JobApplication[];
  settings: AutomationSettings;
  searchQuery: string;
  busyAction: string | null;
  googleConnected?: boolean;
  googleEmail?: string | null;
  onSaveSettings: (patch: Partial<AutomationSettings>) => Promise<void>;
  onDiscover: (providers?: string[], countries?: string[]) => Promise<void>;
  onEvaluateBatch: () => Promise<void>;
  onEvaluateSingle: (jobId: number) => Promise<void>;
  onQuickMatchSingle?: (jobId: number) => Promise<void>;
  onPrepareApplication: (jobId: number, templateName?: string) => Promise<void>;
  onSubmitApplication: (
    applicationId: number,
    composer?: {
      recipientEmail?: string;
      subject?: string;
      body?: string;
      attachResume?: boolean;
      attachCoverLetter?: boolean;
      attachmentFormat?: 'pdf' | 'docx';
      confirmedByUser?: boolean;
    }
  ) => Promise<void>;
  onConfirmPortal?: (appId: number, payload: { confirmationRef?: string; notes?: string }) => Promise<void>;
  onShortlistJob: (jobId: number) => Promise<void>;
  onUpdateJob?: (
    jobId: number,
    patch: Partial<{
      title: string;
      company: string;
      location: string;
      countryCode: TargetCountryCode;
      salaryText: string;
      employmentType: string;
      applyUrl: string;
      recruiterEmail: string;
      description: string;
    }>
  ) => Promise<void>;
  onArchiveJob?: (job: JobWithMatch) => void;
  onRefreshJobs?: () => Promise<void>;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  onOpenMarkets?: () => void;
  onOpenSettings?: () => void;
  onOpenCommunications?: () => void;
}

const PROVIDERS = [
  { key: 'MYCAREERSFUTURE', label: 'MyCareersFuture (SG · Free)' },
  { key: 'REMOTIVE', label: 'Remotive (Free · Filtered)' },
  { key: 'REMOTEOK', label: 'Remote OK (Free · Filtered)' },
  { key: 'JOBICY', label: 'Jobicy (Free · Filtered)' },
  { key: 'ARBEITNOW', label: 'Arbeitnow (Free · Filtered)' },
  { key: 'COMPANY_WATCHLIST', label: 'Company Watchlist (Free ATS)' },
  { key: 'JSEARCH', label: 'JSearch (Optional Key)' },
  { key: 'ADZUNA', label: 'Adzuna (Optional Key)' },
  { key: 'RSS', label: 'Custom RSS Feeds' },
  { key: 'SAFE_TEST_ADAPTER', label: 'Safe Test Adapter' },
];

const TIER_COLORS: Record<string, string> = {
  P1_PRIORITY: 'bg-emerald-100 text-emerald-800',
  P2_STRONG: 'bg-[#FFF2EC] text-[#EA580C]',
  P3_QUALIFIED: 'bg-sky-50 text-sky-700',
  P4_SECONDARY: 'bg-amber-50 text-amber-800',
  NOT_SHORTLISTED: 'bg-slate-100 text-slate-500',
};

function isValidHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/[^\s]+$/i.test(url.trim());
}

function isTestJob(job: JobWithMatch): boolean {
  return job.submissionMethod === 'SAFE_TEST_ADAPTER' || job.technicalProvider === 'SAFE_TEST_ADAPTER';
}

function classifyJobChannelClient(job: JobWithMatch): { channel: ApplicationChannelMethod; label: string; tone: string } {
  const rec = (job.recruiterEmail || '').trim().toLowerCase();
  const hasRealEmail = Boolean(rec && rec.includes('@') && !rec.endsWith('.invalid') && !/^no-?reply@/i.test(rec));
  const url = (job.applyUrl || job.originalUrl || '').toLowerCase();
  const text = `${job.description || ''} ${url}`.toLowerCase();
  if (job.submissionMethod === 'SAFE_TEST_ADAPTER') {
    return { channel: 'MANUAL_REVIEW', label: 'SAFE TEST ADAPTER', tone: 'bg-amber-100 text-amber-900' };
  }
  if (/naukri\.|foundit\.|seek\.com|jobstreet\.|mycareersfuture\.|linkedin\.com|indeed\./i.test(url)) {
    return { channel: 'JOB_BOARD', label: 'JOB BOARD PORTAL', tone: 'bg-sky-50 text-sky-800' };
  }
  if (hasRealEmail) {
    return {
      channel: 'EMAIL_APPLICATION',
      label: rec && !url ? 'RECRUITER EMAIL' : 'EMAIL APPLICATION',
      tone: 'bg-emerald-50 text-emerald-800',
    };
  }
  if (url && /^https?:\/\//i.test(url)) {
    if (/captcha|workday|greenhouse|lever|login/i.test(text)) {
      return { channel: 'OFFICIAL_PORTAL', label: 'OFFICIAL PORTAL (MANUAL)', tone: 'bg-indigo-50 text-indigo-800' };
    }
    return { channel: 'OFFICIAL_PORTAL', label: 'OFFICIAL PORTAL', tone: 'bg-indigo-50 text-indigo-800' };
  }
  return { channel: 'MANUAL_REVIEW', label: 'MANUAL REVIEW', tone: 'bg-slate-100 text-slate-700' };
}

export const DiscoveryView: React.FC<DiscoveryViewProps> = ({
  jobs,
  applications = [],
  settings,
  searchQuery,
  busyAction,
  googleConnected = false,
  googleEmail = null,
  onSaveSettings,
  onDiscover,
  onEvaluateBatch,
  onEvaluateSingle,
  onQuickMatchSingle,
  onPrepareApplication,
  onSubmitApplication,
  onConfirmPortal,
  onShortlistJob,
  onUpdateJob,
  onArchiveJob,
  onRefreshJobs,
  onNotify,
  onOpenMarkets,
  onOpenSettings,
  onOpenCommunications,
}) => {
  const [selectedJobId, setSelectedJobId] = useState<number | null>(jobs[0]?.id ?? null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [showCriteria, setShowCriteria] = useState(false);
  const [scoreFilter, setScoreFilter] = useState<'ALL' | 'ELIGIBLE' | 'UNSCORED'>('ALL');
  const [countryFilter, setCountryFilter] = useState<'ALL' | 'IN' | 'MY' | 'SG' | 'AU'>('ALL');
  const [templateChoice, setTemplateChoice] = useState('Modern Executive');
  const [localError, setLocalError] = useState<string | null>(null);

  // Edit job modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState<{
    title: string;
    company: string;
    location: string;
    countryCode: TargetCountryCode;
    salaryText: string;
    employmentType: string;
    applyUrl: string;
    recruiterEmail: string;
    description: string;
  }>({
    title: '',
    company: '',
    location: '',
    countryCode: 'SG',
    salaryText: '',
    employmentType: '',
    applyUrl: '',
    recruiterEmail: '',
    description: '',
  });

  // Provenance modal & freshness checks
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [observations, setObservations] = useState<JobSourceObservation[]>([]);
  const [loadingProvenance, setLoadingProvenance] = useState(false);
  const [checkingFreshness, setCheckingFreshness] = useState(false);

  const [titlesInput, setTitlesInput] = useState(settings.searchCriteria.jobTitles.join(', '));
  const [skillsInput, setSkillsInput] = useState(settings.searchCriteria.skills.join(', '));
  const [rssInput, setRssInput] = useState(settings.searchCriteria.rssFeeds.join('\n'));
  const [remoteOnly, setRemoteOnly] = useState(settings.searchCriteria.remoteOnly);

  // Application Email Composer & Portal Confirm modals
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerTo, setComposerTo] = useState('');
  const [composerSubject, setComposerSubject] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerAttachResume, setComposerAttachResume] = useState(true);
  const [composerAttachLetter, setComposerAttachLetter] = useState(true);
  const [composerFormat, setComposerFormat] = useState<'pdf' | 'docx'>('pdf');
  const [composerConfirmed, setComposerConfirmed] = useState(false);
  const [portalRefDraft, setPortalRefDraft] = useState('');
  const [portalConfirmBusy, setPortalConfirmBusy] = useState(false);

  const productionMode = Boolean(settings.productionMode);
  const hiddenTestCount = useMemo(
    () => (productionMode ? jobs.filter((j) => isTestJob(j)).length : 0),
    [jobs, productionMode]
  );

  const modeScopedJobs = useMemo(
    () => (productionMode ? jobs.filter((j) => !isTestJob(j)) : jobs),
    [jobs, productionMode]
  );

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modeScopedJobs.filter((j) => {
      if (countryFilter !== 'ALL' && j.countryCode !== countryFilter) {
        return false;
      }
      if (q) {
        const hay = `${j.title} ${j.company} ${j.location} ${j.countryCode} ${j.source} ${j.originalSource}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (scoreFilter === 'ELIGIBLE') {
        return j.match && j.match.overallScore >= settings.minMatchScore;
      }
      if (scoreFilter === 'UNSCORED') {
        return !j.match;
      }
      return true;
    });
  }, [modeScopedJobs, searchQuery, scoreFilter, countryFilter, settings.minMatchScore]);

  const selectedJob = useMemo(
    () => filteredJobs.find((j) => j.id === selectedJobId) || filteredJobs[0] || null,
    [filteredJobs, selectedJobId]
  );

  const toggleProvider = async (key: string) => {
    const exists = settings.enabledProviders.includes(key);
    const next = exists
      ? settings.enabledProviders.filter((p) => p !== key)
      : [...settings.enabledProviders, key];
    await onSaveSettings({ enabledProviders: next });
  };

  const handleSaveCriteria = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      searchCriteria: {
        ...settings.searchCriteria,
        jobTitles: titlesInput.split(',').map((s) => s.trim()).filter(Boolean),
        skills: skillsInput.split(',').map((s) => s.trim()).filter(Boolean),
        rssFeeds: rssInput.split('\n').map((s) => s.trim()).filter(Boolean),
        remoteOnly,
      },
    });
    setShowCriteria(false);
  };

  const openProvenanceModal = async (jobId: number) => {
    setProvenanceOpen(true);
    setLoadingProvenance(true);
    try {
      const obs = await apiFetch<JobSourceObservation[]>(`/api/jobs/${jobId}/observations`);
      setObservations(obs);
    } catch (err: any) {
      const msg = err.message || 'Failed to load job provenance.';
      setLocalError(msg);
      onNotify?.('error', msg);
    } finally {
      setLoadingProvenance(false);
    }
  };

  const handleCheckFreshness = async (jobId: number) => {
    setCheckingFreshness(true);
    try {
      const res = await apiFetch<JobWithMatch>(`/api/jobs/${jobId}/check-freshness`, { method: 'POST' });
      if (onRefreshJobs) await onRefreshJobs();
      onNotify?.('success', `Freshness status updated: ${res.freshnessStatus}`);
    } catch (err: any) {
      const msg = err.message || 'Freshness check failed.';
      setLocalError(msg);
      onNotify?.('error', msg);
    } finally {
      setCheckingFreshness(false);
    }
  };

  const enabledCountries = (settings.markets || [])
    .filter((m) => m.enabled)
    .map((m) => m.countryCode);

  const externalListingUrl = selectedJob
    ? isValidHttpUrl(selectedJob.originalUrl)
      ? selectedJob.originalUrl
      : isValidHttpUrl(selectedJob.applyUrl)
      ? selectedJob.applyUrl
      : null
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Job Discovery &amp; Screening Intelligence
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Discover regional roles across India, Malaysia, Singapore, and Australia with 100-point weighted evaluation, mandatory gates, and source provenance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenMarkets && (
            <button
              type="button"
              onClick={onOpenMarkets}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
            >
              <Globe2 className="h-4 w-4 text-[#FF7A45]" />
              Markets ({enabledCountries.join(' · ') || 'None'})
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCriteria((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4 text-slate-500" />
            Search Criteria
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={onEvaluateBatch}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Cpu className="h-4 w-4 text-violet-500" />
            {busyAction === 'match-batch' ? 'Scoring...' : 'AI Match Unscored'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => onDiscover(undefined, countryFilter === 'ALL' ? undefined : [countryFilter])}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B] disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            {busyAction === 'discover' ? 'Discovering...' : countryFilter === 'ALL' ? 'Discover Jobs' : `Discover ${countryFilter}`}
          </button>
        </div>
      </div>

      {/* Production Mode vs Test Mode Switch */}
      <div className="bg-white rounded-2xl border border-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => onSaveSettings({ productionMode: true })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                productionMode ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Production Mode
            </button>
            <button
              type="button"
              onClick={() => onSaveSettings({ productionMode: false })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                !productionMode ? 'bg-amber-500 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Test Mode
            </button>
          </div>
          <span className="text-xs text-slate-600">
            {productionMode
              ? 'Showing live job feeds only. Synthetic Safe Test Adapter records are hidden and blocked.'
              : 'Test Mode active: Safe Test Adapter records are clearly badged TEST DATA and simulate submissions locally.'}
          </span>
        </div>
        {productionMode && hiddenTestCount > 0 && (
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {hiddenTestCount} test record{hiddenTestCount === 1 ? '' : 's'} hidden
          </span>
        )}
      </div>

      {/* Dismissible Discovery Error Banner */}
      {localError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            <span>{localError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                Configure Integration →
              </button>
            )}
            <button
              type="button"
              onClick={() => setLocalError(null)}
              className="p-1 text-red-700 hover:bg-red-100 rounded"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showCriteria && (
        <form onSubmit={handleSaveCriteria} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Discovery Providers &amp; Search Criteria</h2>
            <span className="text-xs text-slate-500">Min Auto-Apply Match Score: {settings.minMatchScore}</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {PROVIDERS.map((p) => {
              const active = settings.enabledProviders.includes(p.key);
              const blockedByProd = productionMode && p.key === 'SAFE_TEST_ADAPTER';
              return (
                <button
                  key={p.key}
                  type="button"
                  disabled={blockedByProd}
                  title={blockedByProd ? 'Disabled while Production Mode is active' : p.label}
                  onClick={() => toggleProvider(p.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    blockedByProd
                      ? 'bg-slate-50 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                      : active
                      ? 'bg-[#FFF2EC] border-[#FF7A45] text-[#EA580C]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Job Titles (comma-separated)</label>
              <input
                type="text"
                value={titlesInput}
                onChange={(e) => setTitlesInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#FF7A45]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Key Skills (comma-separated)</label>
              <input
                type="text"
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#FF7A45]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Optional RSS Feed URLs (one per line)</label>
              <textarea
                rows={2}
                value={rssInput}
                onChange={(e) => setRssInput(e.target.value)}
                placeholder="https://example.com/jobs.rss"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#FF7A45]"
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remoteOnly}
                  onChange={(e) => setRemoteOnly(e.target.checked)}
                  className="rounded border-slate-300 text-[#FF7A45] focus:ring-[#FF7A45]"
                />
                Prioritize remote opportunities
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
              >
                Save Criteria
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(['ALL', 'ELIGIBLE', 'UNSCORED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setScoreFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  scoreFilter === tab ? 'bg-[#FFF2EC] text-[#EA580C]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? `All (${modeScopedJobs.length})` : tab === 'ELIGIBLE' ? `Match ≥ ${settings.minMatchScore}` : 'Unscored'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(['ALL', 'IN', 'MY', 'SG', 'AU'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountryFilter(c)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  countryFilter === c ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c === 'ALL'
                  ? 'All Markets'
                  : `${c} (${modeScopedJobs.filter((j) => j.countryCode === c).length})`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Filter className="h-3.5 w-3.5" />
          <span>
            Showing {filteredJobs.length} of {modeScopedJobs.length} discovered job(s)
          </span>
        </div>
      </div>

      {/* Responsive Split Master-Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,40%)_minmax(0,60%)] gap-5 items-start">
        {/* Left List */}
        <div className={`${mobileShowDetail ? 'hidden lg:block' : 'block'} space-y-2.5 max-h-[760px] overflow-y-auto pr-1`}>
          {filteredJobs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-100 p-6 text-center space-y-3">
              <Compass className="h-8 w-8 text-slate-300 mx-auto" />
              <div>
                <p className="text-sm font-medium text-slate-700">No jobs match the current filter</p>
                <p className="text-xs text-slate-500 mt-1">
                  {productionMode
                    ? 'Production Mode blocks synthetic fixtures and queries real feeds across enabled countries (IN · MY · SG · AU). MyCareersFuture SG is free with no key; India, Malaysia, and Australia require JSearch or Adzuna keys in Settings.'
                    : 'Test Mode is active. Click Run Regional Discovery below to load IN · MY · SG · AU verification listings and test feeds.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onDiscover(
                      productionMode
                        ? ['MYCAREERSFUTURE', 'REMOTEOK', 'JOBICY', 'REMOTIVE', 'ARBEITNOW', 'COMPANY_WATCHLIST', 'JSEARCH', 'ADZUNA']
                        : ['SAFE_TEST_ADAPTER', 'MYCAREERSFUTURE', 'REMOTEOK', 'REMOTIVE']
                    )
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F]"
                >
                  Run Regional Discovery
                </button>
                {onOpenSettings && productionMode && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                  >
                    Configure Optional Keys
                  </button>
                )}
              </div>
            </div>
          ) : (
            filteredJobs.map((job) => {
              const active = selectedJob?.id === job.id;
              const score = job.match?.overallScore;
              const testData = isTestJob(job);
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    setSelectedJobId(job.id);
                    setMobileShowDetail(true);
                  }}
                  className={`w-full text-left p-4 rounded-2xl border transition-all ${
                    active
                      ? 'bg-white border-[#FF7A45] shadow-sm'
                      : 'bg-white border-slate-100 hover:border-slate-200'
                  } ${job.isExpired ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">{job.title}</h3>
                        {testData && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold shrink-0">
                            TEST DATA
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">
                        {job.company} · {job.location || 'Location pending'}{' '}
                        {job.countryCode ? `(${job.countryCode})` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {score !== undefined ? (
                        <div
                          className={`text-sm font-bold tabular-nums ${
                            score >= 90
                              ? 'text-emerald-600'
                              : score >= 80
                              ? 'text-[#FF7A45]'
                              : score >= 70
                              ? 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {score}%
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Unscored</span>
                      )}
                      {job.match?.shortlistTier && (
                        <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                          {job.match.shortlistTier.split('_')[0]}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 gap-2">
                    <span className="truncate">
                      {job.originalSource || job.source}
                      {job.sourceCount > 1 ? ` (+${job.sourceCount - 1})` : ''}
                    </span>
                    {job.applicationStatus && (
                      <span className="font-medium text-slate-600 shrink-0">
                        {job.applicationStatus.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Panel */}
        <div className={`${mobileShowDetail ? 'block' : 'hidden lg:block'} bg-white rounded-2xl border border-slate-100 p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] min-w-0`}>
          {mobileShowDetail && (
            <button
              type="button"
              onClick={() => setMobileShowDetail(false)}
              className="lg:hidden mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to search results
            </button>
          )}

          {!selectedJob ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Select a job listing to inspect requirements, match breakdown, and application actions.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Two-row wrapped Job Details header */}
              <div className="space-y-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-slate-900">{selectedJob.title}</h2>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          classifyJobChannelClient(selectedJob).tone
                        }`}
                      >
                        {classifyJobChannelClient(selectedJob).label}
                      </span>
                      {isTestJob(selectedJob) && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-bold">
                          TEST DATA
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">
                    {selectedJob.company} · {selectedJob.location || 'Not provided by source'}{' '}
                    {selectedJob.countryCode ? `(${selectedJob.countryCode})` : ''} · {selectedJob.employmentType || 'Full-time'} ·{' '}
                    Source: {selectedJob.originalSource || selectedJob.source}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Status:{' '}
                    <span
                      className={
                        selectedJob.isExpired || ['EXPIRED', 'CLOSED', 'APPLICATION_UNAVAILABLE'].includes(selectedJob.freshnessStatus)
                          ? 'text-rose-600 font-semibold'
                          : 'text-emerald-700 font-semibold'
                      }
                    >
                      {(selectedJob.freshnessStatus || 'NEW').replace(/_/g, ' ')}
                    </span>
                    {' · '}Discovered {new Date(selectedJob.discoveredAt).toLocaleString()}
                    {selectedJob.salaryText ? ` · ${selectedJob.salaryText}` : ''}
                    {selectedJob.remoteEligibleCountries?.length
                      ? ` · Remote eligible: ${selectedJob.remoteEligibleCountries.join(', ')}`
                      : ''}
                    {selectedJob.recruiterEmail ? ` · Recruiter: ${selectedJob.recruiterEmail}` : ''}
                  </p>
                  {selectedJob.gmailMessageId && (
                    <p className="text-xs text-sky-700 mt-1 inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5" />
                      Extracted from Gmail Alert: {selectedJob.emailSubject || selectedJob.emailSender}
                    </p>
                  )}
                  {selectedJob.isExpired && (
                    <p className="text-xs font-semibold text-rose-600 mt-1">
                      Listing expired / closed — excluded from automated submissions.
                    </p>
                  )}
                </div>

                {/* Row 2: Wrapped Action Toolbar */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openProvenanceModal(selectedJob.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 whitespace-nowrap"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[#FF7A45]" />
                    How did we find this job?
                  </button>
                  <button
                    type="button"
                    disabled={checkingFreshness}
                    onClick={() => handleCheckFreshness(selectedJob.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {checkingFreshness ? 'Checking...' : 'Check URL Freshness'}
                  </button>
                  {externalListingUrl ? (
                    <a
                      href={externalListingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 whitespace-nowrap"
                    >
                      Listing <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center px-3 py-2 text-xs font-medium text-slate-400 bg-slate-50 border border-slate-100 rounded-xl whitespace-nowrap">
                      Link unavailable
                    </span>
                  )}
                  {onQuickMatchSingle && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => onQuickMatchSingle(selectedJob.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-600" />
                      {busyAction === `quick-match-${selectedJob.id}` ? 'Matching...' : 'Quick Skill Match (No AI Key)'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => onEvaluateSingle(selectedJob.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Cpu className="h-3.5 w-3.5 text-violet-500" />
                    {busyAction === `match-${selectedJob.id}` ? 'Scoring...' : 'Evaluate Fit'}
                  </button>
                  {!selectedJob.applicationId && (
                    <button
                      type="button"
                      onClick={() => onShortlistJob(selectedJob.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      Shortlist
                    </button>
                  )}
                  {onUpdateJob && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditForm({
                          title: selectedJob.title || '',
                          company: selectedJob.company || '',
                          location: selectedJob.location || '',
                          countryCode: (selectedJob.countryCode as TargetCountryCode) || 'SG',
                          salaryText: selectedJob.salaryText || '',
                          employmentType: selectedJob.employmentType || '',
                          applyUrl: selectedJob.applyUrl || '',
                          recruiterEmail: selectedJob.recruiterEmail || '',
                          description: selectedJob.description || '',
                        });
                        setEditModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
                    >
                      <PenLine className="h-3.5 w-3.5 text-slate-500" />
                      Edit Job
                    </button>
                  )}
                  {onArchiveJob && (
                    <button
                      type="button"
                      onClick={() => onArchiveJob(selectedJob)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 whitespace-nowrap"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  )}
                </div>
              </div>

              {/* Partial JD Extraction Notice */}
              {selectedJob.description?.includes('[JD Status: Incomplete') && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Partial Job Description:</strong> This listing came from an email digest summary. Open the external listing link to inspect the full requirements before applying.
                  </span>
                </div>
              )}

              {/* Match Breakdown + Screening Report */}
              {selectedJob.match ? (
                <div className="rounded-2xl bg-[#FFF8F5] border border-[#FFE4D6] p-4 space-y-4">
                  {/* Prominent Mandatory Eligibility Gate Alert Banner */}
                  {selectedJob.match.mandatoryChecks?.some(
                    (mc) => mc.status === 'CRITICAL_MISMATCH' || mc.status === 'NOT_EVIDENCED'
                  ) && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                        selectedJob.match.mandatoryChecks.some((mc) => mc.status === 'CRITICAL_MISMATCH')
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Mandatory Eligibility Gate Attention:</span>{' '}
                        {selectedJob.match.mandatoryChecks
                          .filter((mc) => mc.status === 'CRITICAL_MISMATCH' || mc.status === 'NOT_EVIDENCED')
                          .map((mc) => mc.requirement)
                          .join(' · ')}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-[#EA580C]">
                          {selectedJob.match.aiProvider === 'LOCAL_RULES'
                            ? 'Local Rule Preview (No AI Key)'
                            : `AI Evaluation (${selectedJob.match.aiProvider})`}
                          {' · '}
                          {selectedJob.match.category.replace(/_/g, ' ')}
                        </span>
                        {selectedJob.match.shortlistTier && (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              TIER_COLORS[selectedJob.match.shortlistTier] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {selectedJob.match.shortlistTier.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        {selectedJob.match.recommendation}
                      </p>
                    </div>
                    <div className="text-3xl font-extrabold text-[#FF7A45] tabular-nums shrink-0">
                      {selectedJob.match.overallScore}/100
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                    {[
                      { label: 'Technical (25%)', val: selectedJob.match.technicalScore },
                      { label: 'Core Resp (20%)', val: selectedJob.match.titleScore },
                      { label: 'Experience (15%)', val: selectedJob.match.experienceScore },
                      { label: 'Industry (10%)', val: selectedJob.match.industryScore },
                      { label: 'Tools (10%)', val: selectedJob.match.toolsPlatformsScore ?? selectedJob.match.technicalScore },
                      { label: 'Location (8%)', val: selectedJob.match.locationScore },
                      { label: 'Role Align (7%)', val: selectedJob.match.roleAlignmentScore ?? selectedJob.match.titleScore },
                    ].map((dim) => (
                      <div key={dim.label} className="bg-white rounded-xl p-2 border border-[#FFE8DC]">
                        <div className="text-[11px] text-slate-500">{dim.label}</div>
                        <div className="font-bold text-slate-900 tabular-nums mt-0.5">{dim.val}%</div>
                      </div>
                    ))}
                  </div>

                  {/* Mandatory Checks */}
                  {selectedJob.match.mandatoryChecks && selectedJob.match.mandatoryChecks.length > 0 && (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-semibold text-slate-800">Mandatory Requirement Checks</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedJob.match.mandatoryChecks.map((mc, i) => {
                          const readableStatus =
                            mc.status === 'MET'
                              ? 'Met'
                              : mc.status === 'CRITICAL_MISMATCH'
                              ? 'Critical Mismatch'
                              : 'Not Evidenced';
                          return (
                            <div key={i} className="bg-white rounded-xl p-2.5 border border-[#FFE8DC] flex items-start gap-2">
                              {mc.status === 'CRITICAL_MISMATCH' ? (
                                <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                              ) : (
                                <CheckCircle2
                                  className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                                    mc.status === 'MET' ? 'text-emerald-600' : 'text-amber-500'
                                  }`}
                                />
                              )}
                              <div>
                                <div className="font-semibold text-slate-800">
                                  {mc.requirement}{' '}
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      mc.status === 'MET'
                                        ? 'text-emerald-700'
                                        : mc.status === 'CRITICAL_MISMATCH'
                                        ? 'text-rose-700'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    — {readableStatus}
                                  </span>
                                </div>
                                {mc.evidenceQuote && <div className="text-slate-500 mt-0.5">{mc.evidenceQuote}</div>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-emerald-700 mb-1">Matching Skills</div>
                      <p className="text-slate-700">
                        {selectedJob.match.matchingSkills.join(' · ') || 'None specified'}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-amber-700 mb-1">Missing Skills &amp; Gaps</div>
                      <p className="text-slate-700">
                        {[...selectedJob.match.missingSkills, ...selectedJob.match.experienceGaps].join(' · ') ||
                          'No major gaps detected'}
                      </p>
                    </div>
                  </div>

                  {/* Clean Structured Screening Report */}
                  {selectedJob.match.screeningReport && (
                    <div className="bg-white rounded-xl border border-[#FFE8DC] p-3.5 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="font-bold text-slate-900">
                          Screening Summary ({selectedJob.match.aiProvider === 'LOCAL_RULES' ? 'Local Rule Preview' : `${selectedJob.match.aiProvider} / ${selectedJob.match.modelUsed}`})
                        </div>
                        {selectedJob.match.screeningReport.overallFitRating && (
                          <span className="font-semibold text-[#EA580C]">
                            {selectedJob.match.screeningReport.overallFitRating}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <div className="font-semibold text-slate-800 mb-1">Candidate Strengths</div>
                          <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                            {(selectedJob.match.screeningReport.strengths || []).length > 0 ? (
                              selectedJob.match.screeningReport.strengths.map((s, idx) => <li key={idx}>{s}</li>)
                            ) : (
                              <li>See matching skills above</li>
                            )}
                          </ul>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800 mb-1">Candidate Weaknesses / Gaps</div>
                          <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                            {(selectedJob.match.screeningReport.weaknesses || []).length > 0 ? (
                              selectedJob.match.screeningReport.weaknesses.map((w, idx) => <li key={idx}>{w}</li>)
                            ) : (
                              <li>No major weaknesses flagged</li>
                            )}
                          </ul>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800 mb-0.5">Risk Factor</div>
                          <p className="text-slate-600 leading-relaxed">
                            {selectedJob.match.screeningReport.riskFactor || 'Verify mandatory requirements against the full posting.'}
                          </p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800 mb-0.5">Reward Factor</div>
                          <p className="text-slate-600 leading-relaxed">
                            {selectedJob.match.screeningReport.rewardFactor || 'Regional market alignment verified.'}
                          </p>
                        </div>
                      </div>

                      {selectedJob.match.screeningReport.justification && (
                        <div className="pt-2 border-t border-slate-100 text-slate-700 leading-relaxed">
                          <span className="font-semibold text-slate-900">Justification: </span>
                          {selectedJob.match.screeningReport.justification}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-600">
                    Run a free deterministic Quick Skill Match right now, or run deep AI evaluation against your Career Profile.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onQuickMatchSingle && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onQuickMatchSingle(selectedJob.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                      >
                        Quick Skill Match (No AI Key)
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => onEvaluateSingle(selectedJob.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg whitespace-nowrap"
                    >
                      Evaluate with AI
                    </button>
                  </div>
                </div>
              )}

              {/* Prepare & Submit Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600">Resume Template:</label>
                  <select
                    value={templateChoice}
                    onChange={(e) => setTemplateChoice(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="Modern Executive">Modern Executive</option>
                    <option value="Technical Minimal">Technical Minimal</option>
                    <option value="Impact Chronological">Impact Chronological</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null || selectedJob.isExpired}
                    onClick={() => onPrepareApplication(selectedJob.id, templateChoice)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#FF7A45]" />
                    {busyAction === `prepare-${selectedJob.id}` ? 'Preparing Docs...' : 'Prepare Tailored Docs'}
                  </button>

                  {selectedJob.applicationId && (() => {
                    const linkedApp = applications.find((a) => a.id === selectedJob.applicationId);
                    const ch = classifyJobChannelClient(selectedJob).channel;
                    const emailRoute = ch === 'EMAIL_APPLICATION' || ch === 'RECRUITER_CONTACT';
                    return (
                      <>
                        {emailRoute && (
                          <button
                            type="button"
                            disabled={busyAction !== null || selectedJob.isExpired}
                            onClick={() => {
                              setComposerTo(selectedJob.recruiterEmail || '');
                              setComposerSubject(
                                linkedApp?.applicationEmailSubject ||
                                  `Application: ${selectedJob.title} (${selectedJob.company})`
                              );
                              setComposerBody(
                                linkedApp?.applicationEmailBody ||
                                  `Dear Hiring Team,\n\nPlease find attached my tailored resume and cover letter for the ${selectedJob.title} role at ${selectedJob.company}.\n\nBest regards`
                              );
                              setComposerConfirmed(false);
                              setComposerOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] rounded-xl hover:from-[#FF7A45] hover:to-[#F05A2B] disabled:opacity-50"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            Compose &amp; Send via Gmail
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction !== null || selectedJob.isExpired}
                          onClick={() => onSubmitApplication(selectedJob.applicationId!)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {selectedJob.submissionMethod === 'SAFE_TEST_ADAPTER'
                            ? 'Submit via Safe Test Adapter'
                            : 'Process Decision Route'}
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Portal Self-Apply Receipt Confirmation Bar when job routes via Official Portal / Job Board */}
              {selectedJob.applicationId &&
                onConfirmPortal &&
                ['OFFICIAL_PORTAL', 'JOB_BOARD'].includes(classifyJobChannelClient(selectedJob).channel) && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-amber-900">
                      <strong>Manual Portal Application:</strong> Apply on the official site above, then record your submission confirmation receipt here.
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Portal Ref # (optional)"
                        value={portalRefDraft}
                        onChange={(e) => setPortalRefDraft(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        disabled={portalConfirmBusy}
                        onClick={async () => {
                          setPortalConfirmBusy(true);
                          try {
                            await onConfirmPortal(selectedJob.applicationId!, { confirmationRef: portalRefDraft });
                            setPortalRefDraft('');
                          } finally {
                            setPortalConfirmBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {portalConfirmBusy ? 'Saving...' : 'Confirm Submitted on Portal'}
                      </button>
                    </div>
                  </div>
                )}

              {/* Structured 2-Column Job Details Sections */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-4">
                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">Role Overview</h3>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Experience Level:</span>{' '}
                    {selectedJob.experienceLevel || 'Not provided by source'}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Employment Type:</span>{' '}
                    {selectedJob.employmentType || 'Not provided by source'}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Industry:</span>{' '}
                    {selectedJob.industry || 'Not provided by source'}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">Compensation &amp; Benefits</h3>
                  <div className="text-slate-600 tabular-nums">
                    <span className="text-slate-400">Salary:</span>{' '}
                    {selectedJob.salaryText ||
                      (selectedJob.salaryMin || selectedJob.salaryMax
                        ? `${selectedJob.salaryCurrency} ${selectedJob.salaryMin ?? '?'} - ${selectedJob.salaryMax ?? '?'}`
                        : 'Not provided by source')}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Currency:</span>{' '}
                    {selectedJob.salaryCurrency || 'Not provided by source'}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">Location &amp; Work Mode</h3>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Location:</span>{' '}
                    {selectedJob.location || selectedJob.city || 'Not provided by source'}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Country:</span>{' '}
                    {selectedJob.countryName || selectedJob.countryCode || 'Not provided by source'}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Work Mode:</span>{' '}
                    {selectedJob.remoteType || 'Not provided by source'}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">Key Requirements &amp; Skills</h3>
                  {selectedJob.requirements && selectedJob.requirements.length > 0 ? (
                    <ul className="list-disc list-inside text-slate-600 space-y-0.5 max-h-24 overflow-y-auto">
                      {selectedJob.requirements.slice(0, 6).map((req, idx) => (
                        <li key={idx}>{req}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500">Not provided by source</p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">About Company</h3>
                  <div className="text-slate-800 font-medium">{selectedJob.company}</div>
                  <p className="text-slate-600">
                    {selectedJob.companyInfo || 'Not provided by source'}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">Application Process &amp; Deadlines</h3>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Channel:</span>{' '}
                    {selectedJob.submissionMethod.replace(/_/g, ' ')}
                  </div>
                  <div className="text-slate-600 tabular-nums">
                    <span className="text-slate-400">Expires / Deadline:</span>{' '}
                    {selectedJob.expiresAt
                      ? new Date(selectedJob.expiresAt).toLocaleDateString()
                      : 'Not provided by source'}
                  </div>
                  <div className="text-slate-600">
                    <span className="text-slate-400">Contact:</span>{' '}
                    {selectedJob.recruiterEmail || 'Not provided by source'}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Normalized Job Description</h3>
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line max-h-64 overflow-y-auto">
                  {selectedJob.description || 'Not provided by source'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* HOW DID WE FIND THIS JOB? Provenance Modal */}
      {provenanceOpen && selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">HOW DID WE FIND THIS JOB?</h2>
                <p className="text-slate-500 mt-0.5">
                  {selectedJob.title} at {selectedJob.company} · Seen across {selectedJob.sourceCount || 1} source observation(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProvenanceOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-400">Original Source</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedJob.originalSource || selectedJob.source}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-400">Collection Method</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">{selectedJob.collectionMethod}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-400">Technical Provider</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedJob.technicalProvider}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-slate-900">Recorded Source Observations ({observations.length})</div>
              {loadingProvenance ? (
                <p className="text-slate-400 py-4">Loading observations...</p>
              ) : observations.length === 0 ? (
                <p className="text-slate-400 py-2">
                  Primary discovery URL:{' '}
                  {isValidHttpUrl(selectedJob.originalUrl || selectedJob.applyUrl)
                    ? selectedJob.originalUrl || selectedJob.applyUrl
                    : 'Link unavailable'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {observations.map((obs) => (
                    <div key={obs.id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          {obs.originalSource} via {obs.technicalProvider} ({obs.collectionMethod})
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {Math.round(obs.confidenceScore * 100)}% conf · {new Date(obs.observedAt).toLocaleString()}
                        </span>
                      </div>
                      {obs.mergeReason && <div className="text-slate-500">{obs.mergeReason}</div>}
                      {isValidHttpUrl(obs.originalUrl) ? (
                        <a
                          href={obs.originalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#EA580C] hover:underline break-all"
                        >
                          {obs.originalUrl}
                        </a>
                      ) : (
                        <span className="text-slate-400">Link unavailable</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Gmail Application Composer Modal */}
      {composerOpen && selectedJob && selectedJob.applicationId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Gmail Application Composer — {selectedJob.title}
                </h2>
                <p className="text-slate-500 mt-0.5">
                  {selectedJob.company} · From: {googleConnected ? googleEmail || 'Connected Gmail' : 'Google Account not connected'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!googleConnected && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-between gap-3 text-amber-900">
                <span>Connect your Google Account under Calendar &amp; Mail to send real emails via Gmail API.</span>
                {onOpenCommunications && (
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(false);
                      onOpenCommunications();
                    }}
                    className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg shrink-0"
                  >
                    Connect Google
                  </button>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Verified Recipient Email *</label>
                <input
                  type="email"
                  value={composerTo}
                  onChange={(e) => setComposerTo(e.target.value)}
                  placeholder="recruiter@company.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email Subject *</label>
                <input
                  type="text"
                  value={composerSubject}
                  onChange={(e) => setComposerSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Application Message Body *</label>
                <textarea
                  rows={6}
                  value={composerBody}
                  onChange={(e) => setComposerBody(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={composerAttachResume}
                    onChange={(e) => setComposerAttachResume(e.target.checked)}
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                  Attach Tailored Resume
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={composerAttachLetter}
                    onChange={(e) => setComposerAttachLetter(e.target.checked)}
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                  Attach Cover Letter
                </label>
                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-slate-500">Format:</span>
                  <select
                    value={composerFormat}
                    onChange={(e) => setComposerFormat(e.target.value as 'pdf' | 'docx')}
                    className="px-2 py-1 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="pdf">PDF</option>
                    <option value="docx">DOCX</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-3 cursor-pointer text-slate-800">
                <input
                  type="checkbox"
                  checked={composerConfirmed}
                  onChange={(e) => setComposerConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#FF7A45]"
                />
                <span>
                  I have verified the recipient address, subject, message body, and attachments. Sending transmits via Gmail API and records <code>ACCEPTED_BY_GMAIL_API</code> (downstream recipient inbox filtering is outside Career OS).
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !googleConnected ||
                  !composerTo.includes('@') ||
                  !composerSubject.trim() ||
                  !composerConfirmed ||
                  busyAction !== null
                }
                onClick={async () => {
                  await onSubmitApplication(selectedJob.applicationId!, {
                    recipientEmail: composerTo.trim(),
                    subject: composerSubject.trim(),
                    body: composerBody,
                    attachResume: composerAttachResume,
                    attachCoverLetter: composerAttachLetter,
                    attachmentFormat: composerFormat,
                    confirmedByUser: true,
                  });
                  setComposerOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Send Application via Gmail
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Edit Discovered Job Modal */}
      {editModalOpen && selectedJob && onUpdateJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setEditSaving(true);
              try {
                await onUpdateJob(selectedJob.id, editForm);
                setEditModalOpen(false);
              } finally {
                setEditSaving(false);
              }
            }}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Edit Job Opportunity</h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Job Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Company *</label>
                <input
                  type="text"
                  required
                  value={editForm.company}
                  onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Country</label>
                <select
                  value={editForm.countryCode}
                  onChange={(e) => setEditForm({ ...editForm, countryCode: e.target.value as TargetCountryCode })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="IN">India (IN)</option>
                  <option value="MY">Malaysia (MY)</option>
                  <option value="SG">Singapore (SG)</option>
                  <option value="AU">Australia (AU)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Salary Text</label>
                <input
                  type="text"
                  value={editForm.salaryText}
                  onChange={(e) => setEditForm({ ...editForm, salaryText: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Recruiter Email</label>
                <input
                  type="email"
                  value={editForm.recruiterEmail}
                  onChange={(e) => setEditForm({ ...editForm, recruiterEmail: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Application URL</label>
                <input
                  type="url"
                  value={editForm.applyUrl}
                  onChange={(e) => setEditForm({ ...editForm, applyUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={5}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
              >
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
