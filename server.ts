import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import mammoth from 'mammoth';
import {
  analyzeRecruiterEmail,
  evaluateJobMatch,
  evaluateJobMatchDeterministic,
  extractProfileFromResume,
  generateCoverLetterDraft,
  generateInterviewPrep,
  LOW_COST_MODEL_CATALOG,
  rewriteDocumentSection,
  validateNaturalProseQuality,
} from './src/server/ai.ts';
import { runApifyActorDiscovery } from './src/server/apify.ts';
import {
  claimInitialPasscode,
  clearWorkspaceSessionCookie,
  disableStoredPasscode,
  extractRequestSessionToken,
  getAuthStatus,
  getPasscodeUserIds,
  requireLocalSessionIfEnabled,
  revokeSessionToken,
  setOrClaimPasscode,
  setWorkspaceSessionCookie,
  verifyPasscodeAndIssueToken,
  verifySessionTokenForUser,
} from './src/server/auth.ts';
import { getFriendlyGoogleOAuthError, normalizeGoogleOAuthErrorCode } from './src/lib/googleOAuthErrors.ts';
import {
  confirmPortalSubmission,
  executeScheduledTask,
  matchUnscoredJobs,
  prepareApplicationMaterials,
  processFollowUps,
  runAutoApplyCycle,
  startAutomationScheduler,
  submitApplication,
} from './src/server/automation.ts';
import {
  deleteProviderCredentials,
  getProviderSecrets,
  getProviderUsageDetails,
  listCredentialSummaries,
  saveProviderCredentials,
  testProviderConnection,
  toggleProviderCredentialEnabled,
  verifyOpenRouterModels,
} from './src/server/credentials.ts';
import {
  acceptApiKeyConsent,
  acceptLegalTerms,
  checkDatabaseHealth,
  computeDashboardAnalytics,
  createBusinessEnquiry,
  createFeedbackSubmission,
  createManualApplication,
  createSupportTicket,
  DB_ENGINE,
  dbGet,
  dbRun,
  deleteApplicationRecord,
  deleteDocumentVersion,
  deleteUploadedResume,
  ensureApplicationForJob,
  ensureUserWorkspaceSeeded,
  exportFullBackup,
  getActivityMetadataConsent,
  getAIUsageSummary,
  getApiKeyConsentStatus,
  getApplicationById,
  getAutomationSettings,
  getCareerProfile,
  getDocumentVersionById,
  getJobById,
  getLegalAcceptanceStatus,
  getProductInsightsSummary,
  getSupportTicketById,
  getUploadedResumeById,
  getUserWorkspace,
  importApplicationsBatch,
  initDatabase,
  insertEmailLog,
  insertUploadedResume,
  listActivityShareHistory,
  listApifyRuns,
  listApplicationAttempts,
  listApplications,
  listBusinessEnquiries,
  listCalendarEvents,
  listDocumentVersions,
  listDriveDocumentLinks,
  listEmailActivityAudit,
  listEmailLogs,
  listErrorLogs,
  listFeedbackSubmissions,
  listGmailSyncRuns,
  listJobSourceObservations,
  listJobSourceRuns,
  listJobsWithMatches,
  listMergeCandidates,
  listSchedules,
  listSupportTickets,
  listUploadedResumes,
  listUserWorkspaces,
  listWorkspaceAuditLogs,
  logError,
  mapEmailLogRow,
  recordJobSourceRun,
  recordProductAnalyticsEvent,
  recordWorkspaceAudit,
  renameUploadedResume,
  resolveErrorLog,
  resolveMergeCandidate,
  restoreFullBackup,
  saveAutomationSettings,
  saveCareerProfile,
  saveDocumentVersion,
  setActivityMetadataConsent,
  setPrimaryUploadedResume,
  softArchiveJobOpportunity,
  UPLOADS_DIR,
  updateApplicationFull,
  updateApplicationStatus,
  updateDocumentApproval,
  updateDocumentVersion,
  updateJobOpportunity,
  updateSupportTicketStatus,
  updateUserWorkspace,
  upsertJobMatch,
} from './src/server/db.ts';
import { LIFECYCLE_STAGE_MAP } from './src/server/decisionEngine.ts';
import {
  fetchCompanyWatchlistJobs,
  normalizeAndSaveDiscoveredJobs,
  runJobDiscovery,
  sanitizeAtsBoardToken,
  validatePublicHttpUrl,
  verifyJobUrlActive,
} from './src/server/discovery.ts';
import { exportDocumentToDocxBuffer, exportDocumentToPdfBuffer } from './src/server/exporter.ts';
import { syncGmailJobAlerts } from './src/server/gmailAlerts.ts';
import {
  buildAuthorizedRedirectUri,
  createGoogleAuthorizationUrl,
  disconnectGoogleAccount,
  getGoogleOAuthStatus,
  getValidServerGoogleAccessToken,
  GoogleOAuthError,
  handleGoogleOAuthCallback,
  resolveInstallationOAuthClient,
} from './src/server/googleOAuth.ts';
import { listJobProviders, testJobProviderConnection } from './src/server/providers.ts';
import { applyReconciliationFix, runReconciliationAudit } from './src/server/reconciliation.ts';
import { getActiveUserId, normalizeUserId, runWithUserContext } from './src/server/userContext.ts';
import {
  cancelCalendarEvent,
  checkCalendarConflicts,
  createConfirmedInterviewEvent,
  createDriveFolder,
  createGmailDraft,
  createGoogleDocFromVersion,
  downloadDriveFile,
  exportGoogleDoc,
  listDriveFiles,
  listGmailLabels,
  listGoogleCalendarEvents,
  modifyGmailMessage,
  moveDriveFile,
  readGoogleDoc,
  renameDriveFile,
  resolveAmbiguousEmailLink,
  sendGmailMessage,
  syncGmailMessages,
  trashDriveFile,
  updateConfirmedCalendarEvent,
  updateGoogleDocContent,
  uploadDocumentToDrive,
} from './src/server/workspace.ts';
import type {
  ApplicationStatus,
  BusinessEnquiryCategory,
  CompanyWatchlistAtsType,
  CompanyWatchlistItem,
  CoverLetterApproach,
  DocumentVersion,
  FeedbackCategory,
  GoogleFeatureKey,
  SupportDiagnosticsReport,
  SupportTicketCategory,
  SupportTicketStatus,
  TargetCountryCode,
} from './src/types/career.ts';

const app = express();
app.use(express.json({ limit: '12mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

function extractGoogleBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

async function resolveGoogleAccessTokenForRequest(
  req: express.Request,
  requiredScopes: string[],
  options: { allowEmptyWhenDisconnected?: boolean } = {}
): Promise<string> {
  try {
    return await getValidServerGoogleAccessToken(requiredScopes);
  } catch (err: any) {
    if (err instanceof GoogleOAuthError && (err.code === 'NOT_CONNECTED' || err.code === 'NOT_CONFIGURED')) {
      const bearer = extractGoogleBearerToken(req);
      if (bearer) return bearer;
      if (options.allowEmptyWhenDisconnected) return '';
    }
    throw err;
  }
}

function handleGoogleRouteError(res: express.Response, err: any, fallbackStatus = 400) {
  if (err instanceof GoogleOAuthError) {
    return res.status(err.statusCode || 401).json({
      error: err.message,
      code: err.code,
      oauthErrorCode: err.oauthErrorCode,
      missingScopes: err.missingScopes || [],
    });
  }
  const msg = String(err?.message || 'Google Workspace operation failed.');
  const oauthErrorCode = normalizeGoogleOAuthErrorCode('', msg);
  return res.status(fallbackStatus).json({
    error: msg,
    oauthErrorCode,
  });
}

// Public health endpoint (no user scoping required)
app.get('/api/health', async (_req, res) => {
  const dbHealth = await checkDatabaseHealth();
  res.status(dbHealth.ok ? 200 : 503).json({
    ok: dbHealth.ok,
    app: 'Career OS',
    database: dbHealth,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Multi-user workspace context isolation middleware for all /api routes
app.use('/api', async (req, res, next) => {
  try {
    const rawUser =
      (typeof req.headers['x-career-user'] === 'string' && req.headers['x-career-user']) ||
      (typeof req.query.userId === 'string' && req.query.userId) ||
      '';
    const userId = normalizeUserId(rawUser);
    const workspace = await getUserWorkspace(userId);
    if (!workspace) {
      return res.status(404).json({ error: `Workspace "${userId}" does not exist.` });
    }
    await ensureUserWorkspaceSeeded(userId);
    return runWithUserContext(userId, () => next());
  } catch (err) {
    return next(err);
  }
});

// Workspace user directory (strips private email unless caller holds verified session for that workspace)
app.get('/api/users', async (req, res, next) => {
  try {
    const [workspaces, passcodeUsers] = await Promise.all([listUserWorkspaces(), getPasscodeUserIds()]);
    const envPasscode = Boolean((process.env.CAREER_OS_PASSCODE || '').trim());
    const { token: sessionToken } = extractRequestSessionToken(req);
    const activeUser = getActiveUserId();
    res.json(
      workspaces.map((w) => {
        const hasPasscode = envPasscode || passcodeUsers.has(w.id);
        const sessionAuthed =
          !hasPasscode || (w.id === activeUser && verifySessionTokenForUser(sessionToken, w.id));
        return {
          ...w,
          email: sessionAuthed ? w.email : '',
          hasPasscode,
        };
      })
    );
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/status', async (req, res, next) => {
  try {
    const status = await getAuthStatus();
    const { token } = extractRequestSessionToken(req);
    const authenticated =
      !status.passcodeProtectionActive || verifySessionTokenForUser(token, status.activeUserId);
    res.json({ ...status, authenticated });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/claim', async (req, res) => {
  try {
    const passcode = String(req.body?.passcode || '');
    const claimed = await claimInitialPasscode(passcode);
    setWorkspaceSessionCookie(res, req, claimed.token);
    res.json({ token: claimed.token, userId: claimed.userId, status: await getAuthStatus() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/unlock', async (req, res, next) => {
  try {
    const passcode = String(req.body?.passcode || '');
    const token = await verifyPasscodeAndIssueToken(passcode);
    if (!token) {
      return res.status(401).json({ error: 'Invalid passcode.' });
    }
    setWorkspaceSessionCookie(res, req, token);
    res.json({ token, userId: getActiveUserId() });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', (req, res) => {
  const { token } = extractRequestSessionToken(req);
  revokeSessionToken(token);
  clearWorkspaceSessionCookie(res, req);
  res.json({ ok: true });
});

app.post('/api/auth/setup-passcode', requireLocalSessionIfEnabled, async (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    if (!enabled) {
      await disableStoredPasscode();
      clearWorkspaceSessionCookie(res, req);
      return res.json({ ...(await getAuthStatus()), authenticated: true });
    }
    const passcode = String(req.body?.passcode || '');
    const claimed = await setOrClaimPasscode(passcode);
    setWorkspaceSessionCookie(res, req, claimed.token);
    res.json({ ...(await getAuthStatus()), token: claimed.token, authenticated: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Google OAuth 2.0 Callback (must remain reachable prior to local session middleware because Google browser redirect carries no custom header)
app.get('/api/oauth/google/callback', async (req, res) => {
  const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  const renderPopupHtml = (payload: {
    ok: boolean;
    googleEmail?: string;
    grantedScopes?: string[];
    errorCode?: string;
    error?: string;
  }) => {
    const safeJson = JSON.stringify({
      type: 'career-os-google-oauth',
      success: payload.ok,
      googleEmail: payload.googleEmail,
      grantedScopes: payload.grantedScopes,
      errorCode: payload.errorCode,
      error: payload.error,
    }).replace(/</g, '\\u003c');
    const title = payload.ok ? 'Google Account Connected' : 'Google Connection Not Completed';
    const message = payload.ok
      ? `Connected ${payload.googleEmail || 'your Google account'} for Career OS. You can close this window.`
      : payload.error || 'Authorization could not be completed.';
    res
      .status(payload.ok ? 200 : 400)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head>
<body style="font-family:system-ui,sans-serif;padding:32px;color:#0f172a;background:#f8fafc;">
  <div style="max-width:460px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
    <h2 style="margin:0 0 8px 0;font-size:18px;">${title}</h2>
    <p id="statusMsg" style="font-size:14px;color:#475569;line-height:1.5;margin:0 0 18px 0;"></p>
    <a href="/" style="display:inline-block;padding:10px 16px;border-radius:10px;background:#ff7a45;color:#fff;text-decoration:none;font-weight:600;font-size:13px;">Return to Career OS</a>
  </div>
  <script>
    (function(){
      var data = ${safeJson};
      document.getElementById('statusMsg').textContent = ${JSON.stringify(message).replace(/</g, '\\u003c')};
      if (window.opener) {
        try { window.opener.postMessage(data, window.location.origin); } catch (e) {}
        setTimeout(function(){ window.close(); }, data.success ? 600 : 1200);
      }
    })();
  </script>
</body></html>`);
  };

  if (oauthErr) {
    const mapped = getFriendlyGoogleOAuthError(oauthErr, oauthErrDesc);
    return renderPopupHtml({
      ok: false,
      errorCode: mapped.code,
      error: mapped.userMessage,
    });
  }
  if (!code || !state) {
    return renderPopupHtml({
      ok: false,
      errorCode: 'invalid_grant',
      error: 'Google authorization response was incomplete. Please start connecting again from Career OS.',
    });
  }
  try {
    const result = await handleGoogleOAuthCallback({ code, state });
    return renderPopupHtml({
      ok: true,
      googleEmail: result.googleEmail,
      grantedScopes: result.grantedScopes,
    });
  } catch (err: any) {
    const errorCode =
      err instanceof GoogleOAuthError
        ? err.oauthErrorCode
        : normalizeGoogleOAuthErrorCode('', err?.message);
    return renderPopupHtml({
      ok: false,
      errorCode,
      error: err?.message || 'Google OAuth authorization could not be completed.',
    });
  }
});

// Safe Test Adapter submission receiver (local QA testing without external submissions)
app.post('/api/test-adapter/submit', (req, res) => {
  res.json({
    ok: true,
    adapter: 'SAFE_TEST_ADAPTER',
    receivedAt: new Date().toISOString(),
    echoTitle: req.body?.title || 'Test Application',
  });
});

// Protect all operational Career OS endpoints when local passcode protection is enabled
app.use('/api', requireLocalSessionIfEnabled);

app.get('/api/oauth/google/status', async (req, res, next) => {
  try {
    res.json(await getGoogleOAuthStatus(req));
  } catch (err) {
    next(err);
  }
});

app.post('/api/oauth/google/configure', async (req, res) => {
  try {
    const activeUser = getActiveUserId();
    const clientType = String(req.body?.clientType || 'DESKTOP').trim().toUpperCase() === 'WEB' ? 'WEB' : 'DESKTOP';
    const clientId = String(req.body?.clientId || '').trim();
    const clientSecret = String(req.body?.clientSecret || '').trim();
    if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
      return res.status(400).json({ error: 'Enter a valid Google OAuth Client ID ending in .apps.googleusercontent.com.' });
    }
    if (clientType === 'WEB' && !clientSecret) {
      return res.status(400).json({ error: 'Hosted Web Application OAuth clients require a server-side Client Secret.' });
    }
    await runWithUserContext('user-1', async () => {
      await saveProviderCredentials('GOOGLE_CLIENT', {
        clientId,
        clientSecret,
        clientType,
      });
      await testProviderConnection('GOOGLE_CLIENT');
    });
    await recordWorkspaceAudit({
      userEmail: '',
      service: 'GMAIL',
      action: 'OAUTH_CLIENT_CONFIGURED',
      targetId: activeUser,
      targetLabel: `Configured ${clientType} OAuth Client`,
      success: true,
      responseSummary: `Installation OAuth configured (${clientType})`,
    });
    res.json(await getGoogleOAuthStatus(req));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/oauth/google/start', async (req, res) => {
  try {
    const rawFeatures = Array.isArray(req.body?.features) ? req.body.features : ['GMAIL_READ'];
    const validFeatures: GoogleFeatureKey[] = ['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'GMAIL_MODIFY', 'CALENDAR', 'DRIVE_DOCS'];
    const featureKeys = rawFeatures.filter((f: string) => validFeatures.includes(f as GoogleFeatureKey)) as GoogleFeatureKey[];
    const client = await resolveInstallationOAuthClient();
    const redirectUri = buildAuthorizedRedirectUri(req, client);
    const result = await createGoogleAuthorizationUrl({
      featureKeys: featureKeys.length > 0 ? featureKeys : ['GMAIL_READ'],
      redirectUri,
      forceConsent: Boolean(req.body?.forceConsent),
      reqContext: req,
    });
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/oauth/google/disconnect', async (_req, res, next) => {
  try {
    res.json(await disconnectGoogleAccount());
  } catch (err) {
    next(err);
  }
});

app.get('/api/lifecycle', (_req, res) => {
  res.json(LIFECYCLE_STAGE_MAP);
});

app.patch('/api/users/:id', async (req, res) => {
  try {
    const activeUserId = getActiveUserId();
    if (req.params.id !== activeUserId) {
      return res.status(403).json({ error: 'Forbidden: you can only modify your active workspace.' });
    }
    const updated = await updateUserWorkspace(req.params.id, req.body || {});
    const passcodeUsers = await getPasscodeUserIds();
    const envPasscode = Boolean((process.env.CAREER_OS_PASSCODE || '').trim());
    res.json({ ...updated, hasPasscode: envPasscode || passcodeUsers.has(updated.id) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Dashboard analytics
app.get('/api/dashboard', async (_req, res, next) => {
  try {
    res.json(await computeDashboardAnalytics());
  } catch (err) {
    next(err);
  }
});

// AI Model Catalog, Verification, & Usage Telemetry (Phases 30-31)
app.get('/api/ai/models', async (req, res, next) => {
  try {
    let openRouterVerification: { ok: boolean; callableIds: string[]; error?: string } | null = null;
    if (req.query.verifyOpenRouter === '1') {
      openRouterVerification = await verifyOpenRouterModels();
    }
    res.json({
      catalog: LOW_COST_MODEL_CATALOG,
      openRouterVerification,
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/ai/usage', async (_req, res, next) => {
  try {
    res.json(await getAIUsageSummary());
  } catch (err) {
    next(err);
  }
});

// Four-Country Markets & Provider Registry
app.get('/api/markets', async (_req, res, next) => {
  try {
    const settings = await getAutomationSettings();
    res.json(settings.markets);
  } catch (err) {
    next(err);
  }
});

app.put('/api/markets', async (req, res, next) => {
  try {
    const markets = Array.isArray(req.body?.markets) ? req.body.markets : req.body;
    if (!Array.isArray(markets)) {
      return res.status(400).json({ error: 'Expected markets array.' });
    }
    const updated = await saveAutomationSettings({ markets });
    res.json(updated.markets);
  } catch (err) {
    next(err);
  }
});

app.get('/api/providers', async (_req, res, next) => {
  try {
    res.json(await listJobProviders());
  } catch (err) {
    next(err);
  }
});

app.post('/api/providers/:id/toggle', async (req, res) => {
  try {
    const providerId = String(req.params.id || '').toUpperCase().trim();
    const settings = await getAutomationSettings();
    const current = new Set(settings.enabledProviders || []);
    const desired = typeof req.body?.enabled === 'boolean' ? Boolean(req.body.enabled) : !current.has(providerId);
    if (desired) current.add(providerId);
    else current.delete(providerId);
    const updated = await saveAutomationSettings({ enabledProviders: Array.from(current) });
    res.json({ settings: updated, providers: await listJobProviders() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/providers/:id/test', async (req, res, next) => {
  try {
    const result = await testJobProviderConnection(req.params.id);
    res.json({ result, providers: await listJobProviders() });
  } catch (err) {
    next(err);
  }
});

// Company Career Watchlist (Greenhouse / Lever / Ashby / RSS)
app.get('/api/watchlist', async (_req, res, next) => {
  try {
    const settings = await getAutomationSettings();
    res.json(settings.companyWatchlist || []);
  } catch (err) {
    next(err);
  }
});

app.post('/api/watchlist', async (req, res) => {
  try {
    const companyName = String(req.body?.companyName || '').trim();
    const atsTypeRaw = String(req.body?.atsType || 'GREENHOUSE').toUpperCase().trim();
    const validAts: CompanyWatchlistAtsType[] = ['GREENHOUSE', 'LEVER', 'ASHBY', 'RSS'];
    if (!validAts.includes(atsTypeRaw as CompanyWatchlistAtsType)) {
      return res.status(400).json({ error: 'Unsupported ATS type. Choose GREENHOUSE, LEVER, ASHBY, or RSS.' });
    }
    const atsType = atsTypeRaw as CompanyWatchlistAtsType;
    const rawToken = String(req.body?.boardToken || '').trim();
    if (!companyName || !rawToken) {
      return res.status(400).json({ error: 'Company name and board token or RSS URL are required.' });
    }
    let boardToken = rawToken;
    if (atsType === 'RSS') {
      validatePublicHttpUrl(rawToken);
    } else {
      boardToken = sanitizeAtsBoardToken(rawToken);
    }
    const allowedCodes: TargetCountryCode[] = ['IN', 'MY', 'SG', 'AU'];
    const requestedCountries = Array.isArray(req.body?.countryCodes)
      ? req.body.countryCodes.filter((c: unknown): c is TargetCountryCode => allowedCodes.includes(String(c) as TargetCountryCode))
      : [];

    const settings = await getAutomationSettings();
    const current = settings.companyWatchlist || [];
    const newItem: CompanyWatchlistItem = {
      id: `wl-${crypto.randomBytes(5).toString('hex')}`,
      companyName,
      atsType,
      boardToken,
      countryCodes: requestedCountries.length > 0 ? requestedCountries : ['IN', 'MY', 'SG', 'AU'],
      enabled: req.body?.enabled !== false,
      lastCheckedAt: null,
      lastJobCount: 0,
      lastError: '',
    };
    const nextEnabledProviders = Array.from(new Set([...(settings.enabledProviders || []), 'COMPANY_WATCHLIST']));
    const updated = await saveAutomationSettings({
      companyWatchlist: [...current, newItem],
      enabledProviders: nextEnabledProviders,
    });
    res.status(201).json({ item: newItem, watchlist: updated.companyWatchlist || [] });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/watchlist/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    const settings = await getAutomationSettings();
    const list = settings.companyWatchlist || [];
    const idx = list.findIndex((w) => w.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Watchlist company not found.' });
    const nextList = [...list];
    nextList[idx] = {
      ...nextList[idx],
      ...(typeof req.body?.enabled === 'boolean' ? { enabled: req.body.enabled } : {}),
      ...(typeof req.body?.companyName === 'string' && req.body.companyName.trim()
        ? { companyName: req.body.companyName.trim() }
        : {}),
      ...(Array.isArray(req.body?.countryCodes) ? { countryCodes: req.body.countryCodes } : {}),
    };
    const updated = await saveAutomationSettings({ companyWatchlist: nextList });
    res.json({ item: nextList[idx], watchlist: updated.companyWatchlist || [] });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/watchlist/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    const settings = await getAutomationSettings();
    const nextList = (settings.companyWatchlist || []).filter((w) => w.id !== id);
    const updated = await saveAutomationSettings({ companyWatchlist: nextList });
    res.json({ watchlist: updated.companyWatchlist || [] });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/watchlist/check', async (_req, res) => {
  try {
    const settings = await getAutomationSettings();
    const enabledCodes = settings.markets.filter((m) => m.enabled).map((m) => m.countryCode);
    const startedAt = new Date().toISOString();
    const wlRes = await fetchCompanyWatchlistJobs(settings.companyWatchlist || [], enabledCodes, true);
    const runRec = await recordJobSourceRun({
      providerId: 'COMPANY_WATCHLIST',
      originalSource: 'Company Career Watchlist',
      collectionMethod: 'COMPANY_CAREER_FEED',
      targetCountry: enabledCodes.join(','),
      querySummary: `Manual watchlist check (${wlRes.checkedCount} boards)`,
      status: wlRes.errors.length > 0 && wlRes.jobs.length === 0 ? 'ERROR' : 'OK',
      requestsMade: wlRes.checkedCount,
      retrievedCount: wlRes.jobs.length,
      savedCount: 0,
      duplicateCount: 0,
      expiredCount: 0,
      rejectedCount: 0,
      estimatedCostUsd: 0,
      errorMessage: wlRes.errors.join('; ').slice(0, 280),
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    const saved = await normalizeAndSaveDiscoveredJobs(wlRes.jobs, enabledCodes, { sourceRunId: runRec.id });
    const userId = getActiveUserId();
    await dbRun(
      'UPDATE job_source_runs SET saved_count = ?, duplicate_count = ?, expired_count = ?, rejected_count = ? WHERE id = ? AND user_id = ?',
      [saved.inserted, saved.duplicatesSkipped, saved.expiredFiltered, saved.outsideMarketFiltered, runRec.id, userId]
    );
    res.json({
      checkedCount: wlRes.checkedCount,
      fetched: wlRes.jobs.length,
      inserted: saved.inserted,
      duplicatesSkipped: saved.duplicatesSkipped,
      outsideMarketFiltered: saved.outsideMarketFiltered,
      errors: wlRes.errors,
      watchlist: wlRes.updatedWatchlist,
      insertedJobs: saved.insertedJobs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Watchlist check failed.' });
  }
});

// Source Intelligence, Merge Candidates & Reconciliation Engine
app.get('/api/sources/runs', async (_req, res, next) => {
  try {
    res.json(await listJobSourceRuns(60));
  } catch (err) {
    next(err);
  }
});

app.get('/api/sources/merge-candidates', async (_req, res, next) => {
  try {
    res.json(await listMergeCandidates());
  } catch (err) {
    next(err);
  }
});

app.post('/api/sources/merge-candidates/:id/resolve', async (req, res) => {
  try {
    const decision = req.body?.decision === 'KEPT_SEPARATE' ? 'KEPT_SEPARATE' : 'MERGED';
    await resolveMergeCandidate(Number(req.params.id), decision);
    res.json({ ok: true, candidates: await listMergeCandidates() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/reconciliation/audit', async (_req, res, next) => {
  try {
    res.json(await runReconciliationAudit());
  } catch (err) {
    next(err);
  }
});

app.post('/api/reconciliation/fix', async (req, res) => {
  try {
    const issueId = String(req.body?.issueId || '');
    const action = typeof req.body?.action === 'string' ? req.body.action : undefined;
    const result = await applyReconciliationFix(issueId, action);
    res.json({ ...result, audit: await runReconciliationAudit() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Encrypted Server-Side API Key Integrations (never returns plaintext keys)
app.get('/api/credentials', async (_req, res, next) => {
  try {
    res.json(await listCredentialSummaries());
  } catch (err) {
    next(err);
  }
});

app.put('/api/credentials/:provider', async (req, res) => {
  try {
    const saved = await saveProviderCredentials(req.params.provider.toUpperCase(), req.body || {});
    res.json(saved);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/credentials/:provider', async (req, res, next) => {
  try {
    await deleteProviderCredentials(req.params.provider.toUpperCase());
    res.json(await listCredentialSummaries());
  } catch (err) {
    next(err);
  }
});

app.post('/api/credentials/:provider/test', async (req, res, next) => {
  try {
    const result = await testProviderConnection(req.params.provider.toUpperCase());
    res.json({ result, credentials: await listCredentialSummaries() });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/credentials/:provider/toggle', async (req, res) => {
  try {
    const credential = await toggleProviderCredentialEnabled(
      req.params.provider.toUpperCase(),
      Boolean(req.body?.enabled)
    );
    res.json({ credential, credentials: await listCredentialSummaries() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/credentials/:provider/usage', async (req, res) => {
  try {
    res.json(await getProviderUsageDetails(req.params.provider.toUpperCase()));
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// Apify Actors & Run History
app.get('/api/apify/runs', async (_req, res, next) => {
  try {
    res.json(await listApifyRuns());
  } catch (err) {
    next(err);
  }
});

app.post('/api/apify/run', async (req, res) => {
  try {
    const actorConfigId = typeof req.body?.actorConfigId === 'string' ? req.body.actorConfigId : undefined;
    const runs = await runApifyActorDiscovery(actorConfigId);
    res.json({ runs });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Career Profile & Persistent PDF/DOC/DOCX Resume Upload + Extraction
app.get('/api/profile', async (_req, res, next) => {
  try {
    res.json(await getCareerProfile());
  } catch (err) {
    next(err);
  }
});

app.put('/api/profile', async (req, res) => {
  try {
    const updated = await saveCareerProfile(req.body || {});
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/resumes', async (_req, res, next) => {
  try {
    res.json(await listUploadedResumes());
  } catch (err) {
    next(err);
  }
});

app.post('/api/profile/import-resume', upload.single('resume'), async (req, res) => {
  try {
    const file = req.file;
    const rawTextInput = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
    const settings = await getAutomationSettings();

    let rawText = rawTextInput;
    let pdfBase64: string | undefined;
    let uploadedRecord = null;

    if (file) {
      if (file.size === 0) {
        return res.status(400).json({ error: 'Uploaded file is empty (0 bytes).' });
      }
      const lowerName = file.originalname.toLowerCase();
      const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const safeFileName = `${Date.now()}-${path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]+/g, '_')}`;
      const baseUploadsDir = path.resolve(UPLOADS_DIR);
      const diskPath = path.resolve(baseUploadsDir, safeFileName);
      if (!diskPath.startsWith(baseUploadsDir + path.sep)) {
        return res.status(400).json({ error: 'Invalid upload filename.' });
      }
      fs.writeFileSync(diskPath, file.buffer);

      if (lowerName.endsWith('.pdf') || file.mimetype === 'application/pdf') {
        pdfBase64 = file.buffer.toString('base64');
      } else if (
        lowerName.endsWith('.docx') ||
        file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        rawText = result.value || '';
      } else if (lowerName.endsWith('.doc') || file.mimetype === 'application/msword') {
        const printable = file.buffer
          .toString('latin1')
          .replace(/[^\x20-\x7E\r\n]+/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        rawText = printable.slice(0, 35000);
        if (rawText.length < 120) {
          const ocr = await getProviderSecrets('OCR');
          if (ocr.endpoint && ocr.apiKey) {
            const fd = new FormData();
            fd.append('file', new Blob([new Uint8Array(file.buffer)]), file.originalname);
            const ocrRes = await fetch(ocr.endpoint, {
              method: 'POST',
              headers: { Authorization: `Bearer ${ocr.apiKey}` },
              body: fd,
            });
            if (ocrRes.ok) {
              const ocrJson = (await ocrRes.json()) as { text?: string };
              if (ocrJson.text) rawText = ocrJson.text;
            }
          }
        }
      } else if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
        rawText = file.buffer.toString('utf-8');
      } else {
        fs.unlinkSync(diskPath);
        return res.status(400).json({ error: 'Unsupported file format. Please upload PDF, DOC, DOCX, TXT, or Markdown.' });
      }

      uploadedRecord = await insertUploadedResume({
        originalFilename: file.originalname,
        mimeType: file.mimetype || 'application/octet-stream',
        fileSize: file.size,
        sha256,
        storagePath: diskPath,
        extractionStatus: 'PENDING',
        extractionError: '',
        isPrimaryBase: true,
      });
    }

    if (!pdfBase64 && !rawText.trim()) {
      return res.status(400).json({ error: 'Please provide a PDF/DOC/DOCX resume file or paste resume text.' });
    }

    try {
      const extracted = await extractProfileFromResume({
        rawText,
        pdfBase64,
        model: settings.aiModels.resumeGeneration,
      });

      if (uploadedRecord) {
        const userId = getActiveUserId();
        await dbRun('UPDATE uploaded_resumes SET extraction_status = ? WHERE id = ? AND user_id = ?', [
          'EXTRACTED',
          uploadedRecord.id,
          userId,
        ]);
        uploadedRecord.extractionStatus = 'EXTRACTED';
      }

      const saved = await saveCareerProfile(extracted);
      res.json({ profile: saved, uploadedResume: uploadedRecord, requiresVerification: true });
    } catch (extractErr: any) {
      if (uploadedRecord) {
        const userId = getActiveUserId();
        await dbRun(
          'UPDATE uploaded_resumes SET extraction_status = ?, extraction_error = ? WHERE id = ? AND user_id = ?',
          ['FAILED', extractErr.message || 'Extraction error', uploadedRecord.id, userId]
        );
      }
      throw extractErr;
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Resume import failed.' });
  }
});

// Jobs Discovery, Provenance, Freshness & AI Matching
app.get('/api/jobs', async (_req, res, next) => {
  try {
    res.json(await listJobsWithMatches());
  } catch (err) {
    next(err);
  }
});

app.get('/api/jobs/:id/observations', async (req, res, next) => {
  try {
    res.json(await listJobSourceObservations(Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

app.patch('/api/jobs/:id', async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    if (req.body?.applyUrl) {
      validatePublicHttpUrl(String(req.body.applyUrl));
    }
    const updated = await updateJobOpportunity(jobId, req.body || {});
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/jobs/:id', async (req, res) => {
  try {
    const result = await softArchiveJobOpportunity(Number(req.params.id));
    res.json(result);
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/jobs/:id/check-freshness', async (req, res) => {
  try {
    const updated = await verifyJobUrlActive(Number(req.params.id));
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/jobs/discover', async (req, res) => {
  const startedAt = Date.now();
  try {
    const providers = Array.isArray(req.body?.providers) ? req.body.providers : undefined;
    const countries = Array.isArray(req.body?.countries) ? req.body.countries : undefined;
    const result = await runJobDiscovery(providers, countries);
    void recordProductAnalyticsEvent({
      eventName: 'DISCOVERY_RUN',
      featureKey: 'job_discovery',
      durationMs: Date.now() - startedAt,
      status: 'OK',
    }).catch(() => undefined);
    res.json(result);
  } catch (err: any) {
    void recordProductAnalyticsEvent({
      eventName: 'DISCOVERY_RUN',
      featureKey: 'job_discovery',
      durationMs: Date.now() - startedAt,
      status: 'ERROR',
      errorCategory: 'DISCOVERY_ERROR',
    }).catch(() => undefined);
    res.status(500).json({ error: err.message || 'Job discovery failed.' });
  }
});

app.post('/api/jobs/:id/match', async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const job = await getJobById(jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    const profile = await getCareerProfile();
    const settings = await getAutomationSettings();

    const matchResult = await evaluateJobMatch(profile, job, settings.aiModels.jobMatching);
    const saved = await upsertJobMatch(jobId, matchResult);
    if (saved.overallScore >= settings.minMatchScore && saved.shortlistTier !== 'NOT_SHORTLISTED' && !job.applicationId) {
      await ensureApplicationForJob(jobId, 'MATCHED', `Evaluated at ${saved.overallScore}/100 (${saved.shortlistTier}).`);
    }
    res.json(await getJobById(jobId));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Match evaluation failed.' });
  }
});

app.post('/api/jobs/:id/quick-match', async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const job = await getJobById(jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    const profile = await getCareerProfile();
    const settings = await getAutomationSettings();

    const matchResult = evaluateJobMatchDeterministic(profile, job, settings.shortlistThresholds);
    const saved = await upsertJobMatch(jobId, matchResult);
    if (saved.overallScore >= settings.minMatchScore && saved.shortlistTier !== 'NOT_SHORTLISTED' && !job.applicationId) {
      await ensureApplicationForJob(
        jobId,
        'MATCHED',
        `Quick Skill Match preview scored ${saved.overallScore}/100 (${saved.shortlistTier}).`
      );
    }
    res.json(await getJobById(jobId));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Quick skill match failed.' });
  }
});

app.post('/api/jobs/match-batch', async (req, res) => {
  try {
    const limit = Math.min(12, Math.max(1, Number(req.body?.limit || 5)));
    const result = await matchUnscoredJobs(limit);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Batch matching failed.' });
  }
});

app.post('/api/jobs/:id/prepare', async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const templateName = typeof req.body?.templateName === 'string' ? req.body.templateName : undefined;
    const appRecord = await prepareApplicationMaterials(jobId, templateName);
    res.json(appRecord);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Application preparation failed.' });
  }
});

// Applications Tracker & Auto-Apply
app.get('/api/applications', async (_req, res, next) => {
  try {
    res.json(await listApplications());
  } catch (err) {
    next(err);
  }
});

app.get('/api/applications/:id/attempts', async (req, res, next) => {
  try {
    res.json(await listApplicationAttempts(Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

app.get('/api/applications/export.csv', async (_req, res, next) => {
  try {
    const apps = await listApplications();
    const headers = [
      'ID',
      'Job Title',
      'Company',
      'Country',
      'Location',
      'Discovery Method',
      'Source',
      'Match Score',
      'Status',
      'Outcome',
      'Date Discovered',
      'Date Applied',
      'Time Zone',
      'Confirmation',
      'Next Follow-Up',
      'Interview Date',
      'Apply URL',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...apps.map((a) =>
        [
          a.id,
          a.job?.title || '',
          a.job?.company || '',
          a.job?.countryCode || '',
          a.job?.location || '',
          a.discoveryMethod || a.job?.collectionMethod || '',
          a.job?.source || '',
          a.matchScore ?? '',
          a.status,
          a.submissionOutcome,
          a.dateDiscovered,
          a.dateApplied || '',
          a.timeZone,
          a.submissionConfirmation,
          a.nextFollowUpDate || '',
          a.interviewDate || '',
          a.job?.applyUrl || '',
        ]
          .map(esc)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="career-os-applications.csv"');
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

app.post('/api/applications', async (req, res) => {
  try {
    const jobId = Number(req.body?.jobId);
    const status = (req.body?.status || 'SHORTLISTED') as ApplicationStatus;
    const created = await ensureApplicationForJob(jobId, status, req.body?.summary || 'Created from job discovery.');
    res.json(created);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/applications/manual', async (req, res) => {
  try {
    const created = await createManualApplication(req.body || {});
    res.json(created);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/applications/import', async (req, res) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'Provide at least one application row to import.' });
    }
    const result = await importApplicationsBatch(rows);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/applications/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const current = await getApplicationById(id);
    if (!current) return res.status(404).json({ error: 'Application not found.' });
    const nextStatus = (req.body?.status || current.status) as ApplicationStatus;
    const updated = await updateApplicationStatus(id, nextStatus, req.body?.summary || `Updated status to ${nextStatus}`, {
      notes: req.body?.notes,
      nextFollowUpDate: req.body?.nextFollowUpDate,
      interviewDate: req.body?.interviewDate,
      offerDate: req.body?.offerDate,
      submissionConfirmation: req.body?.submissionConfirmation,
      applicationEmailSubject: req.body?.applicationEmailSubject,
      applicationEmailBody: req.body?.applicationEmailBody,
    });
    void recordProductAnalyticsEvent({
      eventName: 'TRACKER_ACTION',
      featureKey: 'application_tracker',
      status: 'OK',
    }).catch(() => undefined);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/applications/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (req.body?.applyUrl) {
      validatePublicHttpUrl(String(req.body.applyUrl));
    }
    const updated = await updateApplicationFull(id, req.body || {});
    void recordProductAnalyticsEvent({
      eventName: 'TRACKER_ACTION',
      featureKey: 'application_tracker',
      status: 'OK',
    }).catch(() => undefined);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/applications/:id', async (req, res) => {
  try {
    const result = await deleteApplicationRecord(Number(req.params.id));
    res.json(result);
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/applications/:id/submit', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const googleAccessToken = await resolveGoogleAccessTokenForRequest(
      req,
      ['https://www.googleapis.com/auth/gmail.send'],
      { allowEmptyWhenDisconnected: true }
    );
    const body = req.body || {};
    const updated = await submitApplication(id, {
      googleAccessToken,
      isAutomated: false,
      simulateTimeout: Boolean(body.simulateTimeout),
      recipientEmail: typeof body.recipientEmail === 'string' ? body.recipientEmail : undefined,
      subject: typeof body.subject === 'string' ? body.subject : undefined,
      body: typeof body.body === 'string' ? body.body : undefined,
      attachResume: body.attachResume !== undefined ? Boolean(body.attachResume) : undefined,
      attachCoverLetter: body.attachCoverLetter !== undefined ? Boolean(body.attachCoverLetter) : undefined,
      attachmentFormat: body.attachmentFormat === 'docx' ? 'docx' : 'pdf',
      threadId: typeof body.threadId === 'string' ? body.threadId : undefined,
      inReplyTo: typeof body.inReplyTo === 'string' ? body.inReplyTo : undefined,
      confirmedByUser: Boolean(body.confirmedByUser),
    });
    res.json(updated);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/applications/:id/confirm-portal', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const updated = await confirmPortalSubmission({
      applicationId: id,
      portalConfirmationId: typeof req.body?.portalConfirmationId === 'string' ? req.body.portalConfirmationId : '',
      portalUrl: typeof req.body?.portalUrl === 'string' ? req.body.portalUrl : '',
      notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
    });
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/applications/:id/interview-prep', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const application = await getApplicationById(id);
    if (!application) return res.status(404).json({ error: 'Application not found.' });
    const profile = await getCareerProfile();
    const settings = await getAutomationSettings();
    const prep = await generateInterviewPrep({
      profile,
      application,
      model: settings.aiModels.interviewPreparation,
    });
    res.json(prep);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/automation/run-auto-apply', async (req, res) => {
  try {
    const googleAccessToken = await resolveGoogleAccessTokenForRequest(
      req,
      ['https://www.googleapis.com/auth/gmail.send'],
      { allowEmptyWhenDisconnected: true }
    );
    const result = await runAutoApplyCycle(googleAccessToken);
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 500);
  }
});

app.post('/api/automation/run-follow-ups', async (req, res) => {
  try {
    const googleAccessToken = await resolveGoogleAccessTokenForRequest(
      req,
      ['https://www.googleapis.com/auth/gmail.send'],
      { allowEmptyWhenDisconnected: true }
    );
    const result = await processFollowUps(googleAccessToken);
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 500);
  }
});

// Documents, Natural Prose Editor, Cover Letter Studio & Exports (Phases 29 & 35)
app.get('/api/documents', async (req, res, next) => {
  try {
    const jobId = req.query.jobId ? Number(req.query.jobId) : undefined;
    res.json(await listDocumentVersions(jobId));
  } catch (err) {
    next(err);
  }
});

app.post('/api/documents', async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.docType || !body.title || !body.contentMarkdown) {
      return res.status(400).json({ error: 'docType, title, and contentMarkdown are required.' });
    }
    const saved = await saveDocumentVersion({
      applicationId: body.applicationId ?? null,
      jobId: body.jobId ?? null,
      docType: body.docType,
      templateName: body.templateName || 'Modern Executive',
      title: String(body.title),
      contentMarkdown: String(body.contentMarkdown),
      keywordsUsed: Array.isArray(body.keywordsUsed) ? body.keywordsUsed : [],
      aiProvider: body.aiProvider || '',
      aiModel: body.aiModel || '',
      approvalStatus: body.approvalStatus || 'DRAFT',
      countryStyle: body.countryStyle || 'SG',
      writingApproach: body.writingApproach || 'STANDARD_PROFESSIONAL',
      parentVersionId: body.parentVersionId ?? null,
    });
    if (saved.applicationId) {
      const userId = getActiveUserId();
      if (saved.docType === 'TAILORED_RESUME') {
        await dbRun('UPDATE applications SET tailored_resume_id = ?, last_updated_at = ? WHERE id = ? AND user_id = ?', [
          saved.id,
          new Date().toISOString(),
          saved.applicationId,
          userId,
        ]);
      } else if (saved.docType === 'COVER_LETTER') {
        await dbRun('UPDATE applications SET cover_letter_id = ?, last_updated_at = ? WHERE id = ? AND user_id = ?', [
          saved.id,
          new Date().toISOString(),
          saved.applicationId,
          userId,
        ]);
      }
    }
    res.json(saved);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/documents/:id', async (req, res, next) => {
  try {
    const doc = await getDocumentVersionById(Number(req.params.id));
    if (!doc) return res.status(404).json({ error: 'Document version not found.' });
    res.json(doc);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/resumes/:id', async (req, res) => {
  try {
    const updated = await renameUploadedResume(Number(req.params.id), String(req.body?.originalFilename || ''));
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/resumes/:id/primary', async (req, res) => {
  try {
    const updated = await setPrimaryUploadedResume(Number(req.params.id));
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/resumes/:id', async (req, res) => {
  try {
    const existing = await getUploadedResumeById(Number(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Uploaded resume not found.' });
    const resDel = await deleteUploadedResume(existing.id);
    const resolvedBase = path.resolve(UPLOADS_DIR);
    const resolvedTarget = path.resolve(resDel.storagePath || '');
    if (resolvedTarget.startsWith(resolvedBase + path.sep) && fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget);
    }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/documents/:id', async (req, res) => {
  try {
    const updated = await updateDocumentVersion(Number(req.params.id), req.body || {});
    void recordProductAnalyticsEvent({
      eventName: updated.docType === 'COVER_LETTER' ? 'COVER_LETTER_ACTION' : 'RESUME_STUDIO_ACTION',
      featureKey: updated.docType === 'COVER_LETTER' ? 'cover_letter_studio' : 'resume_studio',
      status: 'OK',
    }).catch(() => undefined);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/documents/:id', async (req, res) => {
  try {
    res.json(await deleteDocumentVersion(Number(req.params.id)));
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.patch('/api/documents/:id/approval', async (req, res) => {
  try {
    const status = req.body?.approvalStatus;
    if (!['DRAFT', 'APPROVED', 'ARCHIVED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid approvalStatus.' });
    }
    const updated = await updateDocumentApproval(Number(req.params.id), status);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/documents/:id/validate', async (req, res) => {
  try {
    const doc = await getDocumentVersionById(Number(req.params.id));
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    const profile = await getCareerProfile();
    const job = doc.jobId ? await getJobById(doc.jobId) : null;
    const text = typeof req.body?.contentMarkdown === 'string' ? req.body.contentMarkdown : doc.contentMarkdown;
    const check = validateNaturalProseQuality({
      text,
      candidateName: profile.fullName,
      targetCompany: job?.company,
      targetRole: job?.title,
      isCoverLetter: doc.docType === 'COVER_LETTER',
    });
    res.json(check);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/documents/:id/rewrite-section', async (req, res) => {
  try {
    const doc = await getDocumentVersionById(Number(req.params.id));
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    const profile = await getCareerProfile();
    const settings = await getAutomationSettings();
    const job = doc.jobId ? await getJobById(doc.jobId) : null;
    const result = await rewriteDocumentSection({
      docType: doc.docType,
      fullMarkdown: String(req.body?.fullMarkdown || doc.contentMarkdown),
      selectedText: String(req.body?.selectedText || ''),
      actionType: req.body?.actionType || 'MORE_NATURAL',
      customInstruction: req.body?.customInstruction,
      profile,
      job,
      model: doc.docType === 'COVER_LETTER' ? settings.aiModels.coverLetterGeneration : settings.aiModels.resumeGeneration,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/cover-letters/generate', async (req, res) => {
  try {
    const jobId = Number(req.body?.jobId);
    const job = await getJobById(jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    const profile = await getCareerProfile();
    const settings = await getAutomationSettings();
    const countryStyle = String(req.body?.countryStyle || job.countryCode || 'SG');
    const writingApproach = (req.body?.writingApproach || 'STANDARD_PROFESSIONAL') as CoverLetterApproach;

    const draft = await generateCoverLetterDraft({
      profile,
      job,
      match: job.match,
      countryStyle,
      writingApproach,
      model: settings.aiModels.coverLetterGeneration,
    });

    const appRecord = job.applicationId ? await getApplicationById(job.applicationId) : null;
    const saved = await saveDocumentVersion({
      applicationId: appRecord?.id ?? null,
      jobId: job.id,
      docType: 'COVER_LETTER',
      templateName: 'Business Letter',
      title: draft.title,
      contentMarkdown: draft.coverLetterMarkdown,
      keywordsUsed: draft.keywordsUsed,
      aiProvider: draft.aiProvider,
      aiModel: draft.aiModel,
      countryStyle,
      writingApproach,
    });

    if (appRecord) {
      const userId = getActiveUserId();
      await dbRun('UPDATE applications SET cover_letter_id = ?, last_updated_at = ? WHERE id = ? AND user_id = ?', [
        saved.id,
        new Date().toISOString(),
        appRecord.id,
        userId,
      ]);
    }

    res.json({ document: saved, qualityCheck: draft.qualityCheck });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/documents/:id/download', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const doc = await getDocumentVersionById(id);
    if (!doc) return res.status(404).json({ error: 'Document version not found.' });

    const format = String(req.query.format || 'pdf').toLowerCase();
    const safeName = doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);

    if (format === 'docx') {
      const buf = await exportDocumentToDocxBuffer(doc);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}_v${doc.versionNumber}.docx"`);
      return res.send(buf);
    }

    if (format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}_v${doc.versionNumber}.md"`);
      return res.send(doc.contentMarkdown);
    }

    const pdfBuf = await exportDocumentToPdfBuffer(doc);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_v${doc.versionNumber}.pdf"`);
    return res.send(pdfBuf);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Gmail Job Alert Intelligence, Mailbox Management & Google Calendar Automation
app.get('/api/emails', async (_req, res, next) => {
  try {
    res.json(await listEmailLogs());
  } catch (err) {
    next(err);
  }
});

app.post('/api/emails/:id/link-application', async (req, res) => {
  try {
    const emailId = Number(req.params.id);
    const applicationId = req.body?.applicationId ? Number(req.body.applicationId) : null;
    const updated = await resolveAmbiguousEmailLink(emailId, applicationId);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/emails/:id/reclassify', async (req, res) => {
  try {
    const emailId = Number(req.params.id);
    const classification = String(req.body?.classification || 'OTHER');
    const applicationId = req.body?.applicationId !== undefined ? (req.body.applicationId ? Number(req.body.applicationId) : null) : undefined;
    const userId = getActiveUserId();
    await dbRun(
      `UPDATE email_logs SET classification = ?, application_id = COALESCE(?, application_id), needs_confirmation = ? WHERE id = ? AND user_id = ?`,
      [classification, applicationId ?? null, DB_ENGINE === 'postgres' ? false : 0, emailId, userId]
    );
    const updatedRow = await dbGet('SELECT * FROM email_logs WHERE id = ? AND user_id = ?', [emailId, userId]);
    if (!updatedRow) return res.status(404).json({ error: 'Email log not found.' });
    res.json(mapEmailLogRow(updatedRow));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/gmail/alerts/runs', async (_req, res, next) => {
  try {
    res.json(await listGmailSyncRuns());
  } catch (err) {
    next(err);
  }
});

app.post('/api/gmail/alerts/sync', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.readonly']);
    const fullRescan = Boolean(req.body?.fullRescan);
    const run = await syncGmailJobAlerts(token, { fullRescan });
    res.json(run);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/gmail/sync', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.readonly']);
    const result = await syncGmailMessages(token);
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.get('/api/gmail/labels', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.readonly']);
    res.json(await listGmailLabels(token));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/gmail/messages/:id/modify', async (req, res) => {
  try {
    const settings = await getAutomationSettings();
    const { operation, labelId, confirmedByUser } = req.body || {};
    if (String(operation || '').toUpperCase() === 'DELETE') {
      return res.status(403).json({
        error: 'Permanent Gmail message deletion is disabled in Career OS to protect your mailbox.',
      });
    }
    if (operation === 'TRASH') {
      if (!settings.workspaceApprovals.allowTrashActions && confirmedByUser !== true) {
        return res.status(403).json({
          error: 'Moving emails to Trash requires explicit confirmation and Trash approval enabled.',
        });
      }
      if (confirmedByUser !== true) {
        return res.status(400).json({
          error: 'Explicit user confirmation is required before moving a Gmail message to Trash.',
        });
      }
    } else if (!settings.workspaceApprovals.allowMailboxOrganization) {
      return res.status(403).json({
        error: 'Mailbox label & read/archive actions are currently disabled in Workspace Action Approvals.',
      });
    }
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.modify']);
    const result = await modifyGmailMessage({
      accessToken: token,
      messageId: req.params.id,
      operation,
      labelId,
    });
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/gmail/send', async (req, res) => {
  try {
    const settings = await getAutomationSettings();
    const {
      to,
      cc,
      bcc,
      subject,
      body,
      threadId,
      inReplyTo,
      applicationId,
      classification,
      attachmentDocIds,
      attachmentFormat,
      confirmedByUser,
    } = req.body || {};
    if (confirmedByUser !== true && !settings.workspaceApprovals.allowPreAuthorizedSending) {
      return res.status(400).json({
        error: 'Explicit user confirmation is required before sending an email via Gmail.',
      });
    }
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.send']);
    if (!to || !subject || !body) {
      return res.status(400).json({ error: 'Recipient, subject, and body are required.' });
    }
    const fmt = attachmentFormat === 'docx' ? 'docx' : 'pdf';
    const attachedDocs: Array<{ doc: DocumentVersion; format: 'pdf' | 'docx' }> = [];
    if (Array.isArray(attachmentDocIds)) {
      for (const docId of attachmentDocIds) {
        const d = await getDocumentVersionById(Number(docId));
        if (d) attachedDocs.push({ doc: d, format: fmt });
      }
    }
    const linkedAppId = applicationId ? Number(applicationId) : null;
    const sent = await sendGmailMessage({
      accessToken: token,
      to: String(to),
      cc: cc ? String(cc) : undefined,
      bcc: bcc ? String(bcc) : undefined,
      subject: String(subject),
      body: String(body),
      threadId: threadId ? String(threadId) : undefined,
      inReplyTo: inReplyTo ? String(inReplyTo) : undefined,
      applicationId: linkedAppId,
      classification,
      attachedDocs,
    });
    if (linkedAppId) {
      const existingApp = await getApplicationById(linkedAppId);
      if (existingApp) {
        const shouldMarkApplied =
          (!classification || classification === 'APPLICATION') &&
          ['NEW', 'MATCHED', 'SHORTLISTED', 'APPLICATION_PREPARED', 'READY_TO_APPLY', 'MANUAL_ACTION_REQUIRED'].includes(
            existingApp.status
          );
        const nextStatus = shouldMarkApplied ? 'APPLIED_CONFIRMED' : existingApp.status;
        await updateApplicationStatus(
          linkedAppId,
          nextStatus,
          `Gmail email accepted for delivery to ${String(to)} (Message ID: ${sent.gmailMessageId}, Thread ID: ${sent.threadId || 'n/a'}).`,
          {
            emailMessageId: sent.gmailMessageId,
            gmailMessageId: sent.gmailMessageId,
            gmailThreadId: sent.threadId,
            applicationDestination: String(to),
            ...(shouldMarkApplied
              ? {
                  submissionConfirmation: `GMAIL:${sent.gmailMessageId}`,
                  submissionOutcome: 'SUBMITTED_CONFIRMED',
                  applicationChannel: 'EMAIL_APPLICATION',
                }
              : {}),
            actionSource: 'GMAIL_COMPOSER_UI',
            evidence: `Sent via Gmail API (Message ${sent.gmailMessageId}, Thread ${sent.threadId || 'n/a'}).`,
          }
        );
      }
    }
    res.json(sent);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/gmail/draft', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/gmail.compose']);
    const { to, cc, bcc, subject, body, threadId, applicationId } = req.body || {};
    if (!to || !subject || !body) {
      return res.status(400).json({ error: 'Recipient, subject, and body are required.' });
    }
    const draft = await createGmailDraft({
      accessToken: token,
      to: String(to),
      cc: cc ? String(cc) : undefined,
      bcc: bcc ? String(bcc) : undefined,
      subject: String(subject),
      body: String(body),
      threadId: threadId ? String(threadId) : undefined,
      applicationId: applicationId ? Number(applicationId) : null,
    });
    res.json(draft);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/emails/analyze-sample', async (req, res) => {
  try {
    const { subject, sender, bodyText } = req.body || {};
    const settings = await getAutomationSettings();
    const apps = (await listApplications()).map((a) => ({
      id: a.id,
      company: a.job?.company || '',
      title: a.job?.title || '',
      status: a.status,
    }));
    const analysis = await analyzeRecruiterEmail({
      subject: String(subject || ''),
      sender: String(sender || ''),
      bodyText: String(bodyText || ''),
      applicationsSummary: apps,
      model: settings.aiModels.recruiterEmailAnalysis,
    });
    const needsConfirmation = Boolean(analysis.needsConfirmation);
    const saved = await insertEmailLog({
      applicationId: needsConfirmation ? null : analysis.matchedApplicationId ?? null,
      gmailMessageId: '',
      threadId: '',
      direction: 'INBOUND',
      sender: String(sender || 'recruiter@example.invalid'),
      recipient: 'me',
      subject: String(subject || ''),
      snippet: String(bodyText || '').slice(0, 140),
      bodyText: String(bodyText || ''),
      classification: analysis.classification as any,
      extractedData: analysis,
      deliveryStatus: needsConfirmation ? 'NEEDS_CONFIRMATION' : 'ANALYZED',
      needsConfirmation,
      sentAt: new Date().toISOString(),
    });
    res.json({ email: saved, analysis });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Google Drive & Google Docs Routes (Phase 32)
app.get('/api/drive/links', async (_req, res, next) => {
  try {
    res.json(await listDriveDocumentLinks());
  } catch (err) {
    next(err);
  }
});

app.get('/api/drive/files', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json(await listDriveFiles(token, query));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/drive/folders', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    const folder = await createDriveFolder(token, String(req.body?.name || 'Career OS Documents'), req.body?.parentId);
    res.json(folder);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/drive/upload/:docId', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    const doc = await getDocumentVersionById(Number(req.params.docId));
    if (!doc) return res.status(404).json({ error: 'Document version not found.' });
    const format = req.body?.format === 'docx' ? 'docx' : 'pdf';
    const folderId = typeof req.body?.folderId === 'string' ? req.body.folderId : undefined;
    const result = await uploadDocumentToDrive(token, doc, format, folderId);
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.get('/api/drive/files/:fileId/download', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    const downloaded = await downloadDriveFile(token, req.params.fileId);
    res.setHeader('Content-Type', downloaded.mimeType || 'application/octet-stream');
    const safeDownloadName = path.basename(downloaded.fileName || 'download').replace(/[\r\n"\/\\]+/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.send(downloaded.buffer);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.patch('/api/drive/files/:fileId/rename', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    res.json(await renameDriveFile(token, req.params.fileId, String(req.body?.name || '')));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.patch('/api/drive/files/:fileId/move', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    res.json(
      await moveDriveFile(
        token,
        req.params.fileId,
        String(req.body?.newParentId || ''),
        Array.isArray(req.body?.oldParentIds) ? req.body.oldParentIds : []
      )
    );
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/drive/files/:fileId/trash', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    res.json(await trashDriveFile(token, req.params.fileId, true));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/drive/files/:fileId/untrash', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    res.json(await trashDriveFile(token, req.params.fileId, false));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/docs/create/:docId', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/documents',
    ]);
    const doc = await getDocumentVersionById(Number(req.params.docId));
    if (!doc) return res.status(404).json({ error: 'Document version not found.' });
    res.json(await createGoogleDocFromVersion(token, doc));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.get('/api/docs/:documentId', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/documents']);
    res.json(await readGoogleDoc(token, req.params.documentId));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.put('/api/docs/:documentId', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/documents']);
    res.json(await updateGoogleDocContent(token, req.params.documentId, String(req.body?.text || '')));
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.get('/api/docs/:documentId/export', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/drive.file']);
    const format = req.query.format === 'docx' ? 'docx' : 'pdf';
    const buf = await exportGoogleDoc(token, req.params.documentId, format);
    res.setHeader(
      'Content-Type',
      format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf'
    );
    res.setHeader('Content-Disposition', `attachment; filename="google-doc.${format}"`);
    res.send(buf);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

// Google Calendar endpoints
app.get('/api/calendar', async (_req, res, next) => {
  try {
    res.json(await listCalendarEvents());
  } catch (err) {
    next(err);
  }
});

app.get('/api/calendar/google', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/calendar.events']);
    const events = await listGoogleCalendarEvents(token);
    res.json(events);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/calendar/conflicts', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/calendar.events']);
    const { startIso, endIso } = req.body || {};
    const conflicts = await checkCalendarConflicts({ accessToken: token, startIso, endIso });
    res.json({ conflicts });
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.post('/api/calendar/schedule-interview', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/calendar.events']);
    const settings = await getAutomationSettings();
    const result = await createConfirmedInterviewEvent({
      accessToken: token,
      applicationId: req.body?.applicationId ? Number(req.body.applicationId) : null,
      company: String(req.body?.company || ''),
      jobTitle: String(req.body?.jobTitle || ''),
      interviewType: String(req.body?.interviewType || 'Video Interview'),
      startIso: String(req.body?.startIso || ''),
      endIso: String(req.body?.endIso || ''),
      timeZone: String(req.body?.timeZone || settings.timeZone || 'Asia/Singapore'),
      meetingLink: String(req.body?.meetingLink || ''),
      recruiterEmail: String(req.body?.recruiterEmail || ''),
      attendees: Array.isArray(req.body?.attendees) ? req.body.attendees : [],
      createPrepEvent: req.body?.createPrepEvent,
    });
    res.json(result);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.patch('/api/calendar/events/:id', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/calendar.events']);
    const updated = await updateConfirmedCalendarEvent({
      accessToken: token,
      eventId: Number(req.params.id),
      startIso: req.body?.startIso,
      endIso: req.body?.endIso,
      timeZone: req.body?.timeZone,
      meetingLink: req.body?.meetingLink,
      interviewType: req.body?.interviewType,
      status: req.body?.status,
    });
    res.json(updated);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.delete('/api/calendar/events/:id', async (req, res) => {
  try {
    const token = await resolveGoogleAccessTokenForRequest(req, ['https://www.googleapis.com/auth/calendar.events']);
    const cancelled = await cancelCalendarEvent({
      accessToken: token,
      eventId: Number(req.params.id),
      deleteRemote: req.query.deleteRemote !== 'false',
    });
    res.json(cancelled);
  } catch (err: any) {
    return handleGoogleRouteError(res, err, 400);
  }
});

app.get('/api/audit-logs', async (_req, res, next) => {
  try {
    res.json(await listWorkspaceAuditLogs());
  } catch (err) {
    next(err);
  }
});

// Settings, Schedules, Error Logs, & Backup/Restore
app.get('/api/settings', async (_req, res, next) => {
  try {
    res.json(await getAutomationSettings());
  } catch (err) {
    next(err);
  }
});

app.put('/api/settings', async (req, res) => {
  try {
    const updated = await saveAutomationSettings(req.body || {});
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/settings/emergency-stop', async (req, res, next) => {
  try {
    const active = Boolean(req.body?.emergencyStop);
    const updated = await saveAutomationSettings({
      emergencyStop: active,
      ...(active ? { autoApplyEnabled: false } : {}),
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

app.get('/api/schedules', async (_req, res, next) => {
  try {
    res.json(await listSchedules());
  } catch (err) {
    next(err);
  }
});

app.patch('/api/schedules/:taskKey', async (req, res, next) => {
  try {
    const userId = getActiveUserId();
    const { taskKey } = req.params;
    const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : undefined;
    const intervalMinutes = req.body?.intervalMinutes !== undefined ? Number(req.body.intervalMinutes) : undefined;
    const timeZone = typeof req.body?.timeZone === 'string' ? req.body.timeZone : undefined;

    if (enabled !== undefined) {
      const nextRunAt = enabled ? new Date().toISOString() : null;
      await dbRun(
        'UPDATE automation_schedules SET enabled = ?, next_run_at = COALESCE(?, next_run_at) WHERE user_id = ? AND task_key = ?',
        [DB_ENGINE === 'postgres' ? enabled : enabled ? 1 : 0, nextRunAt, userId, taskKey]
      );
    }
    if (intervalMinutes !== undefined && intervalMinutes >= 5) {
      await dbRun('UPDATE automation_schedules SET interval_minutes = ? WHERE user_id = ? AND task_key = ?', [
        intervalMinutes,
        userId,
        taskKey,
      ]);
    }
    if (timeZone !== undefined) {
      await dbRun('UPDATE automation_schedules SET time_zone = ? WHERE user_id = ? AND task_key = ?', [
        timeZone,
        userId,
        taskKey,
      ]);
    }
    res.json(await listSchedules());
  } catch (err) {
    next(err);
  }
});

app.post('/api/schedules/:taskKey/run', async (req, res, next) => {
  try {
    const result = await executeScheduledTask(req.params.taskKey);
    res.json({ result, schedules: await listSchedules() });
  } catch (err) {
    next(err);
  }
});

app.get('/api/errors', async (_req, res, next) => {
  try {
    res.json(await listErrorLogs());
  } catch (err) {
    next(err);
  }
});

app.post('/api/errors/:id/resolve', async (req, res, next) => {
  try {
    await resolveErrorLog(Number(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/backup/export', async (_req, res, next) => {
  try {
    const snapshot = await exportFullBackup(true);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="career-os-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    next(err);
  }
});

app.get('/api/backup/export-config', async (_req, res, next) => {
  try {
    const snapshot = await exportFullBackup(false);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="career-os-config-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    next(err);
  }
});

app.post('/api/backup/restore', async (req, res) => {
  try {
    const result = await restoreFullBackup(req.body);
    res.json({ ok: true, ...result });
  } catch (err: any) {
    await logError('DATABASE', 'restoreFullBackup', err.message || 'Restore failed');
    res.status(400).json({ error: err.message });
  }
});

// ============================================================================
// Legal, Privacy, API Key Consent, Support, Feedback, SRP AI LABS Enquiries & Insights
// ============================================================================

const ALLOWED_LEGAL_DOCS: Record<string, { title: string; file: string }> = {
  TERMS_OF_USE: { title: 'Terms of Use', file: 'TERMS_OF_USE.md' },
  PRIVACY: { title: 'Privacy Notice', file: 'PRIVACY.md' },
  DISCLAIMER: { title: 'Experimental & AI Disclaimer', file: 'DISCLAIMER.md' },
  DATA_PROCESSING: { title: 'Data Processing & API Responsibility Notice', file: 'DATA_PROCESSING_NOTICE.md' },
  ACCEPTABLE_USE: { title: 'Acceptable Use Policy', file: 'ACCEPTABLE_USE_POLICY.md' },
  SECURITY: { title: 'Security Architecture', file: 'SECURITY.md' },
  NOTICE: { title: 'Open Source Attribution & Notice', file: 'NOTICE.md' },
  THIRD_PARTY: { title: 'Third-Party Notices', file: 'THIRD_PARTY_NOTICES.md' },
};

async function buildSafeSupportDiagnosticsReport(req: express.Request): Promise<SupportDiagnosticsReport> {
  const [dbHealth, oauthStatus, settings, credList, jobsList, appsList, docsList, errList] = await Promise.all([
    checkDatabaseHealth(),
    getGoogleOAuthStatus(req).catch(() => null),
    getAutomationSettings(),
    listCredentialSummaries(),
    listJobsWithMatches(),
    listApplications(),
    listDocumentVersions(),
    listErrorLogs(),
  ]);

  const scrubErrorText = (msg: string) =>
    String(msg || '')
      .replace(/AIza[0-9A-Za-z\-_]{12,}/g, '[REDACTED_KEY]')
      .replace(/sk-[0-9A-Za-z\-_]{12,}/g, '[REDACTED_KEY]')
      .replace(/ya29\.[0-9A-Za-z\-_.]{12,}/g, '[REDACTED_TOKEN]')
      .replace(/Bearer\s+[0-9A-Za-z\-_.]+/gi, 'Bearer [REDACTED]')
      .slice(0, 140);

  return {
    app: 'Career OS',
    publisher: 'SRP AI LABS',
    version: '1.2.0',
    generatedAt: new Date().toISOString(),
    databaseEngine: dbHealth.engine,
    databaseHealthy: dbHealth.ok,
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    activeWorkspaceId: getActiveUserId(),
    googleOAuthConfigured: Boolean(oauthStatus?.serverOAuthConfigured),
    googleOAuthConnected: Boolean(oauthStatus?.connected && !oauthStatus?.needsReauth),
    aiProviderConfigured: credList.some((c) => ['GEMINI', 'OPENROUTER', 'OPENAI'].includes(c.provider) && c.configured && c.enabled),
    activeAiProvider: settings.aiRouting.activeProvider,
    enabledJobProviders: settings.enabledProviders || [],
    enabledMarkets: settings.markets.filter((m) => m.enabled).map((m) => m.countryCode),
    counts: {
      jobs: jobsList.length,
      applications: appsList.length,
      documents: docsList.length,
      openErrors: errList.filter((e) => !e.resolved).length,
    },
    recentErrors: errList.slice(0, 10).map((e) => ({
      category: e.category,
      source: e.source,
      message: scrubErrorText(e.message),
      createdAt: e.createdAt,
    })),
    privacyGuarantee:
      'Sanitized technical diagnostics only. Excludes API keys, OAuth tokens, passwords, passcodes, Gmail inbox emails, resumes, cover letters, and job descriptions.',
  };
}

app.get('/api/legal/status', async (_req, res, next) => {
  try {
    res.json(await getLegalAcceptanceStatus());
  } catch (err) {
    next(err);
  }
});

app.post('/api/legal/accept', async (_req, res, next) => {
  try {
    res.json(await acceptLegalTerms());
  } catch (err) {
    next(err);
  }
});

app.get('/api/legal/documents', (_req, res) => {
  const docs = Object.entries(ALLOWED_LEGAL_DOCS).map(([key, meta]) => {
    const fullPath = path.resolve(process.cwd(), meta.file);
    let content = '';
    if (fs.existsSync(fullPath)) {
      content = fs.readFileSync(fullPath, 'utf-8');
    }
    return {
      key,
      title: meta.title,
      filename: meta.file,
      content,
    };
  });
  res.json(docs);
});

app.get('/api/privacy/api-key-consent', async (_req, res, next) => {
  try {
    res.json(await getApiKeyConsentStatus());
  } catch (err) {
    next(err);
  }
});

app.post('/api/privacy/api-key-consent', async (_req, res, next) => {
  try {
    res.json(await acceptApiKeyConsent());
  } catch (err) {
    next(err);
  }
});

app.get('/api/privacy/activity-consent', async (_req, res, next) => {
  try {
    res.json(await getActivityMetadataConsent());
  } catch (err) {
    next(err);
  }
});

app.post('/api/privacy/activity-consent', async (req, res, next) => {
  try {
    res.json(await setActivityMetadataConsent(Boolean(req.body?.enabled)));
  } catch (err) {
    next(err);
  }
});

app.get('/api/privacy/activity-history', async (_req, res, next) => {
  try {
    res.json(await listActivityShareHistory());
  } catch (err) {
    next(err);
  }
});

// Privacy-safe Product Analytics & Insights Dashboard
app.post('/api/analytics/event', async (req, res) => {
  try {
    await recordProductAnalyticsEvent({
      eventName: String(req.body?.eventName || 'FEATURE_USED'),
      featureKey: typeof req.body?.featureKey === 'string' ? req.body.featureKey : 'general',
      durationMs: Number(req.body?.durationMs || 0),
      status: req.body?.status === 'ERROR' ? 'ERROR' : 'OK',
      errorCategory: typeof req.body?.errorCategory === 'string' ? req.body.errorCategory : '',
    });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/insights/summary', async (_req, res, next) => {
  try {
    res.json(await getProductInsightsSummary());
  } catch (err) {
    next(err);
  }
});

// Support Tickets, Diagnostics & SRP AI LABS System Templates
app.get('/api/support/diagnostics', async (req, res, next) => {
  try {
    res.json(await buildSafeSupportDiagnosticsReport(req));
  } catch (err) {
    next(err);
  }
});

app.get('/api/support/tickets', async (_req, res, next) => {
  try {
    res.json(await listSupportTickets());
  } catch (err) {
    next(err);
  }
});

app.post('/api/support/tickets', async (req, res) => {
  try {
    const includeDiagnostics = Boolean(req.body?.includeDiagnostics);
    const diagnosticsJson = includeDiagnostics
      ? JSON.stringify(await buildSafeSupportDiagnosticsReport(req), null, 2)
      : '';
    const result = await createSupportTicket({
      category: (req.body?.category || 'TECHNICAL_ISSUE') as SupportTicketCategory,
      subject: String(req.body?.subject || ''),
      description: String(req.body?.description || ''),
      userEmail: typeof req.body?.userEmail === 'string' ? req.body.userEmail : '',
      includeDiagnostics,
      diagnosticsJson,
    });
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/support/tickets/:id/status', async (req, res) => {
  try {
    const ticket = await getSupportTicketById(Number(req.params.id));
    if (!ticket) return res.status(404).json({ error: 'Support ticket not found.' });
    const updated = await updateSupportTicketStatus(
      ticket.id,
      String(req.body?.status || 'Submitted') as SupportTicketStatus
    );
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/support/system-templates', (_req, res) => {
  // Strictly SRP AI LABS product notification & support acknowledgement templates ONLY.
  // Never injected into jobseeker resumes, cover letters, or employer application emails.
  res.json([
    {
      key: 'SUPPORT_TICKET_RECEIPT',
      title: 'Support Ticket Receipt (SRP AI LABS System Notification)',
      usageScope: 'SRP AI LABS Support Desk only — never used in employer emails.',
      subject: '[SRP AI LABS Support] Ticket {{ticketCode}} — {{subject}}',
      body: [
        'Hello,',
        '',
        'Thank you for contacting SRP AI LABS regarding Career OS.',
        'Reference Code: {{ticketCode}}',
        'Category: {{category}}',
        'Status: {{status}}',
        '',
        'Official Support: support@srpailabs.com',
        'Website: https://www.srpailabs.com',
        '',
        'Career OS — A product by SRP AI LABS',
        'Your career. Your opportunities. Your next move.',
      ].join('\n'),
    },
    {
      key: 'FEEDBACK_ACKNOWLEDGEMENT',
      title: 'Customer Feedback Acknowledgement (SRP AI LABS Product Improvement)',
      usageScope: 'Customer Feedback Centre receipts only — never used in employer correspondence.',
      subject: '[SRP AI LABS] Feedback Received — {{referenceCode}}',
      body: [
        'Thank you for sharing your feedback on Career OS.',
        'Reference Code: {{referenceCode}}',
        'Category: {{category}}',
        '',
        'Your input helps SRP AI LABS prioritize quality improvements and new capabilities.',
        'Contact: support@srpailabs.com | https://www.srpailabs.com',
      ].join('\n'),
    },
    {
      key: 'BUSINESS_ENQUIRY_RECEIPT',
      title: 'SRP AI LABS Project Enquiry Summary',
      usageScope: 'Voluntary Business Enquiry summary — sent only if user submits an enquiry.',
      subject: '[SRP AI LABS] Project Enquiry {{referenceCode}} — {{category}}',
      body: [
        'Thank you for reaching out to SRP AI LABS.',
        'Reference Code: {{referenceCode}}',
        'Category: {{category}}',
        '',
        'Our engineering team reviews custom AI, automation, and software enquiries at support@srpailabs.com.',
        'Explore SRP AI LABS: https://www.srpailabs.com',
      ].join('\n'),
    },
  ]);
});

// Customer Feedback Centre
app.get('/api/feedback', async (_req, res, next) => {
  try {
    res.json(await listFeedbackSubmissions());
  } catch (err) {
    next(err);
  }
});

app.post('/api/feedback', async (req, res) => {
  try {
    const created = await createFeedbackSubmission({
      category: (req.body?.category || 'GENERAL_FEEDBACK') as FeedbackCategory,
      title: String(req.body?.title || ''),
      details: String(req.body?.details || ''),
      anonymous: Boolean(req.body?.anonymous),
      contactName: typeof req.body?.contactName === 'string' ? req.body.contactName : '',
      contactEmail: typeof req.body?.contactEmail === 'string' ? req.body.contactEmail : '',
      allowFollowUp: Boolean(req.body?.allowFollowUp),
      rating: req.body?.rating !== undefined && req.body?.rating !== null ? Number(req.body.rating) : null,
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// SRP AI LABS Business & Custom Software Enquiries (Optional, explicit action only, no default marketing opt-in)
app.get('/api/enquiries', async (_req, res, next) => {
  try {
    res.json(await listBusinessEnquiries());
  } catch (err) {
    next(err);
  }
});

app.post('/api/enquiries', async (req, res) => {
  try {
    const created = await createBusinessEnquiry({
      name: String(req.body?.name || ''),
      organization: typeof req.body?.organization === 'string' ? req.body.organization : '',
      contactEmail: String(req.body?.contactEmail || ''),
      category: (req.body?.category || 'CUSTOM_AI_APP') as BusinessEnquiryCategory,
      description: String(req.body?.description || ''),
      expectedOutcome: typeof req.body?.expectedOutcome === 'string' ? req.body.expectedOutcome : '',
      marketingConsent: Boolean(req.body?.marketingConsent),
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Email Transparency & Outbound Activity Audit (Strictly local workspace user visibility)
app.get('/api/emails/audit', async (_req, res, next) => {
  try {
    res.json(await listEmailActivityAudit());
  } catch (err) {
    next(err);
  }
});

app.get('/api/emails/audit/export.csv', async (_req, res, next) => {
  try {
    const rows = await listEmailActivityAudit();
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['ID', 'Category', 'Recipient', 'Subject', 'Company', 'Role', 'Status', 'Attachments', 'Gmail Message ID', 'Thread ID', 'Sent At'].join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.category,
          r.recipient,
          r.subject,
          r.company,
          r.jobTitle,
          r.deliveryStatus,
          r.attachmentCount,
          r.gmailMessageId,
          r.gmailThreadId,
          r.sentAt,
        ]
          .map(esc)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="career-os-email-activity-audit.csv"');
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

// Global error handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void logError('SERVER', 'express', err.message || 'Unhandled server error');
  res.status(500).json({ error: err.message || 'Internal server error' });
});

async function startServer() {
  // Initialize DB engine first (fails loudly if PostgreSQL is configured and unreachable!)
  await initDatabase();
  startAutomationScheduler();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = (process.env.HOST || (process.env.CAREER_OS_IN_DOCKER === '1' ? '0.0.0.0' : '127.0.0.1')).trim();
  app.listen(port, host, () => {
    console.log(`Career OS running on http://${host}:${port} (DB: ${DB_ENGINE})`);
  });
}

void startServer().catch((err) => {
  console.error('Career OS fatal startup error:', err.message);
  process.exit(1);
});
