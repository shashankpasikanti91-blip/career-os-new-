import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  LifeBuoy,
  Mail,
  MessageSquarePlus,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../lib/workspaceAuth.ts';
import {
  BUSINESS_ENQUIRY_CATEGORIES,
  FEEDBACK_CATEGORIES,
  SUPPORT_TICKET_CATEGORIES,
  type ActivityMetadataConsent,
  type ActivityShareHistoryRecord,
  type BusinessEnquiry,
  type BusinessEnquiryCategory,
  type EmailActivityAuditRecord,
  type EmailActivityCategory,
  type FeedbackCategory,
  type FeedbackSubmission,
  type LegalAcceptanceStatus,
  type LegalDocumentSummary,
  type ProductInsightsSummary,
  type SupportDiagnosticsReport,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketStatus,
  type SystemEmailTemplate,
} from '../types/career.ts';

type SupportSectionKey =
  | 'support'
  | 'feedback'
  | 'enquiries'
  | 'insights'
  | 'emails'
  | 'legal';

interface HelpSupportViewProps {
  activeUserId: string;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  onRefreshParent?: () => Promise<void>;
}

const TICKET_STATUSES: SupportTicketStatus[] = [
  'Submitted',
  'Received',
  'In Review',
  'Awaiting User Response',
  'Resolved',
  'Closed',
];

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const HelpSupportView: React.FC<HelpSupportViewProps> = ({
  activeUserId,
  onNotify,
}) => {
  const [section, setSection] = useState<SupportSectionKey>('support');
  const [loading, setLoading] = useState(true);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackSubmission[]>([]);
  const [enquiries, setEnquiries] = useState<BusinessEnquiry[]>([]);
  const [insights, setInsights] = useState<ProductInsightsSummary | null>(null);
  const [diagnostics, setDiagnostics] = useState<SupportDiagnosticsReport | null>(null);
  const [emailAudit, setEmailAudit] = useState<EmailActivityAuditRecord[]>([]);
  const [systemTemplates, setSystemTemplates] = useState<SystemEmailTemplate[]>([]);
  const [legalDocs, setLegalDocs] = useState<LegalDocumentSummary[]>([]);
  const [legalStatus, setLegalStatus] = useState<LegalAcceptanceStatus | null>(null);
  const [activityConsent, setActivityConsent] = useState<ActivityMetadataConsent | null>(null);
  const [shareHistory, setShareHistory] = useState<ActivityShareHistoryRecord[]>([]);

  // Support ticket form
  const [ticketCategory, setTicketCategory] = useState<SupportTicketCategory>('TECHNICAL_ISSUE' as SupportTicketCategory);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDescription, setTicketDescription] = useState('');
  const [ticketEmail, setTicketEmail] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [ticketSubmitting, setTicketSubmitting] = useState(false);

  // Feedback form
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('FEATURE_REQUEST');
  const [fbTitle, setFbTitle] = useState('');
  const [fbDetails, setFbDetails] = useState('');
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbAnonymous, setFbAnonymous] = useState(true);
  const [fbName, setFbName] = useState('');
  const [fbEmail, setFbEmail] = useState('');
  const [fbFollowUp, setFbFollowUp] = useState(false);
  const [fbSubmitting, setFbSubmitting] = useState(false);

  // SRP AI LABS business enquiry form
  const [enqName, setEnqName] = useState('');
  const [enqOrg, setEnqOrg] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqCategory, setEnqCategory] = useState<BusinessEnquiryCategory>(BUSINESS_ENQUIRY_CATEGORIES[0]);
  const [enqDescription, setEnqDescription] = useState('');
  const [enqOutcome, setEnqOutcome] = useState('');
  const [enqMarketingConsent, setEnqMarketingConsent] = useState(false);
  const [enqSubmitting, setEnqSubmitting] = useState(false);

  // Email transparency filter & Legal doc selection
  const [emailFilter, setEmailFilter] = useState<'ALL' | EmailActivityCategory>('ALL');
  const [selectedDocKey, setSelectedDocKey] = useState<string>('TERMS_OF_USE');
  const [showTemplates, setShowTemplates] = useState(false);

  const loadSupportData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        ticketsRes,
        feedbackRes,
        enquiriesRes,
        insightsRes,
        diagRes,
        emailAuditRes,
        templatesRes,
        docsRes,
        legalStatusRes,
        consentRes,
        historyRes,
      ] = await Promise.all([
        apiFetch<SupportTicket[]>('/api/support/tickets'),
        apiFetch<FeedbackSubmission[]>('/api/feedback'),
        apiFetch<BusinessEnquiry[]>('/api/enquiries'),
        apiFetch<ProductInsightsSummary>('/api/insights/summary'),
        apiFetch<SupportDiagnosticsReport>('/api/support/diagnostics'),
        apiFetch<EmailActivityAuditRecord[]>('/api/emails/audit'),
        apiFetch<SystemEmailTemplate[]>('/api/support/system-templates'),
        apiFetch<LegalDocumentSummary[]>('/api/legal/documents'),
        apiFetch<LegalAcceptanceStatus>('/api/legal/status'),
        apiFetch<ActivityMetadataConsent>('/api/privacy/activity-consent'),
        apiFetch<ActivityShareHistoryRecord[]>('/api/privacy/activity-history'),
      ]);
      setTickets(ticketsRes);
      setFeedbackList(feedbackRes);
      setEnquiries(enquiriesRes);
      setInsights(insightsRes);
      setDiagnostics(diagRes);
      setEmailAudit(emailAuditRes);
      setSystemTemplates(templatesRes);
      setLegalDocs(docsRes);
      setLegalStatus(legalStatusRes);
      setActivityConsent(consentRes);
      setShareHistory(historyRes);
      if (docsRes.length > 0 && !docsRes.some((d) => d.key === selectedDocKey)) {
        setSelectedDocKey(docsRes[0].key);
      }
    } catch (err: any) {
      onNotify?.('error', err.message || 'Failed to load support & insights data.');
    } finally {
      setLoading(false);
    }
  }, [onNotify, selectedDocKey]);

  useEffect(() => {
    void loadSupportData();
  }, [activeUserId, loadSupportData]);

  // Default valid initial category from SUPPORT_TICKET_CATEGORIES
  useEffect(() => {
    if (!SUPPORT_TICKET_CATEGORIES.some((c) => c.id === ticketCategory)) {
      setTicketCategory(SUPPORT_TICKET_CATEGORIES[0].id);
    }
  }, [ticketCategory]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketDescription.trim()) return;
    setTicketSubmitting(true);
    try {
      const res = await apiFetch<{ ticket: SupportTicket; deduplicated: boolean }>('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: ticketCategory,
          subject: ticketSubject.trim(),
          description: ticketDescription.trim(),
          userEmail: ticketEmail.trim(),
          includeDiagnostics,
        }),
      });
      setTicketSubject('');
      setTicketDescription('');
      await loadSupportData();
      onNotify?.(
        'success',
        res.deduplicated
          ? `Existing recent ticket ${res.ticket.ticketCode} retained (duplicate prevented).`
          : `Created support ticket ${res.ticket.ticketCode}.`
      );
    } catch (err: any) {
      onNotify?.('error', err.message);
    } finally {
      setTicketSubmitting(false);
    }
  };

  const handleTicketStatusChange = async (id: number, status: SupportTicketStatus) => {
    try {
      await apiFetch(`/api/support/tickets/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadSupportData();
      onNotify?.('success', `Ticket status updated to ${status}.`);
    } catch (err: any) {
      onNotify?.('error', err.message);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTitle.trim() || !fbDetails.trim()) return;
    setFbSubmitting(true);
    try {
      const created = await apiFetch<FeedbackSubmission>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          category: fbCategory,
          title: fbTitle.trim(),
          details: fbDetails.trim(),
          rating: fbRating,
          anonymous: fbAnonymous,
          contactName: fbAnonymous ? '' : fbName.trim(),
          contactEmail: fbAnonymous ? '' : fbEmail.trim(),
          allowFollowUp: fbAnonymous ? false : fbFollowUp,
        }),
      });
      setFbTitle('');
      setFbDetails('');
      await loadSupportData();
      onNotify?.('success', `Feedback recorded (${created.referenceCode}). Thank you for helping improve Career OS.`);
    } catch (err: any) {
      onNotify?.('error', err.message);
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enqName.trim() || !enqEmail.trim() || !enqDescription.trim()) return;
    setEnqSubmitting(true);
    try {
      const created = await apiFetch<BusinessEnquiry>('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          name: enqName.trim(),
          organization: enqOrg.trim(),
          contactEmail: enqEmail.trim(),
          category: enqCategory,
          description: enqDescription.trim(),
          expectedOutcome: enqOutcome.trim(),
          marketingConsent: enqMarketingConsent,
        }),
      });
      setEnqDescription('');
      setEnqOutcome('');
      setEnqMarketingConsent(false);
      await loadSupportData();
      onNotify?.('success', `Project enquiry ${created.referenceCode} saved.`);
    } catch (err: any) {
      onNotify?.('error', err.message);
    } finally {
      setEnqSubmitting(false);
    }
  };

  const handleToggleDiagnosticsConsent = async (enabled: boolean) => {
    try {
      await apiFetch('/api/privacy/activity-consent', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      await loadSupportData();
      onNotify?.(
        'success',
        enabled
          ? 'Anonymous product diagnostics enabled (strictly non-personal usage metrics only).'
          : 'Anonymous product diagnostics disabled.'
      );
    } catch (err: any) {
      onNotify?.('error', err.message);
    }
  };

  const handleAcceptLegal = async () => {
    try {
      await apiFetch('/api/legal/accept', { method: 'POST', body: JSON.stringify({}) });
      await loadSupportData();
      onNotify?.('success', 'Legal Terms and Privacy Notice acknowledgement recorded.');
    } catch (err: any) {
      onNotify?.('error', err.message);
    }
  };

  const filteredEmailAudit = emailAudit.filter((row) =>
    emailFilter === 'ALL' ? true : row.category === emailFilter
  );

  const selectedDoc = legalDocs.find((d) => d.key === selectedDocKey) || legalDocs[0] || null;

  const sectionTabs: Array<{
    key: SupportSectionKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'support', label: 'Support Desk', icon: LifeBuoy },
    { key: 'feedback', label: 'Feedback & Ideas', icon: MessageSquarePlus },
    { key: 'enquiries', label: 'SRP AI LABS Solutions', icon: Building2 },
    { key: 'insights', label: 'Product Insights', icon: Activity },
    { key: 'emails', label: 'Email Activity Audit', icon: Mail },
    { key: 'legal', label: 'About & Legal', icon: Scale },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Help, Feedback, Insights &amp; SRP AI LABS
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Privacy-first technical support, product feedback, email transparency audit, and custom software solutions by SRP AI LABS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {diagnostics && (
            <button
              type="button"
              onClick={() => downloadJsonFile(`career-os-safe-diagnostics-${activeUserId}.json`, diagnostics)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#FF7A45]" />
              Download Safe Diagnostics
            </button>
          )}
          <a
            href="https://www.srpailabs.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
          >
            Explore SRP AI LABS
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
          </a>
          <a
            href="mailto:support@srpailabs.com?subject=Career%20OS%20Support%20or%20Enquiry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
          >
            <Mail className="h-3.5 w-3.5" />
            support@srpailabs.com
          </a>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-2xl">
        {sectionTabs.map((t) => {
          const Icon = t.icon;
          const active = section === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSection(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#FF7A45] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && !insights ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading workspace support, privacy, and insights records...
        </div>
      ) : null}

      {/* SECTION 1: SUPPORT DESK */}
      {section === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSubmitTicket}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Create Support Ticket</h2>
              <p className="text-slate-500 mt-0.5">
                Generates a tracked reference code (<code>SRP-YYYY-NNNNN</code>). Optional diagnostics omit all Gmail emails, resumes, job descriptions, and API keys.
              </p>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Issue Category</label>
              <select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value as SupportTicketCategory)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                {SUPPORT_TICKET_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Subject *</label>
              <input
                type="text"
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Brief summary of the issue"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Description *</label>
              <textarea
                rows={4}
                required
                value={ticketDescription}
                onChange={(e) => setTicketDescription(e.target.value)}
                placeholder="Steps to reproduce, what you expected, and any non-sensitive context..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Email (optional)</label>
              <input
                type="email"
                value={ticketEmail}
                onChange={(e) => setTicketEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <label className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDiagnostics}
                onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#FF7A45]"
              />
              <span className="text-slate-700 leading-relaxed">
                <strong>Attach sanitized technical diagnostics</strong> (app version, DB engine, OAuth connection status, provider readiness, scrubbed error categories — zero personal documents or secrets).
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTemplates((s) => !s)}
                className="text-slate-600 hover:text-slate-900 font-medium underline"
              >
                {showTemplates ? 'Hide' : 'View'} SRP AI LABS System Templates
              </button>
              <button
                type="submit"
                disabled={ticketSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                {ticketSubmitting ? 'Submitting...' : 'Submit Ticket'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900 tabular-nums">
                  Workspace Support Tickets ({tickets.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void loadSupportData()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
              </div>

              {tickets.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  No support tickets logged in workspace <strong>{activeUserId}</strong>.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {tickets.map((t) => {
                    const mailBody = encodeURIComponent(
                      `Support Ticket: ${t.ticketCode}\nCategory: ${t.category}\nSubject: ${t.subject}\n\n${t.description}`
                    );
                    return (
                      <div key={t.id} className="py-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-900 text-sm">{t.subject}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              <span className="font-mono font-semibold text-slate-800">{t.ticketCode}</span>
                              {' · '}
                              <span>{t.category.replace(/_/g, ' ')}</span>
                              {' · '}
                              <span>{new Date(t.createdAt).toLocaleString()}</span>
                            </div>
                          </div>
                          <select
                            value={t.status}
                            onChange={(e) => void handleTicketStatusChange(t.id, e.target.value as SupportTicketStatus)}
                            aria-label={`Status for ${t.ticketCode}`}
                            className="px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-[11px] font-semibold"
                          >
                            {TICKET_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>

                        <p className="text-slate-600 whitespace-pre-line">{t.description}</p>

                        <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>
                            Delivery: <strong>{t.deliveryMode.replace(/_/g, ' ')}</strong> — {t.deliveryNote}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => downloadJsonFile(`${t.ticketCode}.json`, t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-medium hover:bg-slate-100 whitespace-nowrap"
                            >
                              <Download className="h-3 w-3" /> Export JSON
                            </button>
                            <a
                              href={`mailto:support@srpailabs.com?subject=${encodeURIComponent(`[${t.ticketCode}] ${t.subject}`)}&body=${mailBody}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800 whitespace-nowrap"
                            >
                              <Mail className="h-3 w-3" /> Email Support
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {showTemplates && systemTemplates.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    SRP AI LABS System Notification Templates
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    Used strictly for SRP AI LABS support, feedback, and enquiry receipts. Never injected into resumes, cover letters, or employer correspondence.
                  </p>
                </div>
                <div className="space-y-3">
                  {systemTemplates.map((tpl) => (
                    <div key={tpl.key} className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                      <div className="font-semibold text-slate-900">{tpl.title}</div>
                      <div className="text-[11px] text-slate-500">{tpl.usageScope}</div>
                      <div className="font-mono text-[11px] text-slate-700 pt-1">Subject: {tpl.subject}</div>
                      <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-600 pt-1">{tpl.body}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: CUSTOMER FEEDBACK CENTRE */}
      {section === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSubmitFeedback}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Share Product Feedback</h2>
              <p className="text-slate-500 mt-0.5">
                Suggest improvements, report bugs, or share feedback anonymously or with optional contact details (<code>SRP-FB-YYYY-NNNNN</code>).
              </p>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Category</label>
              <select
                value={fbCategory}
                onChange={(e) => setFbCategory(e.target.value as FeedbackCategory)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                {FEEDBACK_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Summary Title *</label>
              <input
                type="text"
                required
                value={fbTitle}
                onChange={(e) => setFbTitle(e.target.value)}
                placeholder="e.g. Add batch export for shortlisted cover letters"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Details *</label>
              <textarea
                rows={4}
                required
                value={fbDetails}
                onChange={(e) => setFbDetails(e.target.value)}
                placeholder="Describe what worked well, what didn't, or what would save you the most time..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Experience Rating (1–5)</label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFbRating(n)}
                    aria-label={`Rate ${n} out of 5`}
                    className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 font-semibold tabular-nums ${
                      fbRating >= n
                        ? 'bg-[#FFF2EC] border-[#FF7A45] text-[#EA580C]'
                        : 'bg-white border-slate-200 text-slate-400'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" /> {n}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={fbAnonymous}
                onChange={(e) => setFbAnonymous(e.target.checked)}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Submit anonymously (no name or email attached)
            </label>

            {!fbAnonymous && (
              <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-600 mb-1">Your Name (optional)</label>
                    <input
                      type="text"
                      value={fbName}
                      onChange={(e) => setFbName(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Email (optional)</label>
                    <input
                      type="email"
                      value={fbEmail}
                      onChange={(e) => setFbEmail(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={fbFollowUp}
                    onChange={(e) => setFbFollowUp(e.target.checked)}
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                  Allow SRP AI LABS product team to follow up with me on this item
                </label>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={fbSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {fbSubmitting ? 'Sending...' : 'Submit Feedback'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3 tabular-nums">
              Submitted Feedback &amp; Suggestions ({feedbackList.length})
            </h2>
            {feedbackList.length === 0 ? (
              <p className="py-10 text-center text-slate-400">No feedback submitted in this workspace yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {feedbackList.map((fb) => (
                  <div key={fb.id} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-slate-900 text-sm">{fb.title}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        <span className="font-mono font-semibold text-slate-800">{fb.referenceCode}</span>
                        {' · '}
                        <span>{fb.category.replace(/_/g, ' ')}</span>
                        {fb.rating !== null ? ` · ${fb.rating}/5` : ''}
                      </div>
                    </div>
                    <p className="text-slate-600">{fb.details}</p>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {fb.anonymous ? 'Anonymous' : fb.contactEmail || fb.contactName || 'Named'}
                        {' · '}
                        {new Date(fb.createdAt).toLocaleString()}
                      </span>
                      <span>{fb.deliveryNote}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: SRP AI LABS BUSINESS ENQUIRIES */}
      {section === 'enquiries' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="text-xs font-semibold text-[#EA580C]">SRP AI LABS — Custom Engineering &amp; AI Solutions</div>
              <h2 className="text-xl font-bold text-slate-900">Need a solution beyond Career OS?</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Career OS is developed by <strong>SRP AI LABS</strong>. If your organization wants custom AI applications, workflow engineering, internal automation platforms, or full-stack enterprise software built with the same engineering rigor, connect directly with our team.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="https://www.srpailabs.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-slate-100 rounded-xl hover:bg-slate-200 whitespace-nowrap"
              >
                Explore SRP AI LABS
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href="mailto:support@srpailabs.com?subject=SRP%20AI%20LABS%20Project%20Discussion"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] whitespace-nowrap"
              >
                <Briefcase className="h-3.5 w-3.5" />
                Discuss a Project
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleSubmitEnquiry}
              className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
            >
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-base font-semibold text-slate-900">Submit a Voluntary Project Enquiry</h3>
                <p className="text-slate-500 mt-0.5">
                  Optional and user-initiated only. We never add you to mailing lists without explicit consent.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={enqName}
                    onChange={(e) => setEnqName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Organization (optional)</label>
                  <input
                    type="text"
                    value={enqOrg}
                    onChange={(e) => setEnqOrg(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contact Email *</label>
                  <input
                    type="email"
                    required
                    value={enqEmail}
                    onChange={(e) => setEnqEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Solution Category</label>
                  <select
                    value={enqCategory}
                    onChange={(e) => setEnqCategory(e.target.value as BusinessEnquiryCategory)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    {BUSINESS_ENQUIRY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Project Description *</label>
                <textarea
                  rows={4}
                  required
                  value={enqDescription}
                  onChange={(e) => setEnqDescription(e.target.value)}
                  placeholder="Describe the workflow, challenge, or custom application you want to build..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Expected Outcome / Timeline (optional)</label>
                <input
                  type="text"
                  value={enqOutcome}
                  onChange={(e) => setEnqOutcome(e.target.value)}
                  placeholder="e.g. Automate weekly reporting within 6 weeks"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <label className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enqMarketingConsent}
                  onChange={(e) => setEnqMarketingConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#FF7A45]"
                />
                <span className="text-slate-600">
                  Optional: I consent to SRP AI LABS contacting me about product updates or related consulting (unchecked by default).
                </span>
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={enqSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {enqSubmitting ? 'Submitting...' : 'Submit Project Enquiry'}
                </button>
              </div>
            </form>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3 tabular-nums">
                Saved Project Enquiries ({enquiries.length})
              </h3>
              {enquiries.length === 0 ? (
                <p className="py-10 text-center text-slate-400">
                  No project enquiries submitted from this workspace.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {enquiries.map((enq) => (
                    <div key={enq.id} className="py-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {enq.category} {enq.organization ? `— ${enq.organization}` : ''}
                        </span>
                        <span className="font-mono font-semibold text-slate-700">{enq.referenceCode}</span>
                      </div>
                      <p className="text-slate-600">{enq.description}</p>
                      {enq.expectedOutcome && (
                        <div className="text-slate-500">Outcome: {enq.expectedOutcome}</div>
                      )}
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {enq.name} ({enq.contactEmail}) · Updates consent: {enq.marketingConsent ? 'Yes' : 'No'}
                        </span>
                        <span>{enq.deliveryNote}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: PRODUCT INSIGHTS DASHBOARD */}
      {section === 'insights' && insights && (
        <div className="space-y-5 text-xs">
          {/* Consent & Privacy Guarantee */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Privacy-First Product Analytics &amp; Diagnostics Consent
                </div>
                <p className="text-slate-600 leading-relaxed">{insights.scopeDisclosure}</p>
                <p className="text-[11px] text-slate-500">{insights.consentNote}</p>
              </div>
              <label className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer shrink-0 font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={Boolean(activityConsent?.enabled)}
                  onChange={(e) => void handleToggleDiagnosticsConsent(e.target.checked)}
                  className="rounded border-slate-300 text-[#FF7A45]"
                />
                Help improve Career OS by sharing anonymous product diagnostics.
              </label>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-slate-500">App Launches</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{insights.appLaunches}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">v{insights.appVersion}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-slate-500">Install Health Checks</div>
              <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {insights.installSuccessCount}
                <span className="text-sm font-medium text-slate-400"> / {insights.installFailureCount} err</span>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-slate-500">Feedback Items</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.feedbackSummary.totalFeedback}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                {insights.feedbackSummary.featureRequests} ideas · {insights.feedbackSummary.complaints} complaints
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-slate-500">Avg User Rating</div>
              <div className="text-2xl font-bold text-[#EA580C] tabular-nums mt-1">
                {insights.feedbackSummary.averageRating !== null ? `${insights.feedbackSummary.averageRating}/5` : '—'}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-slate-500">Support Tickets</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.supportSummary.openTickets}
                <span className="text-sm font-medium text-slate-400"> / {insights.supportSummary.totalTickets}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Open / Total</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Feature Adoption & Performance */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Feature Usage &amp; Performance (Local Aggregate)</h3>
              {insights.featureUsage.length === 0 ? (
                <p className="text-slate-400 py-6">No usage events recorded in this workspace yet.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-400 border-b border-slate-100">
                      <th className="py-1.5">Feature</th>
                      <th className="py-1.5 text-right">Events</th>
                      <th className="py-1.5 text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {insights.featureUsage.map((f) => (
                      <tr key={f.feature}>
                        <td className="py-2 font-medium text-slate-800">{f.feature.replace(/_/g, ' ')}</td>
                        <td className="py-2 text-right tabular-nums text-slate-700">{f.count}</td>
                        <td className="py-2 text-right tabular-nums font-mono text-slate-500">{f.avgDurationMs} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Common Error Categories & Top Feedback Priorities */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Non-Sensitive Error Categories</h3>
                {insights.commonNonSensitiveErrors.length === 0 ? (
                  <p className="text-slate-400">Zero non-sensitive error categories recorded.</p>
                ) : (
                  <div className="space-y-1.5">
                    {insights.commonNonSensitiveErrors.map((er) => (
                      <div key={er.category} className="flex items-center justify-between py-1 border-b border-slate-100">
                        <span className="font-mono text-slate-700">{er.category}</span>
                        <span className="font-bold tabular-nums text-slate-900">{er.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Top Feature &amp; Bug Priorities</h3>
                {insights.feedbackSummary.topPriorities.length === 0 ? (
                  <p className="text-slate-400">Submit feature requests or bug reports to build priority insights.</p>
                ) : (
                  <div className="space-y-1.5">
                    {insights.feedbackSummary.topPriorities.map((p) => (
                      <div key={p.referenceCode} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100">
                        <span className="text-slate-800 truncate">{p.title}</span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">{p.referenceCode}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {shareHistory.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Diagnostics Consent Audit History</h3>
              <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {shareHistory.map((item) => (
                  <div key={item.id} className="py-2 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-slate-800">{item.action}</span>
                      <span className="text-slate-500"> · {item.summary}</span>
                    </div>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: EMAIL TRANSPARENCY & ACTIVITY AUDIT */}
      {section === 'emails' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Email Transparency &amp; Outbound Activity Audit ({filteredEmailAudit.length})
              </h2>
              <p className="text-slate-500 mt-0.5">
                Workspace-local audit of emails Career OS transmitted through your authorized Gmail account. Personal inbox emails are never shared externally.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={emailFilter}
                onChange={(e) => setEmailFilter(e.target.value as 'ALL' | EmailActivityCategory)}
                className="px-3 py-1.5 border border-slate-200 rounded-xl bg-white text-xs font-medium"
              >
                <option value="ALL">All Categories</option>
                <option value="APPLICATION_SUBMISSION">Application Submission</option>
                <option value="FOLLOW_UP_OUTREACH">Follow-up Outreach</option>
                <option value="RECRUITER_CORRESPONDENCE">Recruiter Correspondence</option>
                <option value="INTERVIEW_SCHEDULING">Interview Scheduling</option>
                <option value="SUPPORT_REPORT">Support Report</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  void apiDownloadBlob(
                    `/api/emails/audit/export.csv?userId=${encodeURIComponent(activeUserId)}`,
                    `career-os-email-audit-${activeUserId}.csv`
                  ).catch((err) => onNotify?.('error', err.message))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" /> Export Audit CSV
              </button>
            </div>
          </div>

          {filteredEmailAudit.length === 0 ? (
            <div className="py-10 text-center text-slate-400">
              No Career OS outbound email activity recorded yet in workspace <strong>{activeUserId}</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-slate-100">
                    <th className="py-2 pr-3">Sent</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Recipient</th>
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3">Role / Company</th>
                    <th className="py-2 px-3 text-right">Files</th>
                    <th className="py-2 pl-3">Delivery / Gmail ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmailAudit.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(row.sentAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                        {row.category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{row.recipient}</td>
                      <td className="py-2.5 px-3 text-slate-900 font-medium max-w-[240px] truncate">{row.subject}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {row.jobTitle || row.company ? `${row.jobTitle} — ${row.company}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">{row.attachmentCount}</td>
                      <td className="py-2.5 pl-3 font-mono text-[11px] text-slate-600">
                        {row.deliveryStatus}
                        {row.gmailMessageId ? ` · ${row.gmailMessageId}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 6: ABOUT & LEGAL NOTICES */}
      {section === 'legal' && (
        <div className="space-y-5 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-base font-bold text-slate-900">Career OS — A product by SRP AI LABS</div>
              <p className="text-slate-600">
                Your career. Your opportunities. Your next move. · Official Website:{' '}
                <a
                  href="https://www.srpailabs.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#EA580C] hover:underline font-medium"
                >
                  https://www.srpailabs.com
                </a>{' '}
                · Contact:{' '}
                <a href="mailto:support@srpailabs.com" className="text-[#EA580C] hover:underline font-medium">
                  support@srpailabs.com
                </a>
              </p>
              <p className="text-slate-500">
                Copyright (c) 2026 Shashank Pasikanti · GNU AGPL-3.0 (derived from AienTech/Dossier)
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {legalStatus?.accepted ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  Acknowledged ({legalStatus.termsVersion})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleAcceptLegal()}
                  className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
                >
                  Acknowledge Terms &amp; Privacy
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="text-xs font-semibold text-slate-800 px-2 pb-1">Governance Documents</div>
              {legalDocs.map((doc) => (
                <button
                  key={doc.key}
                  type="button"
                  onClick={() => setSelectedDocKey(doc.key)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                    selectedDoc?.key === doc.key
                      ? 'bg-[#FFF2EC] text-[#EA580C] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{doc.title}</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">{doc.filename}</span>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              {selectedDoc ? (
                <>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{selectedDoc.title}</h3>
                      <div className="text-[11px] font-mono text-slate-500">{selectedDoc.filename}</div>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed max-h-[60vh] overflow-y-auto">
                    {selectedDoc.content || 'Document content unavailable on disk.'}
                  </pre>
                </>
              ) : (
                <p className="text-slate-400 py-8 text-center">Select a legal document to read.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
