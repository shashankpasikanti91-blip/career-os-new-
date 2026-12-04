import React, { useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { apiDownloadBlob } from '../lib/workspaceAuth.ts';
import type {
  AutomationSchedule,
  AutomationSettings,
  JobApplication,
} from '../types/career.ts';

interface AutopilotViewProps {
  settings: AutomationSettings;
  schedules: AutomationSchedule[];
  applications: JobApplication[];
  busyAction: string | null;
  onSaveSettings: (patch: Partial<AutomationSettings>) => Promise<void>;
  onToggleEmergencyStop: (active: boolean) => Promise<void>;
  onRequestRunAutoApply: () => void;
  onRunFollowUps: () => Promise<void>;
  onToggleSchedule: (taskKey: string, enabled: boolean, intervalMinutes?: number) => Promise<void>;
  onRunScheduleNow: (taskKey: string) => Promise<void>;
  onSubmitManualItem: (appId: number) => Promise<void>;
}

export const AutopilotView: React.FC<AutopilotViewProps> = ({
  settings,
  schedules,
  applications,
  busyAction,
  onSaveSettings,
  onToggleEmergencyStop,
  onRequestRunAutoApply,
  onRunFollowUps,
  onToggleSchedule,
  onRunScheduleNow,
  onSubmitManualItem,
}) => {
  const [excludedInput, setExcludedInput] = useState(settings.excludedCompanies.join(', '));
  const [preferredCompInput, setPreferredCompInput] = useState(settings.preferredCompanies.join(', '));
  const [minScore, setMinScore] = useState(settings.minMatchScore);
  const [maxDaily, setMaxDaily] = useState(settings.maxApplicationsPerDay);
  const [maxWeekly, setMaxWeekly] = useState(settings.maxApplicationsPerWeek);
  const [minSalary, setMinSalary] = useState(settings.minSalary);
  const [followUpDays, setFollowUpDays] = useState(settings.followUpAfterDays);

  const manualQueue = applications.filter((a) => a.status === 'MANUAL_ACTION_REQUIRED');
  const activeCountries = (settings.markets || []).filter((m) => m.enabled).map((m) => m.countryCode);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      minMatchScore: Math.max(70, minScore),
      maxApplicationsPerDay: maxDaily,
      maxApplicationsPerWeek: maxWeekly,
      minSalary,
      followUpAfterDays: followUpDays,
      excludedCompanies: excludedInput.split(',').map((s) => s.trim()).filter(Boolean),
      preferredCompanies: preferredCompInput.split(',').map((s) => s.trim()).filter(Boolean),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Autopilot &amp; Safety Controls</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure safe automated applications across {activeCountries.join(' · ') || 'selected markets'}, pre-authorized answers, follow-up cadence, and schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onToggleEmergencyStop(!settings.emergencyStop)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap ${
              settings.emergencyStop
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
            }`}
          >
            <AlertOctagon className="h-4 w-4" />
            {settings.emergencyStop ? 'Emergency Stop ACTIVE (Resume)' : 'Emergency Stop'}
          </button>

          <button
            type="button"
            disabled={settings.emergencyStop || busyAction !== null}
            onClick={onRequestRunAutoApply}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B] disabled:opacity-50 whitespace-nowrap"
          >
            <Zap className="h-4 w-4" />
            {busyAction === 'auto-apply' ? 'Running Auto-Apply...' : 'Run Auto-Apply Cycle'}
          </button>
        </div>
      </div>

      {/* Safety Rules & Pre-Authorized Answers */}
      <form
        onSubmit={handleSaveRules}
        className="bg-white rounded-2xl border border-slate-100 p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            {settings.autoApplyEnabled && !settings.emergencyStop ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-amber-600" />
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900">Auto-Application Configuration</h2>
              <p className="text-xs text-slate-500">
                Unsupported portals, CAPTCHAs, expired listings, and unapproved markets automatically skip or route to Manual-Exception Queue.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoApplyEnabled}
              disabled={settings.emergencyStop}
              onChange={(e) => onSaveSettings({ autoApplyEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[#FF7A45]"
            />
            Enable Authorized Auto-Apply
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Minimum Match Score (70–100)
            </label>
            <input
              type="number"
              min={70}
              max={100}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Max Applications / Day</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxDaily}
              onChange={(e) => setMaxDaily(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Max Applications / Week</label>
            <input
              type="number"
              min={1}
              max={200}
              value={maxWeekly}
              onChange={(e) => setMaxWeekly(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Minimum Salary Floor</label>
            <input
              type="number"
              min={0}
              step={5000}
              value={minSalary}
              onChange={(e) => setMinSalary(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Preferred Companies (comma-separated)</label>
            <input
              type="text"
              value={preferredCompInput}
              onChange={(e) => setPreferredCompInput(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Excluded Companies (comma-separated)</label>
            <input
              type="text"
              value={excludedInput}
              onChange={(e) => setExcludedInput(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {/* Pre-Authorized Standard Application Answers */}
        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-semibold text-slate-800">
            Pre-Authorized Truthful Application Answers
          </h3>
          {settings.preAuthorizedAnswers.map((item, idx) => (
            <div key={item.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex-1 text-xs">
                <div className="font-semibold text-slate-800">{item.questionPattern}</div>
                <div className="text-slate-500 mt-0.5">{item.answer}</div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.authorized}
                  onChange={(e) => {
                    const next = [...settings.preAuthorizedAnswers];
                    next[idx] = { ...item, authorized: e.target.checked };
                    void onSaveSettings({ preAuthorizedAnswers: next });
                  }}
                  className="rounded border-slate-300 text-[#FF7A45]"
                />
                Authorized
              </label>
            </div>
          ))}
        </div>

        {/* Follow-Up Engine Config */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoSendFollowUps}
                onChange={(e) => onSaveSettings({ autoSendFollowUps: e.target.checked })}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Auto-send pre-authorized follow-ups
            </label>
            <div className="flex items-center gap-2">
              <span className="text-slate-600">Follow-up after (days):</span>
              <input
                type="number"
                min={2}
                max={30}
                value={followUpDays}
                onChange={(e) => setFollowUpDays(Number(e.target.value))}
                className="w-16 px-2 py-1 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onRunFollowUps}
              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              Process Due Follow-Ups
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              Save Safety Rules
            </button>
          </div>
        </div>
      </form>

      {/* Manual-Exception Queue */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-900">
            Manual-Exception Queue ({manualQueue.length})
          </h2>
          <span className="text-xs text-slate-400">
            Roles requiring human verification or unsupported ATS portals
          </span>
        </div>
        {manualQueue.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No applications currently queued for manual review.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {manualQueue.map((app) => (
              <div key={app.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {app.job?.title} · {app.job?.company} {app.job?.countryCode ? `(${app.job.countryCode})` : ''}
                  </div>
                  <p className="text-xs text-amber-800 mt-0.5">{app.manualActionReason}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {app.tailoredResumeId && (
                    <button
                      type="button"
                      onClick={() =>
                        void apiDownloadBlob(
                          `/api/documents/${app.tailoredResumeId}/download?format=pdf`,
                          `resume-${app.tailoredResumeId}.pdf`
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                    >
                      Resume PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSubmitManualItem(app.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-lg"
                  >
                    Retry / Process
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Automation Schedules */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#FF7A45]" />
            <h2 className="text-base font-semibold text-slate-900">Scheduled Automation Jobs</h2>
          </div>
          <span className="text-xs text-slate-500">Time zone: {settings.timeZone}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-100">
                <th className="py-2.5 pr-3">Task</th>
                <th className="py-2.5 px-3">Interval</th>
                <th className="py-2.5 px-3">Enabled</th>
                <th className="py-2.5 px-3">Last Run</th>
                <th className="py-2.5 px-3">Status &amp; Summary</th>
                <th className="py-2.5 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schedules.map((s) => (
                <tr key={s.taskKey}>
                  <td className="py-3 pr-3 font-semibold text-slate-900">{s.label}</td>
                  <td className="py-3 px-3">
                    <select
                      value={s.intervalMinutes}
                      onChange={(e) => onToggleSchedule(s.taskKey, s.enabled, Number(e.target.value))}
                      className="border border-slate-200 rounded-lg px-2 py-1 bg-white tabular-nums"
                    >
                      <option value={60}>Every 1h</option>
                      <option value={360}>Every 6h</option>
                      <option value={720}>Every 12h</option>
                      <option value={1440}>Daily (24h)</option>
                    </select>
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      checked={s.enabled}
                      onChange={(e) => onToggleSchedule(s.taskKey, e.target.checked)}
                      className="rounded border-slate-300 text-[#FF7A45]"
                    />
                  </td>
                  <td className="py-3 px-3 text-slate-500 tabular-nums">
                    {s.lastRunAt ? new Date(s.lastRunAt).toLocaleString() : 'Never'}
                  </td>
                  <td className="py-3 px-3 text-slate-600 max-w-xs truncate">
                    <span className="font-semibold text-slate-800 mr-1.5">{s.lastStatus}</span>
                    {s.lastSummary}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onRunScheduleNow(s.taskKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#EA580C] bg-[#FFF2EC] rounded-lg hover:bg-[#FFE4D6]"
                    >
                      <Play className="h-3 w-3" /> Run
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
