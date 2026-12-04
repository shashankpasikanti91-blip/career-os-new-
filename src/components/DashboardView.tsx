import React, { useState } from 'react';
import {
  Briefcase,
  Calendar as CalendarIcon,
  CheckCircle2,
  Compass,
  Cpu,
  Download,
  Globe2,
  Mail,
  Play,
  Send,
  TrendingUp,
} from 'lucide-react';
import type { DashboardAnalytics } from '../types/career.ts';

interface DashboardViewProps {
  analytics: DashboardAnalytics | null;
  loading: boolean;
  onboardingCompleted?: boolean;
  onOpenWizard?: () => void;
  onCompleteOnboarding?: () => void;
  onDiscoverNow: () => void;
  onNavigate: (tab: string) => void;
  onExportCsv: () => void;
}

const SOURCE_BADGE_STYLES: Record<string, string> = {
  Remotive: 'bg-[#FF7A45] text-white',
  Arbeitnow: 'bg-[#4ADE80] text-slate-900',
  'MyCareersFuture SG': 'bg-[#0EA5E9] text-white',
  JSearch: 'bg-[#38BDF8] text-slate-900',
  Adzuna: 'bg-[#818CF8] text-white',
  'Gmail Alert': 'bg-[#EC4899] text-white',
  Apify: 'bg-[#F59E0B] text-slate-900',
  'Safe Test Adapter': 'bg-slate-800 text-white',
  'RSS Feed': 'bg-amber-400 text-slate-900',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  analytics,
  loading,
  onboardingCompleted = true,
  onOpenWizard,
  onCompleteOnboarding,
  onDiscoverNow,
  onNavigate,
  onExportCsv,
}) => {
  const [trendMode, setTrendMode] = useState<'6M' | '4W'>('6M');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [journeyDismissed, setJourneyDismissed] = useState(false);

  if (loading && !analytics) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-slate-100" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="h-64 rounded-2xl bg-white border border-slate-100" />
          <div className="h-64 rounded-2xl bg-white border border-slate-100" />
          <div className="h-64 rounded-2xl bg-white border border-slate-100" />
        </div>
      </div>
    );
  }

  const data: DashboardAnalytics = analytics || {
    kpis: {
      totalJobsDiscovered: 0,
      matchingJobs: 0,
      shortlistedJobs: 0,
      applicationsPrepared: 0,
      applicationsSubmitted: 0,
      confirmedApplications: 0,
      awaitingResponse: 0,
      recruiterResponses: 0,
      interviewsScheduled: 0,
      offersReceived: 0,
      rejections: 0,
      pendingFollowUps: 0,
      failedApplications: 0,
      manualExceptions: 0,
      dailySubmittedCount: 0,
      weeklySubmittedCount: 0,
    },
    countryMetrics: [],
    gmailAlertStats: {
      totalRuns: 0,
      emailsScannedToday: 0,
      alertsDetectedToday: 0,
      jobsSavedToday: 0,
      lastSyncAt: null,
    },
    providerHealth: {
      availableCount: 0,
      configuredKeysCount: 0,
      failedCount: 0,
    },
    monthlyTrend: [],
    weeklyTrend: [],
    scoreDistribution: [],
    outcomesBreakdown: { positivePct: 0, awaitingPct: 0, declinedPct: 0, totalTracked: 0 },
    sourcePerformance: [],
    companyApplications: [],
    activityHeatmap: [],
    recentActivity: [],
    upcomingFollowUps: [],
    upcomingInterviews: [],
  };

  const trendSeries =
    trendMode === '6M'
      ? data.monthlyTrend.map((m) => ({
          label: m.month,
          primary: m.discovered,
          secondary: m.applied,
          tertiary: m.interviews,
        }))
      : data.weeklyTrend.map((w) => ({
          label: w.week,
          primary: w.applied,
          secondary: w.responses,
          tertiary: 0,
        }));

  const maxTrendVal = Math.max(10, ...trendSeries.map((t) => Math.max(t.primary, t.secondary)));
  const activeIdx =
    hoveredMonthIdx !== null
      ? hoveredMonthIdx
      : Math.max(0, trendSeries.length - 1);

  const donutTotal = data.outcomesBreakdown.totalTracked;
  const posDeg = Math.round((data.outcomesBreakdown.positivePct / 100) * 360);
  const awaitDeg = Math.round((data.outcomesBreakdown.awaitingPct / 100) * 360);

  const maxHeat = Math.max(1, ...data.activityHeatmap.flatMap((row) => row.slots));

  return (
    <div className="space-y-5">
      {/* Page Title & Actions Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wide text-[#EA580C]">
            Career OS — A product by SRP AI LABS · Your career. Your opportunities. Your next move.
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">Career Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Career OS is an intelligent career management platform by SRP AI LABS across IN · MY · SG · AU.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            <Download className="h-4 w-4 text-slate-500" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onDiscoverNow}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B] transition-all shadow-sm whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" />
            Run Discovery
          </button>
        </div>
      </div>

      {!onboardingCompleted && !journeyDismissed && (
        <div className="bg-white rounded-2xl border border-[#FFE1D2] p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#EA580C]">
                Getting Started · Optional Integrations
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Recommended 12-Step Job Search Journey
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Start with your profile and 18-Column Tracker right away—API keys and Google Workspace remain optional.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenWizard && (
                <button
                  type="button"
                  onClick={onOpenWizard}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#FF7A45] hover:bg-[#F0652F] rounded-xl"
                >
                  Open Setup Wizard
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setJourneyDismissed(true);
                  onCompleteOnboarding?.();
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100"
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {[
              { step: '1–2', label: 'Set up Profile & Upload Resume', tab: 'documents' },
              { step: '3 & 6', label: 'Select IN/MY/SG/AU & Sources', tab: 'markets' },
              { step: '4–5', label: 'AI Key & Connect Google Workspace', tab: 'settings' },
              { step: '7–8', label: 'Run Discovery & Review Match Scores', tab: 'discovery' },
              { step: '9–10', label: 'Tailor Docs, Review & Apply', tab: 'cover-letters' },
              { step: '11', label: 'Track Lifecycle in 18-Col Tracker', tab: 'tracker' },
              { step: '12', label: 'Calendar Interviews & Prep Notes', tab: 'communications' },
            ].map((item) => (
              <button
                key={item.step}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="text-left px-3 py-2 rounded-xl bg-[#FFF9F6] border border-[#FFE8DC] hover:border-[#FF7A45] transition-colors flex items-center gap-2"
              >
                <span className="px-1.5 py-0.5 rounded-md bg-white border border-[#FFD6C2] text-[10px] font-bold text-[#EA580C] tabular-nums shrink-0">
                  {item.step}
                </span>
                <span className="text-slate-700 font-medium truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Top 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Jobs Discovered</span>
            <span className="h-9 w-9 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center">
              <Compass className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {data.kpis.totalJobsDiscovered.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-emerald-700 tabular-nums">
              {data.kpis.shortlistedJobs} shortlisted
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Across APIs, feeds &amp; Gmail alerts</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Matching Profile</span>
            <span className="h-9 w-9 rounded-full bg-violet-50 text-violet-500 flex items-center justify-center">
              <Cpu className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {data.kpis.matchingJobs.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-violet-700 tabular-nums">
              {data.kpis.applicationsPrepared} prepared
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Above minimum match threshold</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Applications Sent</span>
            <span className="h-9 w-9 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Send className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {data.kpis.applicationsSubmitted.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-emerald-700 tabular-nums">
              {data.kpis.confirmedApplications} confirmed
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {data.kpis.dailySubmittedCount} today · {data.kpis.weeklySubmittedCount} this week
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Interviews &amp; Offers</span>
            <span className="h-9 w-9 rounded-full bg-[#FFF2EC] text-[#FF7A45] flex items-center justify-center">
              <CalendarIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {data.kpis.interviewsScheduled.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-[#EA580C] tabular-nums">
              {data.kpis.offersReceived} offers
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {data.kpis.recruiterResponses} replies · {data.kpis.awaitingResponse} awaiting
          </p>
        </div>
      </div>

      {/* Pipeline Status Strip */}
      <div className="bg-white rounded-2xl border border-slate-100 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-slate-600">
          <span className="tabular-nums">
            Shortlisted <strong className="text-slate-900">{data.kpis.shortlistedJobs}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Prepared <strong className="text-slate-900">{data.kpis.applicationsPrepared}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Awaiting <strong className="text-slate-900">{data.kpis.awaitingResponse}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Pending Follow-ups <strong className="text-amber-700">{data.kpis.pendingFollowUps}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Manual Exceptions <strong className="text-[#EA580C]">{data.kpis.manualExceptions}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Rejections <strong className="text-slate-900">{data.kpis.rejections}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            Failed <strong className="text-red-600">{data.kpis.failedApplications}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('tracker')}
          className="text-xs font-semibold text-[#FF7A45] hover:text-[#E85D26] whitespace-nowrap shrink-0"
        >
          Open Pipeline Tracker →
        </button>
      </div>

      {/* Four-Country Market Breakdown & Gmail Alert / Provider Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-[#FF7A45]" />
              <h2 className="text-base font-semibold text-slate-900">Four-Country Market Performance</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('markets')}
              className="text-xs font-semibold text-[#FF7A45] hover:underline whitespace-nowrap"
            >
              Configure Markets →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100">
                  <th className="py-2 pr-3">Market</th>
                  <th className="py-2 px-3">Currency</th>
                  <th className="py-2 px-3 text-right">Jobs</th>
                  <th className="py-2 px-3 text-right">Matching</th>
                  <th className="py-2 px-3 text-right">Avg Match</th>
                  <th className="py-2 px-3 text-right">Applied</th>
                  <th className="py-2 pl-3 text-right">Interviews</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.countryMetrics.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Run discovery to populate India, Malaysia, Singapore, and Australia market metrics.
                    </td>
                  </tr>
                ) : (
                  data.countryMetrics.map((cm) => (
                    <tr key={cm.countryCode} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                        {cm.countryName} ({cm.countryCode})
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 tabular-nums">{cm.currency}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-800 tabular-nums">
                        {cm.jobsDiscovered}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-800 tabular-nums">
                        {cm.matchingJobs}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-600 tabular-nums">
                        {cm.avgMatchScore > 0 ? `${cm.avgMatchScore}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-800 tabular-nums">
                        {cm.applicationsCount}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-[#FF7A45] tabular-nums">
                        {cm.interviewsCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#FF7A45]" />
                <h2 className="text-base font-semibold text-slate-900">Gmail Alerts &amp; Providers</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('communications')}
                className="text-xs font-semibold text-[#FF7A45] hover:underline whitespace-nowrap"
              >
                Sync Mail →
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Emails Scanned Today</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {data.gmailAlertStats.emailsScannedToday}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Job Alert Digests Found</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {data.gmailAlertStats.alertsDetectedToday}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Jobs Extracted Today</span>
                <span className="font-semibold text-emerald-700 tabular-nums">
                  {data.gmailAlertStats.jobsSavedToday}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Configured API Keys</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {data.providerHealth.configuredKeysCount}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Available Providers</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {data.providerHealth.availableCount}
                </span>
              </div>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {data.gmailAlertStats.lastSyncAt
              ? `Last alert sync: ${new Date(data.gmailAlertStats.lastSyncAt).toLocaleString()}`
              : 'Gmail job alert sync has not run yet.'}
          </div>
        </div>
      </div>

      {/* Middle 3-Column Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Application & Discovery Growth Trend */}
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Application Growth Trend</h2>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setTrendMode('6M')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  trendMode === '6M' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                6 Month
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('4W')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  trendMode === '4W' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Weekly
              </button>
            </div>
          </div>

          <div className="mt-6 h-44 flex items-end justify-between gap-2.5 relative px-1">
            {trendSeries.map((point, idx) => {
              const heightPct = Math.max(12, Math.round((point.primary / maxTrendVal) * 100));
              const secondaryPct = Math.max(0, Math.round((point.secondary / maxTrendVal) * 100));
              const isHighlighted = idx === activeIdx;

              return (
                <button
                  key={point.label}
                  type="button"
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onFocus={() => setHoveredMonthIdx(idx)}
                  className="flex-1 flex flex-col items-center gap-2 group h-full justify-end relative focus:outline-none"
                >
                  {isHighlighted && (
                    <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 bg-white border border-slate-100 shadow-md rounded-xl px-2.5 py-1.5 text-[11px] whitespace-nowrap pointer-events-none">
                      <div className="font-semibold text-slate-900">{point.label}</div>
                      <div className="text-slate-600 tabular-nums">
                        {trendMode === '6M' ? 'Discovered' : 'Applied'}: <span className="font-semibold text-[#FF7A45]">{point.primary}</span>
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {trendMode === '6M' ? 'Applied' : 'Replies'}: <span className="font-semibold text-slate-800">{point.secondary}</span>
                      </div>
                    </div>
                  )}
                  <div className="w-full max-w-[38px] h-32 flex items-end justify-center relative">
                    <div
                      className={`w-full rounded-xl transition-all duration-200 relative overflow-hidden ${
                        isHighlighted
                          ? 'bg-gradient-to-t from-[#FF6A3D] to-[#FFA17A]'
                          : 'bg-slate-100 group-hover:bg-slate-200'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    >
                      {secondaryPct > 0 && (
                        <div
                          className={`absolute bottom-0 inset-x-0 rounded-t-md ${
                            isHighlighted ? 'bg-[#EA580C]' : 'bg-slate-300/70'
                          }`}
                          style={{ height: `${Math.min(100, Math.round((secondaryPct / heightPct) * 100))}%` }}
                        />
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-medium ${isHighlighted ? 'text-slate-900' : 'text-slate-400'}`}>
                    {point.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Match Score Distribution */}
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Match Score Insights</h2>
            <span className="text-xs font-medium text-slate-500">0–100 Scale</span>
          </div>

          <div className="mt-6 h-44 flex items-end justify-around gap-3 px-2">
            {data.scoreDistribution.map((bucket) => {
              const barPct = Math.max(10, bucket.percentage);
              return (
                <div key={bucket.bucket} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5">
                  <span className="text-xs font-semibold text-slate-700 tabular-nums">{bucket.percentage}%</span>
                  <div className="w-full max-w-[44px] h-28 bg-slate-50 rounded-xl flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-xl transition-all duration-300"
                      style={{ height: `${barPct}%`, backgroundColor: bucket.color }}
                      title={`${bucket.label}: ${bucket.count} jobs`}
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-xs font-medium text-slate-700 tabular-nums">{bucket.bucket}</div>
                    <div className="text-[11px] text-slate-400">{bucket.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. Application Outcomes Donut */}
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Application Outcomes</h2>
            <button
              type="button"
              onClick={() => onNavigate('tracker')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Details
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <div className="relative h-36 w-36 shrink-0 flex items-center justify-center">
              <div
                className="h-36 w-36 rounded-full"
                style={{
                  background:
                    donutTotal > 0
                      ? `conic-gradient(#FF7A45 0deg ${posDeg}deg, #4ADE80 ${posDeg}deg ${posDeg + awaitDeg}deg, #38BDF8 ${posDeg + awaitDeg}deg 360deg)`
                      : 'conic-gradient(#F1F5F9 0deg 360deg)',
                }}
              />
              <div className="absolute h-24 w-24 rounded-full bg-white flex flex-col items-center justify-center shadow-2xs">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {donutTotal > 0 ? donutTotal : '0'}
                </span>
                <span className="text-xs text-slate-400">Tracked</span>
              </div>
            </div>

            <div className="flex-1 space-y-3">
              <div className="flex items-start gap-2.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#FF7A45] mt-1 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500">Interviews &amp; Replies</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {data.outcomesBreakdown.positivePct}%
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#4ADE80] mt-1 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500">Active / Awaiting</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {data.outcomesBreakdown.awaitingPct}%
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#38BDF8] mt-1 shrink-0" />
                <div>
                  <div className="text-xs text-slate-500">Closed / Rejected</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {data.outcomesBreakdown.declinedPct}%
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Row: Source Performance Table + Weekly Activity Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Job Source Performance Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('sources')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Manage Sources →
            </button>
          </div>

          {data.sourcePerformance.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500">No job listings discovered yet.</p>
              <button
                type="button"
                onClick={onDiscoverNow}
                className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F]"
              >
                Discover Jobs Now
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-slate-400 border-b border-slate-100">
                    <th className="pb-2.5">Source</th>
                    <th className="pb-2.5 text-right">Discovered</th>
                    <th className="pb-2.5 text-right">Matched</th>
                    <th className="pb-2.5 text-right">Applied</th>
                    <th className="pb-2.5 text-right">Avg Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.sourcePerformance.map((row) => (
                    <tr key={row.source} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-md text-xs font-semibold ${
                            SOURCE_BADGE_STYLES[row.source] || 'bg-slate-700 text-white'
                          }`}
                        >
                          {row.source}
                        </span>
                      </td>
                      <td className="py-3 text-right font-medium text-slate-700 tabular-nums">
                        {row.discovered}
                      </td>
                      <td className="py-3 text-right font-medium text-slate-700 tabular-nums">
                        {row.matched}
                      </td>
                      <td className="py-3 text-right font-medium text-slate-700 tabular-nums">
                        {row.applied}
                      </td>
                      <td className="py-3 text-right font-semibold text-emerald-600 tabular-nums">
                        {row.avgScore > 0 ? `${row.avgScore}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Automation &amp; Apply Activity</h2>
            <span className="text-xs text-slate-400">UTC 3h blocks</span>
          </div>

          <div className="space-y-1.5">
            {data.activityHeatmap.map((row) => (
              <div key={row.day} className="flex items-center gap-2">
                <span className="w-8 text-xs font-medium text-slate-500">{row.day}</span>
                <div className="flex-1 grid grid-cols-8 gap-1.5">
                  {row.slots.map((val, sIdx) => {
                    const ratio = val / maxHeat;
                    const bgClass =
                      val === 0
                        ? 'bg-[#FFF5F0]'
                        : ratio < 0.35
                        ? 'bg-[#FFD6C2]'
                        : ratio < 0.7
                        ? 'bg-[#FFA67E]'
                        : 'bg-[#FF7A45]';
                    return (
                      <div
                        key={sIdx}
                        title={`${row.day} ${sIdx * 3}:00 — ${val} events`}
                        className={`h-6 rounded-md transition-colors ${bgClass}`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              <span className="w-8" />
              <div className="flex-1 grid grid-cols-8 text-[10px] text-slate-400 text-center tabular-nums">
                <span>12a</span>
                <span>3a</span>
                <span>6a</span>
                <span>9a</span>
                <span>12p</span>
                <span>3p</span>
                <span>6p</span>
                <span>9p</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity, Upcoming Interviews & Company Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
            <button
              type="button"
              onClick={() => onNavigate('tracker')}
              className="text-xs font-medium text-[#FF7A45]"
            >
              View All
            </button>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No application events logged yet.</p>
          ) : (
            <div className="space-y-3">
              {data.recentActivity.slice(0, 5).map((ev) => (
                <div key={ev.id} className="flex items-start gap-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 text-[#FF7A45] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-slate-700 leading-snug">{ev.summary}</p>
                    <p className="text-slate-400 mt-0.5 tabular-nums">
                      {new Date(ev.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Upcoming Interviews &amp; Follow-ups</h3>
            <button
              type="button"
              onClick={() => onNavigate('communications')}
              className="text-xs font-medium text-[#FF7A45]"
            >
              Calendar
            </button>
          </div>
          {data.upcomingInterviews.length === 0 && data.upcomingFollowUps.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No confirmed interviews or due follow-ups.</p>
          ) : (
            <div className="space-y-3">
              {data.upcomingInterviews.slice(0, 3).map((ev) => (
                <div key={ev.id} className="p-2.5 rounded-xl bg-[#FFF7F3] border border-[#FFE5D8] text-xs">
                  <div className="font-semibold text-slate-900">
                    {ev.jobTitle} · {ev.company}
                  </div>
                  <div className="text-slate-600 mt-0.5 tabular-nums">
                    {ev.eventKind} · {new Date(ev.startIso).toLocaleString()}
                  </div>
                </div>
              ))}
              {data.upcomingFollowUps.slice(0, 3).map((fu) => (
                <div key={fu.applicationId} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div className="font-medium text-slate-800">
                    Follow-up: {fu.jobTitle} · {fu.company}
                  </div>
                  <div className="text-slate-500 mt-0.5 tabular-nums">
                    Scheduled: {fu.nextFollowUpDate}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Company-wise Applications</h3>
            <Briefcase className="h-4 w-4 text-slate-400" />
          </div>
          {data.companyApplications.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">Applications grouped by company will appear here.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.companyApplications.map((c) => (
                <div key={c.company} className="py-2 flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-slate-800 truncate">{c.company}</span>
                  <div className="flex items-center gap-2 shrink-0 text-slate-500 tabular-nums">
                    <span>{c.latestStatus.replace(/_/g, ' ')}</span>
                    <span className="font-semibold text-slate-900">{c.count}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
