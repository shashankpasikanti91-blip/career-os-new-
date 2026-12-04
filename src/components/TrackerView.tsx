import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Calendar,
  CheckCircle2,
  Columns3,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Kanban,
  Mail,
  PenLine,
  Plus,
  Send,
  Table as TableIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../lib/workspaceAuth.ts';
import {
  APPLICATION_STATUSES,
  type ApplicationAttemptRecord,
  type ApplicationStatus,
  type CalendarEventRecord,
  type DocumentVersion,
  type DriveDocumentLink,
  type EmailLog,
  type JobApplication,
} from '../types/career.ts';

export interface ManualApplicationInput {
  title: string;
  company: string;
  countryCode?: string;
  location?: string;
  source?: string;
  discoveryMethod?: string;
  applyUrl?: string;
  status?: ApplicationStatus;
  matchScore?: number | null;
  dateApplied?: string | null;
  nextFollowUpDate?: string | null;
  interviewDate?: string | null;
  submissionConfirmation?: string;
  notes?: string;
}

interface TrackerViewProps {
  applications: JobApplication[];
  documents: DocumentVersion[];
  driveLinks?: DriveDocumentLink[];
  emails?: EmailLog[];
  calendarEvents?: CalendarEventRecord[];
  searchQuery: string;
  onUpdateStatus: (appId: number, status: ApplicationStatus, notes?: string) => Promise<void>;
  onUpdateApplicationFull?: (appId: number, patch: ManualApplicationInput) => Promise<void>;
  onDeleteApplication?: (app: JobApplication) => void;
  onSubmitApplication: (appId: number) => Promise<void>;
  onConfirmPortal?: (appId: number, payload: { confirmationRef?: string; notes?: string }) => Promise<void>;
  onGenerateInterviewPrep: (appId: number) => Promise<string>;
  onCreateManualApplication?: (payload: ManualApplicationInput) => Promise<void>;
  onImportApplications?: (rows: Array<Record<string, unknown>>) => Promise<void>;
  onDiscoverJobs?: () => void;
  onExportCsv: () => void;
}

type ColumnKey =
  | 'id'
  | 'title'
  | 'company'
  | 'country'
  | 'source'
  | 'discoveryMethod'
  | 'matchScore'
  | 'dateShortlisted'
  | 'resume'
  | 'coverLetter'
  | 'channel'
  | 'dateApplied'
  | 'status'
  | 'lastUpdatedAt'
  | 'nextFollowUpDate'
  | 'interviewDate'
  | 'applyUrl'
  | 'actions';

const ALL_COLUMNS: Array<{ key: ColumnKey; label: string; sortable?: boolean }> = [
  { key: 'id', label: 'Application ID', sortable: true },
  { key: 'title', label: 'Job Title', sortable: true },
  { key: 'company', label: 'Company', sortable: true },
  { key: 'country', label: 'Country', sortable: true },
  { key: 'source', label: 'Job Source', sortable: true },
  { key: 'discoveryMethod', label: 'Discovery Method' },
  { key: 'matchScore', label: 'Match Score', sortable: true },
  { key: 'dateShortlisted', label: 'Shortlist Date', sortable: true },
  { key: 'resume', label: 'Resume' },
  { key: 'coverLetter', label: 'Cover Letter' },
  { key: 'channel', label: 'Application Channel' },
  { key: 'dateApplied', label: 'Applied Date', sortable: true },
  { key: 'status', label: 'Current Status', sortable: true },
  { key: 'lastUpdatedAt', label: 'Last Activity', sortable: true },
  { key: 'nextFollowUpDate', label: 'Next Follow-up', sortable: true },
  { key: 'interviewDate', label: 'Interview Date', sortable: true },
  { key: 'applyUrl', label: 'Application Link' },
  { key: 'actions', label: 'Actions' },
];

const STATUS_COLORS: Record<string, string> = {
  NEW: 'bg-slate-100 text-slate-700',
  MATCHED: 'bg-violet-50 text-violet-700',
  SHORTLISTED: 'bg-sky-50 text-sky-700',
  APPLICATION_PREPARED: 'bg-amber-50 text-amber-800',
  READY_TO_APPLY: 'bg-[#FFF2EC] text-[#EA580C]',
  AUTO_SUBMITTED: 'bg-emerald-50 text-emerald-700',
  APPLIED_CONFIRMED: 'bg-emerald-100 text-emerald-800',
  AWAITING_RECRUITER_RESPONSE: 'bg-blue-50 text-blue-700',
  RECRUITER_RESPONDED: 'bg-indigo-100 text-indigo-800',
  INTERVIEW_SCHEDULED: 'bg-[#FF7A45] text-white',
  INTERVIEW_COMPLETED: 'bg-purple-100 text-purple-800',
  OFFER_RECEIVED: 'bg-emerald-600 text-white',
  REJECTED: 'bg-rose-50 text-rose-700',
  WITHDRAWN: 'bg-slate-200 text-slate-600',
  MANUAL_ACTION_REQUIRED: 'bg-amber-100 text-amber-900',
  APPLICATION_FAILED: 'bg-red-100 text-red-800',
};

const BOARD_GROUPS: Array<{ title: string; statuses: ApplicationStatus[] }> = [
  { title: 'Discovery & Shortlist', statuses: ['NEW', 'MATCHED', 'SHORTLISTED'] },
  { title: 'Prepared & Ready', statuses: ['APPLICATION_PREPARED', 'READY_TO_APPLY'] },
  { title: 'Submitted & Awaiting', statuses: ['AUTO_SUBMITTED', 'APPLIED_CONFIRMED', 'AWAITING_RECRUITER_RESPONSE'] },
  { title: 'Recruiter & Interviews', statuses: ['RECRUITER_RESPONDED', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'] },
  { title: 'Exceptions & Closed', statuses: ['MANUAL_ACTION_REQUIRED', 'APPLICATION_FAILED', 'REJECTED', 'WITHDRAWN'] },
];

function isValidHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/[^\s]+$/i.test(url.trim());
}

function formatDateCell(val?: string | null): string {
  if (!val) return '—';
  return val.slice(0, 10);
}

function parseCsvOrLinesToRows(raw: string): Array<Record<string, unknown>> {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const splitCsvLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCols.some((c) => ['title', 'job title', 'company'].includes(c));
  if (looksLikeHeader && lines.length > 1) {
    const headers = splitCsvLine(lines[0]);
    return lines.slice(1).map((line) => {
      const vals = splitCsvLine(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] || '';
      });
      return obj;
    });
  }
  return lines.map((line) => {
    const cols = splitCsvLine(line);
    return {
      title: cols[0] || '',
      company: cols[1] || '',
      countryCode: cols[2] || 'SG',
      status: cols[3] || 'APPLIED_CONFIRMED',
      applyUrl: cols[4] || '',
      dateApplied: cols[5] || '',
    };
  });
}

export const TrackerView: React.FC<TrackerViewProps> = ({
  applications,
  documents,
  driveLinks = [],
  emails = [],
  calendarEvents = [],
  searchQuery,
  onUpdateStatus,
  onUpdateApplicationFull,
  onDeleteApplication,
  onSubmitApplication,
  onConfirmPortal,
  onGenerateInterviewPrep,
  onCreateManualApplication,
  onImportApplications,
  onDiscoverJobs,
  onExportCsv,
}) => {
  const [viewMode, setViewMode] = useState<'TABLE' | 'BOARD'>('TABLE');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [minScoreFilter, setMinScoreFilter] = useState<number>(0);

  // Table sorting, column visibility, pagination
  const [sortBy, setSortBy] = useState<ColumnKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Set<ColumnKey>>(
    () => new Set(ALL_COLUMNS.map((c) => c.key))
  );

  // Modals: Detail, Document Preview, Manual Add, Batch Import
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [prepNotes, setPrepNotes] = useState('');
  const [prepLoading, setPrepLoading] = useState(false);
  const [attempts, setAttempts] = useState<ApplicationAttemptRecord[]>([]);
  const [portalRefDraft, setPortalRefDraft] = useState('');
  const [portalConfirmBusy, setPortalConfirmBusy] = useState(false);
  const [editingAppDetails, setEditingAppDetails] = useState(false);
  const [editAppSaving, setEditAppSaving] = useState(false);
  const [editAppForm, setEditAppForm] = useState<ManualApplicationInput>({
    title: '',
    company: '',
    countryCode: 'SG',
    location: '',
    applyUrl: '',
    dateApplied: '',
    nextFollowUpDate: '',
    interviewDate: '',
    notes: '',
  });

  const [previewDoc, setPreviewDoc] = useState<DocumentVersion | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualForm, setManualForm] = useState<ManualApplicationInput>({
    title: '',
    company: '',
    countryCode: 'SG',
    location: '',
    source: 'Manual Entry',
    applyUrl: '',
    status: 'APPLIED_CONFIRMED',
    matchScore: null,
    dateApplied: new Date().toISOString().slice(0, 10),
    nextFollowUpDate: '',
    interviewDate: '',
    notes: '',
  });

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRawText, setImportRawText] = useState(
    'title,company,country,status,applyUrl,dateApplied\nStaff Backend Engineer,Meridian SG,SG,APPLIED_CONFIRMED,https://example.com/jobs/101,2026-11-15'
  );
  const [importBusy, setImportBusy] = useState(false);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    for (const a of applications) {
      const s = a.job?.originalSource || a.job?.source;
      if (s) set.add(s);
    }
    return Array.from(set).sort();
  }, [applications]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (countryFilter !== 'ALL' && a.job?.countryCode !== countryFilter) return false;
      const src = a.job?.originalSource || a.job?.source || '';
      if (sourceFilter !== 'ALL' && src !== sourceFilter) return false;
      if (minScoreFilter > 0 && (a.matchScore ?? 0) < minScoreFilter) return false;
      if (q) {
        const hay = `${a.id} ${a.job?.title || ''} ${a.job?.company || ''} ${a.job?.countryCode || ''} ${src} ${a.status} ${a.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, statusFilter, countryFilter, sourceFilter, minScoreFilter, searchQuery]);

  const sortedApps = useMemo(() => {
    const copy = [...filteredApps];
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      const getVal = (app: JobApplication): string | number => {
        switch (sortBy) {
          case 'id':
            return app.id;
          case 'title':
            return (app.job?.title || '').toLowerCase();
          case 'company':
            return (app.job?.company || '').toLowerCase();
          case 'country':
            return app.job?.countryCode || '';
          case 'source':
            return (app.job?.originalSource || app.job?.source || '').toLowerCase();
          case 'matchScore':
            return app.matchScore ?? -1;
          case 'dateShortlisted':
            return app.dateShortlisted || '';
          case 'dateApplied':
            return app.dateApplied || '';
          case 'status':
            return app.status;
          case 'lastUpdatedAt':
            return app.lastUpdatedAt || '';
          case 'nextFollowUpDate':
            return app.nextFollowUpDate || '';
          case 'interviewDate':
            return app.interviewDate || '';
          default:
            return app.id;
        }
      };
      const va = getVal(a);
      const vb = getVal(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
    return copy;
  }, [filteredApps, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedApps.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedApps = useMemo(
    () => sortedApps.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedApps, safePage, pageSize]
  );

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId) || null,
    [applications, selectedAppId]
  );

  const relatedEmails = useMemo(
    () => (selectedApp ? emails.filter((em) => em.applicationId === selectedApp.id) : []),
    [emails, selectedApp]
  );
  const relatedCalendar = useMemo(
    () => (selectedApp ? calendarEvents.filter((ev) => ev.applicationId === selectedApp.id) : []),
    [calendarEvents, selectedApp]
  );

  const handleSort = (col: ColumnKey) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const toggleColumn = (key: ColumnKey) => {
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 3) next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const openDetail = (app: JobApplication) => {
    setSelectedAppId(app.id);
    setEditingAppDetails(false);
    setNotesDraft(app.notes || '');
    setPortalRefDraft(app.portalConfirmationId || app.submissionConfirmation || '');
    setPrepNotes('');
    setAttempts([]);
    void apiFetch<ApplicationAttemptRecord[]>(`/api/applications/${app.id}/attempts`)
      .then((res) => setAttempts(res))
      .catch(() => setAttempts([]));
  };

  const openDocumentPreview = async (docId: number) => {
    setPreviewLoading(true);
    const localDoc = documents.find((d) => d.id === docId) || null;
    if (localDoc) setPreviewDoc(localDoc);
    try {
      const fetched = await apiFetch<DocumentVersion>(`/api/documents/${docId}`);
      setPreviewDoc(fetched);
    } catch {
      // keep localDoc if already loaded
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePrep = async () => {
    if (!selectedApp) return;
    setPrepLoading(true);
    try {
      const md = await onGenerateInterviewPrep(selectedApp.id);
      setPrepNotes(md);
    } finally {
      setPrepLoading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateManualApplication) return;
    setManualSubmitting(true);
    try {
      await onCreateManualApplication(manualForm);
      setManualModalOpen(false);
      setManualForm({
        title: '',
        company: '',
        countryCode: 'SG',
        location: '',
        source: 'Manual Entry',
        applyUrl: '',
        status: 'APPLIED_CONFIRMED',
        matchScore: null,
        dateApplied: new Date().toISOString().slice(0, 10),
        nextFollowUpDate: '',
        interviewDate: '',
        notes: '',
      });
    } finally {
      setManualSubmitting(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportApplications) return;
    setImportBusy(true);
    try {
      const rows = parseCsvOrLinesToRows(importRawText);
      await onImportApplications(rows);
      setImportModalOpen(false);
    } finally {
      setImportBusy(false);
    }
  };

  const isColVisible = (key: ColumnKey) => visibleCols.has(key);

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Application Tracker</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Structured 18-column Excel-style spreadsheet and 16-status lifecycle board across IN · MY · SG · AU.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg ${
                viewMode === 'TABLE' ? 'bg-[#FFF2EC] text-[#EA580C]' : 'text-slate-600'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Spreadsheet
            </button>
            <button
              type="button"
              onClick={() => setViewMode('BOARD')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg ${
                viewMode === 'BOARD' ? 'bg-[#FFF2EC] text-[#EA580C]' : 'text-slate-600'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Pipeline Board
            </button>
          </div>
          {onCreateManualApplication && (
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Manual
            </button>
          )}
          {onImportApplications && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Batch
            </button>
          )}
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Multi-Criteria Filters + Column Visibility */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          >
            <option value="ALL">All Statuses ({applications.length})</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')} ({applications.filter((a) => a.status === s).length})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Country"
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          >
            <option value="ALL">All Markets</option>
            <option value="IN">India (IN)</option>
            <option value="MY">Malaysia (MY)</option>
            <option value="SG">Singapore (SG)</option>
            <option value="AU">Australia (AU)</option>
          </select>

          <select
            aria-label="Filter by Source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          >
            <option value="ALL">All Sources</option>
            {availableSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Min Match"
            value={minScoreFilter}
            onChange={(e) => {
              setMinScoreFilter(Number(e.target.value));
              setPage(1);
            }}
            className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700 tabular-nums"
          >
            <option value={0}>Any Score</option>
            <option value={70}>70%+</option>
            <option value={80}>80%+</option>
            <option value={90}>90%+</option>
          </select>
        </div>

        {viewMode === 'TABLE' && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setColumnsMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              <Columns3 className="h-3.5 w-3.5 text-slate-500" />
              Columns ({visibleCols.size}/{ALL_COLUMNS.length})
            </button>
            {columnsMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 z-30 space-y-1 text-xs">
                {ALL_COLUMNS.map((col) => (
                  <label key={col.key} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleCols.has(col.key)}
                      onChange={() => toggleColumn(col.key)}
                      className="rounded border-slate-300 text-[#FF7A45]"
                    />
                    <span className="text-slate-700">{col.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {viewMode === 'TABLE' ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-left text-[11px] font-semibold text-slate-500">
                <tr>
                  {ALL_COLUMNS.filter((c) => isColVisible(c.key)).map((col) => (
                    <th key={col.key} className="py-3 px-3 whitespace-nowrap">
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          <span>{col.label}</span>
                          <ArrowDownUp className={`h-3 w-3 ${sortBy === col.key ? 'text-[#FF7A45]' : 'text-slate-300'}`} />
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedApps.length === 0 ? (
                  <tr>
                    <td colSpan={visibleCols.size} className="py-12 px-6 text-center">
                      <FileSpreadsheet className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-800">No tracked applications match your current view</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        Discover regional jobs, add an application manually, or batch-import existing applications into this 18-column workspace spreadsheet.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {onDiscoverJobs && (
                          <button
                            type="button"
                            onClick={onDiscoverJobs}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F]"
                          >
                            <Compass className="h-3.5 w-3.5" /> Discover Jobs
                          </button>
                        )}
                        {onCreateManualApplication && (
                          <button
                            type="button"
                            onClick={() => setManualModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
                          >
                            <Plus className="h-3.5 w-3.5" /> + Add Application Manually
                          </button>
                        )}
                        {onImportApplications && (
                          <button
                            type="button"
                            onClick={() => setImportModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                          >
                            <Upload className="h-3.5 w-3.5" /> Import Existing Applications
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedApps.map((app) => {
                    const applyLinkValid = isValidHttpUrl(app.job?.applyUrl);
                    return (
                      <tr
                        key={app.id}
                        onClick={() => openDetail(app)}
                        className="hover:bg-[#FFF9F6] cursor-pointer transition-colors"
                      >
                        {isColVisible('id') && (
                          <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            #{app.id}
                          </td>
                        )}
                        {isColVisible('title') && (
                          <td className="py-2.5 px-3 font-semibold text-slate-900 min-w-[180px] max-w-[240px]">
                            <div className="truncate">{app.job?.title || 'Role'}</div>
                          </td>
                        )}
                        {isColVisible('company') && (
                          <td className="py-2.5 px-3 text-slate-700 min-w-[130px] max-w-[180px]">
                            <div className="truncate">{app.job?.company || '—'}</div>
                          </td>
                        )}
                        {isColVisible('country') && (
                          <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                            {app.job?.countryCode || '—'}
                          </td>
                        )}
                        {isColVisible('source') && (
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {app.job?.originalSource || app.job?.source || '—'}
                          </td>
                        )}
                        {isColVisible('discoveryMethod') && (
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {app.discoveryMethod || app.job?.collectionMethod || '—'}
                          </td>
                        )}
                        {isColVisible('matchScore') && (
                          <td className="py-2.5 px-3 font-bold tabular-nums text-slate-800 whitespace-nowrap">
                            {app.matchScore !== null ? `${app.matchScore}%` : '—'}
                          </td>
                        )}
                        {isColVisible('dateShortlisted') && (
                          <td className="py-2.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                            {formatDateCell(app.dateShortlisted)}
                          </td>
                        )}
                        {isColVisible('resume') && (
                          <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {app.tailoredResumeId ? (
                              <button
                                type="button"
                                onClick={() => openDocumentPreview(app.tailoredResumeId!)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-800 hover:bg-slate-200 font-medium"
                              >
                                <Eye className="h-3 w-3" /> Preview
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        )}
                        {isColVisible('coverLetter') && (
                          <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {app.coverLetterId ? (
                              <button
                                type="button"
                                onClick={() => openDocumentPreview(app.coverLetterId!)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-800 hover:bg-slate-200 font-medium"
                              >
                                <Eye className="h-3 w-3" /> Preview
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        )}
                        {isColVisible('channel') && (
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {app.applicationDestination || app.submissionMethod || 'PORTAL'}
                          </td>
                        )}
                        {isColVisible('dateApplied') && (
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {app.dateApplied || 'Not yet'}
                          </td>
                        )}
                        {isColVisible('status') && (
                          <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <select
                              aria-label={`Status for application #${app.id}`}
                              value={app.status}
                              onChange={(e) => onUpdateStatus(app.id, e.target.value as ApplicationStatus, app.notes)}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold border border-transparent focus:border-[#FF7A45] ${
                                STATUS_COLORS[app.status] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {APPLICATION_STATUSES.map((s) => (
                                <option key={s} value={s} className="bg-white text-slate-900">
                                  {s.replace(/_/g, ' ')}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        {isColVisible('lastUpdatedAt') && (
                          <td className="py-2.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                            {formatDateCell(app.lastUpdatedAt)}
                          </td>
                        )}
                        {isColVisible('nextFollowUpDate') && (
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {app.nextFollowUpDate || '—'}
                          </td>
                        )}
                        {isColVisible('interviewDate') && (
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateCell(app.interviewDate)}
                          </td>
                        )}
                        {isColVisible('applyUrl') && (
                          <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {applyLinkValid ? (
                              <a
                                href={app.job!.applyUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#EA580C] hover:underline font-medium"
                              >
                                Portal <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-slate-400">Link unavailable</span>
                            )}
                          </td>
                        )}
                        {isColVisible('actions') && (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDetail(app);
                              }}
                              className="text-xs font-semibold text-[#FF7A45] hover:underline"
                            >
                              Inspect
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="tabular-nums">
              Showing {sortedApps.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, sortedApps.length)} of {sortedApps.length} applications
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg bg-white"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-slate-200 rounded-lg bg-white disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="tabular-nums px-1">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 border border-slate-200 rounded-lg bg-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {BOARD_GROUPS.map((group) => {
            const items = sortedApps.filter((a) => group.statuses.includes(a.status));
            return (
              <div key={group.title} className="bg-white rounded-2xl border border-slate-100 p-3.5 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-slate-700">{group.title}</h3>
                  <span className="text-xs font-bold text-slate-400 tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
                  {items.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Empty</p>
                  ) : (
                    items.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => openDetail(app)}
                        className="w-full text-left p-3 rounded-xl bg-slate-50/70 hover:bg-[#FFF5F0] border border-slate-100 transition-colors"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">{app.job?.title}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {app.job?.company} {app.job?.countryCode ? `· ${app.job.countryCode}` : ''}
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[10px]">
                          <span className={`px-1.5 py-0.5 rounded font-semibold ${STATUS_COLORS[app.status]}`}>
                            {app.status.replace(/_/g, ' ')}
                          </span>
                          {app.matchScore !== null && (
                            <span className="font-bold text-slate-700 tabular-nums">{app.matchScore}%</span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Application Detail Modal (Independent Modal Scrolling) */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs font-mono text-slate-400">
                  App #{selectedApp.id} · Job #{selectedApp.jobId}
                  {selectedApp.sourceListingId ? ` · Source #${selectedApp.sourceListingId}` : ''}
                  {selectedApp.matchReportId ? ` · Match #${selectedApp.matchReportId}` : ''}
                  {selectedApp.gmailThreadId ? ` · Thread ${selectedApp.gmailThreadId}` : ''}
                  {selectedApp.calendarEventId ? ` · Cal #${selectedApp.calendarEventId}` : ''}
                  {' · '}TZ {selectedApp.timeZone}
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  {selectedApp.job?.title} — {selectedApp.job?.company}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedApp.job?.location} {selectedApp.job?.countryCode ? `(${selectedApp.job.countryCode})` : ''} ·{' '}
                  {selectedApp.job?.originalSource || selectedApp.job?.source} · Match Score:{' '}
                  {selectedApp.matchScore !== null ? `${selectedApp.matchScore}%` : 'Pending'}
                  {selectedApp.lifecycleStageLabel ? ` · Stage: ${selectedApp.lifecycleStageLabel}` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    Discovery: {selectedApp.discoveryMethod || selectedApp.job?.collectionMethod || 'UNKNOWN'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    Channel: {selectedApp.applicationChannel || selectedApp.applicationDestination || selectedApp.submissionMethod || 'PORTAL'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      selectedApp.submissionOutcome === 'SUBMITTED_UNCONFIRMED'
                        ? 'bg-amber-100 text-rose-800 border border-amber-300'
                        : selectedApp.submissionOutcome === 'SUBMITTED_CONFIRMED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : selectedApp.submissionOutcome === 'SUBMISSION_FAILED'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Outcome: {selectedApp.submissionOutcome?.replace(/_/g, ' ') || 'PREPARED'}
                  </span>
                </div>
                {selectedApp.decisionReason && (
                  <p className="text-[11px] text-slate-500 mt-1.5">{selectedApp.decisionReason}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedApp.submissionOutcome === 'SUBMITTED_UNCONFIRMED' && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-rose-900">
                <strong>Submitted Unconfirmed:</strong> The submission request timed out or did not return an acknowledgement. Duplicate retries are blocked until reconciliation or manual verification confirms the outcome.
              </div>
            )}

            {selectedApp.manualActionReason && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                <strong>Manual Action Required:</strong> {selectedApp.manualActionReason}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50">
                <div className="text-slate-400">Discovered</div>
                <div className="font-semibold text-slate-800 mt-0.5 tabular-nums">
                  {selectedApp.dateDiscovered.slice(0, 10)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50">
                <div className="text-slate-400">Applied</div>
                <div className="font-semibold text-slate-800 mt-0.5 tabular-nums">
                  {selectedApp.dateApplied || 'Not applied'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50">
                <div className="text-slate-400">Next Follow-Up</div>
                <div className="font-semibold text-slate-800 mt-0.5 tabular-nums">
                  {selectedApp.nextFollowUpDate || 'None'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50">
                <div className="text-slate-400">Confirmation</div>
                <div className="font-mono font-semibold text-slate-800 mt-0.5 truncate">
                  {selectedApp.submissionConfirmation || 'Pending'}
                </div>
              </div>
            </div>

            {/* Status & Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Update Lifecycle Status</label>
                <select
                  value={selectedApp.status}
                  onChange={(e) => onUpdateStatus(selectedApp.id, e.target.value as ApplicationStatus, notesDraft)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                {!['AUTO_SUBMITTED', 'APPLIED_CONFIRMED'].includes(selectedApp.status) && (
                  <button
                    type="button"
                    onClick={() => onSubmitApplication(selectedApp.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Submit / Process
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrep}
                  disabled={prepLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  <Cpu className="h-3.5 w-3.5 text-violet-500" />
                  {prepLoading ? 'Generating...' : 'AI Interview Prep'}
                </button>
                {onUpdateApplicationFull && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditAppForm({
                        title: selectedApp.job?.title || '',
                        company: selectedApp.job?.company || '',
                        countryCode: selectedApp.job?.countryCode || 'SG',
                        location: selectedApp.job?.location || '',
                        applyUrl: selectedApp.job?.applyUrl || '',
                        dateApplied: selectedApp.dateApplied ? selectedApp.dateApplied.slice(0, 10) : '',
                        nextFollowUpDate: selectedApp.nextFollowUpDate ? selectedApp.nextFollowUpDate.slice(0, 10) : '',
                        interviewDate: selectedApp.interviewDate ? selectedApp.interviewDate.slice(0, 10) : '',
                        notes: selectedApp.notes || '',
                      });
                      setEditingAppDetails((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    {editingAppDetails ? 'Close Editor' : 'Edit Details'}
                  </button>
                )}
                {onDeleteApplication && (
                  <button
                    type="button"
                    onClick={() => onDeleteApplication(selectedApp)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>

            {editingAppDetails && onUpdateApplicationFull && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setEditAppSaving(true);
                  try {
                    await onUpdateApplicationFull(selectedApp.id, {
                      ...editAppForm,
                      dateApplied: editAppForm.dateApplied || null,
                      nextFollowUpDate: editAppForm.nextFollowUpDate || null,
                      interviewDate: editAppForm.interviewDate || null,
                    });
                    setNotesDraft(editAppForm.notes || '');
                    setEditingAppDetails(false);
                  } finally {
                    setEditAppSaving(false);
                  }
                }}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="text-xs font-bold text-slate-900">Edit Application &amp; Role Metadata</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Job Title *</span>
                    <input
                      type="text"
                      required
                      value={editAppForm.title}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Company *</span>
                    <input
                      type="text"
                      required
                      value={editAppForm.company}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, company: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Location</span>
                    <input
                      type="text"
                      value={editAppForm.location || ''}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, location: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Country</span>
                    <select
                      value={editAppForm.countryCode || 'SG'}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, countryCode: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="SG">Singapore (SG)</option>
                      <option value="MY">Malaysia (MY)</option>
                      <option value="IN">India (IN)</option>
                      <option value="AU">Australia (AU)</option>
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-medium text-slate-600">Application URL</span>
                    <input
                      type="url"
                      value={editAppForm.applyUrl || ''}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, applyUrl: e.target.value }))}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Date Applied</span>
                    <input
                      type="date"
                      value={editAppForm.dateApplied || ''}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, dateApplied: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Next Follow-Up Date</span>
                    <input
                      type="date"
                      value={editAppForm.nextFollowUpDate || ''}
                      onChange={(e) => setEditAppForm((p) => ({ ...p, nextFollowUpDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAppDetails(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editAppSaving}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
                  >
                    {editAppSaving ? 'Saving...' : 'Save Application Details'}
                  </button>
                </div>
              </form>
            )}

            {/* Associated Documents & Google Drive / Docs Links */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {onConfirmPortal && !['APPLIED_CONFIRMED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED'].includes(selectedApp.status) && (
                  <div className="w-full mt-2 rounded-xl bg-amber-50/70 border border-amber-200 p-3 flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      placeholder="Optional Portal Confirmation / Reference ID"
                      value={portalRefDraft}
                      onChange={(e) => setPortalRefDraft(e.target.value)}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      disabled={portalConfirmBusy}
                      onClick={async () => {
                        setPortalConfirmBusy(true);
                        try {
                          await onConfirmPortal(selectedApp.id, { confirmationRef: portalRefDraft, notes: notesDraft });
                        } finally {
                          setPortalConfirmBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {portalConfirmBusy ? 'Confirming...' : 'Confirm Submitted on Portal'}
                    </button>
                  </div>
                )}

                {selectedApp.tailoredResumeId && (
                  <>
                    <button
                      type="button"
                      onClick={() => openDocumentPreview(selectedApp.tailoredResumeId!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview Resume
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void apiDownloadBlob(
                          `/api/documents/${selectedApp.tailoredResumeId}/download?format=pdf`,
                          `resume-${selectedApp.tailoredResumeId}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Resume PDF
                    </button>
                  </>
                )}
                {selectedApp.coverLetterId && (
                  <>
                    <button
                      type="button"
                      onClick={() => openDocumentPreview(selectedApp.coverLetterId!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview Cover Letter
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void apiDownloadBlob(
                          `/api/documents/${selectedApp.coverLetterId}/download?format=docx`,
                          `cover-letter-${selectedApp.coverLetterId}.docx`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Cover Letter DOCX
                    </button>
                  </>
                )}
                {isValidHttpUrl(selectedApp.job?.applyUrl) ? (
                  <a
                    href={selectedApp.job!.applyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FFF2EC] text-[#EA580C] rounded-lg"
                  >
                    Open Application URL <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="inline-flex items-center px-3 py-1.5 text-xs text-slate-400 bg-slate-50 rounded-lg">
                    Link unavailable
                  </span>
                )}
              </div>

              {(() => {
                const matchedDriveLinks = driveLinks.filter(
                  (dl) =>
                    dl.applicationId === selectedApp.id ||
                    (selectedApp.tailoredResumeId && dl.documentVersionId === selectedApp.tailoredResumeId) ||
                    (selectedApp.coverLetterId && dl.documentVersionId === selectedApp.coverLetterId)
                );
                if (matchedDriveLinks.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {matchedDriveLinks.map((dl) =>
                      isValidHttpUrl(dl.webViewLink) ? (
                        <a
                          key={dl.id}
                          href={dl.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {dl.googleDocId ? 'Google Doc' : 'Google Drive'}: {dl.fileName}
                        </a>
                      ) : (
                        <span
                          key={dl.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-500 rounded-lg"
                        >
                          {dl.fileName} (Link unavailable)
                        </span>
                      )
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Linked Emails & Calendar Events */}
            {(relatedEmails.length > 0 || relatedCalendar.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                  <div className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-[#FF7A45]" />
                    Linked Emails ({relatedEmails.length})
                  </div>
                  {relatedEmails.length === 0 ? (
                    <p className="text-slate-400">No linked emails.</p>
                  ) : (
                    relatedEmails.slice(0, 4).map((em) => (
                      <div key={em.id} className="border-t border-slate-200/70 pt-1.5">
                        <div className="font-medium text-slate-800 truncate">{em.subject}</div>
                        <div className="text-[11px] text-slate-500">
                          {em.classification} · {new Date(em.sentAt).toLocaleDateString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                  <div className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#FF7A45]" />
                    Linked Interviews ({relatedCalendar.length})
                  </div>
                  {relatedCalendar.length === 0 ? (
                    <p className="text-slate-400">No linked interviews.</p>
                  ) : (
                    relatedCalendar.slice(0, 4).map((ev) => (
                      <div key={ev.id} className="border-t border-slate-200/70 pt-1.5">
                        <div className="font-medium text-slate-800">
                          [{ev.eventKind}] {ev.interviewType}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {new Date(ev.startIso).toLocaleString()} ({ev.status})
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Private Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Private Notes</label>
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  placeholder="Recruiter insights, compensation notes, interview impressions..."
                />
                <button
                  type="button"
                  onClick={() => onUpdateStatus(selectedApp.id, selectedApp.status, notesDraft)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl self-end"
                >
                  Save Notes
                </button>
              </div>
            </div>

            {prepNotes && (
              <div className="rounded-2xl bg-violet-50/60 border border-violet-100 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-violet-900 mb-2">
                  <Calendar className="h-4 w-4" />
                  AI Interview Preparation Brief
                </div>
                <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                  {prepNotes}
                </pre>
              </div>
            )}

            {/* Submission Attempts History */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Submission Attempts History ({attempts.length})</h3>
              {attempts.length === 0 ? (
                <p className="text-xs text-slate-400 bg-slate-50 rounded-xl px-3 py-2">
                  No submission attempts recorded yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {attempts.map((att) => (
                    <div
                      key={att.id}
                      className="text-xs bg-slate-50 rounded-xl px-3 py-2 border border-slate-100 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          {att.submissionMethod} ·{' '}
                          <span
                            className={
                              att.submissionOutcome === 'SUBMITTED_UNCONFIRMED'
                                ? 'text-rose-700'
                                : att.submissionOutcome === 'SUBMITTED_CONFIRMED'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                            }
                          >
                            {att.submissionOutcome}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {new Date(att.startedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        Key: {att.idempotencyKey}
                        {att.externalReference ? ` · Ref: ${att.externalReference}` : ''}
                      </div>
                      {att.errorMessage && <div className="text-[11px] text-red-600">{att.errorMessage}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Complete Activity History */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Activity Audit History</h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(selectedApp.events || []).map((ev) => (
                  <div key={ev.id} className="text-xs bg-slate-50 rounded-xl px-3 py-2 flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-slate-800 font-medium">{ev.summary}</div>
                      {(ev.actionSource || ev.actorUserId) && (
                        <div className="text-[10px] font-mono text-slate-400">
                          {ev.actionSource || 'SYSTEM'} · actor:{ev.actorUserId || 'user-1'}
                        </div>
                      )}
                    </div>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App Resume & Cover Letter Preview Modal */}
      {(previewDoc || previewLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {previewDoc?.title || 'Loading Document...'}
                </h2>
                {previewDoc && (
                  <p className="text-slate-500 mt-0.5">
                    {previewDoc.docType.replace(/_/g, ' ')} · v{previewDoc.versionNumber} · {previewDoc.templateName} · Status:{' '}
                    <strong>{previewDoc.approvalStatus}</strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewLoading && !previewDoc ? (
              <p className="py-10 text-center text-slate-400">Loading document preview...</p>
            ) : previewDoc ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${previewDoc.id}/download?format=pdf`,
                        `${previewDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#FF7A45] rounded-lg hover:bg-[#F0652F]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${previewDoc.id}/download?format=docx`,
                        `${previewDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.docx`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5" /> Download DOCX
                  </button>
                </div>
                <pre className="p-4 rounded-xl bg-slate-50 border border-slate-200 whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed max-h-[55vh] overflow-y-auto">
                  {previewDoc.contentMarkdown}
                </pre>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Add Application Manually Modal */}
      {manualModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleManualSubmit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Add Application Manually</h2>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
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
                  value={manualForm.title}
                  onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Company *</label>
                <input
                  type="text"
                  required
                  value={manualForm.company}
                  onChange={(e) => setManualForm({ ...manualForm, company: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Country</label>
                <select
                  value={manualForm.countryCode}
                  onChange={(e) => setManualForm({ ...manualForm, countryCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="IN">India (IN)</option>
                  <option value="MY">Malaysia (MY)</option>
                  <option value="SG">Singapore (SG)</option>
                  <option value="AU">Australia (AU)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Current Status</label>
                <select
                  value={manualForm.status}
                  onChange={(e) => setManualForm({ ...manualForm, status: e.target.value as ApplicationStatus })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  {APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Source</label>
                <input
                  type="text"
                  value={manualForm.source || ''}
                  onChange={(e) => setManualForm({ ...manualForm, source: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Applied Date</label>
                <input
                  type="date"
                  value={manualForm.dateApplied || ''}
                  onChange={(e) => setManualForm({ ...manualForm, dateApplied: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Application Link (https://...)</label>
                <input
                  type="url"
                  placeholder="https://company.com/careers/role"
                  value={manualForm.applyUrl || ''}
                  onChange={(e) => setManualForm({ ...manualForm, applyUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={manualForm.notes || ''}
                  onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={manualSubmitting}
                className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
              >
                {manualSubmitting ? 'Saving...' : 'Save Application'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Existing Applications Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleImportSubmit}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Import Existing Applications (CSV or JSON)</h2>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-slate-600">
              Paste CSV rows (columns: <code>title,company,country,status,applyUrl,dateApplied</code>) or a JSON array.
            </p>
            <textarea
              rows={7}
              value={importRawText}
              onChange={(e) => setImportRawText(e.target.value)}
              className="w-full px-3 py-2 font-mono text-[11px] border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-3.5 py-2 font-medium text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={importBusy || !importRawText.trim()}
                className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
              >
                {importBusy ? 'Importing...' : 'Import Applications'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
