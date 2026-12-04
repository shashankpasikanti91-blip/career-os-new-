import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  GitMerge,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Split,
  Trash2,
} from 'lucide-react';
import type {
  CompanyWatchlistAtsType,
  CompanyWatchlistItem,
  JobMergeCandidate,
  JobProviderInfo,
  JobSourceRunRecord,
  ReconciliationIssue,
  TargetCountryCode,
} from '../types/career.ts';

interface SourceIntelligenceViewProps {
  providers: JobProviderInfo[];
  sourceRuns: JobSourceRunRecord[];
  mergeCandidates: JobMergeCandidate[];
  companyWatchlist?: CompanyWatchlistItem[];
  reconciliationAudit: {
    auditedAt: string;
    healthy: boolean;
    issueCount: number;
    issues: ReconciliationIssue[];
  } | null;
  busyAction: string | null;
  onRunAudit: () => Promise<void>;
  onRequestFixIssue: (issue: ReconciliationIssue, action?: string) => void;
  onRequestResolveMerge: (candidate: JobMergeCandidate, decision: 'MERGED' | 'KEPT_SEPARATE') => void;
  onToggleProvider?: (providerId: string, enabled: boolean) => Promise<void>;
  onTestProvider?: (providerId: string) => Promise<{ ok: boolean; message: string }>;
  onAddWatchlist?: (payload: {
    companyName: string;
    atsType: CompanyWatchlistAtsType;
    boardToken: string;
    countryCodes: TargetCountryCode[];
  }) => Promise<void>;
  onToggleWatchlist?: (id: string, enabled: boolean) => Promise<void>;
  onDeleteWatchlist?: (id: string) => Promise<void>;
  onCheckWatchlist?: () => Promise<void>;
}

const COUNTRY_CODES: TargetCountryCode[] = ['IN', 'MY', 'SG', 'AU'];

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'AVAILABLE':
      return 'Ready (Free)';
    case 'CONNECTED':
      return 'Connected';
    case 'EMAIL_ALERTS_ONLY':
      return 'Gmail Alerts Only';
    case 'PARTNER_APPROVAL_REQUIRED':
      return 'Partner Approval Only';
    case 'REQUIRES_API_KEY':
      return 'Needs Optional Key';
    case 'NOT_CONFIGURED':
      return 'Not Configured';
    case 'APIFY_ACTOR_CONFIGURED':
      return 'Apify Ready';
    case 'CONNECTION_FAILED':
      return 'Connection Failed';
    default:
      return status.replace(/_/g, ' ');
  }
}

function formatRunStatus(status: string): string {
  switch (status) {
    case 'SUCCEEDED':
      return 'Completed';
    case 'FAILED':
      return 'Failed';
    case 'PARTIAL':
      return 'Partial';
    case 'RUNNING':
      return 'Running';
    default:
      return status.replace(/_/g, ' ');
  }
}

export const SourceIntelligenceView: React.FC<SourceIntelligenceViewProps> = ({
  providers,
  sourceRuns,
  mergeCandidates,
  companyWatchlist = [],
  reconciliationAudit,
  busyAction,
  onRunAudit,
  onRequestFixIssue,
  onRequestResolveMerge,
  onToggleProvider,
  onTestProvider,
  onAddWatchlist,
  onToggleWatchlist,
  onDeleteWatchlist,
  onCheckWatchlist,
}) => {
  const [selectedCountry, setSelectedCountry] = useState<'ALL' | TargetCountryCode>('ALL');
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [togglingProviderId, setTogglingProviderId] = useState<string | null>(null);
  const [testFeedback, setTestFeedback] = useState<Record<string, { ok: boolean; message: string }>>({});

  // Company Watchlist form
  const [companyName, setCompanyName] = useState('');
  const [atsType, setAtsType] = useState<CompanyWatchlistAtsType>('GREENHOUSE');
  const [boardToken, setBoardToken] = useState('');
  const [watchlistCountries, setWatchlistCountries] = useState<TargetCountryCode[]>(['IN', 'MY', 'SG', 'AU']);
  const [watchlistBusy, setWatchlistBusy] = useState(false);

  const pendingMerges = mergeCandidates.filter((c) => c.status === 'PENDING_REVIEW');
  const filteredProviders = providers.filter(
    (p) => selectedCountry === 'ALL' || p.countries.includes(selectedCountry)
  );

  const handleToggleCountry = (code: TargetCountryCode) => {
    setWatchlistCountries((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const handleWatchlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddWatchlist || !companyName.trim() || !boardToken.trim()) return;
    setWatchlistBusy(true);
    try {
      await onAddWatchlist({
        companyName: companyName.trim(),
        atsType,
        boardToken: boardToken.trim(),
        countryCodes: watchlistCountries,
      });
      setCompanyName('');
      setBoardToken('');
    } finally {
      setWatchlistBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Job Source Intelligence &amp; Data Health
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage free job feeds, monitor direct company career boards, test live connections, and review merge health.
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={onRunAudit}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] disabled:opacity-50 shrink-0 whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {busyAction === 'recon-audit' ? 'Running Audit...' : 'Run Reconciliation Audit'}
        </button>
      </div>

      {/* Company Career Watchlist (Free Greenhouse / Lever / Ashby / Official RSS) */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Company Career Watchlist ({companyWatchlist.length})
              </h2>
              <p className="text-xs text-slate-500">
                Monitor employer career boards directly for free via official Greenhouse, Lever, Ashby JSON boards, or RSS.
              </p>
            </div>
          </div>
          {onCheckWatchlist && (
            <button
              type="button"
              disabled={busyAction !== null || companyWatchlist.length === 0}
              onClick={onCheckWatchlist}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-45 shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {busyAction === 'watchlist-check' ? 'Checking Boards...' : 'Check Watchlist Now'}
            </button>
          )}
        </div>

        {onAddWatchlist && (
          <form onSubmit={handleWatchlistSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs items-end">
            <div className="md:col-span-3">
              <label className="block font-medium text-slate-600 mb-1">Company Name</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g., Grab, Atlassian, Stripe"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-medium text-slate-600 mb-1">Board Platform</label>
              <select
                value={atsType}
                onChange={(e) => setAtsType(e.target.value as CompanyWatchlistAtsType)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option value="GREENHOUSE">Greenhouse</option>
                <option value="LEVER">Lever</option>
                <option value="ASHBY">Ashby</option>
                <option value="RSS">Official RSS</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block font-medium text-slate-600 mb-1">
                {atsType === 'RSS' ? 'Feed URL' : 'Board Slug or Career URL'}
              </label>
              <input
                type="text"
                value={boardToken}
                onChange={(e) => setBoardToken(e.target.value)}
                placeholder={
                  atsType === 'RSS'
                    ? 'https://company.com/careers.rss'
                    : 'e.g., stripe or boards.greenhouse.io/stripe'
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {COUNTRY_CODES.map((code) => (
                  <label key={code} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={watchlistCountries.includes(code)}
                      onChange={() => handleToggleCountry(code)}
                      className="rounded border-slate-300 text-[#FF7A45]"
                    />
                    {code}
                  </label>
                ))}
              </div>
              <button
                type="submit"
                disabled={watchlistBusy || !companyName.trim() || !boardToken.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-45 shrink-0 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </form>
        )}

        {companyWatchlist.length === 0 ? (
          <p className="text-xs text-slate-400">
            No company boards tracked yet. Add companies you want to follow directly without paying for aggregator keys.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {companyWatchlist.map((item) => (
              <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-slate-900">
                    {item.companyName} ·{' '}
                    <span className="font-normal text-slate-600">{item.atsType}</span> ·{' '}
                    <span className="font-mono text-[11px] text-slate-500">{item.boardToken}</span>
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    Markets: {item.countryCodes.join(' · ')}
                    {item.lastCheckedAt
                      ? ` · Checked ${new Date(item.lastCheckedAt).toLocaleString()} (${item.lastJobCount ?? 0} found)`
                      : ' · Not checked yet'}
                    {item.lastError && <span className="text-rose-600"> · {item.lastError}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  {onToggleWatchlist && (
                    <button
                      type="button"
                      onClick={() => onToggleWatchlist(item.id, !item.enabled)}
                      className={`px-2.5 py-1 rounded-lg font-medium border whitespace-nowrap ${
                        item.enabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {item.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  )}
                  {onDeleteWatchlist && (
                    <button
                      type="button"
                      onClick={() => onDeleteWatchlist(item.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                      aria-label={`Remove ${item.companyName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Four-Country Job Source Coverage Matrix */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Job Sources &amp; Live Health Matrix ({filteredProviders.length})
              </h2>
              <p className="text-xs text-slate-500">
                Free public feeds run out of the box. Enable, disable, or test individual discovery channels below.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            {(['ALL', 'IN', 'MY', 'SG', 'AU'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCountry(c)}
                className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${
                  selectedCountry === c ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-100">
                <th className="py-2 pr-3">Source Name</th>
                <th className="py-2 px-3">Access Type</th>
                <th className="py-2 px-3">Pricing &amp; Key</th>
                <th className="py-2 px-3">Markets</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Saved</th>
                <th className="py-2 pl-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProviders.map((p) => {
                const feedback = testFeedback[p.id];
                const lastRunAt = p.stats?.lastRunAt
                  ? new Date(p.stats.lastRunAt).toLocaleDateString()
                  : null;
                return (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.originalSource}
                        {lastRunAt ? ` · Last run ${lastRunAt}` : ''}
                      </div>
                      {feedback && (
                        <div
                          className={`text-[11px] mt-0.5 font-medium ${
                            feedback.ok ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {feedback.message}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {p.accessLabel || p.collectionMethod.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{p.isFree === false ? 'Optional Paid Tier' : 'Free'}</div>
                      <div className="text-[11px] text-slate-400">
                        {p.requiredCredentials.length === 0
                          ? 'No key required'
                          : `Key: ${p.requiredCredentials.join(', ')}`}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                      {p.countries.join(' · ')}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                          p.status === 'CONNECTED' || p.status === 'AVAILABLE'
                            ? 'text-emerald-700'
                            : p.status === 'EMAIL_ALERTS_ONLY' || p.status === 'PARTNER_APPROVAL_REQUIRED'
                            ? 'text-sky-700'
                            : p.status === 'REQUIRES_API_KEY'
                            ? 'text-amber-700'
                            : 'text-rose-600'
                        }`}
                      >
                        {(p.status === 'CONNECTED' || p.status === 'AVAILABLE') && (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {formatStatusLabel(p.status)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-800">
                      {p.stats?.savedCount ?? 0}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onToggleProvider && p.canToggle !== false && (
                          <button
                            type="button"
                            disabled={togglingProviderId === p.id}
                            onClick={async () => {
                              setTogglingProviderId(p.id);
                              try {
                                await onToggleProvider(p.id, !p.enabled);
                              } finally {
                                setTogglingProviderId(null);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg border font-medium whitespace-nowrap shrink-0 ${
                              p.enabled
                                ? 'bg-[#FFF2EC] text-[#EA580C] border-[#FFD6C2]'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {p.enabled ? 'Enabled' : 'Enable'}
                          </button>
                        )}
                        {onTestProvider && (
                          <button
                            type="button"
                            disabled={testingProviderId === p.id}
                            onClick={async () => {
                              setTestingProviderId(p.id);
                              try {
                                const res = await onTestProvider(p.id);
                                setTestFeedback((prev) => ({ ...prev, [p.id]: res }));
                              } finally {
                                setTestingProviderId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 font-medium hover:bg-slate-100 whitespace-nowrap shrink-0"
                          >
                            {testingProviderId === p.id ? 'Testing...' : 'Test'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reconciliation & Data Health Dashboard */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {reconciliationAudit?.healthy ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Reconciliation &amp; Pipeline Integrity ({reconciliationAudit?.issueCount ?? 0} issues)
              </h2>
              <p className="text-xs text-slate-500">
                {reconciliationAudit
                  ? `Last audited ${new Date(reconciliationAudit.auditedAt).toLocaleString()}`
                  : 'Run an audit to verify submission receipts, merge queues, document links, and expired active jobs.'}
              </p>
            </div>
          </div>
          <span
            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
              reconciliationAudit?.healthy
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {reconciliationAudit?.healthy ? 'Healthy' : `${reconciliationAudit?.issueCount ?? 0} Needs Attention`}
          </span>
        </div>

        {reconciliationAudit && reconciliationAudit.issues.length > 0 && (
          <div className="divide-y divide-slate-100">
            {reconciliationAudit.issues.map((issue) => (
              <div key={issue.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        issue.severity === 'HIGH'
                          ? 'bg-rose-100 text-rose-800'
                          : issue.severity === 'MEDIUM'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="font-semibold text-slate-900">{issue.title}</span>
                  </div>
                  <p className="text-slate-600">{issue.description}</p>
                  <p className="text-slate-400">Suggested: {issue.suggestedFix}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {issue.category === 'UNCONFIRMED_SUBMISSION' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onRequestFixIssue(issue, 'MARK_CONFIRMED')}
                        className="px-3 py-1.5 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        Verify Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestFixIssue(issue, 'MARK_FAILED')}
                        className="px-3 py-1.5 font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap shrink-0"
                      >
                        Mark Failed
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestFixIssue(issue)}
                      className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Apply Safe Fix
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Duplicate Merge Review Queue */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <GitMerge className="h-4 w-4 text-[#FF7A45]" />
          <h2 className="text-base font-semibold text-slate-900">
            Duplicate Merge Review Queue ({pendingMerges.length} pending)
          </h2>
        </div>
        {pendingMerges.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            No borderline duplicate candidates awaiting review. High-confidence duplicates merge into Source Observations automatically.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingMerges.map((cand) => (
              <div key={cand.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">
                    {Math.round(cand.confidenceScore * 100)}% Similarity: &quot;{cand.primaryTitle}&quot; ({cand.primaryCompany}) ↔ &quot;{cand.duplicateTitle}&quot;
                  </div>
                  <div className="text-slate-500 mt-0.5">Signals: {cand.matchSignals.join(', ')}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRequestResolveMerge(cand, 'MERGED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#FF7A45] rounded-lg whitespace-nowrap shrink-0"
                  >
                    <GitMerge className="h-3.5 w-3.5" /> Confirm Merge
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestResolveMerge(cand, 'KEPT_SEPARATE')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Split className="h-3.5 w-3.5" /> Keep Separate
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Job Source Runs */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#FF7A45]" />
          <h2 className="text-base font-semibold text-slate-900">Recent Source Collection Runs ({sourceRuns.length})</h2>
        </div>
        {sourceRuns.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">Run job discovery, Watchlist checks, or Gmail Alert sync to view run history.</p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100">
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 px-3">Method</th>
                  <th className="py-2 px-3">Market</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Fetched</th>
                  <th className="py-2 px-3 text-right">Saved</th>
                  <th className="py-2 px-3 text-right">Dupes</th>
                  <th className="py-2 pl-3 text-right">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sourceRuns.slice(0, 20).map((run) => (
                  <tr key={run.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-900">{run.providerId}</td>
                    <td className="py-2 px-3 text-slate-600">{run.collectionMethod.replace(/_/g, ' ')}</td>
                    <td className="py-2 px-3 text-slate-700">{run.targetCountry || 'REG'}</td>
                    <td className="py-2 px-3 font-semibold text-slate-800">{formatRunStatus(run.status)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{run.retrievedCount}</td>
                    <td className="py-2 px-3 text-right font-semibold text-emerald-700 tabular-nums">{run.savedCount}</td>
                    <td className="py-2 px-3 text-right text-slate-500 tabular-nums">{run.duplicateCount}</td>
                    <td className="py-2 pl-3 text-right text-slate-400 tabular-nums">
                      {new Date(run.startedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
