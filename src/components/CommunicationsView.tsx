import React, { useState } from 'react';
import {
  Archive,
  Calendar as CalendarIcon,
  CheckCircle2,
  CloudUpload,
  Cpu,
  Download,
  Edit3,
  FolderPlus,
  HardDrive,
  Inbox,
  Link2,
  Mail,
  MailOpen,
  RefreshCw,
  Reply,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../lib/workspaceAuth.ts';
import { GoogleConnectionWizard, type ActiveOAuthErrorState } from './GoogleConnectionWizard.tsx';
import type {
  AutomationSettings,
  CalendarEventRecord,
  DocumentVersion,
  DriveDocumentLink,
  DriveFileItem,
  EmailClassification,
  EmailLog,
  GmailSyncRunRecord,
  GoogleFeatureKey,
  GoogleOAuthClientType,
  GoogleOAuthStatus,
  JobApplication,
  WorkspaceAuditLog,
} from '../types/career.ts';

interface CommunicationsViewProps {
  googleOAuthStatus?: GoogleOAuthStatus | null;
  activeUserId: string;
  oauthWaiting?: boolean;
  oauthError?: ActiveOAuthErrorState | null;
  onDismissOAuthError?: () => void;
  onConfigureOAuth?: (payload: {
    clientType: GoogleOAuthClientType;
    clientId: string;
    clientSecret?: string;
  }) => Promise<void>;
  settings: AutomationSettings | null;
  emails: EmailLog[];
  gmailSyncRuns: GmailSyncRunRecord[];
  calendarEvents: CalendarEventRecord[];
  auditLogs: WorkspaceAuditLog[];
  applications: JobApplication[];
  documents: DocumentVersion[];
  driveLinks: DriveDocumentLink[];
  busyAction: string | null;
  onGoogleSignIn: (features?: GoogleFeatureKey[], forceConsent?: boolean) => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSaveSettings: (patch: Partial<AutomationSettings>) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onSyncGmail: () => Promise<void>;
  onSyncGmailAlerts: (fullRescan?: boolean) => Promise<void>;
  onReclassifyEmail?: (emailId: number, classification: EmailClassification) => Promise<void>;
  onSubmitApplicationWithComposer?: (
    applicationId: number,
    payload: {
      recipientEmail: string;
      subject: string;
      body: string;
      attachResume: boolean;
      attachCoverLetter: boolean;
      attachmentFormat: 'pdf' | 'docx';
      threadId?: string;
      confirmedByUser: boolean;
    }
  ) => Promise<void>;
  onOpenSettings?: () => void;
  onRequestModifyGmail: (
    messageId: string,
    operation: 'MARK_READ' | 'MARK_UNREAD' | 'ARCHIVE' | 'TRASH' | 'UNTRASH',
    subject: string
  ) => void;
  onRequestLinkAmbiguousEmail: (email: EmailLog, applicationId: number | null) => void;
  onRequestSendEmail: (payload: {
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    threadId?: string;
    applicationId?: number | null;
  }) => void;
  onRequestCreateDraft: (payload: {
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    threadId?: string;
    applicationId?: number | null;
  }) => void;
  onAnalyzeSampleEmail: (payload: { sender: string; subject: string; bodyText: string }) => Promise<void>;
  onSyncCalendar: () => Promise<void>;
  onCheckConflicts: (startIso: string, endIso: string) => Promise<Array<{ id: string; summary: string; start: string; end: string }>>;
  onRequestScheduleInterview: (payload: {
    applicationId: number | null;
    company: string;
    jobTitle: string;
    interviewType: string;
    startIso: string;
    endIso: string;
    timeZone: string;
    meetingLink: string;
    recruiterEmail: string;
    attendees: string[];
    createPrepEvent: boolean;
  }) => void;
  onUpdateCalendarEvent: (
    eventId: number,
    patch: { startIso: string; endIso: string; timeZone: string; meetingLink?: string }
  ) => Promise<void>;
  onRequestCancelCalendarEvent: (ev: CalendarEventRecord) => void;
  onRequestSaveToDrive: (doc: DocumentVersion, format: 'pdf' | 'docx', folderId?: string) => void;
  onRequestCreateGoogleDoc: (doc: DocumentVersion) => void;
  onRequestTrashDriveFile: (file: DriveFileItem, trashed: boolean) => void;
}

const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'India (Asia/Kolkata)' },
  { value: 'Asia/Kuala_Lumpur', label: 'Malaysia (Asia/Kuala_Lumpur)' },
  { value: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)' },
  { value: 'Australia/Sydney', label: 'Australia — Sydney' },
  { value: 'Australia/Melbourne', label: 'Australia — Melbourne' },
  { value: 'Australia/Brisbane', label: 'Australia — Brisbane' },
  { value: 'Australia/Perth', label: 'Australia — Perth' },
  { value: 'Australia/Adelaide', label: 'Australia — Adelaide' },
];

export const CommunicationsView: React.FC<CommunicationsViewProps> = ({
  googleOAuthStatus = null,
  activeUserId,
  oauthWaiting = false,
  oauthError = null,
  onDismissOAuthError = () => {},
  onConfigureOAuth = async () => {},
  settings,
  emails,
  gmailSyncRuns,
  calendarEvents,
  auditLogs,
  applications,
  documents,
  driveLinks,
  busyAction,
  onGoogleSignIn,
  onGoogleSignOut,
  onSaveSettings,
  onRefresh,
  onNotify,
  onSyncGmail,
  onSyncGmailAlerts,
  onReclassifyEmail,
  onSubmitApplicationWithComposer,
  onOpenSettings,
  onRequestModifyGmail,
  onRequestLinkAmbiguousEmail,
  onRequestSendEmail,
  onRequestCreateDraft,
  onAnalyzeSampleEmail,
  onSyncCalendar,
  onCheckConflicts,
  onRequestScheduleInterview,
  onUpdateCalendarEvent,
  onRequestCancelCalendarEvent,
  onRequestSaveToDrive,
  onRequestCreateGoogleDoc,
  onRequestTrashDriveFile,
}) => {
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeBcc, setComposeBcc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState('');
  const [composeAppId, setComposeAppId] = useState<string>('');
  const [attachResume, setAttachResume] = useState(true);
  const [attachCoverLetter, setAttachCoverLetter] = useState(true);
  const [attachmentFormat, setAttachmentFormat] = useState<'pdf' | 'docx'>('pdf');
  const [composeConfirmed, setComposeConfirmed] = useState(false);
  const [showComposePreview, setShowComposePreview] = useState(false);

  const [sampleSender, setSampleSender] = useState('');
  const [sampleSubject, setSampleSubject] = useState('');
  const [sampleBody, setSampleBody] = useState('');

  const [intAppId, setIntAppId] = useState<string>('');
  const [intCompany, setIntCompany] = useState('');
  const [intTitle, setIntTitle] = useState('');
  const [intType, setIntType] = useState('Technical Video Interview');
  const [intStart, setIntStart] = useState('');
  const [intEnd, setIntEnd] = useState('');
  const [intTimeZone, setIntTimeZone] = useState(settings?.timeZone || 'Asia/Singapore');
  const [intLink, setIntLink] = useState('');
  const [intRecruiter, setIntRecruiter] = useState('');
  const [intAttendees, setIntAttendees] = useState('');
  const [createPrep, setCreatePrep] = useState(true);
  const [conflicts, setConflicts] = useState<Array<{ id: string; summary: string; start: string; end: string }> | null>(null);

  const [editingCalId, setEditingCalId] = useState<number | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editTz, setEditTz] = useState('Asia/Singapore');

  const [alertQueryDraft, setAlertQueryDraft] = useState(settings?.gmailAlerts.searchQuery || '');

  // Google Drive & Docs Manager States
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [newFolderName, setNewFolderName] = useState('Career OS Applications');
  const [selectedDocToSync, setSelectedDocToSync] = useState<number | ''>(documents[0]?.id ?? '');
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [moveTargetId, setMoveTargetId] = useState<string | null>(null);
  const [moveFolderId, setMoveFolderId] = useState('');
  const [activeGdoc, setActiveGdoc] = useState<{ documentId: string; title: string; plainText: string } | null>(null);
  const [savingGdoc, setSavingGdoc] = useState(false);

  const isConnected = Boolean(googleOAuthStatus?.connected && !googleOAuthStatus?.needsReauth);
  const connectedEmailDisplay = googleOAuthStatus?.googleEmail || '';
  const hasFeature = (key: GoogleFeatureKey) =>
    Boolean(isConnected && googleOAuthStatus?.featureStates.find((f) => f.key === key)?.status === 'CONNECTED');
  const canGmailRead = hasFeature('GMAIL_READ');
  const canGmailSend = hasFeature('GMAIL_COMPOSE_SEND');
  const canCalendar = hasFeature('CALENDAR');
  const canDriveDocs = hasFeature('DRIVE_DOCS');

  const handleReplyFromEmail = (em: EmailLog) => {
    setComposeTo(em.direction === 'INBOUND' ? em.sender : em.recipient);
    setComposeSubject(em.subject.startsWith('Re:') ? em.subject : `Re: ${em.subject}`);
    setComposeThreadId(em.threadId || '');
    setComposeAppId(em.applicationId ? String(em.applicationId) : '');
    setComposeBody(`\n\n--- Original Message ---\n${em.bodyText || em.snippet}`);
  };

  const loadDriveList = async () => {
    setLoadingDrive(true);
    try {
      const files = await apiFetch<DriveFileItem[]>(
        `/api/drive/files${driveQuery.trim() ? `?q=${encodeURIComponent(driveQuery.trim())}` : ''}`
      );
      setDriveFiles(files);
    } catch (err: any) {
      onNotify('error', err.message || 'Drive file listing failed.');
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleCreateFolder = async () => {
    try {
      const folder = await apiFetch<DriveFileItem>('/api/drive/folders', {
        method: 'POST',
        body: JSON.stringify({ name: newFolderName }),
      });
      await loadDriveList();
      await onRefresh();
      onNotify('success', `Created Drive folder "${folder.name}".`);
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  const handleRenameDrive = async (fileId: string) => {
    if (!renameDraft.trim()) return;
    try {
      await apiFetch(`/api/drive/files/${encodeURIComponent(fileId)}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ name: renameDraft }),
      });
      setRenameTargetId(null);
      await loadDriveList();
      onNotify('success', 'Renamed Drive file.');
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  const handleMoveDrive = async (file: DriveFileItem) => {
    if (!moveFolderId.trim()) return;
    try {
      await apiFetch(`/api/drive/files/${encodeURIComponent(file.id)}/move`, {
        method: 'PATCH',
        body: JSON.stringify({ newParentId: moveFolderId, oldParentIds: file.parents || [] }),
      });
      setMoveTargetId(null);
      await loadDriveList();
      onNotify('success', 'Moved Drive file into folder.');
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  const handleOpenGoogleDoc = async (documentId: string) => {
    try {
      const doc = await apiFetch<{ documentId: string; title: string; plainText: string }>(
        `/api/docs/${encodeURIComponent(documentId)}`
      );
      setActiveGdoc(doc);
    } catch (err: any) {
      onNotify('error', err.message || 'Failed to read Google Doc.');
    }
  };

  const handleSaveGoogleDoc = async () => {
    if (!activeGdoc) return;
    setSavingGdoc(true);
    try {
      await apiFetch(`/api/docs/${encodeURIComponent(activeGdoc.documentId)}`, {
        method: 'PUT',
        body: JSON.stringify({ text: activeGdoc.plainText }),
      });
      await onRefresh();
      onNotify('success', `Updated Google Doc "${activeGdoc.title}".`);
    } catch (err: any) {
      onNotify('error', err.message || 'Failed to update Google Doc.');
    } finally {
      setSavingGdoc(false);
    }
  };

  const driveFolders = driveFiles.filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
  const selectedDocObj = documents.find((d) => d.id === Number(selectedDocToSync)) || documents[0] || null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Google Workspace: Gmail, Calendar, Drive &amp; Docs
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Read-only Gmail job alert digestion, ambiguous email disambiguation, mailbox triage, confirmed interview scheduling, and Drive/Docs document management.
        </p>
      </div>

      {/* 6-Step Google Connection Wizard (Installation-Once Admin Setup + Least-Privilege User Permissions) */}
      <GoogleConnectionWizard
        status={googleOAuthStatus}
        activeUserId={activeUserId}
        oauthWaiting={oauthWaiting}
        oauthError={oauthError}
        onDismissOAuthError={onDismissOAuthError}
        onConfigureOAuth={onConfigureOAuth}
        onGoogleSignIn={onGoogleSignIn}
        onGoogleSignOut={onGoogleSignOut}
        onOpenSettings={onOpenSettings}
      />

      {/* Gmail Job Alert Intelligence Panel (Read-Only Multi-Listing Digest Parser) */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Gmail Job Alert Intelligence (Read-Only)</h2>
              <p className="text-xs text-slate-500">
                Parses multi-job digest emails from Naukri, Foundit, Instahyre, Hirist, JobStreet MY/SG, Hiredly, MyCareersFuture, SEEK, Jora, LinkedIn, and Indeed without modifying unread state or deleting mail.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canGmailRead || busyAction !== null}
              title={!canGmailRead ? 'Authorize Step 3 (Gmail Job-Alert Access) above to enable rescans.' : undefined}
              onClick={() => onSyncGmailAlerts(true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
            >
              14-Day Rescan
            </button>
            <button
              type="button"
              disabled={!canGmailRead || busyAction !== null}
              title={!canGmailRead ? 'Authorize Step 3 (Gmail Job-Alert Access) above to scan job alerts.' : undefined}
              onClick={() => onSyncGmailAlerts(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] rounded-xl disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {busyAction === 'gmail-alerts' ? 'Scanning Alerts...' : 'Sync Job Alerts Now'}
            </button>
          </div>
        </div>
        {!canGmailRead && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
            <strong>Action paused:</strong> Grant <strong>Step 3: Gmail Job-Alert Access</strong> in the Google Connection Wizard above to scan alert emails.
          </div>
        )}

        {settings && (
          <div className="flex flex-col sm:flex-row gap-2 items-end text-xs">
            <div className="flex-1 w-full">
              <label className="block font-medium text-slate-600 mb-1">Gmail Job Alert Search Filter</label>
              <input
                type="text"
                value={alertQueryDraft}
                onChange={(e) => setAlertQueryDraft(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                onSaveSettings({
                  gmailAlerts: { ...settings.gmailAlerts, searchQuery: alertQueryDraft },
                })
              }
              className="px-3.5 py-2 font-semibold text-white bg-slate-900 rounded-xl shrink-0"
            >
              Update Query
            </button>
          </div>
        )}

        {gmailSyncRuns.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100 pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100">
                  <th className="py-1.5 pr-3">Synced At</th>
                  <th className="py-1.5 px-3 text-right">Emails</th>
                  <th className="py-1.5 px-3 text-right">Alerts</th>
                  <th className="py-1.5 px-3 text-right">Extracted</th>
                  <th className="py-1.5 px-3 text-right">Saved</th>
                  <th className="py-1.5 px-3 text-right">Duplicates</th>
                  <th className="py-1.5 pl-3 text-right">Outside Market</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gmailSyncRuns.slice(0, 6).map((run) => (
                  <tr key={run.id}>
                    <td className="py-2 pr-3 text-slate-700 tabular-nums">
                      {new Date(run.syncedAt).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">{run.emailsScanned}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{run.alertsDetected}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{run.jobsExtracted}</td>
                    <td className="py-2 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                      {run.jobsSaved}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500 tabular-nums">{run.duplicatesIgnored}</td>
                    <td className="py-2 pl-3 text-right text-amber-700 tabular-nums">{run.outsideMarketCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Gmail Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#FF7A45]" />
              <h2 className="text-base font-semibold text-slate-900">Gmail Audit Trail &amp; Mailbox Actions ({emails.length})</h2>
            </div>
            <button
              type="button"
              disabled={!canGmailRead || busyAction !== null}
              onClick={onSyncGmail}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {busyAction === 'gmail-sync' ? 'Syncing...' : 'Sync & Classify Inbox'}
            </button>
          </div>

          {emails.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Connect Google above to sync recruiter replies, or analyze a sample email on the right.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {emails.map((em) => (
                <div key={em.id} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{em.subject}</span>
                    <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                      {em.classification.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {em.direction} · {em.direction === 'INBOUND' ? `From: ${em.sender}` : `To: ${em.recipient}`} ·{' '}
                    {em.deliveryStatus}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{em.snippet || em.bodyText}</p>

                  {/* Ambiguous Company Email Disambiguation */}
                  {em.needsConfirmation && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-amber-900 font-medium inline-flex items-center gap-1">
                        <Link2 className="h-3.5 w-3.5" />
                        Multiple applications match this company. Choose exact application:
                      </span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const appId = e.target.value ? Number(e.target.value) : null;
                          onRequestLinkAmbiguousEmail(em, appId);
                        }}
                        className="px-2 py-1 border border-amber-300 rounded-lg bg-white text-slate-800"
                      >
                        <option value="">Select exact application...</option>
                        {applications.map((a) => (
                          <option key={a.id} value={a.id}>
                            #{a.id} {a.job?.title} — {a.job?.company}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleReplyFromEmail(em)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-[#FF7A45]"
                    >
                      <Reply className="h-3 w-3" /> Reply
                    </button>
                    {onReclassifyEmail && (
                      <select
                        aria-label={`Reclassify email #${em.id}`}
                        value={em.classification}
                        onChange={(e) => void onReclassifyEmail(em.id, e.target.value as EmailClassification)}
                        className="px-1.5 py-0.5 border border-slate-200 rounded bg-white text-[10px] text-slate-700"
                      >
                        <option value="RECRUITER_REPLY">Recruiter Reply</option>
                        <option value="INTERVIEW_INVITATION">Interview Invite</option>
                        <option value="REJECTION">Rejection</option>
                        <option value="JOB_ALERT">Job Alert</option>
                        <option value="OTHER">Other</option>
                      </select>
                    )}
                    {em.gmailMessageId && isConnected && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRequestModifyGmail(em.gmailMessageId, 'MARK_READ', em.subject)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          <MailOpen className="h-3 w-3" /> Mark Read
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestModifyGmail(em.gmailMessageId, 'MARK_UNREAD', em.subject)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          Unread
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestModifyGmail(em.gmailMessageId, 'ARCHIVE', em.subject)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          <Archive className="h-3 w-3" /> Archive
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestModifyGmail(em.gmailMessageId, 'TRASH', em.subject)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3 w-3" /> Trash
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestModifyGmail(em.gmailMessageId, 'UNTRASH', em.subject)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                        >
                          Untrash
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Compose / Draft & Sample Analyzer */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {composeAppId ? 'Application Email Composer (With Tailored Attachments)' : 'Compose / Reply / Forward via Gmail'}
              </h3>
              <button
                type="button"
                onClick={() => setShowComposePreview((v) => !v)}
                className="text-[11px] font-semibold text-[#EA580C] hover:underline"
              >
                {showComposePreview ? 'Hide Preview' : 'Preview'}
              </button>
            </div>
            <select
              value={composeAppId}
              onChange={(e) => {
                setComposeAppId(e.target.value);
                setComposeConfirmed(false);
                const app = applications.find((a) => String(a.id) === e.target.value);
                if (app) {
                  setComposeTo(app.job?.recruiterEmail || '');
                  setComposeSubject(app.applicationEmailSubject || `Application: ${app.job?.title}`);
                  setComposeBody(
                    app.applicationEmailBody ||
                      `Dear Hiring Team,\n\nPlease find attached my tailored resume and cover letter for ${app.job?.title} at ${app.job?.company}.\n\nBest regards`
                  );
                }
              }}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
            >
              <option value="">Link to application (optional)</option>
              {applications.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} {a.job?.title} — {a.job?.company}
                </option>
              ))}
            </select>
            <input
              type="email"
              placeholder="Recipient email (To)"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="CC (optional)"
                value={composeCc}
                onChange={(e) => setComposeCc(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
              <input
                type="text"
                placeholder="BCC (optional)"
                value={composeBcc}
                onChange={(e) => setComposeBcc(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>
            <input
              type="text"
              placeholder="Subject"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <textarea
              rows={4}
              placeholder="Email body..."
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            {composeAppId && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 flex flex-wrap items-center gap-3 text-[11px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachResume}
                    onChange={(e) => setAttachResume(e.target.checked)}
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                  Attach Resume
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachCoverLetter}
                    onChange={(e) => setAttachCoverLetter(e.target.checked)}
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                  Attach Cover Letter
                </label>
                <select
                  value={attachmentFormat}
                  onChange={(e) => setAttachmentFormat(e.target.value as 'pdf' | 'docx')}
                  className="ml-auto px-2 py-0.5 border border-slate-200 rounded bg-white"
                >
                  <option value="pdf">PDF</option>
                  <option value="docx">DOCX</option>
                </select>
              </div>
            )}
            {showComposePreview && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] space-y-1">
                <div><strong>From:</strong> {connectedEmailDisplay || 'Connected Gmail'}</div>
                <div><strong>To:</strong> {composeTo || '—'}</div>
                <div><strong>Subject:</strong> {composeSubject || '—'}</div>
                <pre className="whitespace-pre-wrap font-sans text-slate-700 border-t border-slate-200 pt-1.5 mt-1">{composeBody}</pre>
              </div>
            )}
            {composeAppId && onSubmitApplicationWithComposer && (
              <label className="flex items-start gap-2 rounded-xl bg-[#FFF8F5] border border-[#FFE4D6] p-2.5 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composeConfirmed}
                  onChange={(e) => setComposeConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#FF7A45]"
                />
                <span>
                  Confirm recipient, attachments, and body. Records <code>ACCEPTED_BY_GMAIL_API</code> upon API response.
                </span>
              </label>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={!canGmailSend || !composeTo || !composeSubject}
                onClick={() =>
                  onRequestCreateDraft({
                    to: composeTo,
                    cc: composeCc || undefined,
                    bcc: composeBcc || undefined,
                    subject: composeSubject,
                    body: composeBody,
                    threadId: composeThreadId || undefined,
                    applicationId: composeAppId ? Number(composeAppId) : null,
                  })
                }
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
              >
                Save Gmail Draft
              </button>
              {composeAppId && onSubmitApplicationWithComposer ? (
                <button
                  type="button"
                  disabled={!canGmailSend || !composeTo || !composeSubject || !composeConfirmed}
                  onClick={async () => {
                    await onSubmitApplicationWithComposer(Number(composeAppId), {
                      recipientEmail: composeTo.trim(),
                      subject: composeSubject.trim(),
                      body: composeBody,
                      attachResume,
                      attachCoverLetter,
                      attachmentFormat,
                      threadId: composeThreadId || undefined,
                      confirmedByUser: true,
                    });
                    setComposeConfirmed(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Apply via Gmail
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canGmailSend || !composeTo || !composeSubject}
                  onClick={() =>
                    onRequestSendEmail({
                      to: composeTo,
                      cc: composeCc || undefined,
                      bcc: composeBcc || undefined,
                      subject: composeSubject,
                      body: composeBody,
                      threadId: composeThreadId || undefined,
                      applicationId: composeAppId ? Number(composeAppId) : null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Send Email
                </button>
              )}
            </div>
            {!canGmailSend && (
              <div className="text-[11px] text-slate-500">
                Disabled until <strong>Step 4 (Gmail Application Sending)</strong> is authorized and Recipient + Subject are filled.
              </div>
            )}
          </div>

          {/* Recruiter Reply Detection Tester */}
          <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-violet-500" />
              <h3 className="text-sm font-semibold text-slate-900">Analyze Recruiter Email</h3>
            </div>
            <input
              type="text"
              placeholder="Sender (e.g. recruiter@company.com)"
              value={sampleSender}
              onChange={(e) => setSampleSender(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              placeholder="Subject (e.g. Invitation to Technical Interview)"
              value={sampleSubject}
              onChange={(e) => setSampleSubject(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
            />
            <textarea
              rows={2}
              placeholder="Paste recruiter message to test AI extraction..."
              value={sampleBody}
              onChange={(e) => setSampleBody(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
            />
            <button
              type="button"
              disabled={!sampleSubject || !sampleBody || busyAction !== null}
              onClick={() =>
                onAnalyzeSampleEmail({
                  sender: sampleSender,
                  subject: sampleSubject,
                  bodyText: sampleBody,
                })
              }
              className="w-full py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
            >
              Classify &amp; Extract Interview Details
            </button>
          </div>
        </div>
      </div>

      {/* Google Drive & Google Docs Manager (Phase 32) */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[#FF7A45]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Google Drive &amp; Google Docs Manager ({driveLinks.length} linked)
              </h2>
              <p className="text-xs text-slate-500">
                Upload generated PDF/DOCX resumes and cover letters into Drive folders, create editable Google Docs, rename/move/trash files cleanly (scoped via <code>drive.file</code>).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="Search Drive files..."
              value={driveQuery}
              onChange={(e) => setDriveQuery(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-xl"
            />
            <button
              type="button"
              disabled={!canDriveDocs || loadingDrive}
              onClick={loadDriveList}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-xl disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {loadingDrive ? 'Loading...' : 'Refresh Drive Files'}
            </button>
          </div>
        </div>
        {!canDriveDocs && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
            <strong>Drive &amp; Docs paused:</strong> Grant <strong>Step 6 (Drive &amp; Docs Access)</strong> in the Google Connection Wizard above to upload PDFs/DOCX or create Google Docs.
          </div>
        )}

        {/* Sync Selected Career OS Document + Folder Creation */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5 space-y-2.5">
            <div className="font-semibold text-slate-800">Upload Career OS Document or Create Google Doc</div>
            <select
              value={selectedDocToSync}
              onChange={(e) => setSelectedDocToSync(e.target.value ? Number(e.target.value) : '')}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option value="">Select generated document...</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.docType}] {d.title} (v{d.versionNumber})
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canDriveDocs || !selectedDocObj}
                onClick={() => selectedDocObj && onRequestSaveToDrive(selectedDocObj, 'pdf')}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#FF7A45] rounded-lg disabled:opacity-40"
              >
                <CloudUpload className="h-3.5 w-3.5" /> Upload PDF to Drive
              </button>
              <button
                type="button"
                disabled={!canDriveDocs || !selectedDocObj}
                onClick={() => selectedDocObj && onRequestSaveToDrive(selectedDocObj, 'docx')}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg disabled:opacity-40"
              >
                <CloudUpload className="h-3.5 w-3.5" /> Upload DOCX to Drive
              </button>
              <button
                type="button"
                disabled={!canDriveDocs || !selectedDocObj}
                onClick={() => selectedDocObj && onRequestCreateGoogleDoc(selectedDocObj)}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-lg disabled:opacity-40"
              >
                Create Google Doc
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5 space-y-2.5">
            <div className="font-semibold text-slate-800">Create Google Drive Folder</div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name (e.g. Career OS Applications)"
                className="flex-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
              <button
                type="button"
                disabled={!canDriveDocs || !newFolderName.trim()}
                onClick={handleCreateFolder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-slate-900 rounded-xl disabled:opacity-40"
              >
                <FolderPlus className="h-3.5 w-3.5" /> Create Folder
              </button>
            </div>
          </div>
        </div>

        {/* Drive File Browser */}
        {driveFiles.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100 pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100">
                  <th className="py-1.5 pr-3">Name</th>
                  <th className="py-1.5 px-3">Type</th>
                  <th className="py-1.5 px-3">Modified</th>
                  <th className="py-1.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {driveFiles.map((f) => {
                  const isDoc = f.mimeType === 'application/vnd.google-apps.document';
                  const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
                  return (
                    <tr key={f.id}>
                      <td className="py-2 pr-3 font-medium text-slate-900">
                        {renameTargetId === f.id ? (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              className="px-2 py-1 border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() => handleRenameDrive(f.id)}
                              className="px-2 py-1 bg-slate-900 text-white rounded"
                            >
                              Save
                            </button>
                          </span>
                        ) : (
                          f.name
                        )}
                        {moveTargetId === f.id && (
                          <div className="mt-1 inline-flex items-center gap-1">
                            <select
                              value={moveFolderId}
                              onChange={(e) => setMoveFolderId(e.target.value)}
                              className="px-2 py-1 border border-slate-300 rounded bg-white"
                            >
                              <option value="">Select folder...</option>
                              {driveFolders.map((df) => (
                                <option key={df.id} value={df.id}>
                                  {df.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleMoveDrive(f)}
                              className="px-2 py-1 bg-[#FF7A45] text-white rounded"
                            >
                              Move
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-500">
                        {isFolder ? 'Folder' : isDoc ? 'Google Doc' : f.mimeType.includes('pdf') ? 'PDF' : 'DOCX'}
                      </td>
                      <td className="py-2 px-3 text-slate-500 tabular-nums">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-2 pl-3 text-right space-x-2 whitespace-nowrap">
                        {isDoc && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenGoogleDoc(f.id)}
                              className="text-violet-700 font-semibold hover:underline"
                            >
                              Edit Doc
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void apiDownloadBlob(
                                  `/api/docs/${encodeURIComponent(f.id)}/export?format=pdf`,
                                  `${f.name}.pdf`
                                ).catch((err) => onNotify('error', err.message))
                              }
                              className="text-[#EA580C] hover:underline"
                            >
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void apiDownloadBlob(
                                  `/api/docs/${encodeURIComponent(f.id)}/export?format=docx`,
                                  `${f.name}.docx`
                                ).catch((err) => onNotify('error', err.message))
                              }
                              className="text-slate-700 hover:underline"
                            >
                              DOCX
                            </button>
                          </>
                        )}
                        {!isFolder && !isDoc && (
                          <button
                            type="button"
                            onClick={() =>
                              void apiDownloadBlob(
                                `/api/drive/files/${encodeURIComponent(f.id)}/download`,
                                f.name
                              ).catch((err) => onNotify('error', err.message))
                            }
                            className="inline-flex items-center gap-0.5 text-slate-700 hover:underline"
                          >
                            <Download className="h-3 w-3" /> Download
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTargetId(f.id);
                            setRenameDraft(f.name);
                          }}
                          className="text-slate-600 hover:underline"
                        >
                          Rename
                        </button>
                        {driveFolders.length > 0 && !isFolder && (
                          <button
                            type="button"
                            onClick={() => setMoveTargetId(f.id)}
                            className="text-slate-600 hover:underline"
                          >
                            Move
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRequestTrashDriveFile(f, true)}
                          className="text-rose-600 hover:underline"
                        >
                          Trash
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Active Google Doc Editor */}
        {activeGdoc && (
          <div className="rounded-xl bg-violet-50/50 border border-violet-200 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-violet-950">Editing Google Doc: {activeGdoc.title}</div>
              <button
                type="button"
                onClick={() => setActiveGdoc(null)}
                className="text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <textarea
              rows={8}
              value={activeGdoc.plainText}
              onChange={(e) => setActiveGdoc({ ...activeGdoc, plainText: e.target.value })}
              className="w-full px-3 py-2 border border-violet-200 rounded-xl bg-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingGdoc}
                onClick={handleSaveGoogleDoc}
                className="px-4 py-1.5 font-semibold text-white bg-slate-900 rounded-lg disabled:opacity-50"
              >
                {savingGdoc ? 'Saving to Google Docs...' : 'Save Changes to Google Docs'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Google Calendar Automation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-[#FF7A45]" />
              <h2 className="text-base font-semibold text-slate-900">Confirmed Interview Calendar ({calendarEvents.length})</h2>
            </div>
            <button
              type="button"
              disabled={!canCalendar || busyAction !== null}
              onClick={onSyncCalendar}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
            >
              Check Google Calendar
            </button>
          </div>

          {calendarEvents.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Confirmed interviews and prep blocks appear here. Unconfirmed invitations are never added automatically.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {calendarEvents.map((ev) => (
                <div key={ev.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      [{ev.eventKind}] {ev.jobTitle} · {ev.company}
                    </span>
                    <span className="font-semibold text-emerald-700">{ev.status}</span>
                  </div>
                  <div className="text-slate-600 tabular-nums">
                    {new Date(ev.startIso).toLocaleString()} ({ev.timeZone})
                  </div>
                  {ev.meetingLink && <div className="text-[#EA580C] truncate">{ev.meetingLink}</div>}

                  {editingCalId === ev.id ? (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="datetime-local"
                          value={editStart}
                          onChange={(e) => setEditStart(e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded-lg bg-white"
                        />
                        <input
                          type="datetime-local"
                          value={editEnd}
                          onChange={(e) => setEditEnd(e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={editTz}
                          onChange={(e) => setEditTz(e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded-lg bg-white"
                        >
                          {TIMEZONES.map((tz) => (
                            <option key={tz.value} value={tz.value}>
                              {tz.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCalId(null)}
                            className="px-2.5 py-1 text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!editStart || !editEnd}
                            onClick={async () => {
                              await onUpdateCalendarEvent(ev.id, {
                                startIso: new Date(editStart).toISOString(),
                                endIso: new Date(editEnd).toISOString(),
                                timeZone: editTz,
                              });
                              setEditingCalId(null);
                            }}
                            className="px-3 py-1 font-semibold text-white bg-slate-900 rounded-lg"
                          >
                            Save Reschedule
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    ev.status !== 'CANCELLED' && (
                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCalId(ev.id);
                            setEditTz(ev.timeZone || 'Asia/Singapore');
                            setEditStart(ev.startIso.slice(0, 16));
                            setEditEnd(ev.endIso.slice(0, 16));
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-[#FF7A45]"
                        >
                          <Edit3 className="h-3 w-3" /> Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestCancelCalendarEvent(ev)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3 w-3" /> Cancel Event
                        </button>
                      </div>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Schedule Confirmed Interview Event</h3>
          <select
            value={intAppId}
            onChange={(e) => {
              setIntAppId(e.target.value);
              const app = applications.find((a) => String(a.id) === e.target.value);
              if (app) {
                setIntCompany(app.job?.company || '');
                setIntTitle(app.job?.title || '');
                setIntRecruiter(app.job?.recruiterEmail || '');
              }
            }}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
          >
            <option value="">Associate with application (optional)</option>
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                #{a.id} {a.job?.title} — {a.job?.company}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Company"
              value={intCompany}
              onChange={(e) => setIntCompany(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              placeholder="Job Title"
              value={intTitle}
              onChange={(e) => setIntTitle(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="datetime-local"
              value={intStart}
              onChange={(e) => setIntStart(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="datetime-local"
              value={intEnd}
              onChange={(e) => setIntEnd(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <select
              value={intTimeZone}
              onChange={(e) => setIntTimeZone(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Interview Type"
              value={intType}
              onChange={(e) => setIntType(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="url"
              placeholder="Meeting Link"
              value={intLink}
              onChange={(e) => setIntLink(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              placeholder="Attendees (comma emails)"
              value={intAttendees}
              onChange={(e) => setIntAttendees(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
          </div>

          {conflicts !== null && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              {conflicts.length === 0 ? (
                <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> No calendar conflicts found for this window.
                </span>
              ) : (
                <span className="text-amber-800 font-medium">
                  Conflict warning: {conflicts.map((c) => c.summary).join(', ')}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={createPrep}
                onChange={(e) => setCreatePrep(e.target.checked)}
                className="rounded border-slate-300 text-[#FF7A45]"
              />
              Create 45m Prep block
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canCalendar || !intStart || !intEnd}
                onClick={async () => {
                  const found = await onCheckConflicts(
                    new Date(intStart).toISOString(),
                    new Date(intEnd).toISOString()
                  );
                  setConflicts(found);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
              >
                Check Conflicts
              </button>
              <button
                type="button"
                disabled={!canCalendar || !intCompany || !intTitle || !intStart || !intEnd}
                onClick={() =>
                  onRequestScheduleInterview({
                    applicationId: intAppId ? Number(intAppId) : null,
                    company: intCompany,
                    jobTitle: intTitle,
                    interviewType: intType,
                    startIso: new Date(intStart).toISOString(),
                    endIso: new Date(intEnd).toISOString(),
                    timeZone: intTimeZone,
                    meetingLink: intLink,
                    recruiterEmail: intRecruiter,
                    attendees: intAttendees.split(',').map((s) => s.trim()).filter(Boolean),
                    createPrepEvent: createPrep,
                  })
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-50"
              >
                Schedule Event
              </button>
            </div>
          </div>
          {!canCalendar && (
            <div className="text-[11px] text-slate-500">
              Calendar buttons stay disabled until <strong>Step 5 (Google Calendar Access)</strong> is granted and event fields are filled.
            </div>
          )}
        </div>
      </div>

      {/* Workspace Approvals & Audit Logs */}
      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#FF7A45]" />
              <h3 className="text-sm font-semibold text-slate-900">Workspace Action Approvals</h3>
            </div>
            <div className="space-y-2 text-xs">
              {(
                [
                  ['autoReadAndClassify', 'Read & classify Gmail job alerts / replies'],
                  ['autoPrepareDrafts', 'Automatically prepare Gmail reply drafts'],
                  ['allowMailboxOrganization', 'Allow Mark Read / Archive / Label actions'],
                  ['allowTrashActions', 'Allow moving messages to Trash (with confirm)'],
                  ['allowCalendarCreate', 'Allow creating confirmed Google Calendar events'],
                  ['allowCalendarUpdate', 'Allow rescheduling Calendar events'],
                  ['allowDriveRead', 'Allow reading Google Drive files'],
                  ['allowDriveWrite', 'Allow saving Resumes / Cover Letters to Drive'],
                  ['allowDocsRead', 'Allow reading Google Docs'],
                  ['allowDocsWrite', 'Allow creating & editing Google Docs'],
                  ['disableAllAutomaticActions', 'Disable ALL automatic Workspace actions'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span className="text-slate-700">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.workspaceApprovals[key])}
                    onChange={(e) =>
                      onSaveSettings({
                        workspaceApprovals: {
                          ...settings.workspaceApprovals,
                          [key]: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-[#FF7A45]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Google Workspace Action Audit Log ({auditLogs.length})
            </h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                Every Gmail, Calendar, Drive, and Docs action is logged here with target ID and status.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                {auditLogs.slice(0, 20).map((log) => (
                  <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {log.service} · {log.action} {log.targetLabel ? `(${log.targetLabel})` : ''}
                      </div>
                      <div className="text-slate-500">{log.responseSummary}</div>
                    </div>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
