import crypto from 'node:crypto';
import type { JobApplication, JobOpportunity, JobWithMatch } from '../types/career.ts';
import { evaluateJobMatch, generateFollowUpDraft, generateTailoredDocuments } from './ai.ts';
import { runApifyActorDiscovery } from './apify.ts';
import { getProviderSecrets } from './credentials.ts';
import {
  dbGet,
  dbRun,
  ensureApplicationForJob,
  getApplicationById,
  getAutomationSettings,
  getCareerProfile,
  getDocumentVersionById,
  getJobById,
  insertEmailLog,
  listApplicationAttempts,
  listApplications,
  listJobsWithMatches,
  listSchedules,
  listUserWorkspaces,
  logError,
  recordApplicationAttempt,
  recordApplicationEvent,
  recordShortlistDecision,
  saveDocumentVersion,
  updateApplicationAttempt,
  updateApplicationStatus,
  upsertJobMatch,
} from './db.ts';
import { markExpiredJobs, runJobDiscovery, verifyJobFreshness } from './discovery.ts';
import { classifyJobApplicationMethod, isVerifiedSendableEmail } from './decisionEngine.ts';
import { getActiveUserId, runWithUserContext } from './userContext.ts';
import { sendGmailMessage } from './workspace.ts';

const runningTasks = new Set<string>();
let schedulerStarted = false;

function addDaysIsoDate(days: number): string {
  return new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
}

export async function screenJobsIntoPipeline(
  jobs: JobOpportunity[],
  options: { limit?: number } = {}
): Promise<{ screened: number; shortlisted: number; matchedIds: number[]; skippedReason?: string }> {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return { screened: 0, shortlisted: 0, matchedIds: [] };
  }

  const settings = await getAutomationSettings();
  if (settings.emergencyStop) {
    return { screened: 0, shortlisted: 0, matchedIds: [], skippedReason: 'Emergency Stop active.' };
  }

  const activeProvider = settings.aiRouting?.activeProvider || 'GEMINI';
  const secrets = await getProviderSecrets(activeProvider);
  const hasProviderKey =
    Boolean((secrets.apiKey || '').trim()) ||
    Boolean(activeProvider === 'GEMINI' && (process.env.GEMINI_API_KEY || '').trim());
  if (!hasProviderKey) {
    return {
      screened: 0,
      shortlisted: 0,
      matchedIds: [],
      skippedReason: `Active AI provider (${activeProvider}) key is not configured yet.`,
    };
  }

  const profile = await getCareerProfile();
  const maxBatch = Math.max(1, Math.min(20, options.limit || 10));
  const matchedIds: number[] = [];
  let shortlisted = 0;

  for (const job of jobs.slice(0, maxBatch)) {
    if (job.isExpired) continue;
    try {
      const match = await evaluateJobMatch(profile, job, settings.aiModels.jobMatching);
      const saved = await upsertJobMatch(job.id, match);
      matchedIds.push(job.id);

      const isQualified = saved.overallScore >= settings.minMatchScore && saved.shortlistTier !== 'NOT_SHORTLISTED';
      await recordShortlistDecision({
        jobId: job.id,
        matchId: saved.id,
        shortlistTier: saved.shortlistTier,
        decisionStatus: isQualified ? 'SHORTLISTED' : 'REJECTED',
        thresholdUsed: settings.minMatchScore,
        reason: saved.recommendation || `Weighted score ${saved.overallScore}/100 (${saved.shortlistTier})`,
        decidedBy: 'AUTO_MATCH',
      });

      if (isQualified) {
        shortlisted += 1;
        await ensureApplicationForJob(
          job.id,
          'MATCHED',
          `AI match score ${saved.overallScore}/100 (${saved.shortlistTier}).`
        );
      }
    } catch (err: any) {
      await logError('AI_GENERATION', 'screenJobsIntoPipeline', err?.message || 'Auto-screening failed', {
        jobId: job.id,
      });
    }
  }

  return { screened: matchedIds.length, shortlisted, matchedIds };
}

export async function matchUnscoredJobs(limit = 6): Promise<{ evaluated: number; matchedIds: number[] }> {
  const profile = await getCareerProfile();
  const settings = await getAutomationSettings();
  const jobs = (await listJobsWithMatches()).filter((j) => !j.match && !j.isExpired).slice(0, limit);
  const matchedIds: number[] = [];

  for (const job of jobs) {
    const match = await evaluateJobMatch(profile, job, settings.aiModels.jobMatching);
    const saved = await upsertJobMatch(job.id, match);
    matchedIds.push(job.id);

    const shortlisted = saved.overallScore >= settings.minMatchScore && saved.shortlistTier !== 'NOT_SHORTLISTED';
    await recordShortlistDecision({
      jobId: job.id,
      matchId: saved.id,
      shortlistTier: saved.shortlistTier,
      decisionStatus: shortlisted ? 'SHORTLISTED' : 'REJECTED',
      thresholdUsed: settings.minMatchScore,
      reason: saved.recommendation || `Weighted score ${saved.overallScore}/100 (${saved.shortlistTier})`,
      decidedBy: 'AUTO_MATCH',
    });

    if (shortlisted) {
      await ensureApplicationForJob(
        job.id,
        'MATCHED',
        `AI match score ${saved.overallScore}/100 (${saved.shortlistTier}).`
      );
    }
  }

  return { evaluated: matchedIds.length, matchedIds };
}

export async function prepareApplicationMaterials(jobId: number, templateName?: string): Promise<JobApplication> {
  const job = await getJobById(jobId);
  if (!job) throw new Error(`Job ${jobId} not found.`);

  const profile = await getCareerProfile();
  const settings = await getAutomationSettings();

  const freshness = verifyJobFreshness(job, settings.maxFreshnessDays || 30);
  if (!freshness.isOpen || freshness.isExpired) {
    throw new Error(`Cannot prepare materials for expired/closed job "${job.title}": ${freshness.reason}`);
  }

  let match = job.match;
  if (!match) {
    const evaluated = await evaluateJobMatch(profile, job, settings.aiModels.jobMatching);
    match = await upsertJobMatch(job.id, evaluated);
  }

  const app = await ensureApplicationForJob(job.id, 'SHORTLISTED', 'Application shortlisted for document preparation.');

  const generated = await generateTailoredDocuments({
    profile,
    job,
    match,
    templateName,
    countryStyle: job.countryCode || 'SG',
    writingApproach: 'STANDARD_PROFESSIONAL',
    resumeModel: settings.aiModels.resumeGeneration,
    coverLetterModel: settings.aiModels.coverLetterGeneration,
  });

  const resumeDoc = await saveDocumentVersion({
    applicationId: app.id,
    jobId: job.id,
    docType: 'TAILORED_RESUME',
    templateName: generated.templateSelected || templateName || 'Modern Executive',
    title: `${job.company} — ${job.title} Resume`,
    contentMarkdown: generated.tailoredResumeMarkdown,
    keywordsUsed: generated.keywordsUsed || [],
    aiProvider: generated.aiProvider,
    aiModel: generated.aiModel,
    countryStyle: job.countryCode || 'SG',
    writingApproach: 'STANDARD_PROFESSIONAL',
  });

  const coverDoc = await saveDocumentVersion({
    applicationId: app.id,
    jobId: job.id,
    docType: 'COVER_LETTER',
    templateName: generated.templateSelected || templateName || 'Modern Executive',
    title: `${job.company} — ${job.title} Cover Letter`,
    contentMarkdown: generated.coverLetterMarkdown,
    keywordsUsed: generated.keywordsUsed || [],
    aiProvider: generated.aiProvider,
    aiModel: generated.aiModel,
    countryStyle: job.countryCode || 'SG',
    writingApproach: 'STANDARD_PROFESSIONAL',
  });

  await saveDocumentVersion({
    applicationId: app.id,
    jobId: job.id,
    docType: 'APPLICATION_EMAIL',
    templateName: 'Standard Email',
    title: generated.emailSubject,
    contentMarkdown: generated.emailBody,
    keywordsUsed: [],
    aiProvider: generated.aiProvider,
    aiModel: generated.aiModel,
    countryStyle: job.countryCode || 'SG',
    writingApproach: 'CONCISE_DIRECT',
  });

  return updateApplicationStatus(
    app.id,
    'READY_TO_APPLY',
    `Prepared tailored resume v${resumeDoc.versionNumber}, cover letter v${coverDoc.versionNumber}, and application email.`,
    {
      tailoredResumeId: resumeDoc.id,
      coverLetterId: coverDoc.id,
      applicationEmailSubject: generated.emailSubject,
      applicationEmailBody: generated.emailBody,
      submissionOutcome: 'PREPARED',
    }
  );
}

export async function checkApplicationEligibility(job: JobWithMatch): Promise<{ eligible: boolean; reasons: string[] }> {
  const settings = await getAutomationSettings();
  const profile = await getCareerProfile();
  const reasons: string[] = [];

  if (settings.emergencyStop) reasons.push('Global Emergency Stop is active.');
  if (settings.productionMode && (job.submissionMethod === 'SAFE_TEST_ADAPTER' || job.collectionMethod === 'SAFE_TEST_ADAPTER')) {
    reasons.push('Production Mode blocks synthetic Safe Test Adapter submissions.');
  }
  if (!profile.verifiedByUser) reasons.push('Career profile must be verified before automated submission.');

  const freshness = verifyJobFreshness(job, settings.maxFreshnessDays || 30);
  if (!freshness.isOpen || freshness.isExpired) {
    reasons.push(`Job freshness gate failed (${freshness.freshnessStatus}): ${freshness.reason}`);
  }

  const enabledCountryCodes = settings.markets.filter((m) => m.enabled).map((m) => m.countryCode);
  if (
    job.countryCode &&
    !enabledCountryCodes.includes(job.countryCode as any) &&
    !job.remoteEligibleCountries.some((c) => enabledCountryCodes.includes(c as any))
  ) {
    reasons.push(`Job country (${job.countryCode}) is outside your enabled target markets.`);
  }

  if (settings.excludedCompanies.some((c) => job.company.toLowerCase().includes(c.toLowerCase()))) {
    reasons.push(`Company "${job.company}" is in your excluded companies list.`);
  }
  const score = job.match?.overallScore ?? 0;
  if (score < settings.minMatchScore) {
    reasons.push(`Match score ${score} is below configured minimum (${settings.minMatchScore}).`);
  }
  if (score < 70 || job.match?.shortlistTier === 'NOT_SHORTLISTED') {
    reasons.push('Safety rule blocks auto-apply for scores below 70 or critical requirement mismatches.');
  }
  if (settings.minSalary > 0 && job.salaryMax !== null && job.salaryMax < settings.minSalary) {
    reasons.push(`Maximum salary ${job.salaryMax} is below minimum threshold (${settings.minSalary}).`);
  }
  if (settings.remotePreference === 'REMOTE' && job.remoteType !== 'REMOTE') {
    reasons.push(`Job work mode (${job.remoteType}) does not match Remote-only preference.`);
  }

  return { eligible: reasons.length === 0, reasons };
}

export async function submitApplication(
  applicationId: number,
  options: {
    googleAccessToken?: string;
    isAutomated?: boolean;
    simulateTimeout?: boolean;
    recipientEmail?: string;
    subject?: string;
    body?: string;
    attachResume?: boolean;
    attachCoverLetter?: boolean;
    attachmentFormat?: 'pdf' | 'docx';
    threadId?: string;
    inReplyTo?: string;
    confirmedByUser?: boolean;
  } = {}
): Promise<JobApplication> {
  const settings = await getAutomationSettings();
  if (options.isAutomated && (settings.emergencyStop || !settings.autoApplyEnabled)) {
    throw new Error('Automated submission blocked: Auto-apply is disabled or Emergency Stop is active.');
  }
  if (settings.emergencyStop) {
    throw new Error('Submission blocked: Global Emergency Stop is active.');
  }

  let app = await getApplicationById(applicationId);
  if (!app || !app.job) throw new Error(`Application ${applicationId} not found.`);

  if (
    settings.productionMode &&
    (app.job.submissionMethod === 'SAFE_TEST_ADAPTER' || app.job.collectionMethod === 'SAFE_TEST_ADAPTER')
  ) {
    throw new Error('Production Mode is active: Safe Test Adapter submissions are disabled.');
  }

  if (['AUTO_SUBMITTED', 'APPLIED_CONFIRMED'].includes(app.status)) {
    throw new Error(`Duplicate submission prevented: application ${applicationId} is already ${app.status}.`);
  }

  // Idempotency / Unconfirmed attempt guard (never auto-retry SUBMITTED_UNCONFIRMED)
  const priorAttempts = await listApplicationAttempts(applicationId);
  const unconfirmed = priorAttempts.find(
    (att) => att.submissionOutcome === 'SUBMITTED_UNCONFIRMED' || att.submissionOutcome === 'SUBMISSION_STARTED'
  );
  if (unconfirmed) {
    throw new Error(
      `Duplicate submission prevented: attempt #${unconfirmed.id} is ${unconfirmed.submissionOutcome}. Resolve it in Reconciliation & Data Health before retrying.`
    );
  }

  // Freshness gate before applying
  const freshness = verifyJobFreshness(app.job, settings.maxFreshnessDays || 30);
  if (!freshness.isOpen || freshness.isExpired) {
    return updateApplicationStatus(
      app.id,
      'MANUAL_ACTION_REQUIRED',
      `Blocked submission because job listing is ${freshness.freshnessStatus}: ${freshness.reason}`,
      {
        manualActionReason: `Listing ${freshness.freshnessStatus}: ${freshness.reason}`,
        submissionOutcome: 'MANUAL_ACTION_REQUIRED',
      }
    );
  }

  // Enforce daily & weekly limits
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  const allApps = await listApplications();
  const dailyCount = allApps.filter((a) => a.dateApplied === today).length;
  const weeklyCount = allApps.filter((a) => a.dateApplied && a.dateApplied >= weekAgo).length;

  if (dailyCount >= settings.maxApplicationsPerDay) {
    throw new Error(`Daily application cap (${settings.maxApplicationsPerDay}) reached.`);
  }
  if (weeklyCount >= settings.maxApplicationsPerWeek) {
    throw new Error(`Weekly application cap (${settings.maxApplicationsPerWeek}) reached.`);
  }

  const jobWithMatch = (await getJobById(app.jobId))!;
  if (options.isAutomated) {
    const check = await checkApplicationEligibility(jobWithMatch);
    if (!check.eligible) {
      return updateApplicationStatus(
        app.id,
        'MANUAL_ACTION_REQUIRED',
        `Routed to Manual-Exception Queue: ${check.reasons.join(' ')}`,
        {
          manualActionReason: check.reasons.join(' '),
          submissionOutcome: 'MANUAL_ACTION_REQUIRED',
        }
      );
    }
  }

  if (!app.tailoredResumeId || !app.coverLetterId) {
    app = await prepareApplicationMaterials(app.jobId);
  }

  const followUpDate = addDaysIsoDate(settings.followUpAfterDays || 7);
  const idempotencyKey = `app-${app.id}-job-${app.jobId}-${crypto.randomBytes(4).toString('hex')}`;

  if (app.job!.submissionMethod === 'SAFE_TEST_ADAPTER') {
    const resumeDoc = app.tailoredResumeId ? await getDocumentVersionById(app.tailoredResumeId) : null;
    const attempt = await recordApplicationAttempt({
      applicationId: app.id,
      idempotencyKey,
      submissionMethod: 'SAFE_TEST_ADAPTER',
      submissionOutcome: 'SUBMISSION_STARTED',
      externalReference: '',
      requestSummary: `Safe Test Adapter dispatch for ${app.job!.title} (${resumeDoc?.title || 'Resume'})`,
      responseSummary: '',
      errorMessage: '',
      startedAt: new Date().toISOString(),
      finishedAt: null,
    });

    if (options.simulateTimeout) {
      await updateApplicationAttempt(attempt.id, {
        submissionOutcome: 'SUBMITTED_UNCONFIRMED',
        errorMessage: 'Gateway response timed out after dispatch; receipt unconfirmed.',
      });
      return updateApplicationStatus(
        app.id,
        'MANUAL_ACTION_REQUIRED',
        'Submission dispatched but timed out waiting for confirmation receipt (SUBMITTED_UNCONFIRMED).',
        {
          submissionOutcome: 'SUBMITTED_UNCONFIRMED',
          idempotencyKey,
          manualActionReason: 'Verify receipt externally before confirming or re-submitting.',
        }
      );
    }

    const confirmationCode = `TEST-CONF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    await updateApplicationAttempt(attempt.id, {
      submissionOutcome: 'SUBMITTED_CONFIRMED',
      externalReference: confirmationCode,
      responseSummary: `Confirmed receipt ${confirmationCode}`,
    });

    await updateApplicationStatus(
      app.id,
      'AUTO_SUBMITTED',
      `Submitted via Safe Test Adapter (payload verified: ${resumeDoc?.title || 'Resume'}).`,
      {
        submissionConfirmation: confirmationCode,
        submissionOutcome: 'SUBMITTED_CONFIRMED',
        idempotencyKey,
      }
    );

    return updateApplicationStatus(
      app.id,
      'APPLIED_CONFIRMED',
      `Safe Test Adapter confirmed receipt (${confirmationCode}). Follow-up scheduled for ${followUpDate}.`,
      {
        submissionConfirmation: confirmationCode,
        submissionOutcome: 'SUBMITTED_CONFIRMED',
        idempotencyKey,
        nextFollowUpDate: followUpDate,
      }
    );
  }

  const decision = classifyJobApplicationMethod(app.job!);
  const targetEmail = (options.recipientEmail || app.job!.recruiterEmail || '').trim();
  const canSendEmail =
    (app.job!.submissionMethod === 'GMAIL_DIRECT' || Boolean(options.recipientEmail && options.confirmedByUser)) &&
    isVerifiedSendableEmail(targetEmail);

  if (canSendEmail && targetEmail) {
    if (!options.googleAccessToken) {
      return updateApplicationStatus(
        app.id,
        'MANUAL_ACTION_REQUIRED',
        'Gmail authorization token required to send application email directly.',
        {
          manualActionReason: 'Connect Google Account in Calendar & Mail to authorize Gmail sending.',
          submissionOutcome: 'MANUAL_ACTION_REQUIRED',
          applicationChannel: decision.method,
          decisionReason: decision.reason,
          actionSource: 'GMAIL_SEND_PRECHECK',
        }
      );
    }
    if (
      settings.workspaceApprovals.disableAllAutomaticActions ||
      (options.isAutomated && !settings.workspaceApprovals.allowPreAuthorizedSending)
    ) {
      return updateApplicationStatus(
        app.id,
        'MANUAL_ACTION_REQUIRED',
        'Workspace policy requires explicit user confirmation before sending direct Gmail application.',
        {
          manualActionReason: 'Confirm recipient and review attachments before sending via Gmail.',
          submissionOutcome: 'MANUAL_ACTION_REQUIRED',
          applicationChannel: decision.method,
          decisionReason: decision.reason,
          actionSource: 'GMAIL_POLICY_GUARD',
        }
      );
    }

    const attachedDocs: Array<{ doc: NonNullable<Awaited<ReturnType<typeof getDocumentVersionById>>>; format: 'pdf' | 'docx' }> = [];
    const fmt = options.attachmentFormat || 'pdf';
    if (options.attachResume !== false && app.tailoredResumeId) {
      const rDoc = await getDocumentVersionById(app.tailoredResumeId);
      if (rDoc) attachedDocs.push({ doc: rDoc, format: fmt });
    }
    if (options.attachCoverLetter !== false && app.coverLetterId) {
      const cDoc = await getDocumentVersionById(app.coverLetterId);
      if (cDoc) attachedDocs.push({ doc: cDoc, format: fmt });
    }

    const finalSubject = (options.subject || app.applicationEmailSubject || `Application for ${app.job!.title}`).trim();
    const finalBody = (options.body || app.applicationEmailBody || '').trim();

    const attempt = await recordApplicationAttempt({
      applicationId: app.id,
      idempotencyKey,
      submissionMethod: 'GMAIL_DIRECT',
      submissionOutcome: 'SUBMISSION_STARTED',
      externalReference: '',
      requestSummary: `Direct Gmail MIME dispatch to ${targetEmail} (${attachedDocs.length} attachment(s))`,
      responseSummary: '',
      errorMessage: '',
      startedAt: new Date().toISOString(),
      finishedAt: null,
    });

    try {
      const sentLog = await sendGmailMessage({
        accessToken: options.googleAccessToken,
        to: targetEmail,
        subject: finalSubject,
        body: finalBody,
        threadId: options.threadId || app.gmailThreadId || undefined,
        inReplyTo: options.inReplyTo,
        applicationId: app.id,
        classification: 'APPLICATION',
        attachedDocs,
      });

      await updateApplicationAttempt(attempt.id, {
        submissionOutcome: 'SUBMITTED_CONFIRMED',
        externalReference: sentLog.gmailMessageId,
        responseSummary: `Accepted by Gmail API (Message ${sentLog.gmailMessageId}, Thread ${sentLog.threadId || 'n/a'})`,
      });

      return updateApplicationStatus(
        app.id,
        'APPLIED_CONFIRMED',
        `Email accepted by Gmail API for delivery to ${targetEmail} (Message ID: ${sentLog.gmailMessageId}, Thread ID: ${sentLog.threadId || 'n/a'}).`,
        {
          emailMessageId: sentLog.gmailMessageId,
          gmailMessageId: sentLog.gmailMessageId,
          gmailThreadId: sentLog.threadId,
          applicationEmailSubject: finalSubject,
          applicationEmailBody: finalBody,
          applicationChannel: decision.method === 'RECRUITER_CONTACT' ? 'RECRUITER_CONTACT' : 'EMAIL_APPLICATION',
          decisionReason: decision.reason,
          applicationDestination: targetEmail,
          submissionConfirmation: `GMAIL:${sentLog.gmailMessageId}`,
          submissionOutcome: 'SUBMITTED_CONFIRMED',
          idempotencyKey,
          nextFollowUpDate: followUpDate,
          actionSource: options.isAutomated ? 'GUARDED_AUTOPILOT' : 'GMAIL_COMPOSER_UI',
          evidence: `Gmail API accepted message ${sentLog.gmailMessageId} on thread ${sentLog.threadId || 'n/a'} with ${attachedDocs.length} attachment(s).`,
        }
      );
    } catch (err: any) {
      const msg = String(err.message || 'Gmail dispatch error');
      const isTimeout = /timeout|timed out|abort|network/i.test(msg);
      await updateApplicationAttempt(attempt.id, {
        submissionOutcome: isTimeout ? 'SUBMITTED_UNCONFIRMED' : 'SUBMISSION_FAILED',
        errorMessage: msg.slice(0, 250),
      });
      return updateApplicationStatus(
        app.id,
        'MANUAL_ACTION_REQUIRED',
        isTimeout
          ? `Gmail request timed out (${msg}); marked SUBMITTED_UNCONFIRMED to prevent duplicate email.`
          : `Gmail submission failed (${msg}).`,
        {
          submissionOutcome: isTimeout ? 'SUBMITTED_UNCONFIRMED' : 'SUBMISSION_FAILED',
          idempotencyKey,
          manualActionReason: msg,
          actionSource: 'GMAIL_API_ERROR',
          evidence: msg,
        }
      );
    }
  }

  // External portals, CAPTCHAs, MFA, unsupported ATS: NEVER fake or bypass!
  const reason = decision.reason ||
    'External job portal requires direct browser submission or manual identity verification. Download your tailored resume and cover letter, submit on the portal, then confirm receipt.';
  return updateApplicationStatus(app.id, 'MANUAL_ACTION_REQUIRED', reason, {
    manualActionReason: reason,
    submissionOutcome: 'MANUAL_ACTION_REQUIRED',
    applicationChannel: decision.method,
    decisionReason: decision.reason,
    actionSource: 'DECISION_ENGINE',
    evidence: decision.reason,
  });
}

export async function confirmPortalSubmission(params: {
  applicationId: number;
  portalConfirmationId?: string;
  portalUrl?: string;
  notes?: string;
}): Promise<JobApplication> {
  const settings = await getAutomationSettings();
  const app = await getApplicationById(params.applicationId);
  if (!app || !app.job) throw new Error(`Application ${params.applicationId} not found.`);
  const confirmationRef = (params.portalConfirmationId || '').trim() || `PORTAL-${Date.now()}`;
  const followUpDate = addDaysIsoDate(settings.followUpAfterDays || 7);
  const decision = classifyJobApplicationMethod(app.job);

  return updateApplicationStatus(
    app.id,
    'APPLIED_CONFIRMED',
    `User confirmed external portal submission (${confirmationRef}). Follow-up scheduled for ${followUpDate}.`,
    {
      portalConfirmationId: confirmationRef,
      submissionConfirmation: confirmationRef,
      submissionOutcome: 'SUBMITTED_CONFIRMED',
      applicationChannel: decision.method,
      decisionReason: decision.reason,
      applicationDestination: (params.portalUrl || app.applicationDestination || app.job.applyUrl || '').trim(),
      nextFollowUpDate: followUpDate,
      notes: params.notes !== undefined ? params.notes : app.notes,
      actionSource: 'PORTAL_CONFIRMATION_UI',
      evidence: `Portal confirmation receipt: ${confirmationRef}`,
    }
  );
}

export async function runAutoApplyCycle(googleAccessToken?: string): Promise<{
  processed: number;
  confirmed: number;
  manualExceptions: number;
  skippedReason?: string;
}> {
  const settings = await getAutomationSettings();
  if (settings.emergencyStop) {
    return { processed: 0, confirmed: 0, manualExceptions: 0, skippedReason: 'Emergency Stop is active.' };
  }
  if (!settings.autoApplyEnabled) {
    return { processed: 0, confirmed: 0, manualExceptions: 0, skippedReason: 'Auto-apply is disabled in settings.' };
  }

  const jobs = await listJobsWithMatches();
  let processed = 0;
  let confirmed = 0;
  let manualExceptions = 0;

  for (const job of jobs) {
    if (
      job.applicationStatus &&
      [
        'AUTO_SUBMITTED',
        'APPLIED_CONFIRMED',
        'AWAITING_RECRUITER_RESPONSE',
        'INTERVIEW_SCHEDULED',
        'OFFER_RECEIVED',
        'REJECTED',
      ].includes(job.applicationStatus)
    ) {
      continue;
    }
    const { eligible } = await checkApplicationEligibility(job);
    if (!eligible) continue;

    try {
      const prepared = await prepareApplicationMaterials(job.id);
      const result = await submitApplication(prepared.id, { googleAccessToken, isAutomated: true });
      processed += 1;
      if (result.status === 'APPLIED_CONFIRMED') confirmed += 1;
      if (result.status === 'MANUAL_ACTION_REQUIRED') manualExceptions += 1;
    } catch (err: any) {
      await logError('AUTO_APPLY', 'runAutoApplyCycle', err.message || 'Auto-apply item failed', { jobId: job.id });
      if (job.applicationId) {
        await updateApplicationStatus(job.applicationId, 'APPLICATION_FAILED', `Auto-apply error: ${err.message}`);
      }
      break;
    }
  }

  return { processed, confirmed, manualExceptions };
}

export async function processFollowUps(googleAccessToken?: string): Promise<{
  checked: number;
  drafted: number;
  sent: number;
}> {
  const settings = await getAutomationSettings();
  const profile = await getCareerProfile();
  const today = new Date().toISOString().slice(0, 10);
  const apps = await listApplications();

  const due = apps.filter(
    (a) =>
      a.nextFollowUpDate &&
      a.nextFollowUpDate <= today &&
      ['AUTO_SUBMITTED', 'APPLIED_CONFIRMED', 'AWAITING_RECRUITER_RESPONSE'].includes(a.status) &&
      a.followUpCount < settings.maxFollowUpsPerApplication &&
      a.job?.isOpen
  );

  let drafted = 0;
  let sent = 0;

  for (const app of due) {
    const draft = await generateFollowUpDraft({
      profile,
      application: app,
      model: settings.aiModels.recruiterEmailAnalysis,
    });

    const canAutoSend =
      settings.autoSendFollowUps &&
      !settings.emergencyStop &&
      !settings.workspaceApprovals.disableAllAutomaticActions &&
      settings.workspaceApprovals.allowPreAuthorizedSending &&
      Boolean(googleAccessToken) &&
      Boolean(app.job?.recruiterEmail);

    if (canAutoSend && googleAccessToken && app.job?.recruiterEmail) {
      const sentLog = await sendGmailMessage({
        accessToken: googleAccessToken,
        to: app.job.recruiterEmail,
        subject: draft.subject,
        body: draft.body,
        applicationId: app.id,
        classification: 'FOLLOW_UP',
      });
      sent += 1;
      const nextCount = app.followUpCount + 1;
      const nextDate = nextCount < settings.maxFollowUpsPerApplication ? addDaysIsoDate(settings.followUpAfterDays) : null;
      await updateApplicationStatus(
        app.id,
        'AWAITING_RECRUITER_RESPONSE',
        `Follow-up #${nextCount} sent (${sentLog.gmailMessageId}).`,
        {
          followUpCount: nextCount,
          nextFollowUpDate: nextDate,
        }
      );
    } else {
      await insertEmailLog({
        applicationId: app.id,
        gmailMessageId: '',
        threadId: '',
        direction: 'DRAFT',
        sender: profile.email || 'me',
        recipient: app.job?.recruiterEmail || '(No recruiter email)',
        subject: draft.subject,
        snippet: draft.body.slice(0, 120),
        bodyText: draft.body,
        classification: 'FOLLOW_UP',
        extractedData: { awaitingPreAuthorization: true },
        deliveryStatus: 'DRAFT_READY',
        sentAt: new Date().toISOString(),
      });
      drafted += 1;
      await recordApplicationEvent(
        app.id,
        'FOLLOW_UP_DRAFTED',
        app.status,
        app.status,
        `Prepared follow-up #${app.followUpCount + 1} draft for review.`
      );
      const userId = getActiveUserId();
      await dbRun('UPDATE applications SET next_follow_up_date = ?, last_updated_at = ? WHERE id = ? AND user_id = ?', [
        addDaysIsoDate(settings.followUpAfterDays),
        new Date().toISOString(),
        app.id,
        userId,
      ]);
    }
  }

  return { checked: due.length, drafted, sent };
}

export async function executeScheduledTask(taskKey: string): Promise<{ status: string; summary: string }> {
  const userId = getActiveUserId();
  const lockKey = `${userId}:${taskKey}`;
  if (runningTasks.has(lockKey)) {
    return { status: 'SKIPPED', summary: 'Task already running; duplicate execution prevented.' };
  }
  runningTasks.add(lockKey);

  const now = new Date().toISOString();
  try {
    let summary = 'Completed';
    if (taskKey === 'JOB_DISCOVERY') {
      await markExpiredJobs();
      const res = await runJobDiscovery();
      summary = `Fetched ${res.fetched}, inserted ${res.inserted}, filtered outside market ${res.outsideMarketFiltered}, skipped ${res.duplicatesSkipped} duplicates.`;
    } else if (taskKey === 'JOB_MATCHING') {
      const res = await matchUnscoredJobs(5);
      summary = `Evaluated ${res.evaluated} newly discovered jobs.`;
    } else if (taskKey === 'APPLICATION_PREP') {
      const settings = await getAutomationSettings();
      const eligible = (await listJobsWithMatches())
        .filter((j) => j.match && j.match.overallScore >= settings.minMatchScore && !j.applicationId && !j.isExpired)
        .slice(0, 3);
      for (const j of eligible) {
        await prepareApplicationMaterials(j.id);
      }
      summary = `Prepared tailored application packages for ${eligible.length} matching jobs.`;
    } else if (taskKey === 'AUTO_APPLY') {
      const res = await runAutoApplyCycle();
      summary =
        res.skippedReason ||
        `Processed ${res.processed}, confirmed ${res.confirmed}, manual exceptions ${res.manualExceptions}.`;
    } else if (taskKey === 'FOLLOW_UP_ENGINE') {
      const res = await processFollowUps();
      summary = `Checked ${res.checked} due applications, prepared ${res.drafted} drafts, sent ${res.sent}.`;
    } else if (taskKey === 'APIFY_SYNC') {
      const runs = await runApifyActorDiscovery();
      const savedTotal = runs.reduce((acc, r) => acc + r.jobsSaved, 0);
      summary = `Ran ${runs.length} Apify actors; saved ${savedTotal} new jobs.`;
    } else if (taskKey === 'DAILY_REPORT') {
      summary = 'Daily career analytics snapshot refreshed.';
    } else {
      summary = `Schedule ${taskKey} requires interactive Google Workspace session token when syncing Gmail/Calendar.`;
    }

    const row = await dbGet<{ interval_minutes: number }>(
      'SELECT interval_minutes FROM automation_schedules WHERE user_id = ? AND task_key = ?',
      [userId, taskKey]
    );
    const intervalMs = Number(row?.interval_minutes || 1440) * 60_000;
    const nextRun = new Date(Date.now() + intervalMs).toISOString();

    await dbRun(
      `UPDATE automation_schedules
       SET last_run_at = ?, next_run_at = ?, last_status = 'SUCCESS', last_summary = ?, retry_count = 0
       WHERE user_id = ? AND task_key = ?`,
      [now, nextRun, summary, userId, taskKey]
    );

    return { status: 'SUCCESS', summary };
  } catch (err: any) {
    const msg = err.message || 'Scheduled task failed';
    await logError('SCHEDULER', taskKey, msg);
    await dbRun(
      `UPDATE automation_schedules
       SET last_run_at = ?, last_status = 'FAILED', last_summary = ?, retry_count = retry_count + 1
       WHERE user_id = ? AND task_key = ?`,
      [now, msg, userId, taskKey]
    );
    return { status: 'FAILED', summary: msg };
  } finally {
    runningTasks.delete(lockKey);
  }
}

export function startAutomationScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setInterval(() => {
    void (async () => {
      try {
        const now = new Date().toISOString();
        const users = await listUserWorkspaces();
        for (const u of users) {
          await runWithUserContext(u.id, async () => {
            const schedules = await listSchedules();
            for (const s of schedules) {
              if (!s.enabled) continue;
              if (s.retryCount >= s.maxRetries) continue;
              if (!s.nextRunAt || s.nextRunAt <= now) {
                void executeScheduledTask(s.taskKey);
              }
            }
          });
        }
      } catch (err: any) {
        console.error('Scheduler tick failed:', err.message);
      }
    })();
  }, 60_000);
}
