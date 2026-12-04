import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe2, Play, ShieldAlert } from 'lucide-react';
import type { JobProviderInfo, MarketConfig } from '../types/career.ts';

interface MarketsViewProps {
  markets: MarketConfig[];
  providers: JobProviderInfo[];
  busyAction: string | null;
  onSaveMarkets: (markets: MarketConfig[]) => Promise<void>;
  onDiscoverMarkets: (countries: string[]) => Promise<void>;
}

const PROVIDER_STATUS_BADGE: Record<JobProviderInfo['status'], { label: string; style: string }> = {
  AVAILABLE: { label: 'Available Now', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  CONNECTED: { label: 'Connected', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  NOT_CONFIGURED: { label: 'Not Configured', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  REQUIRES_API_KEY: { label: 'Requires API Key', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  PARTNER_APPROVAL_REQUIRED: { label: 'Partner Approval Required', style: 'bg-violet-50 text-violet-800 border-violet-200' },
  EMAIL_ALERTS_ONLY: { label: 'Gmail Job Alerts', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  APIFY_ACTOR_CONFIGURED: { label: 'Apify Configured', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  UNSUPPORTED: { label: 'Unsupported', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  RATE_LIMITED: { label: 'Rate Limited', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  AUTHENTICATION_FAILED: { label: 'Auth Failed', style: 'bg-red-50 text-red-700 border-red-200' },
  TEMPORARILY_UNAVAILABLE: { label: 'Temporarily Unavailable', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  CONNECTION_FAILED: { label: 'Connection Failed', style: 'bg-red-50 text-red-700 border-red-200' },
  ERROR: { label: 'Error', style: 'bg-red-50 text-red-700 border-red-200' },
};

export const MarketsView: React.FC<MarketsViewProps> = ({
  markets,
  providers,
  busyAction,
  onSaveMarkets,
  onDiscoverMarkets,
}) => {
  const [draftMarkets, setDraftMarkets] = useState<MarketConfig[]>(markets);
  const [activeCountryFilter, setActiveCountryFilter] = useState<string>('ALL');

  useEffect(() => {
    setDraftMarkets(markets);
  }, [markets]);

  const updateMarketField = (idx: number, patch: Partial<MarketConfig>) => {
    setDraftMarkets((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const enabledCodes = draftMarkets.filter((m) => m.enabled).map((m) => m.countryCode);

  const visibleProviders = providers.filter(
    (p) => activeCountryFilter === 'ALL' || p.countries.includes(activeCountryFilter as any)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Market Preferences & Portal Coverage</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure India (INR), Malaysia (MYR), Singapore (SGD), and Australia (AUD multi-timezone). US-restricted listings are automatically excluded.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busyAction !== null || enabledCodes.length === 0}
            onClick={() => onDiscoverMarkets(enabledCodes)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" />
            {busyAction === 'discover' ? 'Searching...' : `Search ${enabledCodes.join(' · ')}`}
          </button>
          <button
            type="button"
            onClick={() => onSaveMarkets(draftMarkets)}
            className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Save Market Preferences
          </button>
        </div>
      </div>

      {/* 4-Country Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {draftMarkets.map((market, idx) => (
          <div
            key={market.countryCode}
            className={`bg-white rounded-2xl border p-5 space-y-4 transition-all ${
              market.enabled ? 'border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.03)]' : 'border-slate-100 opacity-70'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span className="h-9 w-9 rounded-xl bg-[#FFF2EC] text-[#EA580C] font-bold text-xs flex items-center justify-center">
                  {market.countryCode}
                </span>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{market.countryName}</h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Currency: {market.currency} · Time zone: {market.timeZone}
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={market.enabled}
                  onChange={(e) => updateMarketField(idx, { enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-[#FF7A45]"
                />
                Enabled
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Target Cities (comma-separated)</label>
                <input
                  type="text"
                  value={market.cities.join(', ')}
                  onChange={(e) =>
                    updateMarketField(idx, {
                      cities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">States / Regions</label>
                <input
                  type="text"
                  value={market.states.join(', ')}
                  onChange={(e) =>
                    updateMarketField(idx, {
                      states: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Job Titles</label>
                <input
                  type="text"
                  value={market.jobTitles.join(', ')}
                  onChange={(e) =>
                    updateMarketField(idx, {
                      jobTitles: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Key Market Skills</label>
                <input
                  type="text"
                  value={market.skills.join(', ')}
                  onChange={(e) =>
                    updateMarketField(idx, {
                      skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Salary Range ({market.currency})
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={market.salaryMin}
                    onChange={(e) => updateMarketField(idx, { salaryMin: Number(e.target.value) })}
                    placeholder="Min"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-xl tabular-nums"
                  />
                  <input
                    type="number"
                    value={market.salaryMax}
                    onChange={(e) => updateMarketField(idx, { salaryMax: Number(e.target.value) })}
                    placeholder="Max"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Time Zone & Work Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={market.timeZone}
                    onChange={(e) => updateMarketField(idx, { timeZone: e.target.value })}
                    className="w-full px-2 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    {market.availableTimeZones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  <select
                    value={market.remotePreference}
                    onChange={(e) =>
                      updateMarketField(idx, { remotePreference: e.target.value as MarketConfig['remotePreference'] })
                    }
                    className="w-full px-2 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="ANY">Any</option>
                    <option value="REMOTE">Remote</option>
                    <option value="HYBRID">Hybrid</option>
                    <option value="ONSITE">Onsite</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Experience Level</label>
                <input
                  type="text"
                  value={market.experienceLevel}
                  onChange={(e) => updateMarketField(idx, { experienceLevel: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Work Authorization</label>
                <input
                  type="text"
                  value={market.workAuthorization}
                  onChange={(e) => updateMarketField(idx, { workAuthorization: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Honest Provider Coverage Matrix */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Job Portal Coverage Matrix</h2>
              <p className="text-xs text-slate-500">
                Real integration status per portal. Portals without open public APIs use Gmail Job Alert Ingestion cleanly.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            {(['ALL', 'IN', 'MY', 'SG', 'AU'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setActiveCountryFilter(code)}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  activeCountryFilter === code ? 'bg-white text-[#EA580C] shadow-2xs' : 'text-slate-600'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-100">
                <th className="py-2.5 pr-3">Provider</th>
                <th className="py-2.5 px-3">Markets</th>
                <th className="py-2.5 px-3">Integration Method</th>
                <th className="py-2.5 px-3">Credentials</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleProviders.map((p) => {
                const badge = PROVIDER_STATUS_BADGE[p.status];
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-semibold text-slate-900 whitespace-nowrap">{p.name}</td>
                    <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                      {p.countries.join(', ')}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{p.integrationMethod}</td>
                    <td className="py-3 px-3 text-slate-500">
                      {p.requiredCredentials.length ? p.requiredCredentials.join(', ') : 'None'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.style}`}>
                        {p.status === 'AVAILABLE' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : p.status === 'CONNECTION_FAILED' ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : null}
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-slate-500 max-w-md">
                      {p.lastError ? <span className="text-red-600 font-medium">{p.lastError}</span> : p.notes}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
