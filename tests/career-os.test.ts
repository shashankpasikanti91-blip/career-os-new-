import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import {
  LOW_COST_MODEL_CATALOG,
  classifyShortlistTier,
  computeWeightedOverallScore,
  evaluateJobMatchDeterministic,
  formatScreeningReportText,
  validateApprovedLowCostModel,
  validateNaturalProseQuality,
} from '../src/server/ai.ts';
import { normalizeApifyDatasetItems } from '../src/server/apify.ts';
import {
  checkApplicationEligibility,
  confirmPortalSubmission,
  executeScheduledTask,
  screenJobsIntoPipeline,
  submitApplication,
} from '../src/server/automation.ts';
import {
  claimInitialPasscode,
  disableStoredPasscode,
  extractRequestSessionToken,
  getAuthStatus,
  setOrClaimPasscode,
  verifyCookieOriginMatchesHost,
  verifyPasscodeAndIssueToken,
  verifySessionTokenForUser,
} from '../src/server/auth.ts';
import {
  deleteProviderCredentials,
  detectUnknownEnvCredentials,
  getProviderSecrets,
  listCredentialSummaries,
  saveProviderCredentials,
  toggleProviderCredentialEnabled,
} from '../src/server/credentials.ts';
import {
  decryptSecret,
  decryptSecretJson,
  encryptSecret,
  encryptSecretJson,
  maskSecretValue,
} from '../src/server/crypto.ts';
import {
  DEFAULT_MARKETS,
  acceptApiKeyConsent,
  acceptLegalTerms,
  createBusinessEnquiry,
  createFeedbackSubmission,
  createManualApplication,
  createSupportTicket,
  dbRun,
  deleteApplicationRecord,
  deleteDocumentVersion,
  deleteUploadedResume,
  ensureApplicationForJob,
  exportFullBackup,
  getActivityMetadataConsent,
  getApiKeyConsentStatus,
  getApplicationById,
  getAutomationSettings,
  getDocumentVersionById,
  getJobById,
  getLegalAcceptanceStatus,
  getProductInsightsSummary,
  importApplicationsBatch,
  initDatabase,
  insertEmailLog,
  insertUploadedResume,
  listActivityShareHistory,
  listApplicationAttempts,
  listApplications,
  listBusinessEnquiries,
  listDocumentVersions,
  listEmailActivityAudit,
  listFeedbackSubmissions,
  listJobSourceObservations,
  listJobsWithMatches,
  listMergeCandidates,
  listSupportTickets,
  listUploadedResumes,
  listUserWorkspaces,
  recordEmailActivityAudit,
  recordProductAnalyticsEvent,
  renameUploadedResume,
  resolveMergeCandidate,
  restoreFullBackup,
  saveAutomationSettings,
  saveCareerProfile,
  saveDocumentVersion,
  setActivityMetadataConsent,
  setPrimaryUploadedResume,
  softArchiveJobOpportunity,
  updateApplicationFull,
  updateApplicationStatus,
  updateDocumentVersion,
  updateJobOpportunity,
  updateSupportTicketStatus,
  upsertJobMatch,
} from '../src/server/db.ts';
import { classifyJobApplicationMethod } from '../src/server/decisionEngine.ts';
import {
  detectJobGeography,
  generateSafeTestAdapterJobs,
  inferAustralianTimeZone,
  isJobAllowedForEnabledMarkets,
  markExpiredJobs,
  normalizeAndSaveDiscoveredJobs,
  normalizeAshbyJob,
  normalizeGreenhouseJob,
  normalizeJobicyJob,
  normalizeLeverJob,
  normalizeRemoteOkJob,
  runJobDiscovery,
  sanitizeAtsBoardToken,
  verifyJobFreshness,
} from '../src/server/discovery.ts';
import { listJobProviders, testJobProviderConnection } from '../src/server/providers.ts';
import { exportDocumentToDocxBuffer, exportDocumentToPdfBuffer } from '../src/server/exporter.ts';
import {
  extractSenderEmailAddress,
  parseJobListingsDeterministic,
  parseSingleAlertMessageToJobs,
} from '../src/server/gmailAlerts.ts';
import { getFriendlyGoogleOAuthError, normalizeGoogleOAuthErrorCode } from '../src/lib/googleOAuthErrors.ts';
import {
  buildAuthorizedRedirectUri,
  createGoogleAuthorizationUrl,
  detectGoogleOAuthEnvironment,
  disconnectGoogleAccount,
  getGoogleOAuthStatus,
  getValidServerGoogleAccessToken,
  handleGoogleOAuthCallback,
  resolveInstallationOAuthClient,
  seedTestOAuthTokenStateForUser,
} from '../src/server/googleOAuth.ts';
import { applyReconciliationFix, runReconciliationAudit } from '../src/server/reconciliation.ts';
import { runWithUserContext } from '../src/server/userContext.ts';
import {
  cancelCalendarEvent,
  createConfirmedInterviewEvent,
  encodeRfc2822Email,
  resolveAmbiguousEmailLink,
  sendGmailMessage,
  syncGmailMessages,
  updateConfirmedCalendarEvent,
} from '../src/server/workspace.ts';

const ROOT = process.cwd();

describe('Career OS Verification Suite', () => {
  let initialBackup: Record<string, unknown> | null = null;
  let initialBackupUser2: Record<string, unknown> | null = null;
  let initialBackupUser3: Record<string, unknown> | null = null;

  before(async () => {
    await initDatabase();
    initialBackup = await exportFullBackup(true);
    initialBackupUser2 = await runWithUserContext('user-2', () => exportFullBackup(true));
    initialBackupUser3 = await runWithUserContext('user-3', () => exportFullBackup(true));
  });

  after(async () => {
    if (initialBackup) {
      await restoreFullBackup(initialBackup);
    }
    if (initialBackupUser2) {
      await runWithUserContext('user-2', () => restoreFullBackup(initialBackupUser2!));
    }
    if (initialBackupUser3) {
      await runWithUserContext('user-3', () => restoreFullBackup(initialBackupUser3!));
    }
    await deleteProviderCredentials('JSEARCH');
    await runWithUserContext('user-2', async () => {
      await deleteProviderCredentials('JSEARCH');
      await deleteProviderCredentials('GEMINI');
      await disableStoredPasscode();
    });
    await runWithUserContext('user-3', async () => {
      await deleteProviderCredentials('JSEARCH');
      await deleteProviderCredentials('GEMINI');
    });
  });

  it('1. Enforces layout, collapsible navigation, mobile scroll-lock, and independent scrolling invariants', () => {
    const indexCss = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf-8');
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    const trackerTsx = fs.readFileSync(path.join(ROOT, 'src/components/TrackerView.tsx'), 'utf-8');
    const wizardTsx = fs.readFileSync(path.join(ROOT, 'src/components/OnboardingWizard.tsx'), 'utf-8');

    assert.match(indexCss, /html,\s*body,\s*#root\s*\{[\s\S]*height:\s*100%/);
    assert.ok(appTsx.includes('h-screen w-full overflow-hidden'), 'App root must lock viewport height');
    assert.ok(appTsx.includes('<aside'), 'Sidebar must use <aside>');
    assert.ok(appTsx.includes('overflow-y-auto shrink-0'), 'Sidebar must scroll independently');
    assert.ok(appTsx.includes('flex-1 min-w-0 min-h-0 flex flex-col'), 'Flex column must use min-h-0');
    assert.ok(appTsx.includes('sticky top-0'), 'Header must stay sticky');
    assert.ok(appTsx.includes('mainScrollRef.current?.scrollTo'), 'Switching pages must reset main scroll');
    assert.ok(
      appTsx.includes('<main ref={mainScrollRef} className="flex-1 min-h-0 overflow-y-auto">'),
      'Main content must scroll independently'
    );

    // Phase 33 collapsible navigation & scroll lock assertions
    assert.ok(appTsx.includes('career_os_sidebar_collapsed'), 'Sidebar collapsed state must persist in localStorage');
    assert.ok(appTsx.includes("e.key.toLowerCase() === 'b'"), 'Ctrl+B / Cmd+B shortcut must toggle sidebar');
    assert.ok(appTsx.includes('document.body.style.overflow'), 'Mobile menu must lock background body scrolling');
    assert.ok(appTsx.includes('CoverLetterStudioView'), 'Cover Letter Studio view must be wired into App.tsx');
    assert.ok(appTsx.includes('SourceIntelligenceView'), 'Source Intelligence & Reconciliation view must be wired into App.tsx');

    assert.ok(trackerTsx.includes('max-h-[90vh] overflow-y-auto'), 'Tracker modal must scroll independently');
    assert.ok(
      wizardTsx.includes('max-h-[92vh]') && wizardTsx.includes('overflow-y-auto'),
      'Wizard modal body must scroll independently'
    );
  });

  it('2. Supports 4-country market engine (IN, MY, SG, AU), Australian timezones, and US exclusion (TEST 5)', () => {
    assert.deepEqual(
      DEFAULT_MARKETS.map((m) => [m.countryCode, m.currency]),
      [
        ['IN', 'INR'],
        ['MY', 'MYR'],
        ['SG', 'SGD'],
        ['AU', 'AUD'],
      ]
    );

    assert.equal(inferAustralianTimeZone('Sydney, NSW'), 'Australia/Sydney');
    assert.equal(inferAustralianTimeZone('Melbourne, VIC'), 'Australia/Melbourne');
    assert.equal(inferAustralianTimeZone('Brisbane, QLD'), 'Australia/Brisbane');
    assert.equal(inferAustralianTimeZone('Perth, WA'), 'Australia/Perth');
    assert.equal(inferAustralianTimeZone('Adelaide, SA'), 'Australia/Adelaide');

    const usOnlyRole = {
      countryCode: '',
      remoteType: 'REMOTE' as const,
      remoteEligibleCountries: [],
      location: 'Remote - US Only',
      description: 'Must reside in the US and be authorized to work in the United States.',
      applyUrl: 'https://example.com/jobs/us-only',
    };
    const geoUs = detectJobGeography(usOnlyRole);
    assert.equal(geoUs.isUsRestricted, true);
    assert.equal(isJobAllowedForEnabledMarkets(usOnlyRole, ['IN', 'MY', 'SG', 'AU']), false);
    assert.equal(isJobAllowedForEnabledMarkets(usOnlyRole, ['IN', 'MY', 'SG', 'AU', 'US']), true);

    const sgRole = {
      countryCode: 'SG',
      remoteType: 'HYBRID' as const,
      remoteEligibleCountries: ['SG'],
      location: 'Singapore',
      description: 'Backend engineer in Singapore.',
      applyUrl: 'https://www.mycareersfuture.gov.sg/job/abc',
    };
    assert.equal(isJobAllowedForEnabledMarkets(sgRole, ['IN', 'MY', 'SG', 'AU']), true);

    const safeJobs = generateSafeTestAdapterJobs(['IN', 'MY', 'SG', 'AU']);
    assert.deepEqual(
      Array.from(new Set(safeJobs.map((j) => j.countryCode))),
      ['IN', 'MY', 'SG', 'AU']
    );
  });

  it('3. Encrypts secrets with AES-256-GCM and never leaks plaintext keys in summaries or backups (TEST 14b)', async () => {
    const rawSecret = 'rapidapi_test_secret_9876543210abcd';
    const blob = encryptSecret(rawSecret);
    assert.ok(blob.split(':').length === 3);
    assert.notEqual(blob, rawSecret);
    assert.equal(decryptSecret(blob), rawSecret);

    const jsonBlob = encryptSecretJson({ apiKey: rawSecret });
    assert.deepEqual(decryptSecretJson(jsonBlob), { apiKey: rawSecret });
    assert.equal(maskSecretValue(rawSecret).endsWith('abcd'), true);
    assert.equal(maskSecretValue(rawSecret).includes('987654'), false);

    const saved = await saveProviderCredentials('JSEARCH', { apiKey: rawSecret });
    assert.equal(saved.configured, true);
    assert.equal(saved.maskedValues.apiKey.endsWith('abcd'), true);
    assert.equal(saved.maskedValues.apiKey.includes('987654'), false);

    const summaries = await listCredentialSummaries();
    assert.equal(JSON.stringify(summaries).includes(rawSecret), false);

    const retrieved = await getProviderSecrets('JSEARCH');
    assert.equal(retrieved.apiKey, rawSecret);

    const backup = await exportFullBackup(true);
    assert.equal('encrypted_credentials' in backup, false);
    assert.equal('auth_config' in backup, false);
    assert.equal(JSON.stringify(backup).includes(rawSecret), false);
  });

  it('4. Splits multi-listing Gmail alerts, tracks provenance, resists sender spoofing, and enforces GET-only (TEST 4)', async () => {
    assert.equal(extractSenderEmailAddress('Naukri Alerts <alerts@naukri.com>'), 'alerts@naukri.com');
    assert.equal(extractSenderEmailAddress('"Fake alerts@seek.com.au" <phish@evil.invalid>'), 'phish@evil.invalid');

    const htmlDigest = `
      <div>
        <div>
          <a href="https://www.naukri.com/job-listings-senior-ts-101">Senior TypeScript Engineer</a>
          <div>Acme India Tech | Bengaluru, India | INR 30,00,000 - 40,00,000</div>
        </div>
        <div>
          <a href="https://www.jobstreet.com.my/en/job/platform-eng-202">Platform Software Engineer</a>
          <div>Kuala Lumpur FinTech | Kuala Lumpur, Malaysia | MYR 120,000</div>
        </div>
        <div>
          <a href="https://www.seek.com.au/job/staff-react-303">Staff React Engineer</a>
          <div>Harbour Digital | Sydney, Australia | AUD 175,000</div>
        </div>
        <a href="https://www.naukri.com/unsubscribe">Unsubscribe from alerts</a>
      </div>
    `;

    const parsed = parseJobListingsDeterministic({
      subject: 'Your Daily Job Alerts',
      sender: 'alerts@naukri.com',
      textBody: '',
      htmlBody: htmlDigest,
    });

    assert.equal(parsed.length, 3);
    assert.deepEqual(
      parsed.map((j) => j.countryCode),
      ['IN', 'MY', 'AU']
    );

    const singleParsed = await parseSingleAlertMessageToJobs({
      gmailMessageId: 'gmail-msg-test-001',
      threadId: 'thread-001',
      sender: 'alerts@naukri.com',
      subject: 'Your Daily Job Alerts',
      receivedAt: new Date().toISOString(),
      textBody: '',
      htmlBody: htmlDigest,
    });
    assert.equal(singleParsed.length, 3);
    assert.equal(singleParsed[0].gmailMessageId, 'gmail-msg-test-001');
    assert.equal(singleParsed[0].collectionMethod, 'GMAIL_ALERT');

    const gmailAlertsSource = fs.readFileSync(path.join(ROOT, 'src/server/gmailAlerts.ts'), 'utf-8');
    assert.equal(gmailAlertsSource.includes('/modify'), false, 'Alert scanner must never call modify');
    assert.equal(gmailAlertsSource.includes('/trash'), false, 'Alert scanner must never call trash');
    assert.equal(gmailAlertsSource.includes("method: 'DELETE'"), false, 'Alert scanner must never delete');
    assert.equal(gmailAlertsSource.includes("method: 'POST'"), false, 'Alert scanner must only issue GET requests');
  });

  it('5. Enforces strict low-cost AI model allowlist and blocks flagship/Pro/reasoning models (Phases 30-31)', () => {
    assert.ok(LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'OPENROUTER' && m.id === 'openai/gpt-4.1-mini'));
    assert.ok(LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'OPENROUTER' && m.id === 'openai/gpt-4.1-nano'));
    assert.ok(LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'OPENROUTER' && m.id === 'google/gemini-2.5-flash-lite'));
    assert.ok(
      LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'OPENROUTER' && m.id === 'meta-llama/llama-3.3-70b-instruct:free')
    );
    assert.ok(LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'OPENAI' && m.id === 'gpt-5.4-mini'));
    assert.ok(LOW_COST_MODEL_CATALOG.some((m) => m.provider === 'GEMINI' && m.id === 'gemini-4-hydrogen'));

    assert.equal(validateApprovedLowCostModel('OPENROUTER', 'openai/gpt-4.1-mini').id, 'openai/gpt-4.1-mini');
    assert.equal(validateApprovedLowCostModel('OPENAI', 'gpt-4o-mini').id, 'gpt-4o-mini');
    assert.equal(validateApprovedLowCostModel('GEMINI', 'gemini-3.1-flash-lite').id, 'gemini-3.1-flash-lite');

    for (const banned of ['gemini-4-neon', 'gemini-4-carbon', 'gpt-5', 'claude-3-opus', 'o3-pro', 'deepseek-r1']) {
      assert.throws(() => validateApprovedLowCostModel('OPENROUTER', banned), /Model policy violation/i);
      assert.throws(() => validateApprovedLowCostModel('GEMINI', banned), /Model policy violation/i);
    }

    const aiSource = fs.readFileSync(path.join(ROOT, 'src/server/ai.ts'), 'utf-8');
    assert.ok(aiSource.includes('<UNTRUSTED_JOB_DESCRIPTION>'), 'AI evaluator must fence untrusted JD content');
  });

  it('6. Computes 100-pt weighted match scores with omitted-criteria redistribution and exact Screening Report headings (Phases 27-28)', () => {
    const weighted = computeWeightedOverallScore({
      technicalScore: 90,
      coreResponsibilitiesScore: 80,
      experienceScore: 100,
      industryScore: null, // omitted by JD -> weight redistributed proportionally
      toolsPlatformsScore: 85,
      locationScore: 100,
      educationScore: null, // omitted by JD
      roleAlignmentScore: 90,
    });
    assert.ok(weighted >= 88 && weighted <= 93, `Expected ~90 weighted score, got ${weighted}`);

    assert.equal(classifyShortlistTier(92), 'P1_PRIORITY');
    assert.equal(classifyShortlistTier(86), 'P2_STRONG');
    assert.equal(classifyShortlistTier(82), 'P3_QUALIFIED');
    assert.equal(classifyShortlistTier(74), 'P4_SECONDARY');
    assert.equal(classifyShortlistTier(69), 'NOT_SHORTLISTED');

    const report = formatScreeningReportText({
      strengths: ['Verified TypeScript production ownership.'],
      weaknesses: ['No documented fintech compliance certification.'],
      riskScore: 'Low',
      worstCaseScenario: 'Strict domain preference for payment rails.',
      rewardScore: 'High',
      bestCaseScenario: 'Rapid onboarding across Node.js services.',
      fitType: 'Long-term',
      overallFitRating: 8.6,
      justification: 'Strong technical alignment across verified skills.',
    });

    for (const heading of [
      'Candidate Strengths',
      'Candidate Weaknesses',
      'Risk Factor',
      'Reward Factor',
      'Overall Fit Rating (0–10)',
      'Justification for Rating',
    ]) {
      assert.ok(report.formattedReport.includes(heading), `Missing Screening Report heading: ${heading}`);
    }
  });

  it('7. Enforces natural prose quality validator and exports valid PDF & DOCX cover letters (TEST 11 & TEST 12)', async () => {
    const cleanLetter = `Dear Hiring Manager at Harbour Cloud,

I am writing to apply for the Senior Platform Engineer position in Singapore. Over the past seven years I built distributed APIs using TypeScript, Node.js, PostgreSQL and Kubernetes for regulated enterprise workloads.

Your engineering brief highlights API latency reduction and multi-region failover. In my previous role I led the migration from synchronous REST workers to idempotent event queues, cutting p99 latency across payment endpoints while keeping deployment rollbacks simple.

Thank you for considering my application.

Sincerely,
Asha Rao`;

    const passCheck = validateNaturalProseQuality({
      text: cleanLetter,
      candidateName: 'Asha Rao',
      targetCompany: 'Harbour Cloud',
      targetRole: 'Senior Platform Engineer',
      isCoverLetter: true,
    });
    assert.equal(passCheck.ok, true, `Expected clean cover letter to pass, warnings: ${passCheck.warnings.join('; ')}`);

    const badLetter =
      'Dear [Company Name], I am thrilled to apply and leveraging cutting-edge technologies — with backend apps, and systems.';
    const failCheck = validateNaturalProseQuality({
      text: badLetter,
      candidateName: 'Asha Rao',
      targetCompany: 'Harbour Cloud',
      targetRole: 'Senior Platform Engineer',
      isCoverLetter: true,
    });
    assert.equal(failCheck.ok, false);
    assert.ok(failCheck.clichesFound.length > 0, 'Must catch AI clichés');
    assert.ok(failCheck.punctuationIssues.length >= 2, 'Must catch em dash and Oxford comma');
    assert.ok(failCheck.identityIssues.length >= 2, 'Must catch placeholders and missing company/candidate name');

    const coverDoc = await saveDocumentVersion({
      applicationId: null,
      jobId: null,
      docType: 'COVER_LETTER',
      templateName: 'Business Letter',
      title: 'Harbour Cloud Cover Letter',
      contentMarkdown: cleanLetter,
      keywordsUsed: ['TypeScript', 'PostgreSQL'],
      countryStyle: 'SG',
      writingApproach: 'TECHNICAL_ACHIEVEMENT',
    });

    const pdfBuf = await exportDocumentToPdfBuffer(coverDoc);
    assert.equal(pdfBuf.subarray(0, 4).toString('utf-8'), '%PDF');
    assert.ok(pdfBuf.length > 500);

    const docxBuf = await exportDocumentToDocxBuffer(coverDoc);
    assert.equal(docxBuf.subarray(0, 2).toString('utf-8'), 'PK');
    assert.ok(docxBuf.length > 500);
  });

  it('8. Covers provenance, multi-source dedupe/merge review, freshness blocking, Apify rejection, idempotent timeout, email disambiguation, schedule guard, and reconciliation (TEST 1-15)', async () => {
    // TEST 1 & 2: Multi-source auto-merge (>0.8) + provenance separation + borderline merge candidate (0.5-0.8)
    const freshDate = new Date(Date.now() - 2 * 86400_000).toISOString();
    const resA = await normalizeAndSaveDiscoveredJobs(
      [
        {
          externalId: 'greenhouse-abc-901',
          source: 'Company Career Page',
          originalSource: 'Meridian ATS Career Portal',
          collectionMethod: 'COMPANY_CAREER_FEED',
          technicalProvider: 'GREENHOUSE_DIRECT',
          title: 'Principal Distributed Systems Engineer',
          company: 'Meridian Payments Pte Ltd',
          companyInfo: 'Payments infrastructure',
          countryCode: 'SG',
          countryName: 'Singapore',
          city: 'Singapore',
          region: 'Singapore',
          location: 'Singapore',
          remoteType: 'HYBRID',
          remoteEligibleCountries: ['SG'],
          salaryMin: 160000,
          salaryMax: 195000,
          salaryCurrency: 'SGD',
          salaryText: 'SGD 160,000 - 195,000',
          experienceLevel: 'Senior',
          employmentType: 'Full-time',
          industry: 'FinTech',
          description: 'Build distributed payments services in TypeScript, Go, and PostgreSQL across APAC.',
          applyUrl: 'https://boards.greenhouse.io/meridian/jobs/901',
          originalUrl: 'https://boards.greenhouse.io/meridian/jobs/901',
          submissionMethod: 'EXTERNAL_PORTAL',
          recruiterName: '',
          recruiterEmail: '',
          postedAt: freshDate,
          expiresAt: null,
        },
      ],
      ['IN', 'MY', 'SG', 'AU']
    );
    assert.equal(resA.inserted, 1);
    const jobA = resA.insertedJobs[0];
    assert.equal(jobA.originalSource, 'Meridian ATS Career Portal');
    assert.equal(jobA.collectionMethod, 'COMPANY_CAREER_FEED');
    assert.equal(jobA.technicalProvider, 'GREENHOUSE_DIRECT');

    // Same job reported by JSearch (>0.8 confidence -> auto-merges & increments sourceCount)
    const resB = await normalizeAndSaveDiscoveredJobs(
      [
        {
          externalId: 'jsearch-meridian-901',
          source: 'JSearch',
          originalSource: 'JSearch Aggregator',
          collectionMethod: 'LICENSED_AGGREGATOR',
          technicalProvider: 'JSEARCH',
          title: 'Principal Distributed Systems Engineer',
          company: 'Meridian Payments Pte Ltd',
          companyInfo: '',
          countryCode: 'SG',
          countryName: 'Singapore',
          city: 'Singapore',
          region: 'Singapore',
          location: 'Singapore',
          remoteType: 'HYBRID',
          remoteEligibleCountries: ['SG'],
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: 'SGD',
          salaryText: '',
          experienceLevel: 'Senior',
          employmentType: 'Full-time',
          industry: 'FinTech',
          description: 'Distributed systems role in Singapore.',
          applyUrl: 'https://www.linkedin.com/jobs/view/999001',
          originalUrl: 'https://www.linkedin.com/jobs/view/999001',
          submissionMethod: 'EXTERNAL_PORTAL',
          recruiterName: '',
          recruiterEmail: '',
          postedAt: freshDate,
          expiresAt: null,
        },
      ],
      ['IN', 'MY', 'SG', 'AU']
    );
    assert.equal(resB.duplicatesSkipped, 1);
    const observations = await listJobSourceObservations(jobA.id);
    assert.ok(observations.length >= 2, 'Auto-merged job must record multiple source observations');

    // Borderline 0.5-0.8 match -> creates pending merge candidate
    const resC = await normalizeAndSaveDiscoveredJobs(
      [
        {
          externalId: 'rss-meridian-902',
          source: 'RSS Feed',
          originalSource: 'Engineering RSS',
          collectionMethod: 'RSS_FEED',
          technicalProvider: 'RSS',
          title: 'Principal Distributed Systems Engineer Lead',
          company: 'Meridian Payments Pte Ltd',
          companyInfo: '',
          countryCode: 'SG',
          countryName: 'Singapore',
          city: 'Singapore',
          region: 'Singapore',
          location: 'Singapore',
          remoteType: 'HYBRID',
          remoteEligibleCountries: ['SG'],
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: 'SGD',
          salaryText: '',
          experienceLevel: 'Senior',
          employmentType: 'Full-time',
          industry: 'FinTech',
          description: 'Lead APAC distributed systems team.',
          applyUrl: 'https://example.com/meridian-lead',
          originalUrl: 'https://example.com/meridian-lead',
          submissionMethod: 'EXTERNAL_PORTAL',
          recruiterName: '',
          recruiterEmail: '',
          postedAt: freshDate,
          expiresAt: null,
        },
      ],
      ['IN', 'MY', 'SG', 'AU']
    );
    assert.equal(resC.mergeCandidatesFlagged, 1);
    const pendingCandidates = (await listMergeCandidates()).filter((c) => c.status === 'PENDING_REVIEW');
    assert.ok(pendingCandidates.length >= 1);

    // TEST 3: Apify malformed/empty dataset rejection
    const apifyNormalized = normalizeApifyDatasetItems(
      [
        { invalid: true },
        { title: 'Cloud Architect', company: 'Southern Cross Tech', location: 'Melbourne, Australia', applyUrl: 'https://example.com/melb' },
      ],
      {
        id: 'test-actor',
        name: 'Test Actor',
        actorId: 'test/actor',
        sourceDomain: 'seek.com.au',
        enabled: true,
        countries: ['AU'],
        maxItemsPerRun: 10,
        inputJson: '{}',
        scheduleMinutes: 60,
      }
    );
    assert.equal(apifyNormalized.valid.length, 1);
    assert.equal(apifyNormalized.rejectedCount, 1);

    // TEST 6: Freshness cutoff blocks stale (>30 days) or closed listings
    const oldPosted = new Date(Date.now() - 45 * 86400_000).toISOString();
    const staleCheck = verifyJobFreshness(
      { postedAt: oldPosted, expiresAt: null, description: 'Open role', applyUrl: 'https://example.com/old', title: 'Old Role' },
      30
    );
    assert.equal(staleCheck.freshnessStatus, 'EXPIRED');
    assert.equal(staleCheck.isExpired, true);

    const closedCheck = verifyJobFreshness(
      { postedAt: freshDate, expiresAt: null, description: 'This role is closed and no longer accepting applications.', applyUrl: 'https://example.com/closed', title: 'Closed Role' },
      30
    );
    assert.equal(closedCheck.freshnessStatus, 'CLOSED');
    assert.equal(closedCheck.isOpen, false);

    await dbRun('UPDATE jobs SET posted_at = ?, is_expired = ? WHERE id = ?', [oldPosted, 0, resC.insertedJobs[0].id]);
    const expireSweep = await markExpiredJobs();
    assert.ok(expireSweep.expiredMarked >= 1);
    const expiredJob = (await getJobById(resC.insertedJobs[0].id))!;
    assert.equal(expiredJob.isExpired, true);
    const eligibilityExpired = await checkApplicationEligibility(expiredJob);
    assert.equal(eligibilityExpired.eligible, false);

    // TEST 7 & 10: Critical mismatch / <70 blocks auto-apply; external portal routes to MANUAL_ACTION_REQUIRED
    await saveCareerProfile({ verifiedByUser: true });
    await upsertJobMatch(jobA.id, {
      overallScore: 62,
      category: 'BELOW_THRESHOLD',
      shortlistTier: 'NOT_SHORTLISTED',
      technicalScore: 60,
      experienceScore: 65,
      titleScore: 70,
      industryScore: 80,
      locationScore: 100,
      salaryScore: 90,
      educationScore: 70,
      seniorityScore: 65,
      employmentTypeScore: 100,
      toolsPlatformsScore: 60,
      roleAlignmentScore: 65,
      matchingSkills: ['TypeScript'],
      missingSkills: ['Go'],
      experienceGaps: [],
      importantRequirements: ['Go'],
      concerns: ['Critical skill gap in Go'],
      mandatoryChecks: [{ requirement: 'Go', required: true, status: 'CRITICAL_MISMATCH', evidenceQuote: 'Not evidenced' }],
      evidenceQuotes: ['TypeScript API work'],
      screeningReport: null,
      recommendation: 'Do not shortlist',
      reasons: ['Below threshold'],
      aiProvider: 'OPENROUTER',
      modelUsed: 'openai/gpt-4.1-mini',
      promptVersion: 'test',
      scoringVersion: 'v2',
      jdContentHash: jobA.jdContentHash,
      profileVersionId: null,
      evaluatedAt: new Date().toISOString(),
    });
    const lowJob = (await getJobById(jobA.id))!;
    const lowElig = await checkApplicationEligibility(lowJob);
    assert.equal(lowElig.eligible, false);

    // External portal -> MANUAL_ACTION_REQUIRED without fabricating confirmation
    const extApp = await ensureApplicationForJob(jobA.id, 'READY_TO_APPLY', 'Testing external portal route');
    const extResume = await saveDocumentVersion({
      applicationId: extApp.id,
      jobId: jobA.id,
      docType: 'TAILORED_RESUME',
      templateName: 'Modern Executive',
      title: `${jobA.company} Resume`,
      contentMarkdown: '# Candidate Resume\n\nVerified TypeScript and PostgreSQL experience.',
      keywordsUsed: ['TypeScript'],
    });
    const extCover = await saveDocumentVersion({
      applicationId: extApp.id,
      jobId: jobA.id,
      docType: 'COVER_LETTER',
      templateName: 'Business Letter',
      title: `${jobA.company} Cover Letter`,
      contentMarkdown: 'Dear Hiring Team,\n\nI am applying for the Systems Engineer position.',
      keywordsUsed: ['TypeScript'],
    });
    await updateApplicationStatus(extApp.id, 'READY_TO_APPLY', 'Prepared external portal documents', {
      tailoredResumeId: extResume.id,
      coverLetterId: extCover.id,
      applicationEmailSubject: `Application for ${jobA.title}`,
      applicationEmailBody: 'Attached are my tailored resume and cover letter.',
    });
    const extSubmit = await submitApplication(extApp.id, { isAutomated: false });
    assert.equal(extSubmit.status, 'MANUAL_ACTION_REQUIRED');
    assert.equal(extSubmit.submissionConfirmation, '');

    // TEST 8 & 9: Safe Test Adapter prep versioning, timeout -> SUBMITTED_UNCONFIRMED, and idempotency lock
    await saveAutomationSettings({ productionMode: false });
    const firstRun = await runJobDiscovery(['SAFE_TEST_ADAPTER']);
    assert.ok(firstRun.fetched >= 5);
    const secondRun = await runJobDiscovery(['SAFE_TEST_ADAPTER']);
    assert.equal(secondRun.inserted, 0);
    assert.ok(secondRun.duplicatesSkipped >= 5);

    const safeJobs = (await listJobsWithMatches()).filter((j) => j.submissionMethod === 'SAFE_TEST_ADAPTER');
    assert.ok(safeJobs.length >= 2);
    const safeJob1 = safeJobs[0];
    const safeJob2 = safeJobs[1];

    const app1 = await ensureApplicationForJob(safeJob1.id, 'SHORTLISTED', 'Idempotency timeout test');
    const r1 = await saveDocumentVersion({
      applicationId: app1.id,
      jobId: safeJob1.id,
      docType: 'TAILORED_RESUME',
      templateName: 'Modern Executive',
      title: `${safeJob1.company} Resume`,
      contentMarkdown: '# Candidate Resume\n\nVerified TypeScript, React, Node.js, PostgreSQL experience.',
      keywordsUsed: ['TypeScript'],
    });
    const r2 = await saveDocumentVersion({
      applicationId: app1.id,
      jobId: safeJob1.id,
      docType: 'TAILORED_RESUME',
      templateName: 'Modern Executive',
      title: `${safeJob1.company} Resume`,
      contentMarkdown: '# Candidate Resume\n\nRevised PostgreSQL & Node.js experience.',
      keywordsUsed: ['TypeScript', 'PostgreSQL'],
      parentVersionId: r1.id,
    });
    assert.equal(r2.versionNumber, 2);
    assert.equal(r2.parentVersionId, r1.id);

    const cl1 = await saveDocumentVersion({
      applicationId: app1.id,
      jobId: safeJob1.id,
      docType: 'COVER_LETTER',
      templateName: 'Business Letter',
      title: `${safeJob1.company} Cover Letter`,
      contentMarkdown: 'Dear Hiring Team,\n\nI am writing to apply for this engineering position.',
      keywordsUsed: ['TypeScript'],
    });
    const jobDocs = await listDocumentVersions(safeJob1.id);
    assert.ok(jobDocs.some((d) => d.docType === 'COVER_LETTER'));
    assert.ok(jobDocs.some((d) => d.docType === 'TAILORED_RESUME'));

    await updateApplicationStatus(app1.id, 'READY_TO_APPLY', 'Prepared for timeout test', {
      tailoredResumeId: r2.id,
      coverLetterId: cl1.id,
      applicationEmailSubject: `Application for ${safeJob1.title}`,
      applicationEmailBody: 'Concise email body distinct from formal cover letter.',
    });

    // Simulate timeout -> SUBMITTED_UNCONFIRMED & block duplicate retry
    const unconfirmedApp = await submitApplication(app1.id, { isAutomated: false, simulateTimeout: true });
    assert.equal(unconfirmedApp.submissionOutcome, 'SUBMITTED_UNCONFIRMED');
    assert.equal(unconfirmedApp.status, 'MANUAL_ACTION_REQUIRED');
    const attemptsAfterTimeout = await listApplicationAttempts(app1.id);
    assert.equal(attemptsAfterTimeout.length, 1);
    assert.equal(attemptsAfterTimeout[0].submissionOutcome, 'SUBMITTED_UNCONFIRMED');

    await assert.rejects(
      () => submitApplication(app1.id, { isAutomated: false }),
      /Duplicate submission prevented/i
    );

    // Confirmed Safe Test Adapter submission on second job
    const app2 = await ensureApplicationForJob(safeJob2.id, 'SHORTLISTED', 'Integration confirm test');
    const rSafe2 = await saveDocumentVersion({
      applicationId: app2.id,
      jobId: safeJob2.id,
      docType: 'TAILORED_RESUME',
      templateName: 'Modern Executive',
      title: `${safeJob2.company} Resume`,
      contentMarkdown: '# Candidate Resume\n\nVerified TypeScript & React.',
      keywordsUsed: ['TypeScript'],
    });
    const clSafe2 = await saveDocumentVersion({
      applicationId: app2.id,
      jobId: safeJob2.id,
      docType: 'COVER_LETTER',
      templateName: 'Business Letter',
      title: `${safeJob2.company} Cover Letter`,
      contentMarkdown: 'Dear Hiring Team,\n\nApplication letter.',
      keywordsUsed: ['TypeScript'],
    });
    await updateApplicationStatus(app2.id, 'READY_TO_APPLY', 'Ready', {
      tailoredResumeId: rSafe2.id,
      coverLetterId: clSafe2.id,
      applicationEmailSubject: `Application for ${safeJob2.title}`,
      applicationEmailBody: 'Email body.',
    });
    const submitted2 = await submitApplication(app2.id, { isAutomated: false });
    assert.equal(submitted2.status, 'APPLIED_CONFIRMED');
    assert.ok(submitted2.submissionConfirmation.startsWith('TEST-CONF-'));

    // TEST 13: Multi-application same-company email ambiguity -> confirmation -> resolution
    const ambigEmail = await insertEmailLog({
      applicationId: null,
      gmailMessageId: 'ambig-email-1',
      threadId: 'ambig-thread-1',
      direction: 'INBOUND',
      sender: 'recruiter@meridian.example',
      recipient: 'me',
      subject: 'Interview invite for Distributed Systems role',
      snippet: 'We would like to invite you to an interview.',
      bodyText: 'We would like to invite you to an interview next week.',
      classification: 'INTERVIEW_INVITE',
      extractedData: { confidence: 0.72 },
      deliveryStatus: 'NEEDS_CONFIRMATION',
      needsConfirmation: true,
      sentAt: new Date().toISOString(),
    });
    assert.equal(ambigEmail.needsConfirmation, true);
    assert.equal(ambigEmail.applicationId, null);

    // TEST 15: Reconciliation audit detects unconfirmed submission, pending merge, and ambiguous email + applies safe fixes
    const auditBefore = await runReconciliationAudit();
    assert.ok(auditBefore.issues.some((i) => i.category === 'UNCONFIRMED_SUBMISSION'));
    assert.ok(auditBefore.issues.some((i) => i.category === 'PENDING_MERGE_CANDIDATE'));
    assert.ok(auditBefore.issues.some((i) => i.category === 'AMBIGUOUS_EMAIL_LINK'));

    const resolvedEmail = await resolveAmbiguousEmailLink(ambigEmail.id, app2.id);
    assert.equal(resolvedEmail.applicationId, app2.id);
    assert.equal(resolvedEmail.needsConfirmation, false);
    const updatedApp2 = (await getApplicationById(app2.id))!;
    assert.equal(updatedApp2.status, 'INTERVIEW_SCHEDULED');

    const unconfIssue = auditBefore.issues.find((i) => i.category === 'UNCONFIRMED_SUBMISSION')!;
    await applyReconciliationFix(unconfIssue.id, 'MARK_FAILED');
    const resolvedApp1 = (await getApplicationById(app1.id))!;
    assert.equal(resolvedApp1.status, 'APPLICATION_FAILED');

    await resolveMergeCandidate(pendingCandidates[0].id, 'KEPT_SEPARATE');

    // TEST 14: Schedule double-trigger overlap protection
    const [runA, runB] = await Promise.all([
      executeScheduledTask('DAILY_REPORT'),
      executeScheduledTask('DAILY_REPORT'),
    ]);
    assert.ok(
      [runA.status, runB.status].includes('SKIPPED') || runA.status === 'SUCCESS',
      'Concurrent duplicate schedule run must skip overlap cleanly'
    );

    // Phase 32 Workspace OAuth Drive + Docs scope check
    const workspaceAuthSource = fs.readFileSync(path.join(ROOT, 'src/lib/workspaceAuth.ts'), 'utf-8');
    assert.ok(workspaceAuthSource.includes('https://www.googleapis.com/auth/drive.file'));
    assert.ok(workspaceAuthSource.includes('https://www.googleapis.com/auth/documents'));

    // Backup roundtrip across all 22 tables
    const snapshot = await exportFullBackup(true);
    assert.equal(snapshot.app, 'Career OS');
    const restoreRes = await restoreFullBackup(snapshot);
    assert.equal(restoreRes.restoredTables, 22);
  });

  it('9. Isolates 3 user workspaces (user-1, user-2, user-3) across jobs, applications, credentials, and passcodes', async () => {
    const workspaces = await listUserWorkspaces();
    assert.deepEqual(
      workspaces.map((w) => w.id),
      ['user-1', 'user-2', 'user-3']
    );

    const secret2 = 'secret_user2_key_abcd1234';
    await runWithUserContext('user-2', async () => {
      await saveCareerProfile({ fullName: 'Workspace Two Candidate', verifiedByUser: true });
      await saveProviderCredentials('JSEARCH', { apiKey: secret2 });
      await createManualApplication({
        title: 'User-2 Isolated Role',
        company: 'Workspace Two Labs',
        countryCode: 'SG',
        status: 'APPLIED_CONFIRMED',
      });
      await setOrClaimPasscode('testpass22');
      const auth2 = await getAuthStatus();
      assert.equal(auth2.passcodeProtectionActive, true);
    });

    await runWithUserContext('user-3', async () => {
      const apps3 = await listApplications();
      assert.equal(apps3.some((a) => a.job?.company === 'Workspace Two Labs'), false);
      const auth3 = await getAuthStatus();
      assert.equal(auth3.passcodeProtectionActive, false);
      const secrets3 = await getProviderSecrets('JSEARCH');
      assert.notEqual(secrets3.apiKey, secret2);
    });
  });

  it('10. Classifies, toggles, and detects unknown env credentials safely without plaintext leaks', async () => {
    const secretKey = 'sk-or-v1-test-credential-toggle-xyz99';
    const prevExtraEnv = process.env.UNMAPPED_CUSTOM_API_KEY;
    process.env.UNMAPPED_CUSTOM_API_KEY = 'raw_unmapped_env_secret_778899';

    try {
      await runWithUserContext('user-2', async () => {
        await saveProviderCredentials('GEMINI', { apiKey: secretKey });
        const enabledSummaries = await listCredentialSummaries();
        const geminiEnabled = enabledSummaries.find((c) => c.provider === 'GEMINI')!;
        assert.equal(geminiEnabled.configured, true);
        assert.equal(geminiEnabled.enabled, true);
        assert.equal(geminiEnabled.classification, 'REQUIRED');

        const activeSecret = await getProviderSecrets('GEMINI');
        assert.equal(activeSecret.apiKey, secretKey);

        // Disable credential -> encrypted blob preserved, but runtime secret lookup returns {}
        const disabledSummary = await toggleProviderCredentialEnabled('GEMINI', false);
        assert.equal(disabledSummary.enabled, false);
        assert.equal(disabledSummary.configured, true);
        const disabledSecret = await getProviderSecrets('GEMINI');
        assert.deepEqual(disabledSecret, {});

        // Re-enable credential -> restored cleanly
        await toggleProviderCredentialEnabled('GEMINI', true);
        const restoredSecret = await getProviderSecrets('GEMINI');
        assert.equal(restoredSecret.apiKey, secretKey);

        const unknowns = detectUnknownEnvCredentials();
        const customUnknown = unknowns.find((u) => u.provider === 'ENV:UNMAPPED_CUSTOM_API_KEY');
        assert.ok(customUnknown, 'Unknown env key must be detected read-only');
        assert.equal(customUnknown!.classification, 'UNKNOWN');
        assert.equal(customUnknown!.isUnknownEnvKey, true);
        assert.equal(customUnknown!.maskedValues.value.endsWith('8899'), true);
        assert.equal(customUnknown!.maskedValues.value.includes('raw_unmapped_env_secret'), false);
      });
    } finally {
      if (prevExtraEnv === undefined) {
        delete process.env.UNMAPPED_CUSTOM_API_KEY;
      } else {
        process.env.UNMAPPED_CUSTOM_API_KEY = prevExtraEnv;
      }
    }
  });

  it('11. Separates Production Mode from Test Mode and blocks synthetic Safe Test Adapter runs in Production', async () => {
    await runWithUserContext('user-3', async () => {
      await saveAutomationSettings({ productionMode: true });
      const prodRun = await runJobDiscovery(['SAFE_TEST_ADAPTER']);
      const adapterReport = prodRun.providerStatus.find((p) => p.provider === 'Safe Test Adapter');
      assert.ok(adapterReport);
      assert.equal(adapterReport!.status, 'SKIPPED');
      assert.equal(adapterReport!.fetched, 0);

      // Synthetic job cannot be auto-applied or submitted when Production Mode is active
      const syntheticRaw = generateSafeTestAdapterJobs(['SG'])[0];
      const saved = await normalizeAndSaveDiscoveredJobs([syntheticRaw], ['SG']);
      const fallbackJob = saved.insertedJobs[0]
        ? saved.insertedJobs[0]
        : (await listJobsWithMatches()).find((j) => j.submissionMethod === 'SAFE_TEST_ADAPTER' && j.countryCode === 'SG')!;
      const job = (await getJobById(fallbackJob.id))!;
      const elig = await checkApplicationEligibility(job);
      assert.equal(elig.eligible, false);
      assert.ok(elig.reasons.some((r) => /Production Mode/i.test(r)));

      const app = await ensureApplicationForJob(job.id, 'READY_TO_APPLY', 'Prod mode safety check');
      await assert.rejects(
        () => submitApplication(app.id, { isAutomated: false }),
        /Production Mode is active/i
      );
    });
  });

  it('12. Supports manual application creation and batch import into Application Tracker', async () => {
    await runWithUserContext('user-3', async () => {
      const manual = await createManualApplication({
        title: 'Staff Security Architect',
        company: 'Pacific Trust Bank',
        countryCode: 'AU',
        location: 'Sydney, Australia',
        source: 'Manual Entry',
        applyUrl: 'https://careers.pacifictrust.example/jobs/700',
        status: 'APPLIED_CONFIRMED',
        matchScore: 91,
        notes: 'Applied directly on company portal.',
      });
      assert.equal(manual.status, 'APPLIED_CONFIRMED');
      assert.equal(manual.job?.company, 'Pacific Trust Bank');
      assert.equal(manual.job?.countryCode, 'AU');

      const imported = await importApplicationsBatch([
        {
          title: 'Principal Cloud Engineer',
          company: 'Meridian Data MY',
          countryCode: 'MY',
          status: 'INTERVIEW_SCHEDULED',
          applyUrl: 'https://jobs.meridiandata.my/role/11',
        },
        {
          title: 'Invalid Missing Company',
          company: '',
        },
      ]);
      assert.equal(imported.imported, 1);
      assert.equal(imported.skipped, 1);
      const apps = await listApplications();
      assert.ok(apps.some((a) => a.job?.company === 'Meridian Data MY' && a.status === 'INTERVIEW_SCHEDULED'));
    });
  });

  it('13. Enforces UI routing integrity, safe external URL handling, icon standards, and port 3017 standardization', () => {
    const dashboardTsx = fs.readFileSync(path.join(ROOT, 'src/components/DashboardView.tsx'), 'utf-8');
    const discoveryTsx = fs.readFileSync(path.join(ROOT, 'src/components/DiscoveryView.tsx'), 'utf-8');
    const trackerTsx = fs.readFileSync(path.join(ROOT, 'src/components/TrackerView.tsx'), 'utf-8');
    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf-8');
    const composeYaml = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf-8');

    assert.ok(dashboardTsx.includes("onNavigate('sources')"), 'Manage Sources must route to sources view');
    assert.ok(discoveryTsx.includes('Link unavailable'), 'DiscoveryView must handle invalid/missing URLs safely');
    assert.ok(trackerTsx.includes('Link unavailable'), 'TrackerView must handle invalid/missing URLs safely');
    assert.ok(envExample.includes('APP_PORT="3017"'), '.env.example must standardize APP_PORT=3017');
    assert.ok(composeYaml.includes('${APP_PORT:-3017}:3000'), 'docker-compose.yml must bind APP_PORT:-3017');

    const srcFiles = [
      'src/App.tsx',
      ...fs.readdirSync(path.join(ROOT, 'src/components')).map((f) => path.join('src/components', f)),
    ];
    for (const rel of srcFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf-8');
      assert.equal(/\b(Rocket|Sparkles)\b/.test(content), false, `Disallowed cliché icon found in ${rel}`);
      assert.equal(/href=["']#["']/.test(content), false, `Dead href="#" anchor found in ${rel}`);
    }
  });

  it('14. Enforces public repository hygiene, excludes OAuth/secrets from JSON backups, and keeps AGPL + Disclaimer intact', async () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf-8');
    for (const requiredPattern of ['.env', 'data/', 'backups/', 'firebase-applet-config.json', '*.db']) {
      assert.ok(gitignore.includes(requiredPattern), `.gitignore must exclude ${requiredPattern}`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'DISCLAIMER.md')), 'DISCLAIMER.md must exist for Dockerfile & UI');
    assert.ok(fs.existsSync(path.join(ROOT, 'LICENSE')), 'AGPL-3.0 LICENSE must exist');
    const licenseText = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf-8');
    assert.ok(licenseText.includes('AienTech/Dossier'), 'Attribution must preserve AienTech/Dossier');

    await runWithUserContext('user-3', async () => {
      await seedTestOAuthTokenStateForUser({
        userId: 'user-3',
        googleEmail: 'audit-hidden@example.com',
        accessToken: 'ya29.test-secret-access',
        refreshToken: '1//test-secret-refresh',
        grantedScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
      const safeBackup = await exportFullBackup(true);
      assert.equal('encrypted_credentials' in safeBackup, false);
      assert.equal('auth_config' in safeBackup, false);
      assert.equal('google_oauth_tokens' in safeBackup, false);
      assert.equal(JSON.stringify(safeBackup).includes('ya29.test-secret-access'), false);
      await disconnectGoogleAccount();
    });
  });

  it('15. Supports first-run workspace passcode claim and per-user HMAC session token verification', async () => {
    await runWithUserContext('user-3', async () => {
      await disableStoredPasscode();
      const beforeClaim = await getAuthStatus();
      assert.equal(beforeClaim.needsInitialSetup, true);

      await assert.rejects(() => claimInitialPasscode('short'), /at least 6 characters/i);
      const claimed = await claimInitialPasscode('claimPass!99');
      assert.equal(claimed.userId, 'user-3');
      assert.equal(verifySessionTokenForUser(claimed.token, 'user-3'), true);
      assert.equal(verifySessionTokenForUser(claimed.token, 'user-2'), false);

      const badUnlock = await verifyPasscodeAndIssueToken('wrongpass');
      assert.equal(badUnlock, null);
      const okUnlock = await verifyPasscodeAndIssueToken('claimPass!99');
      assert.ok(okUnlock && verifySessionTokenForUser(okUnlock, 'user-3'));

      await assert.rejects(() => claimInitialPasscode('anotherPass99'), /already claimed/i);
      await disableStoredPasscode();
    });
  });

  it('16. Implements installation-once Google OAuth, PKCE URL, incremental scopes, refresh, invalid_grant revocation, and disconnect', async () => {
    const prevFetch = globalThis.fetch;
    const prevCid = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const prevCsec = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    let prevAdminGoogleClient: Record<string, string> = {};

    try {
      // Admin (user-1) configures OAuth client once -> user-2 inherits ADMIN_VAULT client without re-entering
      await runWithUserContext('user-1', async () => {
        prevAdminGoogleClient = await getProviderSecrets('GOOGLE_CLIENT');
        await saveProviderCredentials('GOOGLE_CLIENT', {
          clientId: 'admin-client-id.apps.googleusercontent.com',
          clientSecret: 'admin-client-secret-xyz',
        });
      });

      await runWithUserContext('user-2', async () => {
        const resolved = await resolveInstallationOAuthClient();
        assert.equal(resolved.clientId, 'admin-client-id.apps.googleusercontent.com');
        assert.equal(resolved.source, 'ADMIN_VAULT');

        const authObj = await createGoogleAuthorizationUrl({
          featureKeys: ['GMAIL_READ', 'GMAIL_COMPOSE_SEND'],
          redirectUri: 'http://127.0.0.1:3017/api/oauth/google/callback',
        });
        assert.ok(authObj.authUrl.includes('code_challenge_method=S256'));
        assert.ok(authObj.requestedScopes.includes('https://www.googleapis.com/auth/gmail.send'));

        // Seed token with GMAIL_READ only -> requesting gmail.send must fail with INSUFFICIENT_SCOPE
        await seedTestOAuthTokenStateForUser({
          userId: 'user-2',
          googleEmail: 'user2@gmail.com',
          accessToken: 'expired-access-token',
          refreshToken: 'valid-refresh-token',
          grantedScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
          expiresAt: new Date(Date.now() - 60_000).toISOString(),
        });

        await assert.rejects(
          () => getValidServerGoogleAccessToken(['https://www.googleapis.com/auth/gmail.send']),
          (err: any) => err?.code === 'INSUFFICIENT_SCOPE' && err?.statusCode === 403
        );

        // Refresh flow with mocked Google token endpoint
        globalThis.fetch = (async (url: string | URL) => {
          const target = String(url);
          if (target.includes('oauth2.googleapis.com/token')) {
            return new Response(
              JSON.stringify({ access_token: 'refreshed-access-token-222', expires_in: 3600 }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target.includes('oauth2.googleapis.com/revoke')) {
            return new Response('', { status: 200 });
          }
          return new Response('{}', { status: 404 });
        }) as typeof fetch;

        const refreshed = await getValidServerGoogleAccessToken(['https://www.googleapis.com/auth/gmail.readonly']);
        assert.equal(refreshed, 'refreshed-access-token-222');

        // Revoked refresh token (`invalid_grant`) marks needs_reauth = true
        await seedTestOAuthTokenStateForUser({
          userId: 'user-2',
          googleEmail: 'user2@gmail.com',
          accessToken: 'expired-access-token',
          refreshToken: 'revoked-refresh-token',
          grantedScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
          expiresAt: new Date(Date.now() - 60_000).toISOString(),
        });
        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'invalid_grant' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          })) as typeof fetch;

        await assert.rejects(
          () => getValidServerGoogleAccessToken(['https://www.googleapis.com/auth/gmail.readonly']),
          (err: any) => err?.code === 'TOKEN_REVOKED'
        );
        const revokedStatus = await getGoogleOAuthStatus();
        assert.equal(revokedStatus.needsReauth, true);
        assert.equal(revokedStatus.connected, false);

        const disc = await disconnectGoogleAccount();
        assert.equal(disc.disconnected, true);
        const afterDisc = await getGoogleOAuthStatus();
        assert.equal(afterDisc.googleEmail, '');
      });
    } finally {
      globalThis.fetch = prevFetch;
      if (prevCid !== undefined) process.env.GOOGLE_OAUTH_CLIENT_ID = prevCid;
      if (prevCsec !== undefined) process.env.GOOGLE_OAUTH_CLIENT_SECRET = prevCsec;
      await runWithUserContext('user-1', async () => {
        if (prevAdminGoogleClient.clientId) {
          await saveProviderCredentials('GOOGLE_CLIENT', prevAdminGoogleClient);
        } else {
          await deleteProviderCredentials('GOOGLE_CLIENT');
        }
      });
    }
  });

  it('17. Encodes UTF-8 RFC 2822 multipart/mixed emails with PDF/DOCX attachments, dispatches via Gmail API, and syncs replies deterministically', async () => {
    const prevFetch = globalThis.fetch;
    try {
      await runWithUserContext('user-3', async () => {
        const resumePdf = await exportDocumentToPdfBuffer({
          id: 1,
          applicationId: null,
          docType: 'TAILORED_RESUME',
          versionNumber: 1,
          templateName: 'modern-ats',
          title: 'Principal Engineer Resume',
          jobId: null,
          parentVersionId: null,
          contentMarkdown: '# Principal Engineer\nDelivered multi-region cloud systems across SG & AU.',
          keywordsUsed: ['AWS', 'TypeScript'],
          contentHash: 'hash-resume-1',
          aiProvider: 'Manual',
          aiModel: 'none',
          promptVersion: 'v1',
          approvalStatus: 'APPROVED',
          countryStyle: 'SG',
          writingApproach: 'CONCISE_DIRECT',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        const coverDocx = await exportDocumentToDocxBuffer({
          id: 2,
          applicationId: null,
          docType: 'COVER_LETTER',
          versionNumber: 1,
          templateName: 'executive-letter',
          title: 'Cover Letter',
          jobId: null,
          parentVersionId: null,
          contentMarkdown: 'Dear Hiring Manager,\nI am excited to apply for the Staff Platform Engineer role.',
          keywordsUsed: [],
          contentHash: 'hash-cover-1',
          aiProvider: 'Manual',
          aiModel: 'none',
          promptVersion: 'v1',
          approvalStatus: 'APPROVED',
          countryStyle: 'SG',
          writingApproach: 'CONCISE_DIRECT',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });

        const rawUrlSafe = encodeRfc2822Email({
          to: 'hiring@acmesg.com',
          subject: 'Application — Staff Engineer (Singapore) 🚀',
          body: 'Please find my tailored resume and cover letter attached.',
          inReplyTo: '<msg-0@acmesg.com>',
          references: '<msg-0@acmesg.com>',
          attachments: [
            { filename: 'Resume_v1.pdf', mimeType: 'application/pdf', content: resumePdf },
            {
              filename: 'CoverLetter_v1.docx',
              mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              content: coverDocx,
            },
          ],
        });
        const decodedMime = Buffer.from(
          rawUrlSafe.replace(/-/g, '+').replace(/_/g, '/'),
          'base64'
        ).toString('utf-8');
        assert.ok(decodedMime.includes('Content-Type: multipart/mixed'));
        assert.ok(decodedMime.includes('=?UTF-8?B?'), 'Non-ASCII subject must use RFC 2047 UTF-8 encoding');
        assert.ok(decodedMime.includes('In-Reply-To: <msg-0@acmesg.com>'));
        assert.ok(decodedMime.includes('Resume_v1.pdf'));
        assert.ok(decodedMime.includes('CoverLetter_v1.docx'));

        const app = await createManualApplication({
          title: 'Staff Platform Engineer',
          company: 'Acme SG Tech',
          countryCode: 'SG',
          status: 'READY_TO_APPLY',
          applyUrl: 'https://careers.acmesg.com/jobs/1',
        });

        let sentPayloadSeen: Record<string, unknown> = {};
        globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
          const target = String(url);
          if (target.endsWith('/users/me/messages/send')) {
            sentPayloadSeen = JSON.parse(String(init?.body || '{}'));
            return new Response(
              JSON.stringify({ id: 'gmail-msg-real-101', threadId: 'gmail-thread-real-101', labelIds: ['SENT'] }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target.includes('/users/me/messages?maxResults=')) {
            return new Response(
              JSON.stringify({ messages: [{ id: 'gmail-reply-202', threadId: 'gmail-thread-real-101' }] }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target.includes('/users/me/messages/gmail-reply-202')) {
            const replyB64 = Buffer.from(
              'Thank you for your application. We would love to schedule a technical interview next Tuesday at 10am SGT.',
              'utf-8'
            ).toString('base64');
            return new Response(
              JSON.stringify({
                id: 'gmail-reply-202',
                threadId: 'gmail-thread-real-101',
                snippet: 'Schedule a technical interview next Tuesday',
                payload: {
                  headers: [
                    { name: 'From', value: 'talent@acmesg.com' },
                    { name: 'To', value: 'me@gmail.com' },
                    { name: 'Subject', value: 'Re: Application — Staff Engineer' },
                  ],
                  mimeType: 'text/plain',
                  body: { data: replyB64 },
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}', { status: 404 });
        }) as typeof fetch;

        const outbound = await sendGmailMessage({
          accessToken: 'valid-token',
          to: 'hiring@acmesg.com',
          subject: 'Application — Staff Engineer',
          body: 'Attached are my resume and cover letter.',
          applicationId: app.id,
          attachments: [{ filename: 'Resume_v1.pdf', mimeType: 'application/pdf', content: resumePdf }],
        });
        assert.equal(typeof sentPayloadSeen.raw, 'string');
        assert.equal(outbound.deliveryStatus, 'ACCEPTED_BY_GMAIL_API');
        assert.equal(outbound.threadId, 'gmail-thread-real-101');

        await updateApplicationStatus(app.id, 'APPLIED_CONFIRMED', 'Dispatched via Gmail', {
          gmailMessageId: outbound.gmailMessageId,
          gmailThreadId: outbound.threadId,
        });

        const synced = await syncGmailMessages('valid-token');
        assert.equal(synced.fetched, 1);
        assert.ok(synced.updatedApplications.includes(app.id));
        const afterSync = (await getApplicationById(app.id))!;
        assert.ok(
          ['INTERVIEW_SCHEDULED', 'RECRUITER_RESPONDED'].includes(afterSync.status),
          `Expected reply sync to advance status, got ${afterSync.status}`
        );
      });
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it('18. Enforces Decision Engine channel routing, manual portal receipt confirmation, and Calendar <-> Tracker lifecycle sync', async () => {
    const prevFetch = globalThis.fetch;
    try {
      const emailDec = classifyJobApplicationMethod({
        submissionMethod: 'GMAIL_DIRECT',
        collectionMethod: 'RSS_FEED',
        recruiterEmail: 'careers@company.sg',
        recruiterName: 'Hiring Team',
        applyUrl: 'https://company.sg/jobs/1',
        originalUrl: '',
        source: 'RSS',
        originalSource: 'Company Careers',
        company: 'Company SG',
        isExpired: false,
        isOpen: true,
      });
      assert.equal(emailDec.method, 'EMAIL_APPLICATION');
      assert.equal(emailDec.canSendEmail, true);

      const noReplyDec = classifyJobApplicationMethod({
        submissionMethod: 'EXTERNAL_PORTAL',
        collectionMethod: 'OFFICIAL_API',
        recruiterEmail: 'noreply@mycareersfuture.gov.sg',
        recruiterName: '',
        applyUrl: 'https://www.mycareersfuture.gov.sg/job/123',
        originalUrl: '',
        source: 'MCF',
        originalSource: 'MyCareersFuture SG',
        company: 'GovTech SG',
        isExpired: false,
        isOpen: true,
      });
      assert.equal(noReplyDec.method, 'OFFICIAL_PORTAL');
      assert.equal(noReplyDec.canSendEmail, false);

      const boardDec = classifyJobApplicationMethod({
        submissionMethod: 'EXTERNAL_PORTAL',
        collectionMethod: 'OFFICIAL_API',
        recruiterEmail: '',
        recruiterName: '',
        applyUrl: 'https://www.seek.com.au/job/999',
        originalUrl: '',
        source: 'SEEK',
        originalSource: 'SEEK AU',
        company: 'Atlassian',
        isExpired: false,
        isOpen: true,
      });
      assert.equal(boardDec.method, 'JOB_BOARD');

      await runWithUserContext('user-3', async () => {
        const portalApp = await createManualApplication({
          title: 'Principal Reliability Engineer',
          company: 'Canva AU',
          countryCode: 'AU',
          status: 'MANUAL_ACTION_REQUIRED',
          applyUrl: 'https://boards.greenhouse.io/canva/jobs/88',
        });

        const confirmedPortal = await confirmPortalSubmission({
          applicationId: portalApp.id,
          portalConfirmationId: 'GH-CONF-9921',
          notes: 'Submitted directly with PDF resume on Greenhouse.',
        });
        assert.equal(confirmedPortal.status, 'APPLIED_CONFIRMED');
        assert.equal(confirmedPortal.portalConfirmationId, 'GH-CONF-9921');

        globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
          const target = String(url);
          const method = init?.method || 'GET';
          if (target.includes('/calendars/primary/events') && method === 'GET') {
            return new Response(JSON.stringify({ items: [] }), { status: 200 });
          }
          if (target.includes('/calendars/primary/events') && method === 'POST') {
            return new Response(
              JSON.stringify({ id: 'gcal-ev-771', hangoutLink: 'https://meet.google.com/abc-defg-hij' }),
              { status: 200 }
            );
          }
          if (target.includes('/calendars/primary/events/gcal-ev-771') && method === 'PATCH') {
            return new Response(JSON.stringify({ id: 'gcal-ev-771' }), { status: 200 });
          }
          if (target.includes('/calendars/primary/events/gcal-ev-771') && method === 'DELETE') {
            return new Response(null, { status: 204 });
          }
          return new Response('{}', { status: 404 });
        }) as typeof fetch;

        const start1 = new Date(Date.now() + 48 * 3600_000).toISOString();
        const end1 = new Date(Date.now() + 49 * 3600_000).toISOString();
        const created = await createConfirmedInterviewEvent({
          accessToken: 'cal-token',
          applicationId: portalApp.id,
          company: 'Canva AU',
          jobTitle: 'Principal Reliability Engineer',
          interviewType: 'System Design',
          startIso: start1,
          endIso: end1,
          timeZone: 'Australia/Sydney',
          createPrepEvent: false,
        });
        assert.equal(created.interviewEvent.googleEventId, 'gcal-ev-771');

        const afterSched = (await getApplicationById(portalApp.id))!;
        assert.equal(afterSched.status, 'INTERVIEW_SCHEDULED');
        assert.equal(afterSched.calendarEventId, created.interviewEvent.id);
        assert.equal(afterSched.interviewDate, start1);

        const start2 = new Date(Date.now() + 72 * 3600_000).toISOString();
        const end2 = new Date(Date.now() + 73 * 3600_000).toISOString();
        await updateConfirmedCalendarEvent({
          accessToken: 'cal-token',
          eventId: created.interviewEvent.id,
          startIso: start2,
          endIso: end2,
          timeZone: 'Australia/Sydney',
        });
        const afterResched = (await getApplicationById(portalApp.id))!;
        assert.equal(afterResched.interviewDate, start2);

        await cancelCalendarEvent({
          accessToken: 'cal-token',
          eventId: created.interviewEvent.id,
        });
        const afterCancel = (await getApplicationById(portalApp.id))!;
        assert.equal(afterCancel.interviewDate, null);
      });
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it('19. Deduplicates identical Gmail Alert + Apify job into 1 canonical job, shortlists once, updates status, and preserves source & audit trail on Gmail send', async () => {
    const prevFetch = globalThis.fetch;
    try {
      await runWithUserContext('user-3', async () => {
        await saveCareerProfile({ fullName: 'Asha Rao', verifiedByUser: true });
        await saveProviderCredentials('OPENAI', { apiKey: 'sk-test-cross-source-mock-12345' });
        await saveAutomationSettings({
          productionMode: true,
          minMatchScore: 75,
          aiRouting: {
            activeProvider: 'OPENAI',
            responseCachingEnabled: false,
            allowExplicitFallback: false,
            monthlyBudgetUsd: 5,
          },
          aiModels: {
            jobMatching: 'gpt-5.4-mini',
            resumeGeneration: 'gpt-5.4-mini',
            coverLetterGeneration: 'gpt-5.4-mini',
            recruiterEmailAnalysis: 'gpt-4o-mini',
            interviewPreparation: 'gpt-5.4-mini',
          },
        });

        // 1) Ingest via Gmail Job Alert
        const freshIso = new Date(Date.now() - 3600_000).toISOString();
        const alertHtml = `
          <div>
            <a href="https://www.linkedin.com/comm/jobs/view/77889900?utm_source=email&trackingId=abc">Principal Platform Reliability Engineer</a>
            <div>Harbour FinTech | Singapore | SGD 150,000 - 180,000 | Contact: talent@harbourfintech.example.sg</div>
          </div>
        `;
        const parsedAlertJobs = await parseSingleAlertMessageToJobs({
          gmailMessageId: 'gmail-alert-cross-7788',
          threadId: 'thread-alert-7788',
          sender: 'jobalerts-noreply@linkedin.com',
          subject: 'Your LinkedIn Job Alert: Principal Platform Engineer',
          receivedAt: freshIso,
          textBody: '',
          htmlBody: alertHtml,
        });
        assert.equal(parsedAlertJobs.length, 1);

        const alertSave = await normalizeAndSaveDiscoveredJobs(parsedAlertJobs, ['IN', 'MY', 'SG', 'AU']);
        assert.equal(alertSave.inserted, 1);
        const canonicalJob = alertSave.insertedJobs[0];
        assert.equal(canonicalJob.originalSource, 'LinkedIn');
        assert.equal(canonicalJob.collectionMethod, 'GMAIL_ALERT');

        // 2) Same job discovered via Apify (slightly different legal suffix & canonical URL)
        const apifyNormalized = normalizeApifyDatasetItems(
          [
            {
              id: 'apify-li-77889900',
              title: 'Principal Platform Reliability Engineer',
              company: 'Harbour FinTech Pte. Ltd.',
              location: 'Central Region, Singapore',
              countryCode: 'SG',
              description:
                'Full Apify listing: Lead distributed TypeScript, PostgreSQL, AWS, and Kubernetes infrastructure across Singapore.',
              url: 'https://www.linkedin.com/jobs/view/77889900',
              postedAt: freshIso,
            },
          ],
          {
            id: 'apify-sg-1',
            name: 'LinkedIn SG Actor',
            actorId: 'custom/linkedin-jobs',
            sourceDomain: 'linkedin.com',
            enabled: true,
            countries: ['SG'],
            maxItemsPerRun: 10,
            inputJson: '{}',
            scheduleMinutes: 60,
          }
        );
        assert.equal(apifyNormalized.valid.length, 1);

        const apifySave = await normalizeAndSaveDiscoveredJobs(apifyNormalized.valid, ['IN', 'MY', 'SG', 'AU']);
        assert.equal(apifySave.inserted, 0, 'Duplicate Apify listing must merge rather than insert a second job');
        assert.equal(apifySave.duplicatesSkipped, 1);

        const allJobs = await listJobsWithMatches();
        const harbourJobs = allJobs.filter((j) => j.title === 'Principal Platform Reliability Engineer');
        assert.equal(harbourJobs.length, 1, 'Exactly 1 canonical jobs row must exist across Gmail Alert + Apify');
        assert.equal(harbourJobs[0].originalSource, 'LinkedIn', 'Original discovery source must remain preserved');
        assert.equal(harbourJobs[0].sourceCount, 2);

        const obs = await listJobSourceObservations(canonicalJob.id);
        assert.equal(obs.length, 2, 'Both GMAIL_ALERT and APIFY_ACTOR observations must be logged');

        // 3) Auto-screen newly inserted Gmail alert job + Gmail outbound dispatch mock
        let gmailSendCalled = false;
        globalThis.fetch = (async (url: string | URL) => {
          const target = String(url);
          if (target.includes('api.openai.com/v1/chat/completions')) {
            return new Response(
              JSON.stringify({
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        technicalScore: 92,
                        coreResponsibilitiesScore: 90,
                        experienceScore: 88,
                        industryScore: 85,
                        toolsPlatformsScore: 90,
                        locationScore: 100,
                        educationScore: 85,
                        roleAlignmentScore: 92,
                        matchingSkills: ['TypeScript', 'PostgreSQL', 'AWS'],
                        missingSkills: [],
                        experienceGaps: [],
                        importantRequirements: ['TypeScript'],
                        concerns: [],
                        mandatoryChecks: [
                          { requirement: 'TypeScript & PostgreSQL', required: true, status: 'MET', evidenceQuote: 'Verified profile' },
                        ],
                        evidenceQuotes: ['7+ years TypeScript'],
                        screening: {
                          strengths: ['Strong TypeScript architecture', 'PostgreSQL ownership', 'APAC SG alignment'],
                          weaknesses: ['Verify domain specifics', 'Direct portfolio discussion'],
                          riskScore: 'Low',
                          worstCaseScenario: 'Standard onboarding ramp.',
                          rewardScore: 'High',
                          bestCaseScenario: 'Immediate platform impact.',
                          fitType: 'Long-term',
                          justification: 'Strong 90+ weighted alignment across core requirements.',
                        },
                        recommendation: 'Shortlist P1 Priority',
                        reasons: ['High overlap on TypeScript and PostgreSQL'],
                      }),
                    },
                  },
                ],
                usage: { prompt_tokens: 400, completion_tokens: 180 },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target.endsWith('/users/me/messages/send')) {
            gmailSendCalled = true;
            return new Response(
              JSON.stringify({ id: 'gmail-cross-msg-501', threadId: 'gmail-cross-thread-501', labelIds: ['SENT'] }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}', { status: 404 });
        }) as typeof fetch;

        const screenedRes = await screenJobsIntoPipeline([canonicalJob]);
        assert.equal(screenedRes.screened, 1);
        assert.equal(screenedRes.shortlisted, 1);

        // 4) Shortlist + status update -> creates/updates 1 single tracker row
        const shortlistedApp = await ensureApplicationForJob(canonicalJob.id, 'SHORTLISTED', 'Reviewed screening report');
        await updateApplicationStatus(shortlistedApp.id, 'READY_TO_APPLY', 'User approved tailoring package', {
          applicationEmailSubject: 'Application: Principal Platform Reliability Engineer',
          applicationEmailBody: 'Please find my background attached.',
        });

        // 5) Send via Gmail + record onto same tracker row preserving originalSource & full audit history
        const sent = await sendGmailMessage({
          accessToken: 'valid-cross-token',
          to: 'talent@harbourfintech.example.sg',
          subject: 'Application: Principal Platform Reliability Engineer',
          body: 'Please find my application attached.',
          applicationId: shortlistedApp.id,
          classification: 'APPLICATION',
        });
        assert.equal(gmailSendCalled, true);

        const finalApp = await updateApplicationStatus(
          shortlistedApp.id,
          'APPLIED_CONFIRMED',
          `Sent via Gmail API (Message ${sent.gmailMessageId})`,
          {
            gmailMessageId: sent.gmailMessageId,
            gmailThreadId: sent.threadId,
            submissionConfirmation: `GMAIL:${sent.gmailMessageId}`,
            submissionOutcome: 'SUBMITTED_CONFIRMED',
          }
        );

        const allAppsForJob = (await listApplications()).filter((a) => a.jobId === canonicalJob.id);
        assert.equal(allAppsForJob.length, 1, 'Exactly 1 Application Tracker row must exist');
        assert.equal(finalApp.status, 'APPLIED_CONFIRMED');
        assert.equal(finalApp.gmailThreadId, 'gmail-cross-thread-501');
        assert.equal(finalApp.job?.originalSource, 'LinkedIn', 'Original source must be preserved on Tracker row');
        assert.ok((finalApp.events || []).length >= 3, 'Full audit event history must remain intact');

        await deleteProviderCredentials('OPENAI');
      });
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it('20. Verifies No-Docker Windows SQLite scripts, Docker deployment files, NOTICE.md ownership, and all 12 release documentation files', () => {
    const requiredFiles = [
      'README.md',
      'LICENSE',
      'NOTICE.md',
      'CHANGELOG.md',
      'DISCLAIMER.md',
      'SECURITY.md',
      'PRIVACY.md',
      'CONTRIBUTING.md',
      'CODE_OF_CONDUCT.md',
      'DEPLOYMENT.md',
      'USER_GUIDE.md',
      '.env.example',
      'docker-compose.yml',
      'deploy/windows/install.ps1',
      'deploy/windows/start.ps1',
      'deploy/windows/stop.ps1',
      'deploy/windows/install-local.ps1',
      'deploy/windows/start-local.ps1',
      'deploy/windows/stop-local.ps1',
      'deploy/windows/backup-local.ps1',
      'deploy/windows/CareerOS-Launcher.bat',
      'deploy/windows/CareerOS-Local-Launcher.bat',
    ];
    for (const rel of requiredFiles) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required release/deployment file: ${rel}`);
    }

    const installLocal = fs.readFileSync(path.join(ROOT, 'deploy/windows/install-local.ps1'), 'utf-8');
    assert.ok(installLocal.includes('nodeMajor -lt 22'), 'Local installer must validate Node.js >= 22');
    assert.ok(installLocal.includes('POSTGRES_HOST=""'), 'Local installer must configure SQLite mode cleanly');
    assert.ok(
      installLocal.includes('npm run build') || installLocal.includes('$npmCmd run build'),
      'Local installer must build frontend assets when falling back to source'
    );

    const noticeMd = fs.readFileSync(path.join(ROOT, 'NOTICE.md'), 'utf-8');
    assert.ok(noticeMd.includes('Shashank Pasikanti'), 'NOTICE.md must credit copyright holder');
    assert.ok(noticeMd.includes('AienTech/Dossier'), 'NOTICE.md must preserve upstream attribution');
    assert.ok(noticeMd.includes('SRP AI LABS'), 'NOTICE.md must establish SRP AI LABS parent brand');

    const readmeMd = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf-8');
    assert.ok(readmeMd.includes('/api/oauth/google/callback'), 'README must reference canonical /api/oauth/google/callback');
    assert.equal(readmeMd.includes('/api/auth/google/callback'), false, 'README must not use stale /api/auth/google/callback');
    assert.ok(readmeMd.includes('Career OS is an intelligent career management platform by SRP AI LABS') || readmeMd.includes('**Career OS** is an intelligent career management platform by **SRP AI LABS**'));
    assert.ok(readmeMd.includes('Your career. Your opportunities. Your next move.'));

    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    assert.ok(appTsx.includes('A product by SRP AI LABS'), 'App UI must show SRP AI LABS parent attribution');
    assert.ok(appTsx.includes('Copyright (c) 2026 Shashank Pasikanti'), 'App UI must preserve individual copyright attribution');
  });

  it('21. Eliminates Firebase Workspace OAuth fallback, aligns postMessage contract, and separates Desktop PKCE vs Hosted Web vs AI Studio Preview', async () => {
    const workspaceAuthTs = fs.readFileSync(path.join(ROOT, 'src/lib/workspaceAuth.ts'), 'utf-8');
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    const serverTs = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');

    for (const fileText of [workspaceAuthTs, appTsx]) {
      assert.equal(fileText.includes('firebase/auth'), false, 'Must not import firebase/auth for Google Workspace OAuth');
      assert.equal(fileText.includes('signInWithPopup'), false, 'Must not call Firebase signInWithPopup');
      assert.equal(fileText.includes('GoogleAuthProvider'), false, 'Must not construct Firebase GoogleAuthProvider');
      assert.equal(fileText.includes('gen-lang-client'), false, 'Must never reference internal AI Studio Firebase project');
    }

    assert.ok(workspaceAuthTs.includes("type === 'career-os-google-oauth'"));
    assert.ok(serverTs.includes("type: 'career-os-google-oauth'"));
    assert.ok(workspaceAuthTs.includes("credentials: 'same-origin'"));

    // Environment detection checks
    const prevAppUrl = process.env.APP_URL;
    try {
      delete process.env.APP_URL;
      const localEnv = detectGoogleOAuthEnvironment({ headers: { host: '127.0.0.1:3017' } });
      assert.equal(localEnv.environmentMode, 'DESKTOP_LOOPBACK');
      assert.equal(localEnv.isLoopback, true);

      const hostedEnv = detectGoogleOAuthEnvironment({
        headers: { host: 'career.example.com', 'x-forwarded-proto': 'https' },
      });
      assert.equal(hostedEnv.environmentMode, 'HOSTED_WEB');

      const previewEnv = detectGoogleOAuthEnvironment({
        headers: { host: 'ais-dev-xyz.us-west1.run.app', 'x-forwarded-proto': 'https' },
      });
      assert.equal(previewEnv.environmentMode, 'AI_STUDIO_PREVIEW');
    } finally {
      if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
    }

    // Desktop PKCE loopback flow works without Client Secret; Hosted Web rejects Desktop / missing secret
    const prevCid = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const prevCsec = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    const prevCtype = process.env.GOOGLE_OAUTH_CLIENT_TYPE;
    const prevFetch = globalThis.fetch;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_CLIENT_TYPE;

    try {
      await runWithUserContext('user-1', async () => {
        await saveProviderCredentials('GOOGLE_CLIENT', {
          clientId: 'desktop-pkce-client.apps.googleusercontent.com',
          clientSecret: '',
          clientType: 'DESKTOP',
        });
      });

      await runWithUserContext('user-3', async () => {
        const desktopReq = { headers: { host: '127.0.0.1:3017' } };
        const client = await resolveInstallationOAuthClient();
        assert.equal(client.clientType, 'DESKTOP');
        assert.equal(client.clientSecret, '');

        const redirectUri = buildAuthorizedRedirectUri(desktopReq, client);
        assert.equal(redirectUri, 'http://127.0.0.1:3017/api/oauth/google/callback');

        const authObj = await createGoogleAuthorizationUrl({
          featureKeys: ['GMAIL_READ'],
          redirectUri,
          reqContext: desktopReq,
        });
        assert.ok(authObj.authUrl.includes('code_challenge_method=S256'));
        assert.equal(authObj.authUrl.includes('gen-lang-client'), false);

        // Hosted Web must reject DESKTOP client without secret
        await assert.rejects(
          () =>
            createGoogleAuthorizationUrl({
              featureKeys: ['GMAIL_READ'],
              redirectUri: 'https://career.example.com/api/oauth/google/callback',
              reqContext: { headers: { host: 'career.example.com', 'x-forwarded-proto': 'https' } },
            }),
          /Web Application/i
        );

        // AI Studio preview must block Desktop client fallback cleanly
        await assert.rejects(
          () =>
            createGoogleAuthorizationUrl({
              featureKeys: ['GMAIL_READ'],
              redirectUri: 'https://ais-preview.run.app/api/oauth/google/callback',
              reqContext: { headers: { host: 'ais-preview.run.app', 'x-forwarded-proto': 'https' } },
            }),
          /AI Studio preview/i
        );

        // Desktop callback exchanges code WITHOUT client_secret in body
        let capturedFormBody = '';
        globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
          const target = String(url);
          if (target.includes('oauth2.googleapis.com/token')) {
            capturedFormBody = String(init?.body || '');
            return new Response(
              JSON.stringify({
                access_token: 'pkce-access-token-999',
                refresh_token: 'pkce-refresh-token-999',
                expires_in: 3600,
                scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.readonly',
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target.includes('oauth2/v2/userinfo')) {
            return new Response(JSON.stringify({ email: 'pkce.user@gmail.com' }), { status: 200 });
          }
          if (target.includes('oauth2.googleapis.com/revoke')) {
            return new Response('', { status: 200 });
          }
          return new Response('{}', { status: 404 });
        }) as typeof fetch;

        const cbRes = await handleGoogleOAuthCallback({ code: 'auth-code-pkce', state: authObj.state });
        assert.equal(cbRes.googleEmail, 'pkce.user@gmail.com');
        assert.ok(capturedFormBody.includes('code_verifier='));
        assert.equal(capturedFormBody.includes('client_secret='), false);

        await disconnectGoogleAccount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      if (prevCid !== undefined) process.env.GOOGLE_OAUTH_CLIENT_ID = prevCid;
      if (prevCsec !== undefined) process.env.GOOGLE_OAUTH_CLIENT_SECRET = prevCsec;
      if (prevCtype !== undefined) process.env.GOOGLE_OAUTH_CLIENT_TYPE = prevCtype;
      await runWithUserContext('user-1', async () => {
        await deleteProviderCredentials('GOOGLE_CLIENT');
      });
    }
  });

  it('22. Maps all 10 OAuth failure modes to friendly user guidance and implements all 8 Wizard statuses safely', async () => {
    const requiredCodes = [
      'access_denied',
      'redirect_uri_mismatch',
      'invalid_client',
      'invalid_grant',
      'insufficient_scope',
      'access_not_configured',
      'app_not_verified',
      'test_user_not_authorized',
      'revoked_access',
      'missing_credentials',
    ] as const;

    const exactDeniedCopy =
      'Google has not yet authorized this version of Career OS. The administrator must complete the Google connection setup or add your account as an approved tester. Your Gmail account has not been accessed.';

    for (const code of requiredCodes) {
      const guidance = getFriendlyGoogleOAuthError(code, '', {
        environmentMode: 'DESKTOP_LOOPBACK',
        redirectUri: 'http://127.0.0.1:3017/api/oauth/google/callback',
        missingScopes: ['gmail.send'],
      });
      assert.equal(guidance.code, code);
      assert.ok(guidance.userMessage.length > 20, `${code} must produce clear plain-English message`);
      assert.ok(guidance.resolutionSteps.length >= 2, `${code} must include concrete resolution steps`);
    }

    assert.equal(getFriendlyGoogleOAuthError('access_denied').userMessage, exactDeniedCopy);
    assert.equal(getFriendlyGoogleOAuthError('app_not_verified').userMessage, exactDeniedCopy);
    assert.equal(getFriendlyGoogleOAuthError('test_user_not_authorized').userMessage, exactDeniedCopy);
    assert.equal(getFriendlyGoogleOAuthError('missing_credentials').canRetry, false);
    assert.equal(getFriendlyGoogleOAuthError('revoked_access').canRetry, true);
    assert.equal(normalizeGoogleOAuthErrorCode('', 'redirect_uri_mismatch'), 'redirect_uri_mismatch');

    const wizardTsx = fs.readFileSync(path.join(ROOT, 'src/components/GoogleConnectionWizard.tsx'), 'utf-8');
    for (const statusText of [
      'Configuration required',
      'Ready to connect',
      'Waiting for authorization',
      'Connected',
      'Permission partially granted',
      'Permission revoked',
      'Reconnection required',
      'Connection failed',
    ]) {
      assert.ok(wizardTsx.includes(statusText), `GoogleConnectionWizard must handle status: ${statusText}`);
    }
    assert.ok(wizardTsx.includes('Why &ldquo;{actionLabel}&rdquo; is disabled'));
  });

  it('23. Computes Wizard status transitions accurately and never leaks clientId, clientSecret, or tokens via /api/oauth/google/status', async () => {
    const prevCid = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const prevCsec = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;

    try {
      await runWithUserContext('user-1', async () => {
        await deleteProviderCredentials('GOOGLE_CLIENT');
      });

      await runWithUserContext('user-3', async () => {
        await disconnectGoogleAccount().catch(() => null);
        const unconfiguredStatus = await getGoogleOAuthStatus({ headers: { host: '127.0.0.1:3017' } });
        assert.equal(unconfiguredStatus.wizardStatus, 'Configuration required');
        assert.equal(unconfiguredStatus.canStartOAuth, false);
        assert.ok(unconfiguredStatus.disabledReason.length > 10);

        await runWithUserContext('user-1', async () => {
          await saveProviderCredentials('GOOGLE_CLIENT', {
            clientId: 'secret-cid-12345.apps.googleusercontent.com',
            clientSecret: 'super-secret-value-999',
            clientType: 'WEB',
          });
        });

        const readyStatus = await getGoogleOAuthStatus({ headers: { host: '127.0.0.1:3017' } });
        assert.equal(readyStatus.wizardStatus, 'Ready to connect');
        assert.equal(readyStatus.canStartOAuth, true);
        assert.equal(readyStatus.clientSecretConfigured, true);

        await seedTestOAuthTokenStateForUser({
          userId: 'user-3',
          googleEmail: 'partial@example.com',
          accessToken: 'ya29.hidden-access-token',
          refreshToken: '1//hidden-refresh-token',
          grantedScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        });

        const partialStatus = await getGoogleOAuthStatus({ headers: { host: '127.0.0.1:3017' } });
        assert.equal(partialStatus.wizardStatus, 'Permission partially granted');
        const serialized = JSON.stringify(partialStatus);
        assert.equal(serialized.includes('secret-cid-12345'), false, 'Status endpoint must not leak Client ID');
        assert.equal(serialized.includes('super-secret-value-999'), false, 'Status endpoint must not leak Client Secret');
        assert.equal(serialized.includes('ya29.hidden-access-token'), false, 'Status endpoint must not leak access tokens');
        assert.equal(serialized.includes('1//hidden-refresh-token'), false, 'Status endpoint must not leak refresh tokens');

        await disconnectGoogleAccount();
      });
    } finally {
      if (prevCid !== undefined) process.env.GOOGLE_OAUTH_CLIENT_ID = prevCid;
      if (prevCsec !== undefined) process.env.GOOGLE_OAUTH_CLIENT_SECRET = prevCsec;
      await runWithUserContext('user-1', async () => {
        await deleteProviderCredentials('GOOGLE_CLIENT');
      });
    }
  });

  it('24. Enforces HttpOnly session cookies, CSRF origin verification, Gmail confirmedByUser guard, and permanent DELETE block', () => {
    // HttpOnly cookie token extraction + CSRF same-origin enforcement
    const tokenFromHeader = extractRequestSessionToken({
      headers: { 'x-career-session': 'hdr-tok-1' },
    });
    assert.equal(tokenFromHeader.token, 'hdr-tok-1');
    assert.equal(tokenFromHeader.fromCookie, false);

    const tokenFromCookie = extractRequestSessionToken({
      headers: { cookie: 'other=1; career_os_session=cookie-tok-2; foo=bar' },
    });
    assert.equal(tokenFromCookie.token, 'cookie-tok-2');
    assert.equal(tokenFromCookie.fromCookie, true);

    assert.equal(
      verifyCookieOriginMatchesHost({
        headers: { host: '127.0.0.1:3017', origin: 'http://127.0.0.1:3017' },
      }),
      true
    );
    assert.equal(
      verifyCookieOriginMatchesHost({
        headers: { host: '127.0.0.1:3017', origin: 'https://evil-attacker.example' },
      }),
      false
    );

    // Server route safeguards check
    const serverTs = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');
    assert.ok(serverTs.includes('confirmedByUser !== true'), 'POST /api/gmail/send and TRASH must enforce confirmedByUser === true');
    assert.ok(serverTs.includes("=== 'DELETE'"), 'POST /api/gmail/messages/:id/modify must explicitly block permanent DELETE');
    assert.ok(serverTs.includes('Permanent Gmail message deletion is disabled in Career OS'));
  });

  it('25. Normalizes Remote OK listings, skips index-0 legal header, and strictly filters US-only roles', () => {
    const headerSkipped = normalizeRemoteOkJob({ legal: 'API Terms Notice' });
    assert.equal(headerSkipped, null);

    const usOnly = normalizeRemoteOkJob({
      id: 'rok-us-1',
      position: 'Staff Backend Engineer',
      company: 'Acme US',
      location: 'US Only',
      description: 'Must reside in the United States for payroll compliance. TypeScript, PostgreSQL.',
      url: 'https://remoteok.com/remote-jobs/rok-us-1',
      salary_min: 150000,
      salary_max: 180000,
    });
    assert.ok(usOnly);
    assert.equal(isJobAllowedForEnabledMarkets(usOnly!, ['IN', 'MY', 'SG', 'AU']), false);

    const worldwide = normalizeRemoteOkJob({
      id: 'rok-global-1',
      position: 'Senior Platform Engineer',
      company: 'Global APAC Co',
      location: 'Worldwide / APAC',
      description: 'Remote across Singapore, India, Australia. Node.js, Docker, PostgreSQL.',
      url: 'https://remoteok.com/remote-jobs/rok-global-1',
    });
    assert.ok(worldwide);
    assert.equal(worldwide!.technicalProvider, 'REMOTEOK');
    assert.equal(isJobAllowedForEnabledMarkets(worldwide!, ['IN', 'MY', 'SG', 'AU']), true);
  });

  it('26. Supports Jobicy & Company Watchlist ATS normalizers, token validation, and watchlist persistence', async () => {
    const jobicy = normalizeJobicyJob({
      id: 'jc-1',
      jobTitle: 'Full Stack TypeScript Engineer',
      companyName: 'CloudAPAC',
      jobGeo: 'Singapore',
      jobDescription: 'React and TypeScript with 4+ years experience.',
      url: 'https://jobicy.com/jobs/1',
    });
    assert.ok(jobicy);
    assert.equal(jobicy!.technicalProvider, 'JOBICY');
    assert.equal(jobicy!.countryCode, 'SG');

    assert.equal(sanitizeAtsBoardToken('https://boards.greenhouse.io/grab'), 'grab');
    assert.throws(() => sanitizeAtsBoardToken('../etc/passwd'));

    const gh = normalizeGreenhouseJob(
      {
        id: 101,
        title: 'Backend Engineer',
        absolute_url: 'https://boards.greenhouse.io/acme/jobs/101',
        location: { name: 'Bengaluru, India' },
        content: '<p>Build resilient APIs with Go and PostgreSQL.</p>',
      },
      'Acme Tech',
      'acme',
      ['IN']
    );
    const lever = normalizeLeverJob(
      {
        id: 'lev-1',
        text: 'Site Reliability Engineer',
        hostedUrl: 'https://jobs.lever.co/acme/lev-1',
        categories: { location: 'Sydney, Australia', commitment: 'Full-time' },
        descriptionPlain: 'Kubernetes and Terraform.',
      },
      'Acme Tech',
      'acme',
      ['AU']
    );
    const ashby = normalizeAshbyJob(
      {
        id: 'ash-1',
        title: 'Product Engineer',
        jobUrl: 'https://jobs.ashbyhq.com/acme/ash-1',
        location: 'Kuala Lumpur, Malaysia',
        descriptionPlain: 'React, TypeScript, Node.js.',
      },
      'Acme Tech',
      'acme',
      ['MY']
    );
    assert.equal(gh?.technicalProvider, 'COMPANY_WATCHLIST');
    assert.equal(gh?.countryCode, 'IN');
    assert.equal(lever?.countryCode, 'AU');
    assert.equal(ashby?.countryCode, 'MY');

    const prevSettings = await getAutomationSettings();
    const watchlistItem = {
      id: 'wl-test-1',
      companyName: 'Acme Tech',
      atsType: 'GREENHOUSE' as const,
      boardToken: 'acme',
      countryCodes: ['IN', 'SG'] as ('IN' | 'SG')[],
      enabled: true,
      lastCheckedAt: null,
      lastJobCount: 0,
      lastError: '',
      createdAt: new Date().toISOString(),
    };
    const saved = await saveAutomationSettings({
      ...prevSettings,
      companyWatchlist: [watchlistItem],
    });
    assert.equal(saved.companyWatchlist?.length, 1);
    assert.equal(saved.companyWatchlist?.[0].companyName, 'Acme Tech');

    const firstInsert = await normalizeAndSaveDiscoveredJobs([gh!], ['IN']);
    const dupeInsert = await normalizeAndSaveDiscoveredJobs([gh!], ['IN']);
    assert.equal(firstInsert.inserted, 1);
    assert.equal(dupeInsert.inserted, 0);
    assert.equal(dupeInsert.duplicatesSkipped, 1);
  });

  it('27. Exposes free-first job providers, readable labels, and live Safe Test Adapter verification', async () => {
    const allProviders = await listJobProviders();
    const ids = new Set(allProviders.map((p) => p.id));
    for (const requiredId of ['MYCAREERSFUTURE', 'REMOTEOK', 'JOBICY', 'COMPANY_WATCHLIST', 'NATIONAL_CAREER_SERVICE']) {
      assert.ok(ids.has(requiredId), `Missing provider ${requiredId}`);
    }
    const remoteOk = allProviders.find((p) => p.id === 'REMOTEOK');
    assert.equal(remoteOk?.isFree, true);
    assert.equal(remoteOk?.accessLabel, 'Free Public Feed');

    const safeTestCheck = await testJobProviderConnection('SAFE_TEST_ADAPTER');
    assert.equal(safeTestCheck.ok, true);
    assert.ok(safeTestCheck.message.toLowerCase().includes('test'));
  });

  it('28. Evaluates Quick Skill Match deterministically without an AI API key and detects critical mismatches', () => {
    const profile: any = {
      fullName: 'Test Candidate',
      currentLocation: 'Singapore',
      preferredLocations: ['Singapore', 'Bengaluru'],
      preferredJobTitles: ['Senior Backend Engineer', 'Platform Engineer'],
      yearsExperience: 6,
      technicalSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Docker'],
      professionalSkills: ['System Design'],
      workAuthorization: 'Singapore Citizen',
    };
    const goodJob: any = {
      id: 9001,
      title: 'Senior Backend Engineer',
      company: 'APAC Cloud',
      countryCode: 'SG',
      countryName: 'Singapore',
      location: 'Singapore',
      remoteType: 'HYBRID',
      description: 'Looking for 4+ years experience in TypeScript, Node.js, PostgreSQL, and Docker.',
      requirements: ['TypeScript', 'Node.js', 'PostgreSQL'],
    };
    const preview = evaluateJobMatchDeterministic(profile, goodJob);
    assert.equal(preview.aiProvider, 'LOCAL_RULES');
    assert.equal(preview.modelUsed, 'deterministic-keyword-v1');
    assert.ok(preview.overallScore >= 75, `Expected strong match score, got ${preview.overallScore}`);
    assert.ok(preview.matchingSkills.includes('TypeScript'));

    const usRestrictedJob: any = {
      ...goodJob,
      id: 9002,
      description: 'US only — candidate must reside in the US. Requires TypeScript.',
    };
    const blockedPreview = evaluateJobMatchDeterministic(profile, usRestrictedJob);
    assert.equal(blockedPreview.shortlistTier, 'NOT_SHORTLISTED');
    assert.ok(blockedPreview.mandatoryChecks.some((m) => m.status === 'CRITICAL_MISMATCH'));
  });

  it('29. Parses National Career Service, MYFutureJobs, and Workforce Australia Gmail alerts cleanly', async () => {
    const ncsJobs = await parseSingleAlertMessageToJobs({
      gmailMessageId: 'msg-ncs-1',
      threadId: 'thr-ncs-1',
      sender: 'alerts@ncs.gov.in',
      subject: 'National Career Service Job Alert: Data Engineer',
      receivedAt: '2026-06-01T08:00:00Z',
      textBody:
        'Backend & Data Engineer\nAcme India\nBengaluru, India\n3+ yrs experience\nhttps://www.ncs.gov.in/jobs/12345',
      htmlBody: '',
    });
    assert.equal(ncsJobs.length, 1);
    assert.equal(ncsJobs[0].originalSource, 'National Career Service');
    assert.equal(ncsJobs[0].countryCode, 'IN');
    assert.ok(ncsJobs[0].experienceLevel.includes('3+'));

    const myJobs = await parseSingleAlertMessageToJobs({
      gmailMessageId: 'msg-my-1',
      threadId: 'thr-my-1',
      sender: 'noreply@myfuturejobs.gov.my',
      subject: 'MYFutureJobs Daily Digest',
      receivedAt: '2026-06-01T08:00:00Z',
      textBody:
        'Cloud Systems Engineer\nMyCo Tech\nKuala Lumpur, Malaysia\n5 years experience\nhttps://candidates.myfuturejobs.gov.my/job/999',
      htmlBody: '',
    });
    assert.equal(myJobs[0]?.originalSource, 'MYFutureJobs');
    assert.equal(myJobs[0]?.countryCode, 'MY');

    const auJobs = await parseSingleAlertMessageToJobs({
      gmailMessageId: 'msg-au-1',
      threadId: 'thr-au-1',
      sender: 'alerts@workforceaustralia.gov.au',
      subject: 'Workforce Australia Matching Jobs',
      receivedAt: '2026-06-01T08:00:00Z',
      textBody:
        'Full Stack Developer\nSydney Digital\nMelbourne VIC, Australia\nhttps://www.workforceaustralia.gov.au/individuals/jobs/details/555',
      htmlBody: '',
    });
    assert.equal(auJobs[0]?.originalSource, 'Workforce Australia');
    assert.equal(auJobs[0]?.countryCode, 'AU');
  });

  it('30. Ships self-contained Windows installer, workflow automation, smoke runner, and loopback localhost binding', () => {
    for (const rel of [
      'deploy/windows/Setup-CareerOS.cmd',
      'deploy/windows/Uninstall-CareerOS.ps1',
      'deploy/windows/CareerOS-Installer.iss',
      'scripts/build-windows-bundle.mjs',
      'scripts/windows-smoke-test.mjs',
      '.github/workflows/windows-release.yml',
      'package-lock.json',
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing expected Windows deliverable: ${rel}`);
    }
    const installLocal = fs.readFileSync(path.join(ROOT, 'deploy/windows/install-local.ps1'), 'utf-8');
    assert.ok(installLocal.includes('SHASUMS256.txt'), 'install-local.ps1 must verify downloaded Node ZIP SHA-256');
    assert.ok(installLocal.includes('HOST="127.0.0.1"'), 'install-local.ps1 must bind localhost 127.0.0.1');

    const iss = fs.readFileSync(path.join(ROOT, 'deploy/windows/CareerOS-Installer.iss'), 'utf-8');
    assert.ok(iss.includes('OutputBaseFilename=CareerOS-Setup-x64'), 'Inno Setup must output CareerOS-Setup-x64.exe');
    assert.ok(iss.includes('PrivilegesRequired=lowest'), 'Inno Setup must allow standard non-admin user installation');
    assert.ok(iss.includes('{localappdata}\\SRP-AI-LABS\\Career-OS'), 'Inno Setup must default to LocalAppData');

    const bundler = fs.readFileSync(path.join(ROOT, 'scripts/build-windows-bundle.mjs'), 'utf-8');
    assert.ok(bundler.includes('npm ci --omit=dev'), 'Windows bundler must install production dependencies with --omit=dev');
    assert.ok(bundler.includes('SHASUMS256.txt'), 'Windows bundler must verify Node runtime SHA-256');

    const serverTs = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');
    assert.ok(
      serverTs.includes("process.env.CAREER_OS_IN_DOCKER === '1' ? '0.0.0.0' : '127.0.0.1'"),
      'server.ts must default socket binding to 127.0.0.1 outside Docker'
    );
  });

  it('31. Supports full CRUD for jobs, applications, uploaded resumes, and generated documents with workspace isolation', async () => {
    await runWithUserContext('user-2', async () => {
      // 1. Job update + soft archive
      const freshIso = new Date(Date.now() - 86400_000).toISOString();
      const saved = await normalizeAndSaveDiscoveredJobs(
        [
          {
            externalId: `crud-job-${Date.now()}`,
            title: 'Platform Software Engineer',
            company: 'Meridian Labs',
            companyInfo: 'Distributed cloud software',
            countryCode: 'SG',
            countryName: 'Singapore',
            city: 'Singapore',
            region: 'Singapore',
            location: 'Singapore',
            remoteType: 'HYBRID',
            remoteEligibleCountries: ['SG'],
            salaryMin: 120000,
            salaryMax: 150000,
            salaryCurrency: 'SGD',
            salaryText: 'SGD 140k',
            experienceLevel: 'Mid-Senior',
            employmentType: 'Full-time',
            industry: 'Software',
            applyUrl: 'https://example.com/jobs/meridian-1',
            originalUrl: 'https://example.com/jobs/meridian-1',
            source: 'MyCareersFuture',
            originalSource: 'MyCareersFuture',
            collectionMethod: 'OFFICIAL_API',
            technicalProvider: 'MYCAREERSFUTURE',
            recruiterName: '',
            recruiterEmail: '',
            description: 'Build reliable distributed services across APAC cloud environments.',
            submissionMethod: 'EXTERNAL_PORTAL',
            postedAt: freshIso,
            expiresAt: null,
          },
        ],
        ['SG']
      );
      assert.ok(saved.inserted >= 1);
      const createdJob = (await listJobsWithMatches()).find((j) => j.company === 'Meridian Labs')!;
      assert.ok(createdJob);

      const updatedJob = await updateJobOpportunity(createdJob.id, {
        title: 'Senior Platform Software Engineer',
        salaryText: 'SGD 160k',
        recruiterEmail: 'talent@meridian.example',
      });
      assert.equal(updatedJob.title, 'Senior Platform Software Engineer');
      assert.equal(updatedJob.salaryText, 'SGD 160k');

      // 2. Full Application update + delete
      const app = await createManualApplication({
        title: 'Backend Engineer',
        company: 'Harbor Systems',
        countryCode: 'AU',
        location: 'Sydney',
        applyUrl: 'https://example.com/harbor',
        status: 'APPLIED_CONFIRMED',
      });
      const updatedApp = await updateApplicationFull(app.id, {
        title: 'Staff Backend Engineer',
        company: 'Harbor Systems Pty Ltd',
        countryCode: 'AU',
        location: 'Melbourne',
        notes: 'Referred by engineering manager',
      });
      assert.equal(updatedApp.job?.title, 'Staff Backend Engineer');
      assert.equal(updatedApp.notes, 'Referred by engineering manager');

      // Soft archive job & confirm filtered from active discovery list
      await softArchiveJobOpportunity(createdJob.id);
      const activeJobs = await listJobsWithMatches();
      assert.equal(activeJobs.some((j) => j.id === createdJob.id), false);

      await deleteApplicationRecord(app.id);
      assert.equal(await getApplicationById(app.id), null);

      // 3. Uploaded resumes rename / primary / delete
      const r1 = await insertUploadedResume({
        originalFilename: 'resume-v1.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        sha256: `sha-1-${Date.now()}`,
        storagePath: '/tmp/nonexistent-test-resume-1.pdf',
        extractionStatus: 'EXTRACTED',
        extractionError: '',
        isPrimaryBase: true,
      });
      const r2 = await insertUploadedResume({
        originalFilename: 'resume-v2.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileSize: 2048,
        sha256: `sha-2-${Date.now()}`,
        storagePath: '/tmp/nonexistent-test-resume-2.docx',
        extractionStatus: 'EXTRACTED',
        extractionError: '',
        isPrimaryBase: false,
      });
      const renamed = await renameUploadedResume(r2.id, 'resume-v2-sg.docx');
      assert.equal(renamed.originalFilename, 'resume-v2-sg.docx');
      const primary = await setPrimaryUploadedResume(r2.id);
      assert.equal(primary.isPrimaryBase, true);
      await deleteUploadedResume(r1.id);
      const remainingResumes = await listUploadedResumes();
      assert.equal(remainingResumes.some((r) => r.id === r1.id), false);
      await deleteUploadedResume(r2.id);

      // 4. Document version edit & delete
      const doc = await saveDocumentVersion({
        applicationId: null,
        jobId: null,
        docType: 'COVER_LETTER',
        title: 'Draft Letter',
        templateName: 'Clean Executive',
        contentMarkdown: 'Initial content body.',
        keywordsUsed: ['TypeScript'],
        approvalStatus: 'DRAFT',
      });
      const patchedDoc = await updateDocumentVersion(doc.id, {
        title: 'Final Letter',
        contentMarkdown: 'Refined content body.',
      });
      assert.equal(patchedDoc.title, 'Final Letter');
      await deleteDocumentVersion(doc.id);
      assert.equal(await getDocumentVersionById(doc.id), null);
    });
  });

  it('32. Enforces consent defaults (OFF), non-personal Product Insights, Feedback, Support Tickets, Business Enquiries, and Email Audit isolation', async () => {
    const prevWebhook = process.env.SUPPORT_WEBHOOK_URL;
    const prevAnalytics = process.env.ANALYTICS_ENDPOINT_URL;
    delete process.env.SUPPORT_WEBHOOK_URL;
    delete process.env.ANALYTICS_ENDPOINT_URL;

    const resetUser2Phase8Tables = async () => {
      for (const tbl of [
        'legal_acceptances',
        'api_key_consents',
        'activity_metadata_consent',
        'activity_share_history',
        'support_tickets',
        'feedback_submissions',
        'business_enquiries',
        'email_activity_audit',
        'product_analytics_events',
      ]) {
        await dbRun(`DELETE FROM ${tbl} WHERE user_id = ?`, ['user-2']);
      }
    };

    try {
      await resetUser2Phase8Tables();
      const user3InitialEmailAuditCount = await runWithUserContext('user-3', async () => (await listEmailActivityAudit()).length);
      await runWithUserContext('user-2', async () => {
        // Legal & API key consent acceptance
        const initialLegal = await getLegalAcceptanceStatus();
        assert.equal(initialLegal.accepted, false);
        const acceptedLegal = await acceptLegalTerms();
        assert.equal(acceptedLegal.accepted, true);

        const initialKeyConsent = await getApiKeyConsentStatus();
        assert.equal(initialKeyConsent.accepted, false);
        const acceptedKey = await acceptApiKeyConsent();
        assert.equal(acceptedKey.accepted, true);

        // Analytics diagnostics MUST default to OFF
        const defaultAnalyticsConsent = await getActivityMetadataConsent();
        assert.equal(defaultAnalyticsConsent.enabled, false);

        // Toggle ON -> withdraw OFF records explicit audit trail
        await setActivityMetadataConsent(true);
        await setActivityMetadataConsent(false);
        const history = await listActivityShareHistory();
        assert.ok(history.length >= 2);
        assert.equal(history[0].action, 'WITHDRAWN');
        assert.equal(history[1].action, 'OPT_IN');

        // Record non-personal telemetry & check Insights summary
        await recordProductAnalyticsEvent({
          eventName: 'APP_LAUNCH',
          featureKey: 'career_os_app',
          durationMs: 120,
          status: 'OK',
        });
        await recordProductAnalyticsEvent({
          eventName: 'DISCOVERY_RUN',
          featureKey: 'job_discovery',
          durationMs: 450,
          status: 'OK',
        });

        // Support ticket creation + duplicate guard + honest delivery status
        const { ticket, deduplicated } = await createSupportTicket({
          category: 'WINDOWS_INSTALLER_SETUP',
          subject: 'Installer verification note',
          description: 'Testing ticket persistence and code format.',
          userEmail: 'tester@example.com',
          includeDiagnostics: false,
        });
        assert.equal(deduplicated, false);
        assert.match(ticket.ticketCode, /^SRP-\d{4}-\d{5}$/);
        assert.equal(ticket.deliveryMode, 'LOCAL_ONLY_NOT_SENT_EXTERNALLY');
        assert.equal(ticket.status, 'Submitted');

        const dupResult = await createSupportTicket({
          category: 'WINDOWS_INSTALLER_SETUP',
          subject: 'Installer verification note',
          description: 'Testing ticket persistence and code format.',
        });
        assert.equal(dupResult.deduplicated, true);
        assert.equal(dupResult.ticket.ticketCode, ticket.ticketCode);

        const resolvedTicket = await updateSupportTicketStatus(ticket.id, 'In Review');
        assert.equal(resolvedTicket.status, 'In Review');

        // Anonymous feedback strips contact info
        const anonFb = await createFeedbackSubmission({
          category: 'FEATURE_REQUEST',
          title: 'Keyboard shortcut guide',
          details: 'Add shortcut cheat sheet.',
          anonymous: true,
          contactName: 'Should Be Stripped',
          contactEmail: 'hidden@example.com',
          allowFollowUp: true,
          rating: 5,
        });
        assert.match(anonFb.referenceCode, /^SRP-FB-\d{4}-\d{5}$/);
        assert.equal(anonFb.contactName, '');
        assert.equal(anonFb.contactEmail, '');
        assert.equal(anonFb.allowFollowUp, false);

        // Voluntary SRP AI LABS Business Enquiry with marketingConsent default false
        const enquiry = await createBusinessEnquiry({
          name: 'Alex Tan',
          organization: 'Pacific Logistics',
          contactEmail: 'alex@pacific.example',
          category: 'Business Automation',
          description: 'Custom workflow automation enquiry.',
          expectedOutcome: 'Automated invoice triage.',
        });
        assert.match(enquiry.referenceCode, /^SRP-ENQ-\d{4}-\d{5}$/);
        assert.equal(enquiry.marketingConsent, false);
        assert.equal(enquiry.deliveryMode, 'LOCAL_ONLY_NOT_SENT_EXTERNALLY');

        // Email audit log
        await recordEmailActivityAudit({
          category: 'APPLICATION_SUBMISSION',
          recipient: 'hr@example.com',
          subject: 'Application for Platform Engineer',
          deliveryStatus: 'SENT',
          attachmentCount: 2,
        });
        const emailAudit = await listEmailActivityAudit();
        assert.equal(emailAudit.length, 1);
        assert.equal(emailAudit[0].attachmentCount, 2);

        const insights = await getProductInsightsSummary();
        assert.equal(insights.diagnosticsConsentEnabled, false);
        assert.equal(insights.centralizedEndpointConfigured, false);
        assert.ok(insights.appLaunches >= 1);
        assert.ok(insights.supportSummary.totalTickets >= 1);
        assert.ok(insights.feedbackSummary.totalFeedback >= 1);
        assert.ok(insights.enquiriesCount >= 1);
      });

      // Strict isolation: user-3 must not see user-2's tickets, feedback, enquiries, or new email audit records
      await runWithUserContext('user-3', async () => {
        assert.equal((await listSupportTickets()).length, 0);
        assert.equal((await listFeedbackSubmissions()).length, 0);
        assert.equal((await listBusinessEnquiries()).length, 0);
        assert.equal((await listEmailActivityAudit()).length, user3InitialEmailAuditCount);
      });
    } finally {
      await resetUser2Phase8Tables().catch(() => undefined);
      if (prevWebhook !== undefined) process.env.SUPPORT_WEBHOOK_URL = prevWebhook;
      if (prevAnalytics !== undefined) process.env.ANALYTICS_ENDPOINT_URL = prevAnalytics;
    }
  });

  it('33. Verifies SRP AI LABS branding, legal markdown library, Windows installer legal screens & icon, and UI compliance', () => {
    for (const rel of [
      'TERMS_OF_USE.md',
      'PRIVACY.md',
      'DATA_PROCESSING_NOTICE.md',
      'ACCEPTABLE_USE_POLICY.md',
      'THIRD_PARTY_NOTICES.md',
      'SECURITY.md',
      'DISCLAIMER.md',
      'NOTICE.md',
      'USER_GUIDE.md',
      'deploy/windows/career-os.ico',
      'deploy/windows/installer-terms.txt',
      'deploy/windows/installer-privacy.txt',
      'scripts/windows-installer-verify.ps1',
      '.github/workflows/windows-release.yml',
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required deliverable: ${rel}`);
    }

    const iss = fs.readFileSync(path.join(ROOT, 'deploy/windows/CareerOS-Installer.iss'), 'utf-8');
    assert.ok(iss.includes('#define MyAppPublisher "SRP AI LABS"'), 'Inno Setup publisher must be SRP AI LABS');
    assert.ok(iss.includes('SetupIconFile=career-os.ico'), 'Inno Setup must embed career-os.ico');
    assert.ok(iss.includes('LicenseFile=installer-terms.txt'), 'Inno Setup must display legal terms');
    assert.ok(iss.includes('InfoBeforeFile=installer-privacy.txt'), 'Inno Setup must display privacy notice');
    assert.ok(iss.includes('PrivilegesRequired=lowest'), 'Inno Setup must support standard non-admin installation');
    assert.ok(iss.includes('Tasks: desktopicon') && iss.includes('Tasks: startmenuicon'), 'Inno Setup must offer optional Desktop & Start Menu shortcuts');
    assert.ok(iss.includes('CareerOS-Local-Launcher.bat'), 'Inno Setup must support launching Career OS after installation');
    assert.ok(iss.includes('ConfirmWipe') && iss.includes('MB_YESNO or MB_DEFBUTTON2'), 'Inno Setup must default to Keep My Data and require explicit second confirmation for complete deletion');
    assert.ok(iss.includes('https://www.srpailabs.com'), 'Inno Setup must include SRP AI LABS URL');

    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/windows-release.yml'), 'utf-8');
    assert.ok(workflow.includes('release/CareerOS-Setup-x64.exe'), 'Workflow must compile & upload CareerOS-Setup-x64.exe');
    assert.ok(workflow.includes('release/CareerOS-Windows-Portable.zip'), 'Workflow must upload CareerOS-Windows-Portable.zip');
    assert.ok(!workflow.includes('action-gh-release') && !workflow.includes('gh release create'), 'Workflow must not auto-publish a GitHub Release');

    const helpView = fs.readFileSync(path.join(ROOT, 'src/components/HelpSupportView.tsx'), 'utf-8');
    assert.ok(helpView.includes('https://www.srpailabs.com'), 'HelpSupportView must link to srpailabs.com');
    assert.ok(helpView.includes('support@srpailabs.com'), 'HelpSupportView must display support@srpailabs.com');
    assert.ok(!helpView.includes('markAsDelivered'), 'HelpSupportView must never fake remote webhook delivery');
  });
});





