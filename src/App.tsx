import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Bell,
  Briefcase,
  Calendar,
  Compass,
  FileText,
  Globe2,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  Lock,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Search,
  Settings,
  ShieldCheck,
  Workflow,
  X,
} from 'lucide-react';
import { AutopilotView } from './components/AutopilotView.tsx';
import { CareerOsLogo } from './components/CareerOsLogo.tsx';
import { CommunicationsView } from './components/CommunicationsView.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { CoverLetterStudioView } from './components/CoverLetterStudioView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DiscoveryView } from './components/DiscoveryView.tsx';
import type { ActiveOAuthErrorState } from './components/GoogleConnectionWizard.tsx';
import { HelpSupportView } from './components/HelpSupportView.tsx';
import { MarketsView } from './components/MarketsView.tsx';
import { OnboardingWizard } from './components/OnboardingWizard.tsx';
import { ProfileDocumentsView } from './components/ProfileDocumentsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SourceIntelligenceView } from './components/SourceIntelligenceView.tsx';
import { DISCLAIMER_STORAGE_KEY, TestingDisclaimerModal } from './components/TestingDisclaimerModal.tsx';
import { TrackerView, type ManualApplicationInput } from './components/TrackerView.tsx';
import {
  apiDownloadBlob,
  apiFetch,
  apiUploadWithProgress,
  configureGoogleOAuthClient,
  disconnectBackendGoogleOAuth,
  fetchGoogleOAuthStatus,
  getActiveWorkspaceUserId,
  setActiveWorkspaceUserId,
  setLocalSessionToken,
  startBackendGoogleOAuthPopup,
} from './lib/workspaceAuth.ts';
import type {
  AIUsageSummary,
  ApifyRunRecord,
  ApplicationStatus,
  AuthStatusResponse,
  AutomationSchedule,
  AutomationSettings,
  CalendarEventRecord,
  CareerProfile,
  CompanyWatchlistAtsType,
  CredentialSummary,
  DashboardAnalytics,
  DocumentVersion,
  DriveDocumentLink,
  DriveFileItem,
  EmailClassification,
  EmailLog,
  ErrorLogRecord,
  GmailSyncRunRecord,
  GoogleFeatureKey,
  GoogleOAuthClientType,
  GoogleOAuthStatus,
  JobApplication,
  JobMergeCandidate,
  JobProviderInfo,
  JobSourceRunRecord,
  JobWithMatch,
  MarketConfig,
  ReconciliationIssue,
  TargetCountryCode,
  UploadedResumeRecord,
  UserWorkspace,
  WorkspaceAuditLog,
} from './types/career.ts';

type TabKey =
  | 'dashboard'
  | 'markets'
  | 'discovery'
  | 'tracker'
  | 'documents'
  | 'cover-letters'
  | 'sources'
  | 'autopilot'
  | 'communications'
  | 'settings'
  | 'support';

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('career_os_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const launchTrackedRef = useRef<string | null>(null);

  // Auth & multi-user workspace states
  const [users, setUsers] = useState<UserWorkspace[]>([]);
  const [activeUserId, setActiveUserId] = useState<string>(() => getActiveWorkspaceUserId());
  const [passcodeActive, setPasscodeActive] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [unlocked, setUnlocked] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [claimDisplayName, setClaimDisplayName] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [claimConfirmPasscode, setClaimConfirmPasscode] = useState('');
  const [disclaimerOpen, setDisclaimerOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISCLAIMER_STORAGE_KEY) !== 'accepted';
    } catch {
      return false;
    }
  });
  const [googleOAuthStatus, setGoogleOAuthStatus] = useState<GoogleOAuthStatus | null>(null);
  const [oauthWaiting, setOauthWaiting] = useState(false);
  const [lastGoogleOAuthError, setLastGoogleOAuthError] = useState<ActiveOAuthErrorState | null>(null);

  // Data states
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [profile, setProfile] = useState<CareerProfile | null>(null);
  const [jobs, setJobs] = useState<JobWithMatch[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [documents, setDocuments] = useState<DocumentVersion[]>([]);
  const [uploadedResumes, setUploadedResumes] = useState<UploadedResumeRecord[]>([]);
  const [emails, setEmails] = useState<EmailLog[]>([]);
  const [gmailSyncRuns, setGmailSyncRuns] = useState<GmailSyncRunRecord[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<WorkspaceAuditLog[]>([]);
  const [settings, setSettings] = useState<AutomationSettings | null>(null);
  const [schedules, setSchedules] = useState<AutomationSchedule[]>([]);
  const [errors, setErrors] = useState<ErrorLogRecord[]>([]);
  const [providers, setProviders] = useState<JobProviderInfo[]>([]);
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [apifyRuns, setApifyRuns] = useState<ApifyRunRecord[]>([]);
  const [aiUsage, setAiUsage] = useState<AIUsageSummary | null>(null);
  const [sourceRuns, setSourceRuns] = useState<JobSourceRunRecord[]>([]);
  const [mergeCandidates, setMergeCandidates] = useState<JobMergeCandidate[]>([]);
  const [reconciliationAudit, setReconciliationAudit] = useState<{
    auditedAt: string;
    healthy: boolean;
    issueCount: number;
    issues: ReconciliationIssue[];
  } | null>(null);
  const [driveLinks, setDriveLinks] = useState<DriveDocumentLink[]>([]);
  const [dbHealth, setDbHealth] = useState<{ engine: string; ok: boolean; error?: string } | null>(null);

  const notify = (type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
  };

  // Persist sidebar collapsed state
  useEffect(() => {
    try {
      localStorage.setItem('career_os_sidebar_collapsed', sidebarCollapsed ? 'true' : 'false');
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarCollapsed]);

  // Ctrl+B / Cmd+B shortcut toggles desktop sidebar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Lock background body scrolling while mobile navigation drawer is open
  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  // Reset main content scroll position cleanly when switching views
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        usersRes,
        dashRes,
        profRes,
        jobsRes,
        appsRes,
        docsRes,
        resumesRes,
        emailsRes,
        syncRunsRes,
        calRes,
        auditRes,
        settingsRes,
        schedRes,
        errRes,
        provRes,
        credRes,
        apifyRes,
        usageRes,
        sourceRunsRes,
        mergesRes,
        reconRes,
        driveLinksRes,
        healthRes,
        oauthStatusRes,
      ] = await Promise.all([
        apiFetch<UserWorkspace[]>('/api/users'),
        apiFetch<DashboardAnalytics>('/api/dashboard'),
        apiFetch<CareerProfile>('/api/profile'),
        apiFetch<JobWithMatch[]>('/api/jobs'),
        apiFetch<JobApplication[]>('/api/applications'),
        apiFetch<DocumentVersion[]>('/api/documents'),
        apiFetch<UploadedResumeRecord[]>('/api/resumes'),
        apiFetch<EmailLog[]>('/api/emails'),
        apiFetch<GmailSyncRunRecord[]>('/api/gmail/alerts/runs'),
        apiFetch<CalendarEventRecord[]>('/api/calendar'),
        apiFetch<WorkspaceAuditLog[]>('/api/audit-logs'),
        apiFetch<AutomationSettings>('/api/settings'),
        apiFetch<AutomationSchedule[]>('/api/schedules'),
        apiFetch<ErrorLogRecord[]>('/api/errors'),
        apiFetch<JobProviderInfo[]>('/api/providers'),
        apiFetch<CredentialSummary[]>('/api/credentials'),
        apiFetch<ApifyRunRecord[]>('/api/apify/runs'),
        apiFetch<AIUsageSummary>('/api/ai/usage'),
        apiFetch<JobSourceRunRecord[]>('/api/sources/runs'),
        apiFetch<JobMergeCandidate[]>('/api/sources/merge-candidates'),
        apiFetch<{
          auditedAt: string;
          healthy: boolean;
          issueCount: number;
          issues: ReconciliationIssue[];
        }>('/api/reconciliation/audit'),
        apiFetch<DriveDocumentLink[]>('/api/drive/links'),
        apiFetch<{ ok: boolean; database: { engine: string; ok: boolean; error?: string } }>('/api/health'),
        fetchGoogleOAuthStatus().catch(() => null),
      ]);
      setUsers(usersRes);
      setAnalytics(dashRes);
      setProfile(profRes);
      setJobs(jobsRes);
      setApplications(appsRes);
      setDocuments(docsRes);
      setUploadedResumes(resumesRes);
      setEmails(emailsRes);
      setGmailSyncRuns(syncRunsRes);
      setCalendarEvents(calRes);
      setAuditLogs(auditRes);
      setSettings(settingsRes);
      setSchedules(schedRes);
      setErrors(errRes);
      setProviders(provRes);
      setCredentials(credRes);
      setApifyRuns(apifyRes);
      setAiUsage(usageRes);
      setSourceRuns(sourceRunsRes);
      setMergeCandidates(mergesRes);
      setReconciliationAudit(reconRes);
      setDriveLinks(driveLinksRes);
      setDbHealth(healthRes.database);
      if (oauthStatusRes) setGoogleOAuthStatus(oauthStatusRes);
    } catch (err: any) {
      if (err.message?.includes('locked')) {
        setUnlocked(false);
      } else {
        notify('error', err.message || 'Failed to load Career OS data.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [authStatus, usersList] = await Promise.all([
          apiFetch<AuthStatusResponse>('/api/auth/status'),
          apiFetch<UserWorkspace[]>('/api/users').catch(() => [] as UserWorkspace[]),
        ]);
        if (usersList.length > 0) setUsers(usersList);
        setPasscodeActive(authStatus.passcodeProtectionActive);
        setNeedsInitialSetup(Boolean(authStatus.needsInitialSetup));
        if (authStatus.needsInitialSetup || authStatus.passcodeProtectionActive) {
          setUnlocked(false);
          setLoading(false);
          return;
        }
        await loadAllData();
      } catch (err: any) {
        notify('error', err.message || 'Failed to initialize Career OS.');
        setLoading(false);
      }
    })();
  }, [loadAllData]);

  useEffect(() => {
    if (!unlocked || loading || needsInitialSetup) return;
    if (launchTrackedRef.current === activeUserId) return;
    launchTrackedRef.current = activeUserId;
    void apiFetch('/api/analytics/event', {
      method: 'POST',
      body: JSON.stringify({
        eventName: 'APP_LAUNCH',
        featureKey: 'career_os_app',
        status: 'OK',
      }),
    }).catch(() => undefined);
  }, [unlocked, loading, needsInitialSetup, activeUserId]);

  const handleSwitchWorkspace = async (nextUserId: string) => {
    setActiveWorkspaceUserId(nextUserId);
    setActiveUserId(nextUserId);
    setLocalSessionToken(null);
    setGoogleOAuthStatus(null);
    setLastGoogleOAuthError(null);
    setOauthWaiting(false);
    setPasscodeInput('');
    setBanner(null);
    setLoading(true);
    try {
      const [authStatus, usersList] = await Promise.all([
        apiFetch<AuthStatusResponse>('/api/auth/status'),
        apiFetch<UserWorkspace[]>('/api/users').catch(() => users),
      ]);
      if (usersList.length > 0) setUsers(usersList);
      setPasscodeActive(authStatus.passcodeProtectionActive);
      setNeedsInitialSetup(Boolean(authStatus.needsInitialSetup));
      if (authStatus.needsInitialSetup || authStatus.passcodeProtectionActive) {
        setUnlocked(false);
        setLoading(false);
        return;
      }
      setUnlocked(true);
      await loadAllData();
      const targetUser = usersList.find((u) => u.id === nextUserId);
      notify('success', `Switched to isolated workspace: ${targetUser?.displayName || nextUserId}`);
    } catch (err: any) {
      notify('error', err.message || 'Failed to switch workspace.');
      setLoading(false);
    }
  };

  const handleClaimWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimPasscode !== claimConfirmPasscode) {
      notify('error', 'Passcodes do not match.');
      return;
    }
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/claim', {
        method: 'POST',
        body: JSON.stringify({
          passcode: claimPasscode,
          displayName: claimDisplayName.trim() || undefined,
        }),
      });
      setLocalSessionToken(res.token);
      setNeedsInitialSetup(false);
      setPasscodeActive(true);
      setUnlocked(true);
      setClaimPasscode('');
      setClaimConfirmPasscode('');
      await loadAllData();
      notify('success', 'Workspace passcode claimed and session unlocked.');
    } catch (err: any) {
      notify('error', err.message || 'Failed to claim workspace passcode.');
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/unlock', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      setLocalSessionToken(res.token);
      setUnlocked(true);
      setPasscodeInput('');
      await loadAllData();
    } catch (err: any) {
      notify('error', err.message || 'Invalid passcode.');
    }
  };

  const handleLogoutWorkspace = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => null);
    setLocalSessionToken(null);
    setLastGoogleOAuthError(null);
    if (passcodeActive) {
      setUnlocked(false);
    }
    notify('success', 'Workspace session locked.');
  };

  const captureOAuthApiError = async (err: any) => {
    if (err?.oauthErrorCode || err?.code === 'INSUFFICIENT_SCOPE' || err?.code === 'TOKEN_REVOKED' || err?.code === 'NOT_CONNECTED') {
      setLastGoogleOAuthError({
        code: err.oauthErrorCode || err.code,
        message: err.message,
        missingScopes: err.missingScopes,
      });
      const latest = await fetchGoogleOAuthStatus().catch(() => null);
      if (latest) setGoogleOAuthStatus(latest);
    }
  };

  const handleConfigureGoogleOAuth = async (payload: {
    clientType: GoogleOAuthClientType;
    clientId: string;
    clientSecret?: string;
  }) => {
    try {
      const nextStatus = await configureGoogleOAuthClient(payload);
      setGoogleOAuthStatus(nextStatus);
      setLastGoogleOAuthError(null);
      await loadAllData();
      notify('success', `Saved ${payload.clientType} Google OAuth client configuration for this installation.`);
    } catch (err: any) {
      setLastGoogleOAuthError({
        code: err?.oauthErrorCode || 'invalid_client',
        message: err?.message || 'Failed to save Google OAuth configuration.',
      });
      notify('error', err?.message || 'Failed to save Google OAuth configuration.');
      throw err;
    }
  };

  const handleGoogleSignIn = async (
    features: GoogleFeatureKey[] = ['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR'],
    forceConsent = false
  ) => {
    setLastGoogleOAuthError(null);
    const currentStatus = googleOAuthStatus || (await fetchGoogleOAuthStatus().catch(() => null));
    if (!currentStatus?.canStartOAuth) {
      const reason =
        currentStatus?.disabledReason ||
        'Google OAuth Client is not configured on this installation yet. Complete Step 1 in the Google Connection Wizard first.';
      setLastGoogleOAuthError({
        code: currentStatus?.lastErrorCode || 'missing_credentials',
        message: reason,
      });
      notify('error', reason);
      return;
    }

    setOauthWaiting(true);
    try {
      const nextStatus = await startBackendGoogleOAuthPopup(features, forceConsent);
      setGoogleOAuthStatus(nextStatus);
      setLastGoogleOAuthError(null);
      await loadAllData();
      notify('success', `Connected Google account: ${nextStatus.googleEmail || 'Authorized'}`);
    } catch (err: any) {
      const latest = await fetchGoogleOAuthStatus().catch(() => null);
      if (latest) setGoogleOAuthStatus(latest);
      setLastGoogleOAuthError({
        code: err?.oauthErrorCode || err?.code || 'access_denied',
        message: err?.message || 'Google authorization could not be completed.',
        missingScopes: err?.missingScopes,
      });
      notify('error', err?.message || 'Google sign-in failed.');
    } finally {
      setOauthWaiting(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      const nextStatus = await disconnectBackendGoogleOAuth().catch(() => null);
      if (nextStatus) setGoogleOAuthStatus(nextStatus);
      setLastGoogleOAuthError(null);
      await loadAllData();
      notify('success', 'Disconnected Google account and removed stored tokens.');
    } catch (err: any) {
      notify('error', err?.message || 'Failed to disconnect Google account.');
    }
  };

  const handleDiscover = async (providersArg?: string[], countriesArg?: string[]) => {
    setBusyAction('discover');
    try {
      const res = await apiFetch<any>('/api/jobs/discover', {
        method: 'POST',
        body: JSON.stringify({ providers: providersArg, countries: countriesArg }),
      });
      await loadAllData();
      notify(
        'success',
        `Discovery finished: fetched ${res.fetched}, saved ${res.inserted} new jobs (${res.duplicatesSkipped} duplicates skipped).`
      );
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEvaluateBatch = async () => {
    setBusyAction('match-batch');
    try {
      const res = await apiFetch<{ evaluated: number }>('/api/jobs/match-batch', {
        method: 'POST',
        body: JSON.stringify({ limit: 5 }),
      });
      await loadAllData();
      notify('success', `AI evaluated ${res.evaluated} jobs against your profile.`);
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEvaluateSingle = async (jobId: number) => {
    setBusyAction(`match-${jobId}`);
    try {
      await apiFetch(`/api/jobs/${jobId}/match`, { method: 'POST' });
      await loadAllData();
      notify('success', 'Job match evaluation updated.');
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickMatchSingle = async (jobId: number) => {
    setBusyAction(`quick-match-${jobId}`);
    try {
      await apiFetch(`/api/jobs/${jobId}/quick-match`, { method: 'POST' });
      await loadAllData();
      notify('success', 'Quick Skill Match preview updated locally (no AI key required).');
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleProvider = async (providerId: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/providers/${encodeURIComponent(providerId)}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      await loadAllData();
      notify('success', `${providerId} ${enabled ? 'enabled' : 'disabled'} for discovery.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleTestProvider = async (providerId: string): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/providers/${encodeURIComponent(providerId)}/test`,
        { method: 'POST' }
      );
      await loadAllData();
      notify(res.ok ? 'success' : 'error', res.message);
      return res;
    } catch (err: any) {
      const message = err.message || 'Connection test failed.';
      notify('error', message);
      return { ok: false, message };
    }
  };

  const handleAddWatchlist = async (payload: {
    companyName: string;
    atsType: CompanyWatchlistAtsType;
    boardToken: string;
    countryCodes: TargetCountryCode[];
  }) => {
    try {
      await apiFetch('/api/watchlist', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadAllData();
      notify('success', `Added ${payload.companyName} (${payload.atsType}) to Company Watchlist.`);
    } catch (err: any) {
      notify('error', err.message);
      throw err;
    }
  };

  const handleToggleWatchlist = async (id: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/watchlist/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await loadAllData();
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleDeleteWatchlist = async (id: string) => {
    try {
      await apiFetch(`/api/watchlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadAllData();
      notify('success', 'Removed company from watchlist.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleCheckWatchlist = async () => {
    setBusyAction('watchlist-check');
    try {
      const res = await apiFetch<{ fetched: number; inserted: number; duplicatesSkipped: number }>(
        '/api/watchlist/check',
        { method: 'POST' }
      );
      await loadAllData();
      notify(
        'success',
        `Watchlist check finished: fetched ${res.fetched}, saved ${res.inserted} new openings (${res.duplicatesSkipped} duplicates skipped).`
      );
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareApplication = async (jobId: number, templateName?: string) => {
    setBusyAction(`prepare-${jobId}`);
    try {
      await apiFetch(`/api/jobs/${jobId}/prepare`, {
        method: 'POST',
        body: JSON.stringify({ templateName }),
      });
      await loadAllData();
      notify('success', 'Tailored resume, cover letter, and application email generated.');
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitApplication = async (
    appId: number,
    composer?: {
      recipientEmail?: string;
      subject?: string;
      body?: string;
      attachResume?: boolean;
      attachCoverLetter?: boolean;
      attachmentFormat?: 'pdf' | 'docx';
      threadId?: string;
      confirmedByUser?: boolean;
    }
  ) => {
    setBusyAction(`submit-${appId}`);
    try {
      const res = await apiFetch<JobApplication>(`/api/applications/${appId}/submit`, {
        method: 'POST',
        body: composer ? JSON.stringify(composer) : undefined,
      });
      await loadAllData();
      if (res.status === 'MANUAL_ACTION_REQUIRED') {
        notify('error', `Queued for manual action: ${res.manualActionReason}`);
      } else {
        notify('success', `Application #${appId} status: ${res.status.replace(/_/g, ' ')}`);
      }
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPortal = async (
    appId: number,
    payload: { confirmationRef?: string; notes?: string }
  ) => {
    setBusyAction(`portal-${appId}`);
    try {
      await apiFetch(`/api/applications/${appId}/confirm-portal`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadAllData();
      notify('success', `Application #${appId} marked as Submitted on Official Portal.`);
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReclassifyEmail = async (emailId: number, classification: EmailClassification) => {
    try {
      await apiFetch(`/api/emails/${emailId}/reclassify`, {
        method: 'POST',
        body: JSON.stringify({ classification }),
      });
      await loadAllData();
      notify('success', `Email #${emailId} reclassified as ${classification}.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleShortlistJob = async (jobId: number) => {
    try {
      await apiFetch('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ jobId, status: 'SHORTLISTED' }),
      });
      await loadAllData();
      notify('success', 'Job shortlisted in Application Tracker.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleUpdateStatus = async (appId: number, status: ApplicationStatus, notes?: string) => {
    try {
      await apiFetch(`/api/applications/${appId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, notes }),
      });
      await loadAllData();
      notify('success', 'Application record updated.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleSaveProfile = async (patch: Partial<CareerProfile>) => {
    setBusyAction('save-profile');
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadAllData();
      notify('success', 'Career profile saved.');
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportResume = async (file: File | null, rawText: string) => {
    setBusyAction('import-resume');
    setUploadProgress(5);
    try {
      const fd = new FormData();
      if (file) fd.append('resume', file);
      if (rawText.trim()) fd.append('rawText', rawText);
      await apiUploadWithProgress('/api/profile/import-resume', fd, (pct) => setUploadProgress(pct));
      await loadAllData();
      notify('success', 'Resume uploaded, saved, and extracted! Please verify your details below.');
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
      setTimeout(() => setUploadProgress(null), 600);
    }
  };

  const handleSaveSettings = async (patch: Partial<AutomationSettings>) => {
    try {
      const next = await apiFetch<AutomationSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setSettings(next);
      notify('success', 'Settings saved.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleSaveMarkets = async (markets: MarketConfig[]) => {
    try {
      const next = await apiFetch<MarketConfig[]>('/api/markets', {
        method: 'PUT',
        body: JSON.stringify({ markets }),
      });
      setSettings((prev) => (prev ? { ...prev, markets: next } : prev));
      const provs = await apiFetch<JobProviderInfo[]>('/api/providers');
      setProviders(provs);
      notify('success', 'Four-country market preferences saved.');
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleSaveCredential = async (provider: string, values: Record<string, string>) => {
    try {
      await apiFetch(`/api/credentials/${provider}`, {
        method: 'PUT',
        body: JSON.stringify(values),
      });
      await loadAllData();
      notify('success', `${provider} key encrypted and stored securely on server.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleTestCredential = async (provider: string) => {
    try {
      const res = await apiFetch<{ result: { ok: boolean; message: string }; credentials: CredentialSummary[] }>(
        `/api/credentials/${provider}/test`,
        { method: 'POST' }
      );
      setCredentials(res.credentials);
      setProviders(await apiFetch<JobProviderInfo[]>('/api/providers'));
      notify(res.result.ok ? 'success' : 'error', res.result.message);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleDeleteCredential = async (provider: string) => {
    try {
      const updated = await apiFetch<CredentialSummary[]>(`/api/credentials/${provider}`, { method: 'DELETE' });
      setCredentials(updated);
      setProviders(await apiFetch<JobProviderInfo[]>('/api/providers'));
      notify('success', `Cleared saved credentials for ${provider}.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const handleSyncGmailAlerts = async (fullRescan = false) => {
    setBusyAction('gmail-alerts');
    try {
      const run = await apiFetch<GmailSyncRunRecord>('/api/gmail/alerts/sync', {
        method: 'POST',
        body: JSON.stringify({ fullRescan }),
      });
      await loadAllData();
      notify(
        'success',
        `Gmail Alert Sync: scanned ${run.emailsScanned} emails, saved ${run.jobsSaved} new jobs (${run.duplicatesIgnored} duplicates, ${run.outsideMarketCount} outside markets).`
      );
    } catch (err: any) {
      await captureOAuthApiError(err);
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleEmergencyStop = async (active: boolean) => {
    try {
      const next = await apiFetch<AutomationSettings>('/api/settings/emergency-stop', {
        method: 'POST',
        body: JSON.stringify({ emergencyStop: active }),
      });
      setSettings(next);
      notify(
        active ? 'error' : 'success',
        active ? 'Emergency Stop activated: all automated submissions paused.' : 'Emergency Stop cleared.'
      );
    } catch (err: any) {
      notify('error', err.message);
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err: any) {
      await captureOAuthApiError(err);
      notify('error', err.message || 'Action failed.');
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRequestSaveToDrive = (doc: DocumentVersion, format: 'pdf' | 'docx', folderId?: string) => {
    setConfirmState({
      title: `Upload ${format.toUpperCase()} to Google Drive?`,
      description: 'Career OS will upload this document version to your connected Google Drive.',
      details: [`Document: ${doc.title} (v${doc.versionNumber})`, `Format: ${format.toUpperCase()}`],
      confirmLabel: 'Upload to Drive',
      action: async () => {
        const res = await apiFetch<{ fileName: string }>(`/api/drive/upload/${doc.id}`, {
          method: 'POST',
          body: JSON.stringify({ format, folderId }),
        });
        await loadAllData();
        notify('success', `Uploaded ${res.fileName} to Google Drive.`);
      },
    });
  };

  const handleRequestCreateGoogleDoc = (doc: DocumentVersion) => {
    setConfirmState({
      title: 'Create Editable Google Doc?',
      description: 'Career OS will create a new Google Docs document populated with this document content.',
      details: [`Document: ${doc.title} (v${doc.versionNumber})`, `Type: ${doc.docType}`],
      confirmLabel: 'Create Google Doc',
      action: async () => {
        const res = await apiFetch<{ title: string }>(`/api/docs/create/${doc.id}`, {
          method: 'POST',
        });
        await loadAllData();
        notify('success', `Created Google Doc: ${res.title}`);
      },
    });
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
        {needsInitialSetup ? (
          <form
            onSubmit={handleClaimWorkspace}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
          >
            <div className="pb-2 border-b border-slate-100 space-y-1">
              <CareerOsLogo variant="full" />
              <p className="text-[11px] font-medium text-slate-500">Your career. Your opportunities. Your next move.</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#FFF2EC] text-[#FF7A45] flex items-center justify-center">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">Initialize Career OS Admin Workspace</h1>
                <p className="text-xs text-slate-500">
                  Career OS — A product by SRP AI LABS. Set an admin passcode (min 6 characters) to protect your vault.
                </p>
              </div>
            </div>
            {banner && (
              <div className="p-2.5 rounded-xl text-xs bg-red-50 text-red-700">{banner.message}</div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Display Name (optional)</label>
              <input
                type="text"
                value={claimDisplayName}
                onChange={(e) => setClaimDisplayName(e.target.value)}
                placeholder="Primary Candidate"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Workspace Passcode *</label>
              <input
                type="password"
                required
                minLength={6}
                value={claimPasscode}
                onChange={(e) => setClaimPasscode(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Confirm Passcode *</label>
              <input
                type="password"
                required
                minLength={6}
                value={claimConfirmPasscode}
                onChange={(e) => setClaimConfirmPasscode(e.target.value)}
                placeholder="Re-enter passcode"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={claimPasscode.length < 6}
              className="w-full py-2.5 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] disabled:opacity-50"
            >
              Claim Workspace &amp; Enter Career OS
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleUnlock}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
          >
            <div className="pb-2 border-b border-slate-100 space-y-1">
              <CareerOsLogo variant="full" />
              <p className="text-[11px] text-slate-500">Your career. Your opportunities. Your next move.</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#FFF2EC] text-[#FF7A45] flex items-center justify-center">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">Career OS Locked</h1>
                <p className="text-xs text-slate-500">Enter your workspace passcode to continue.</p>
              </div>
            </div>
            {users.length > 0 && (
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Workspace</span>
                <select
                  value={activeUserId}
                  onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                  aria-label="Select Workspace"
                  className="w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} ({u.roleLabel}){u.hasPasscode ? ' 🔒' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {banner && (
              <div className="p-2.5 rounded-xl text-xs bg-red-50 text-red-700">{banner.message}</div>
            )}
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Workspace passcode"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              autoFocus
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D]"
            >
              Unlock Career OS
            </button>
          </form>
        )}
      </div>
    );
  }

  const navMain: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { key: 'markets', label: 'Markets & Portals', icon: Globe2 },
    { key: 'discovery', label: 'Discovery', icon: Compass },
    { key: 'tracker', label: 'Tracker', icon: Briefcase },
    { key: 'documents', label: 'Documents', icon: FileText },
    { key: 'cover-letters', label: 'Cover Letters', icon: PenTool },
    { key: 'sources', label: 'Sources & Health', icon: Activity },
    { key: 'autopilot', label: 'Autopilot', icon: Workflow },
    { key: 'communications', label: 'Calendar & Mail', icon: Calendar },
  ];

  const openErrorCount = errors.filter((e) => !e.resolved).length;

  return (
    <div className="h-screen w-full overflow-hidden bg-[#F7F8FA] text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/35 lg:hidden"
        />
      )}

      {/* Independently Scrollable Left Navigation Sidebar (Collapsible on Desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 ${
          sidebarCollapsed ? 'w-64 lg:w-20' : 'w-64'
        } h-full overflow-y-auto shrink-0 bg-white border-r border-slate-100 flex flex-col justify-between transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className={sidebarCollapsed ? 'p-4 lg:p-3 space-y-6' : 'p-5 space-y-6'}>
          {/* Brand Logo + Collapse/Expand Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {sidebarCollapsed ? (
                <>
                  <CareerOsLogo variant="compact" className="hidden lg:inline-flex" />
                  <CareerOsLogo variant="full" className="lg:hidden" />
                </>
              ) : (
                <CareerOsLogo variant="full" />
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* MAIN MENU */}
          <nav className="space-y-1" aria-label="Main Navigation">
            <div
              className={`px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              MAIN MENU
            </div>
            {navMain.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-2 gap-3 px-3.5' : 'gap-3 px-3.5'
                  } py-2.5 rounded-xl text-sm transition-all whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-[#FFF0E8] via-[#FCE8F3] to-transparent text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FF7A45]' : 'text-slate-400'}`} />
                  <span className={sidebarCollapsed ? 'lg:hidden' : ''}>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* GENERAL */}
          <div className="space-y-1">
            <div
              className={`px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              GENERAL
            </div>
            <button
              type="button"
              title="Settings"
              onClick={() => {
                setActiveTab('settings');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2 justify-between px-3.5' : 'justify-between px-3.5'
              } py-2.5 rounded-xl text-sm transition-all whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'bg-gradient-to-r from-[#FFF0E8] via-[#FCE8F3] to-transparent text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Settings
                  className={`h-4 w-4 shrink-0 ${activeTab === 'settings' ? 'text-[#FF7A45]' : 'text-slate-400'}`}
                />
                <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Settings</span>
              </span>
              {openErrorCount > 0 && (
                <span className={`text-[11px] font-bold text-red-600 tabular-nums ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                  {openErrorCount}
                </span>
              )}
            </button>
            <button
              type="button"
              title="Help, Support & Insights"
              onClick={() => {
                setActiveTab('support');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2 gap-3 px-3.5' : 'gap-3 px-3.5'
              } py-2.5 rounded-xl text-sm transition-all whitespace-nowrap ${
                activeTab === 'support'
                  ? 'bg-gradient-to-r from-[#FFF0E8] via-[#FCE8F3] to-transparent text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
              }`}
            >
              <LifeBuoy
                className={`h-4 w-4 shrink-0 ${activeTab === 'support' ? 'text-[#FF7A45]' : 'text-slate-400'}`}
              />
              <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Help &amp; Support</span>
            </button>
            <button
              type="button"
              title="Setup Wizard"
              onClick={() => {
                setWizardOpen(true);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2 gap-3 px-3.5' : 'gap-3 px-3.5'
              } py-2.5 rounded-xl text-sm text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium whitespace-nowrap`}
            >
              <HelpCircle className="h-4 w-4 shrink-0 text-slate-400" />
              <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Setup Wizard</span>
            </button>
          </div>
        </div>

        {/* Bottom Guard Card & Discreet Legal Link */}
        <div className={sidebarCollapsed ? 'p-4 lg:p-2 space-y-2.5' : 'p-4 space-y-2.5'}>
          {sidebarCollapsed ? (
            <button
              type="button"
              title={settings?.emergencyStop ? 'Emergency Stop On — Click to Resume' : 'Emergency Stop Guard'}
              onClick={() => handleToggleEmergencyStop(!(settings?.emergencyStop ?? false))}
              className="hidden lg:flex mx-auto h-10 w-10 rounded-full bg-gradient-to-br from-[#FF8C5A] to-[#EC4899] items-center justify-center text-white shadow-xs"
            >
              {settings?.emergencyStop ? <AlertOctagon className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </button>
          ) : null}
          <div
            className={`rounded-2xl bg-gradient-to-br from-[#FFF2EB] via-[#FCE8F3] to-[#FFF7F3] border border-[#FFE5D6] p-4 text-center space-y-2.5 ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            <div className="mx-auto h-10 w-10 rounded-full bg-gradient-to-br from-[#FF8C5A] to-[#EC4899] flex items-center justify-center text-white shadow-xs">
              {settings?.emergencyStop ? (
                <AlertOctagon className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                {settings?.emergencyStop ? 'Emergency Stop On' : 'Auto-Apply Guard'}
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                {analytics?.kpis.dailySubmittedCount ?? 0} / {settings?.maxApplicationsPerDay ?? 5} submitted today
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleToggleEmergencyStop(!(settings?.emergencyStop ?? false))}
              className={`w-full py-2 text-xs font-semibold text-white rounded-xl transition-colors ${
                settings?.emergencyStop
                  ? 'bg-slate-900 hover:bg-slate-800'
                  : 'bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B]'
              }`}
            >
              {settings?.emergencyStop ? 'Resume Safety Guard' : 'Activate Emergency Stop'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setNoticesOpen(true)}
            className={`w-full text-center text-[11px] text-slate-400 hover:text-slate-600 py-1 ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            About &amp; Legal Notices
          </button>
          <div
            className={`text-center text-[10px] text-slate-400 ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            Career OS — A product by SRP AI LABS
          </div>
        </div>
      </aside>

      {/* Main Content Column with Independent Scroll */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header className="h-16 shrink-0 bg-white border-b border-slate-100 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden lg:inline-flex p-2 rounded-xl text-slate-600 hover:bg-slate-100"
                aria-label="Expand sidebar"
                title="Expand sidebar (Ctrl+B)"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
            )}
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search jobs, companies, markets, applications..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-[#F7F8FA] border border-slate-100 rounded-xl focus:outline-none focus:bg-white focus:border-[#FF7A45]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {users.length > 0 && (
              <select
                value={activeUserId}
                onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                aria-label="Active User Workspace"
                title="Switch isolated user workspace"
                className="hidden md:block px-2.5 py-1.5 text-xs font-medium bg-[#F7F8FA] border border-slate-200 rounded-xl text-slate-700 max-w-[180px] truncate focus:outline-none focus:border-[#FF7A45]"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName} ({u.roleLabel})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('communications')}
              className="h-9 w-9 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              title="Gmail & Calendar"
            >
              <Mail className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="relative h-9 w-9 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              title="System Errors & Settings"
            >
              <Bell className="h-4 w-4" />
              {openErrorCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {openErrorCount}
                </span>
              )}
            </button>

            {passcodeActive && (
              <button
                type="button"
                onClick={() => void handleLogoutWorkspace()}
                className="h-9 w-9 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                title="Lock Workspace Session"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className="flex items-center gap-2.5 pl-2 pr-3 py-1 rounded-xl hover:bg-slate-50 transition-colors"
            >
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-[#FF8C5A] to-[#FF6A3D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {(profile?.fullName || 'C').slice(0, 1).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-xs font-semibold text-slate-900 leading-tight max-w-[140px] truncate">
                  {profile?.fullName || 'Career Profile'}
                </div>
                <div className="text-[11px] text-slate-400 leading-tight max-w-[140px] truncate">
                  {googleOAuthStatus?.googleEmail || profile?.email || 'Setup profile'}
                </div>
              </div>
            </button>
          </div>
        </header>

        {/* Scrollable Main Viewport */}
        <main ref={mainScrollRef} className="flex-1 min-h-0 overflow-y-auto">
          <div className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
            {banner && (
              <div
                className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border ${
                  banner.type === 'error'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>{banner.message}</span>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="text-current opacity-70 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                analytics={analytics}
                loading={loading}
                onboardingCompleted={settings?.onboardingCompleted ?? true}
                onOpenWizard={() => setWizardOpen(true)}
                onCompleteOnboarding={() => void handleSaveSettings({ onboardingCompleted: true })}
                onDiscoverNow={() => handleDiscover()}
                onNavigate={(tab) => setActiveTab(tab as TabKey)}
                onExportCsv={() =>
                  void apiDownloadBlob(
                    `/api/applications/export.csv?userId=${encodeURIComponent(activeUserId)}`,
                    `career-os-applications-${activeUserId}.csv`
                  ).catch((err) => notify('error', err.message))
                }
              />
            )}

            {activeTab === 'markets' && settings && (
              <MarketsView
                markets={settings.markets || []}
                providers={providers}
                busyAction={busyAction}
                onSaveMarkets={handleSaveMarkets}
                onDiscoverMarkets={(countries) => handleDiscover(undefined, countries)}
              />
            )}

            {activeTab === 'discovery' && settings && (
              <DiscoveryView
                jobs={jobs}
                applications={applications}
                settings={settings}
                searchQuery={searchQuery}
                busyAction={busyAction}
                googleConnected={Boolean(googleOAuthStatus?.connected && !googleOAuthStatus?.needsReauth)}
                googleEmail={googleOAuthStatus?.googleEmail || null}
                onSaveSettings={handleSaveSettings}
                onDiscover={handleDiscover}
                onEvaluateBatch={handleEvaluateBatch}
                onEvaluateSingle={handleEvaluateSingle}
                onQuickMatchSingle={handleQuickMatchSingle}
                onPrepareApplication={handlePrepareApplication}
                onSubmitApplication={handleSubmitApplication}
                onConfirmPortal={handleConfirmPortal}
                onShortlistJob={handleShortlistJob}
                onUpdateJob={async (jobId, patch) => {
                  await apiFetch(`/api/jobs/${jobId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(patch),
                  });
                  await loadAllData();
                  notify('success', 'Job opportunity details updated.');
                }}
                onArchiveJob={(job) =>
                  setConfirmState({
                    title: 'Archive Job Opportunity?',
                    description: 'Archiving removes this listing from active Discovery results without deleting linked application records.',
                    details: [`Role: ${job.title}`, `Company: ${job.company}`],
                    confirmLabel: 'Archive Job',
                    danger: true,
                    action: async () => {
                      await apiFetch(`/api/jobs/${job.id}`, { method: 'DELETE' });
                      await loadAllData();
                      notify('success', `Archived ${job.title} at ${job.company}.`);
                    },
                  })
                }
                onRefreshJobs={loadAllData}
                onNotify={notify}
                onOpenMarkets={() => setActiveTab('markets')}
                onOpenSettings={() => setActiveTab('settings')}
                onOpenCommunications={() => setActiveTab('communications')}
              />
            )}

            {activeTab === 'tracker' && (
              <TrackerView
                applications={applications}
                documents={documents}
                driveLinks={driveLinks}
                emails={emails}
                calendarEvents={calendarEvents}
                searchQuery={searchQuery}
                onUpdateStatus={handleUpdateStatus}
                onUpdateApplicationFull={async (appId, patch) => {
                  await apiFetch(`/api/applications/${appId}`, {
                    method: 'PUT',
                    body: JSON.stringify(patch),
                  });
                  await loadAllData();
                  notify('success', 'Application details updated.');
                }}
                onDeleteApplication={(app) =>
                  setConfirmState({
                    title: 'Delete Application Record?',
                    description: 'This permanently deletes this application record from your workspace tracker.',
                    details: [`Application #${app.id}: ${app.job?.title || ''} at ${app.job?.company || ''}`],
                    confirmLabel: 'Delete Application',
                    danger: true,
                    action: async () => {
                      await apiFetch(`/api/applications/${app.id}`, { method: 'DELETE' });
                      await loadAllData();
                      notify('success', `Deleted application #${app.id}.`);
                    },
                  })
                }
                onSubmitApplication={handleSubmitApplication}
                onConfirmPortal={handleConfirmPortal}
                onGenerateInterviewPrep={async (appId) => {
                  const res = await apiFetch<{ prepNotesMarkdown: string }>(
                    `/api/applications/${appId}/interview-prep`,
                    { method: 'POST' }
                  );
                  return res.prepNotesMarkdown;
                }}
                onCreateManualApplication={async (payload: ManualApplicationInput) => {
                  await apiFetch('/api/applications/manual', {
                    method: 'POST',
                    body: JSON.stringify(payload),
                  });
                  await loadAllData();
                  notify('success', `Added application for ${payload.title} at ${payload.company}.`);
                }}
                onImportApplications={async (rows: Array<Record<string, unknown>>) => {
                  const res = await apiFetch<{ imported: number }>('/api/applications/import', {
                    method: 'POST',
                    body: JSON.stringify({ rows }),
                  });
                  await loadAllData();
                  notify('success', `Imported ${res.imported} application record(s) into Tracker.`);
                }}
                onDiscoverJobs={() => setActiveTab('discovery')}
                onExportCsv={() =>
                  void apiDownloadBlob(
                    `/api/applications/export.csv?userId=${encodeURIComponent(activeUserId)}`,
                    `career-os-applications-${activeUserId}.csv`
                  ).catch((err) => notify('error', err.message))
                }
              />
            )}

            {activeTab === 'documents' && profile && (
              <ProfileDocumentsView
                profile={profile}
                documents={documents}
                uploadedResumes={uploadedResumes}
                uploadProgress={uploadProgress}
                busyAction={busyAction}
                driveConnected={Boolean(
                  googleOAuthStatus?.connected &&
                    !googleOAuthStatus?.needsReauth &&
                    googleOAuthStatus?.featureStates.find((f) => f.key === 'DRIVE_DOCS')?.status === 'CONNECTED'
                )}
                onSaveProfile={handleSaveProfile}
                onImportResume={handleImportResume}
                onRenameResume={async (id, originalFilename) => {
                  await apiFetch(`/api/resumes/${id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ originalFilename }),
                  });
                  await loadAllData();
                  notify('success', 'Renamed uploaded resume.');
                }}
                onSetPrimaryResume={async (id) => {
                  await apiFetch(`/api/resumes/${id}/primary`, { method: 'POST' });
                  await loadAllData();
                  notify('success', 'Primary resume updated.');
                }}
                onDeleteResume={(rec) =>
                  setConfirmState({
                    title: 'Delete Uploaded Resume File?',
                    description: 'This deletes the uploaded resume record and file from your local workspace.',
                    details: [`File: ${rec.originalFilename}`],
                    confirmLabel: 'Delete Resume',
                    danger: true,
                    action: async () => {
                      await apiFetch(`/api/resumes/${rec.id}`, { method: 'DELETE' });
                      await loadAllData();
                      notify('success', `Deleted resume ${rec.originalFilename}.`);
                    },
                  })
                }
                onDeleteDocument={(doc) =>
                  setConfirmState({
                    title: 'Delete Document Version?',
                    description: 'This permanently deletes this tailored document version from your workspace.',
                    details: [`Document: ${doc.title} (v${doc.versionNumber})`],
                    confirmLabel: 'Delete Document',
                    danger: true,
                    action: async () => {
                      await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
                      await loadAllData();
                      notify('success', `Deleted document ${doc.title}.`);
                    },
                  })
                }
                onRefresh={loadAllData}
                onNotify={notify}
                onRequestSaveToDrive={(doc, format) => handleRequestSaveToDrive(doc, format)}
                onRequestCreateGoogleDoc={handleRequestCreateGoogleDoc}
              />
            )}

            {activeTab === 'cover-letters' && (
              <CoverLetterStudioView
                documents={documents}
                jobs={jobs}
                driveConnected={Boolean(
                  googleOAuthStatus?.connected &&
                    !googleOAuthStatus?.needsReauth &&
                    googleOAuthStatus?.featureStates.find((f) => f.key === 'DRIVE_DOCS')?.status === 'CONNECTED'
                )}
                searchQuery={searchQuery}
                onRefresh={loadAllData}
                onNotify={notify}
                onRequestSaveToDrive={(doc, format) => handleRequestSaveToDrive(doc, format)}
                onRequestCreateGoogleDoc={handleRequestCreateGoogleDoc}
              />
            )}

            {activeTab === 'sources' && (
              <SourceIntelligenceView
                providers={providers}
                sourceRuns={sourceRuns}
                mergeCandidates={mergeCandidates}
                companyWatchlist={settings?.companyWatchlist || []}
                reconciliationAudit={reconciliationAudit}
                busyAction={busyAction}
                onToggleProvider={handleToggleProvider}
                onTestProvider={handleTestProvider}
                onAddWatchlist={handleAddWatchlist}
                onToggleWatchlist={handleToggleWatchlist}
                onDeleteWatchlist={handleDeleteWatchlist}
                onCheckWatchlist={handleCheckWatchlist}
                onRunAudit={async () => {
                  setBusyAction('recon-audit');
                  try {
                    const next = await apiFetch<{
                      auditedAt: string;
                      healthy: boolean;
                      issueCount: number;
                      issues: ReconciliationIssue[];
                    }>('/api/reconciliation/audit');
                    setReconciliationAudit(next);
                    notify(next.healthy ? 'success' : 'error', `Reconciliation audit complete: ${next.issueCount} issue(s).`);
                  } catch (err: any) {
                    notify('error', err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onRequestFixIssue={(issue, action) =>
                  setConfirmState({
                    title: 'Apply Non-Destructive Reconciliation Fix?',
                    description: issue.description,
                    details: [`Category: ${issue.category}`, `Suggested fix: ${issue.suggestedFix}`],
                    confirmLabel: 'Apply Safe Fix',
                    action: async () => {
                      const res = await apiFetch<{ message: string }>('/api/reconciliation/fix', {
                        method: 'POST',
                        body: JSON.stringify({ issueId: issue.id, action }),
                      });
                      await loadAllData();
                      notify('success', res.message || 'Reconciliation fix applied.');
                    },
                  })
                }
                onRequestResolveMerge={(candidate, decision) =>
                  setConfirmState({
                    title: decision === 'MERGED' ? 'Confirm Merging Job Records?' : 'Keep Job Records Separate?',
                    description:
                      decision === 'MERGED'
                        ? 'Both records will be consolidated under the primary job and observations preserved.'
                        : 'Both records will remain independent entries.',
                    details: [
                      `Primary #${candidate.primaryJobId}: ${candidate.primaryTitle || ''} @ ${candidate.primaryCompany || ''}`,
                      `Candidate #${candidate.duplicateJobId}: ${candidate.duplicateTitle || ''} @ ${candidate.duplicateCompany || ''}`,
                    ],
                    confirmLabel: decision === 'MERGED' ? 'Confirm Merge' : 'Keep Separate',
                    action: async () => {
                      await apiFetch(`/api/sources/merge-candidates/${candidate.id}/resolve`, {
                        method: 'POST',
                        body: JSON.stringify({ decision }),
                      });
                      await loadAllData();
                      notify('success', `Merge candidate #${candidate.id} resolved as ${decision}.`);
                    },
                  })
                }
              />
            )}

            {activeTab === 'autopilot' && settings && (
              <AutopilotView
                settings={settings}
                schedules={schedules}
                applications={applications}
                busyAction={busyAction}
                onSaveSettings={handleSaveSettings}
                onToggleEmergencyStop={handleToggleEmergencyStop}
                onRequestRunAutoApply={() =>
                  setConfirmState({
                    title: 'Run Authorized Auto-Apply Cycle?',
                    description:
                      'Career OS will evaluate eligible matched jobs, generate tailored documents, and submit only through supported safe/pre-authorized channels. Unsupported portals will route to Manual-Exception Queue.',
                    details: [
                      `Minimum Match Score: ${settings.minMatchScore}`,
                      `Daily Cap: ${settings.maxApplicationsPerDay} · Weekly Cap: ${settings.maxApplicationsPerWeek}`,
                    ],
                    confirmLabel: 'Run Auto-Apply',
                    action: async () => {
                      setBusyAction('auto-apply');
                      try {
                        const res = await apiFetch<any>('/api/automation/run-auto-apply', { method: 'POST' });
                        await loadAllData();
                        notify(
                          'success',
                          res.skippedReason ||
                            `Processed ${res.processed} applications (${res.confirmed} confirmed, ${res.manualExceptions} manual exceptions).`
                        );
                      } finally {
                        setBusyAction(null);
                      }
                    },
                  })
                }
                onRunFollowUps={async () => {
                  setBusyAction('follow-ups');
                  try {
                    const res = await apiFetch<{ checked: number; drafted: number; sent: number }>(
                      '/api/automation/run-follow-ups',
                      { method: 'POST' }
                    );
                    await loadAllData();
                    notify(
                      'success',
                      `Checked ${res.checked} due applications: prepared ${res.drafted} drafts, sent ${res.sent}.`
                    );
                  } catch (err: any) {
                    notify('error', err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onToggleSchedule={async (taskKey, enabled, intervalMinutes) => {
                  const next = await apiFetch<AutomationSchedule[]>(`/api/schedules/${taskKey}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ enabled, intervalMinutes }),
                  });
                  setSchedules(next);
                }}
                onRunScheduleNow={async (taskKey) => {
                  const res = await apiFetch<{ result: { status: string; summary: string }; schedules: AutomationSchedule[] }>(
                    `/api/schedules/${taskKey}/run`,
                    { method: 'POST' }
                  );
                  setSchedules(res.schedules);
                  await loadAllData();
                  notify(res.result.status === 'FAILED' ? 'error' : 'success', res.result.summary);
                }}
                onSubmitManualItem={handleSubmitApplication}
              />
            )}

            {activeTab === 'communications' && (
              <CommunicationsView
                googleOAuthStatus={googleOAuthStatus}
                activeUserId={activeUserId}
                oauthWaiting={oauthWaiting}
                oauthError={lastGoogleOAuthError}
                onDismissOAuthError={() => setLastGoogleOAuthError(null)}
                onConfigureOAuth={handleConfigureGoogleOAuth}
                settings={settings}
                emails={emails}
                gmailSyncRuns={gmailSyncRuns}
                calendarEvents={calendarEvents}
                auditLogs={auditLogs}
                applications={applications}
                documents={documents}
                driveLinks={driveLinks}
                busyAction={busyAction}
                onGoogleSignIn={handleGoogleSignIn}
                onGoogleSignOut={handleGoogleSignOut}
                onSaveSettings={handleSaveSettings}
                onRefresh={loadAllData}
                onNotify={notify}
                onSyncGmail={async () => {
                  setBusyAction('gmail-sync');
                  try {
                    const res = await apiFetch<{ fetched: number; newlyAnalyzed: number }>('/api/gmail/sync', {
                      method: 'POST',
                    });
                    await loadAllData();
                    notify('success', `Synced Gmail: checked ${res.fetched} messages, analyzed ${res.newlyAnalyzed} new.`);
                  } catch (err: any) {
                    await captureOAuthApiError(err);
                    notify('error', err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onSyncGmailAlerts={handleSyncGmailAlerts}
                onReclassifyEmail={handleReclassifyEmail}
                onSubmitApplicationWithComposer={handleSubmitApplication}
                onOpenSettings={() => setActiveTab('settings')}
                onRequestModifyGmail={(messageId, operation, subject) => {
                  if (operation === 'TRASH') {
                    setConfirmState({
                      title: 'Move Gmail Message to Trash?',
                      description: 'Confirm moving this email to your Gmail Trash folder. Permanent deletion remains disabled.',
                      details: [`Subject: ${subject}`, `Message ID: ${messageId}`],
                      confirmLabel: 'Move to Trash',
                      danger: true,
                      action: async () => {
                        await apiFetch(`/api/gmail/messages/${messageId}/modify`, {
                          method: 'POST',
                          body: JSON.stringify({ operation, confirmedByUser: true }),
                        });
                        await loadAllData();
                        notify('success', 'Moved Gmail message to Trash.');
                      },
                    });
                  } else {
                    void (async () => {
                      try {
                        await apiFetch(`/api/gmail/messages/${messageId}/modify`, {
                          method: 'POST',
                          body: JSON.stringify({ operation }),
                        });
                        await loadAllData();
                        notify('success', `Gmail action completed (${operation}).`);
                      } catch (err: any) {
                        await captureOAuthApiError(err);
                        notify('error', err.message);
                      }
                    })();
                  }
                }}
                onRequestLinkAmbiguousEmail={(email, applicationId) =>
                  setConfirmState({
                    title: 'Confirm Email-to-Application Link?',
                    description: 'Multiple active applications match this company. Confirm which application record this email belongs to.',
                    details: [
                      `Email Subject: ${email.subject}`,
                      applicationId ? `Link to Application #${applicationId}` : 'Keep unlinked (other/general)',
                    ],
                    confirmLabel: 'Confirm Link',
                    action: async () => {
                      await apiFetch(`/api/emails/${email.id}/link-application`, {
                        method: 'POST',
                        body: JSON.stringify({ applicationId }),
                      });
                      await loadAllData();
                      notify('success', 'Email link confirmed.');
                    },
                  })
                }
                onRequestSendEmail={(payload) =>
                  setConfirmState({
                    title: 'Send Email via Gmail?',
                    description: 'Confirm sending this email directly from your connected Gmail account.',
                    details: [`To: ${payload.to}`, `Subject: ${payload.subject}`],
                    confirmLabel: 'Send Email',
                    action: async () => {
                      await apiFetch('/api/gmail/send', {
                        method: 'POST',
                        body: JSON.stringify({ ...payload, confirmedByUser: true }),
                      });
                      await loadAllData();
                      notify('success', `Email sent via Gmail to ${payload.to}.`);
                    },
                  })
                }
                onRequestCreateDraft={(payload) =>
                  setConfirmState({
                    title: 'Save Draft in Gmail?',
                    description: 'Confirm saving this message as a draft in your Gmail account.',
                    details: [`To: ${payload.to}`, `Subject: ${payload.subject}`],
                    confirmLabel: 'Create Draft',
                    action: async () => {
                      await apiFetch('/api/gmail/draft', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      await loadAllData();
                      notify('success', 'Gmail draft created.');
                    },
                  })
                }
                onAnalyzeSampleEmail={async (payload) => {
                  setBusyAction('analyze-email');
                  try {
                    const res = await apiFetch<{ analysis: any }>('/api/emails/analyze-sample', {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadAllData();
                    notify('success', `Classified as ${res.analysis.classification}.`);
                  } catch (err: any) {
                    notify('error', err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onSyncCalendar={async () => {
                  setBusyAction('cal-sync');
                  try {
                    const events = await apiFetch<any[]>('/api/calendar/google');
                    notify('success', `Connected Google Calendar verified (${events.length} upcoming events read).`);
                  } catch (err: any) {
                    await captureOAuthApiError(err);
                    notify('error', err.message);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                onCheckConflicts={async (startIso, endIso) => {
                  const res = await apiFetch<{ conflicts: Array<{ id: string; summary: string; start: string; end: string }> }>(
                    '/api/calendar/conflicts',
                    { method: 'POST', body: JSON.stringify({ startIso, endIso }) }
                  );
                  return res.conflicts;
                }}
                onRequestScheduleInterview={(payload) =>
                  setConfirmState({
                    title: 'Create Confirmed Google Calendar Event?',
                    description:
                      'Career OS will check for duplicates and create this confirmed interview event on your primary Google Calendar.',
                    details: [
                      `Role: ${payload.jobTitle} at ${payload.company}`,
                      `Time: ${new Date(payload.startIso).toLocaleString()} (${payload.timeZone})`,
                      payload.createPrepEvent ? 'Includes 45-minute Interview Prep block before start' : 'No prep block',
                    ],
                    confirmLabel: 'Schedule Interview',
                    action: async () => {
                      const res = await apiFetch<{ duplicateDetected: boolean }>('/api/calendar/schedule-interview', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      await loadAllData();
                      notify(
                        'success',
                        res.duplicateDetected
                          ? 'Duplicate event already exists on Calendar; linked without creating a duplicate.'
                          : 'Confirmed interview scheduled on Google Calendar.'
                      );
                    },
                  })
                }
                onUpdateCalendarEvent={async (eventId, patch) => {
                  await apiFetch(`/api/calendar/events/${eventId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(patch),
                  });
                  await loadAllData();
                  notify('success', 'Interview rescheduled cleanly.');
                }}
                onRequestCancelCalendarEvent={(ev) =>
                  setConfirmState({
                    title: 'Cancel Calendar Event?',
                    description: 'Confirm cancelling this interview event and removing it from your Google Calendar.',
                    details: [`${ev.jobTitle} at ${ev.company}`, new Date(ev.startIso).toLocaleString()],
                    confirmLabel: 'Cancel Interview',
                    danger: true,
                    action: async () => {
                      await apiFetch(`/api/calendar/events/${ev.id}`, { method: 'DELETE' });
                      await loadAllData();
                      notify('success', 'Calendar event cancelled.');
                    },
                  })
                }
                onRequestSaveToDrive={handleRequestSaveToDrive}
                onRequestCreateGoogleDoc={handleRequestCreateGoogleDoc}
                onRequestTrashDriveFile={(file: DriveFileItem, trashed: boolean) =>
                  setConfirmState({
                    title: trashed ? 'Move Drive File to Trash?' : 'Restore Drive File from Trash?',
                    description: trashed
                      ? 'Confirm moving this Google Drive file to Trash.'
                      : 'Confirm restoring this Google Drive file from Trash.',
                    details: [`File: ${file.name}`, `Drive ID: ${file.id}`],
                    confirmLabel: trashed ? 'Move to Trash' : 'Restore File',
                    danger: trashed,
                    action: async () => {
                      await apiFetch(`/api/drive/files/${file.id}/${trashed ? 'trash' : 'untrash'}`, {
                        method: 'POST',
                      });
                      await loadAllData();
                      notify('success', trashed ? `Moved ${file.name} to Trash.` : `Restored ${file.name} from Trash.`);
                    },
                  })
                }
              />
            )}

            {activeTab === 'settings' && settings && (
              <SettingsView
                settings={settings}
                errors={errors}
                credentials={credentials}
                apifyRuns={apifyRuns}
                aiUsage={aiUsage}
                dbHealth={dbHealth}
                passcodeActive={passcodeActive}
                users={users}
                activeUserId={activeUserId}
                onUpdateUserWorkspace={async (userId, patch) => {
                  await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
                    method: 'PATCH',
                    body: JSON.stringify(patch),
                  });
                  await loadAllData();
                  notify('success', `Updated workspace profile for ${userId}.`);
                }}
                onToggleCredentialEnabled={async (provider, enabled) => {
                  try {
                    const res = await apiFetch<{ credentials: CredentialSummary[] }>(
                      `/api/credentials/${encodeURIComponent(provider)}/toggle`,
                      {
                        method: 'PATCH',
                        body: JSON.stringify({ enabled }),
                      }
                    );
                    setCredentials(res.credentials);
                    setProviders(await apiFetch<JobProviderInfo[]>('/api/providers'));
                    notify('success', `${provider} ${enabled ? 'enabled' : 'disabled'}.`);
                  } catch (err: any) {
                    notify('error', err.message);
                  }
                }}
                onSaveSettings={handleSaveSettings}
                onSaveCredential={handleSaveCredential}
                onTestCredential={handleTestCredential}
                onDeleteCredential={handleDeleteCredential}
                onRunApifyActor={async (actorConfigId) => {
                  try {
                    await apiFetch('/api/apify/run', {
                      method: 'POST',
                      body: JSON.stringify({ actorConfigId }),
                    });
                    await loadAllData();
                    notify('success', 'Apify actor discovery run completed.');
                  } catch (err: any) {
                    notify('error', err.message);
                  }
                }}
                onResolveError={async (id) => {
                  await apiFetch(`/api/errors/${id}/resolve`, { method: 'POST' });
                  await loadAllData();
                }}
                onSetupPasscode={async (enabled, passcode) => {
                  const res = await apiFetch<{ passcodeProtectionActive: boolean }>('/api/auth/setup-passcode', {
                    method: 'POST',
                    body: JSON.stringify({ enabled, passcode }),
                  });
                  setPasscodeActive(res.passcodeProtectionActive);
                  await loadAllData();
                  notify('success', enabled ? 'Workspace passcode lock enabled.' : 'Workspace passcode lock disabled.');
                }}
                onExportBackup={() =>
                  void apiDownloadBlob(
                    `/api/backup/export?userId=${encodeURIComponent(activeUserId)}`,
                    `career-os-backup-${activeUserId}.json`
                  ).catch((err) => notify('error', err.message))
                }
                onExportConfig={() =>
                  void apiDownloadBlob(
                    `/api/backup/export-config?userId=${encodeURIComponent(activeUserId)}`,
                    `career-os-config-${activeUserId}.json`
                  ).catch((err) => notify('error', err.message))
                }
                onOpenDisclaimer={() => setDisclaimerOpen(true)}
                onOpenSupportLegal={() => setActiveTab('support')}
                onRequestRestoreBackup={(snapshot) =>
                  setConfirmState({
                    title: 'Restore Career OS Backup?',
                    description:
                      'Restoring a backup replaces current jobs, applications, documents, and profile records inside a safe transaction.',
                    confirmLabel: 'Restore Backup',
                    danger: true,
                    action: async () => {
                      await apiFetch('/api/backup/restore', {
                        method: 'POST',
                        body: JSON.stringify(snapshot),
                      });
                      await loadAllData();
                      notify('success', 'Database backup restored cleanly.');
                    },
                  })
                }
              />
            )}

            {activeTab === 'support' && (
              <HelpSupportView
                activeUserId={activeUserId}
                onNotify={notify}
                onRefreshParent={loadAllData}
              />
            )}

            <footer className="mt-8 pt-4 pb-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-slate-500">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-700">
                  Career OS — A product by SRP AI LABS · <span className="text-slate-500 font-normal">Your career. Your opportunities. Your next move.</span>
                </div>
                <div>
                  Copyright (c) 2026 Shashank Pasikanti · Licensed under GNU AGPL-3.0 (derived from AienTech/Dossier) ·{' '}
                  <a
                    href="https://www.srpailabs.com"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#EA580C] hover:underline"
                  >
                    srpailabs.com
                  </a>{' '}
                  ·{' '}
                  <a href="mailto:support@srpailabs.com" className="text-slate-600 hover:underline">
                    support@srpailabs.com
                  </a>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('support')}
                  className="text-slate-600 hover:text-[#EA580C] font-medium"
                >
                  Help, Feedback &amp; Legal
                </button>
                <button
                  type="button"
                  onClick={() => setNoticesOpen(true)}
                  className="text-slate-600 hover:text-[#EA580C] font-medium"
                >
                  About &amp; Legal Notices
                </button>
                <button
                  type="button"
                  onClick={() => setDisclaimerOpen(true)}
                  className="text-slate-600 hover:text-[#EA580C] font-medium"
                >
                  Experimental Disclaimer
                </button>
              </div>
            </footer>
          </div>
        </main>
      </div>

      {/* Onboarding Setup Wizard */}
      {profile && settings && (
        <OnboardingWizard
          open={wizardOpen}
          profile={profile}
          settings={settings}
          credentials={credentials}
          googleOAuthStatus={googleOAuthStatus}
          onClose={() => setWizardOpen(false)}
          onComplete={async () => {
            await handleSaveSettings({ onboardingCompleted: true });
            setWizardOpen(false);
          }}
          onNavigateTab={(tab) => setActiveTab(tab as TabKey)}
          onGoogleSignIn={handleGoogleSignIn}
          onSaveProfile={handleSaveProfile}
          onSaveMarkets={handleSaveMarkets}
          onSaveCredential={handleSaveCredential}
          onTestCredential={handleTestCredential}
          onDiscoverNow={() => handleDiscover()}
          onSyncGmailAlerts={() => handleSyncGmailAlerts(false)}
          onImportResume={handleImportResume}
        />
      )}

      {/* Discreet Open Source & Legal Notices Modal (AGPL-3.0) */}
      {noticesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs text-slate-600">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">About Career OS &amp; Legal Notices</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Career OS — A product by SRP AI LABS · Your career. Your opportunities. Your next move.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoticesOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="leading-relaxed">
              <strong>Career OS is an intelligent career management platform by SRP AI LABS</strong> (
              <a
                href="https://www.srpailabs.com"
                target="_blank"
                rel="noreferrer"
                className="text-[#EA580C] underline"
              >
                https://www.srpailabs.com
              </a>
              {' '}· Support:{' '}
              <a href="mailto:support@srpailabs.com" className="text-[#EA580C] underline">
                support@srpailabs.com
              </a>
              {' '}· Repository: <code>https://github.com/shashankpasikanti/Career-OS</code>).
            </p>
            <p className="leading-relaxed">
              <strong>Copyright &amp; Open-Source Compliance:</strong> Original enhancements, product architecture,
              four-country discovery, Decision Engine, Google OAuth/Gmail engine, and tracker workflows are{' '}
              <strong>Copyright (c) 2026 Shashank Pasikanti</strong>. Career OS builds upon upstream open-source foundations
              derived from <strong>AienTech/Dossier</strong> and is licensed under the{' '}
              <strong>GNU Affero General Public License v3.0 (AGPL-3.0)</strong>. Complete attribution and third-party
              notices appear in <code>LICENSE</code>, <code>NOTICE.md</code>, <code>TERMS_OF_USE.md</code>, <code>PRIVACY.md</code>,{' '}
              <code>DATA_PROCESSING_NOTICE.md</code>, and <code>THIRD_PARTY_NOTICES.md</code>.
            </p>
            <p className="leading-relaxed">
              Career OS respects third-party Terms of Service and robots policies, avoids bypassing authentication or
              CAPTCHAs, keeps your credentials encrypted server-side with AES-256-GCM, and only reads/modifies Google
              Workspace resources under your explicit OAuth authorization. Provided on an experimental AS-IS basis without
              guarantees of employment outcomes.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setNoticesOpen(false);
                  setActiveTab('support');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
              >
                Open Full Legal &amp; Support Hub
              </button>
              <button
                type="button"
                onClick={() => setNoticesOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        loading={confirmBusy}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />

      <TestingDisclaimerModal
        open={unlocked && !loading && !needsInitialSetup && disclaimerOpen}
        requireAcknowledgement={false}
        onClose={() => setDisclaimerOpen(false)}
        onAcknowledge={() => {
          try {
            localStorage.setItem(DISCLAIMER_STORAGE_KEY, 'accepted');
          } catch {
            // ignore
          }
          setDisclaimerOpen(false);
        }}
      />
    </div>
  );
}
