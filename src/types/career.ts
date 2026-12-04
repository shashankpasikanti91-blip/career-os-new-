export const APPLICATION_STATUSES = [
  'NEW',
  'MATCHED',
  'SHORTLISTED',
  'APPLICATION_PREPARED',
  'READY_TO_APPLY',
  'AUTO_SUBMITTED',
  'APPLIED_CONFIRMED',
  'AWAITING_RECRUITER_RESPONSE',
  'RECRUITER_RESPONDED',
  'INTERVIEW_SCHEDULED',
  'INTERVIEW_COMPLETED',
  'OFFER_RECEIVED',
  'REJECTED',
  'WITHDRAWN',
  'MANUAL_ACTION_REQUIRED',
  'APPLICATION_FAILED',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type TargetCountryCode = 'IN' | 'MY' | 'SG' | 'AU' | 'US';

export type MarketCurrency = 'INR' | 'MYR' | 'SGD' | 'AUD' | 'USD';

export type AIProviderId = 'OPENROUTER' | 'OPENAI' | 'GEMINI';

export interface LowCostModelSpec {
  provider: AIProviderId;
  id: string;
  label: string;
  tier: 'LOW_COST' | 'FREE';
  inputPer1MTokensUsd: number;
  outputPer1MTokensUsd: number;
  description: string;
}

export interface AIRoutingSettings {
  activeProvider: AIProviderId;
  allowExplicitFallback: boolean;
  fallbackProvider?: AIProviderId;
  fallbackModel?: string;
  responseCachingEnabled: boolean;
  monthlyBudgetUsd: number;
}

export interface AIUsageLog {
  id: number;
  provider: AIProviderId;
  model: string;
  taskType: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  cached: boolean;
  status: 'SUCCESS' | 'FAILED' | 'CACHE_HIT';
  latencyMs: number;
  errorMessage: string;
  createdAt: string;
}

export interface AIUsageSummary {
  totalCalls: number;
  cacheHits: number;
  failedCalls: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  byProvider: Array<{
    provider: string;
    calls: number;
    tokens: number;
    costUsd: number;
  }>;
  recentLogs: AIUsageLog[];
}

export interface MarketConfig {
  countryCode: TargetCountryCode;
  countryName: string;
  enabled: boolean;
  cities: string[];
  states: string[];
  remotePreference: 'REMOTE' | 'HYBRID' | 'ONSITE' | 'ANY';
  jobTitles: string[];
  skills: string[];
  experienceLevel: string;
  salaryMin: number;
  salaryMax: number;
  currency: MarketCurrency;
  employmentTypes: string[];
  timeZone: string;
  availableTimeZones: string[];
  workAuthorization: string;
}

export interface WorkExperienceItem {
  id: string;
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  highlights: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  field: string;
  graduationYear: string;
  gpa?: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  role: string;
  url?: string;
  summary: string;
  technologies: string[];
}

export interface CareerProfile {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  currentLocation: string;
  preferredLocations: string[];
  preferredJobTitles: string[];
  yearsExperience: number;
  summary: string;
  experiences: WorkExperienceItem[];
  technicalSkills: string[];
  professionalSkills: string[];
  education: EducationItem[];
  certifications: string[];
  projects: ProjectItem[];
  achievements: string[];
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
  currentSalary: string;
  expectedSalary: string;
  noticePeriod: string;
  employmentTypes: string[];
  remotePreference: 'REMOTE' | 'HYBRID' | 'ONSITE' | 'ANY';
  workAuthorization: string;
  baseResumeText: string;
  verifiedByUser: boolean;
  updatedAt: string;
}

export interface ProfileVersionRecord {
  id: number;
  profileHash: string;
  verifiedByUser: boolean;
  createdAt: string;
}

export type SubmissionMethod =
  | 'SAFE_TEST_ADAPTER'
  | 'GMAIL_DIRECT'
  | 'EXTERNAL_PORTAL'
  | 'OFFICIAL_API';

export type ApplicationChannelMethod =
  | 'EMAIL_APPLICATION'
  | 'OFFICIAL_PORTAL'
  | 'JOB_BOARD'
  | 'RECRUITER_CONTACT'
  | 'MANUAL_REVIEW';

export interface ApplicationDecision {
  method: ApplicationChannelMethod;
  canSendEmail: boolean;
  destination: string;
  portalName: string;
  reason: string;
  requiresUserConfirmation: boolean;
}

export type CollectionMethod =
  | 'OFFICIAL_API'
  | 'LICENSED_AGGREGATOR'
  | 'APIFY_ACTOR'
  | 'GMAIL_ALERT'
  | 'RSS_FEED'
  | 'COMPANY_CAREER_FEED'
  | 'MANUAL_IMPORT'
  | 'SAFE_TEST_ADAPTER';

export type JobFreshnessStatus =
  | 'NEW'
  | 'VERIFIED_ACTIVE'
  | 'POSSIBLY_ACTIVE'
  | 'EXPIRED'
  | 'CLOSED'
  | 'APPLICATION_UNAVAILABLE'
  | 'SOURCE_UNAVAILABLE'
  | 'REQUIRES_RECHECK';

export interface JobOpportunity {
  id: number;
  dedupeKey: string;
  externalId: string;
  source: string;
  originalSource: string;
  collectionMethod: CollectionMethod;
  technicalProvider: string;
  freshnessStatus: JobFreshnessStatus;
  sourceCount: number;
  jdContentHash: string;
  title: string;
  company: string;
  companyInfo: string;
  countryCode: string;
  countryName: string;
  city: string;
  region: string;
  location: string;
  remoteType: 'REMOTE' | 'HYBRID' | 'ONSITE';
  remoteEligibleCountries: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryText: string;
  experienceLevel: string;
  employmentType: string;
  industry: string;
  description: string;
  requirements: string[];
  applyUrl: string;
  originalUrl: string;
  submissionMethod: SubmissionMethod;
  recruiterName: string;
  recruiterEmail: string;
  postedAt: string | null;
  discoveredAt: string;
  lastVerifiedAt: string | null;
  expiresAt: string | null;
  isOpen: boolean;
  isExpired: boolean;
  isArchived?: boolean;
  workArrangement?: 'REMOTE' | 'HYBRID' | 'ONSITE';
  gmailMessageId?: string;
  gmailThreadId?: string;
  emailSender?: string;
  emailSubject?: string;
  emailReceivedAt?: string;
  listingIndex?: number | null;
}

export type MatchCategory =
  | 'EXCELLENT_MATCH'
  | 'STRONG_MATCH'
  | 'POSSIBLE_MATCH'
  | 'BELOW_THRESHOLD';

export type ShortlistPriorityTier =
  | 'P1_PRIORITY'
  | 'P2_STRONG'
  | 'P3_QUALIFIED'
  | 'P4_SECONDARY'
  | 'NOT_SHORTLISTED';

export interface MandatoryRequirementCheck {
  requirement: string;
  required: boolean;
  status: 'MET' | 'NOT_EVIDENCED' | 'CRITICAL_MISMATCH';
  evidenceQuote: string;
}

export interface ScreeningReport {
  strengths: string[];
  weaknesses: string[];
  riskFactor: string;
  rewardFactor: string;
  overallFitRating: number;
  justification: string;
  formattedReport: string;
}

export interface JobMatch {
  id: number;
  jobId: number;
  overallScore: number;
  category: MatchCategory;
  shortlistTier: ShortlistPriorityTier;
  technicalScore: number;
  experienceScore: number;
  titleScore: number;
  industryScore: number;
  locationScore: number;
  salaryScore: number;
  educationScore: number;
  seniorityScore: number;
  employmentTypeScore: number;
  toolsPlatformsScore: number;
  roleAlignmentScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  experienceGaps: string[];
  importantRequirements: string[];
  concerns: string[];
  mandatoryChecks: MandatoryRequirementCheck[];
  evidenceQuotes: string[];
  screeningReport: ScreeningReport | null;
  recommendation: string;
  reasons: string[];
  aiProvider: string;
  modelUsed: string;
  promptVersion: string;
  scoringVersion: string;
  jdContentHash: string;
  profileVersionId: number | null;
  evaluatedAt: string;
}

export interface JobWithMatch extends JobOpportunity {
  match: JobMatch | null;
  applicationId: number | null;
  applicationStatus: ApplicationStatus | null;
}

export interface UploadedResumeRecord {
  id: number;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  storagePath: string;
  extractionStatus: 'PENDING' | 'EXTRACTED' | 'FAILED';
  extractionError: string;
  isPrimaryBase: boolean;
  createdAt: string;
}

export type CoverLetterApproach =
  | 'STANDARD_PROFESSIONAL'
  | 'TECHNICAL_ACHIEVEMENT'
  | 'CONCISE_DIRECT';

export interface DocumentVersion {
  id: number;
  applicationId: number | null;
  jobId: number | null;
  docType: 'BASE_RESUME' | 'TAILORED_RESUME' | 'COVER_LETTER' | 'APPLICATION_EMAIL';
  versionNumber: number;
  templateName: string;
  title: string;
  contentMarkdown: string;
  keywordsUsed: string[];
  contentHash: string;
  aiProvider: string;
  aiModel: string;
  promptVersion: string;
  approvalStatus: 'DRAFT' | 'APPROVED' | 'ARCHIVED';
  countryStyle: string;
  writingApproach: string;
  parentVersionId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProseQualityCheck {
  ok: boolean;
  warnings: string[];
  clichesFound: string[];
  punctuationIssues: string[];
  identityIssues: string[];
}

export interface ApplicationEvent {
  id: number;
  applicationId: number;
  eventType: string;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus | null;
  summary: string;
  actorUserId?: string;
  actionSource?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type SubmissionOutcome =
  | 'PREPARED'
  | 'SUBMISSION_STARTED'
  | 'SUBMITTED_UNCONFIRMED'
  | 'SUBMITTED_CONFIRMED'
  | 'SUBMISSION_FAILED'
  | 'MANUAL_ACTION_REQUIRED';

export interface JobApplication {
  id: number;
  userId?: string;
  jobId: number;
  sourceListingId?: string;
  matchReportId?: number | null;
  status: ApplicationStatus;
  lifecycleStageLabel?: string;
  matchScore: number | null;
  tailoredResumeId: number | null;
  coverLetterId: number | null;
  applicationEmailSubject: string;
  applicationEmailBody: string;
  emailMessageId: string;
  gmailMessageId?: string;
  gmailThreadId?: string;
  calendarEventId?: number | null;
  portalConfirmationId?: string;
  applicationChannel?: ApplicationChannelMethod;
  decisionReason?: string;
  submissionConfirmation: string;
  submissionMethod: string;
  submissionOutcome: SubmissionOutcome;
  applicationDestination: string;
  discoveryMethod: string;
  idempotencyKey: string;
  manualActionReason: string;
  dateDiscovered: string;
  dateShortlisted: string | null;
  dateApplied: string | null;
  appliedAtIso: string | null;
  timeZone: string;
  lastUpdatedAt: string;
  nextFollowUpDate: string | null;
  followUpCount: number;
  interviewDate: string | null;
  offerDate: string | null;
  notes: string;
  job?: JobOpportunity;
  match?: JobMatch | null;
  events?: ApplicationEvent[];
}

export type EmailClassification =
  | 'JOB_ALERT'
  | 'RECRUITER_REPLY'
  | 'INTERVIEW_INVITE'
  | 'OFFER'
  | 'REJECTION'
  | 'ACKNOWLEDGEMENT'
  | 'FOLLOW_UP'
  | 'APPLICATION'
  | 'OTHER';

export interface EmailLog {
  id: number;
  applicationId: number | null;
  gmailMessageId: string;
  threadId: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'DRAFT';
  sender: string;
  recipient: string;
  subject: string;
  snippet: string;
  bodyText: string;
  classification: EmailClassification;
  extractedData: Record<string, unknown>;
  deliveryStatus: string;
  needsConfirmation?: boolean;
  sentAt: string;
}

export interface CalendarEventRecord {
  id: number;
  applicationId: number | null;
  googleEventId: string;
  eventKind: 'INTERVIEW' | 'PREP';
  company: string;
  jobTitle: string;
  interviewType: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  meetingLink: string;
  recruiterEmail: string;
  attendees?: string[];
  status: 'CONFIRMED' | 'RESCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'PENDING_CONFIRMATION';
  createdAt: string;
}

export type ProviderCoverageStatus =
  | 'AVAILABLE'
  | 'CONNECTED'
  | 'NOT_CONFIGURED'
  | 'REQUIRES_API_KEY'
  | 'PARTNER_APPROVAL_REQUIRED'
  | 'EMAIL_ALERTS_ONLY'
  | 'APIFY_ACTOR_CONFIGURED'
  | 'UNSUPPORTED'
  | 'RATE_LIMITED'
  | 'AUTHENTICATION_FAILED'
  | 'TEMPORARILY_UNAVAILABLE'
  | 'CONNECTION_FAILED'
  | 'ERROR';

export type ProviderAccessCategory =
  | 'FREE_PUBLIC_FEED'
  | 'OFFICIAL_PUBLIC_API'
  | 'PARTNER_API'
  | 'PAID_API'
  | 'GMAIL_ALERT'
  | 'OPTIONAL_APIFY'
  | 'TEST_ADAPTER';

export type CompanyWatchlistAtsType = 'GREENHOUSE' | 'LEVER' | 'ASHBY' | 'RSS';

export interface CompanyWatchlistItem {
  id: string;
  companyName: string;
  atsType: CompanyWatchlistAtsType;
  boardToken: string;
  countryCodes: TargetCountryCode[];
  enabled: boolean;
  lastCheckedAt: string | null;
  lastJobCount: number;
  lastError: string;
}

export interface JobProviderInfo {
  id: string;
  name: string;
  originalSource: string;
  collectionMethod: CollectionMethod;
  technicalProvider: string;
  countries: TargetCountryCode[];
  authType: 'NONE' | 'API_KEY' | 'OAUTH_PARTNER' | 'GMAIL_ALERT' | 'RSS';
  integrationMethod: string;
  apiEndpoint: string;
  requiredCredentials: string[];
  termsUrl: string;
  rateLimit: string;
  supportedParams: string[];
  status: ProviderCoverageStatus;
  lastSuccessfulConnection: string | null;
  lastError: string | null;
  notes: string;
  isFree?: boolean;
  enabled?: boolean;
  canToggle?: boolean;
  accessCategory?: ProviderAccessCategory;
  accessLabel?: string;
  freeNote?: string;
  stats?: {
    totalRuns: number;
    retrievedCount: number;
    savedCount: number;
    duplicateCount: number;
    expiredCount: number;
    estimatedCostUsd: number;
    lastRunAt: string | null;
  };
}

export interface JobSourceObservation {
  id: number;
  jobId: number;
  rawRecordId: number | null;
  sourceRunId: number | null;
  originalSource: string;
  collectionMethod: CollectionMethod;
  technicalProvider: string;
  originalUrl: string;
  applyUrl: string;
  searchQuery: string;
  countryCode: string;
  confidenceScore: number;
  mergeReason: string;
  observedAt: string;
}

export interface JobSourceRunRecord {
  id: number;
  providerId: string;
  originalSource: string;
  collectionMethod: CollectionMethod;
  targetCountry: string;
  querySummary: string;
  status: string;
  requestsMade: number;
  retrievedCount: number;
  savedCount: number;
  duplicateCount: number;
  expiredCount: number;
  rejectedCount: number;
  estimatedCostUsd: number;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface JobMergeCandidate {
  id: number;
  primaryJobId: number;
  duplicateJobId: number;
  primaryTitle?: string;
  primaryCompany?: string;
  duplicateTitle?: string;
  duplicateCompany?: string;
  confidenceScore: number;
  matchSignals: string[];
  status: 'PENDING_REVIEW' | 'MERGED' | 'KEPT_SEPARATE';
  createdAt: string;
}

export interface ShortlistDecisionRecord {
  id: number;
  jobId: number;
  matchId: number | null;
  shortlistTier: ShortlistPriorityTier;
  decisionStatus: 'SHORTLISTED' | 'DEFERRED' | 'REJECTED';
  thresholdUsed: number;
  reason: string;
  decidedBy: string;
  createdAt: string;
}

export interface ApplicationAttemptRecord {
  id: number;
  applicationId: number;
  idempotencyKey: string;
  submissionMethod: string;
  submissionOutcome: SubmissionOutcome;
  externalReference: string;
  requestSummary: string;
  responseSummary: string;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface ReconciliationIssue {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  category:
    | 'UNCONFIRMED_SUBMISSION'
    | 'PENDING_MERGE_CANDIDATE'
    | 'ORPHAN_APPLICATION'
    | 'MISSING_DOCUMENT_LINK'
    | 'AMBIGUOUS_EMAIL_LINK'
    | 'EXPIRED_ACTIVE_APPLICATION'
    | 'INVALID_STATUS_TRANSITION';
  entityType: 'JOB' | 'APPLICATION' | 'EMAIL' | 'MERGE_CANDIDATE' | 'DOCUMENT';
  entityId: number;
  title: string;
  description: string;
  suggestedFix: string;
  fixActionKey: string;
}

export type CredentialClassification =
  | 'REQUIRED'
  | 'OPTIONAL'
  | 'UNUSED'
  | 'DUPLICATE'
  | 'UNKNOWN'
  | 'EXPIRED'
  | 'INVALID'
  | 'NEEDS_REVIEW';

export interface UserWorkspace {
  id: string;
  displayName: string;
  email: string;
  roleLabel: string;
  hasPasscode: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CredentialSummary {
  provider: string;
  label: string;
  description: string;
  fields: Array<{ key: string; label: string; placeholder: string; isSecret: boolean }>;
  configured: boolean;
  enabled: boolean;
  classification: CredentialClassification;
  requiredFor: string;
  dependencies: string[];
  impactWhenMissing: string;
  sourceType: 'DATABASE' | 'ENV_FALLBACK' | 'BOTH' | 'NONE';
  hasEnvDuplicate: boolean;
  ownerUserId: string;
  lastUsedAt: string | null;
  usageCount: number;
  isUnknownEnvKey?: boolean;
  maskedValues: Record<string, string>;
  lastTestedAt: string | null;
  lastTestStatus: 'UNVERIFIED' | 'CONNECTED' | 'FAILED';
  lastTestMessage: string;
}

export interface ApifyActorConfig {
  id: string;
  name: string;
  actorId: string;
  actorVersion?: string;
  sourceDomain?: string;
  enabled: boolean;
  countries: TargetCountryCode[];
  maxItemsPerRun: number;
  maxBudgetUsd?: number;
  inputJson: string;
  scheduleMinutes: number;
}

export interface ApifyRunRecord {
  id: number;
  actorId: string;
  actorVersion?: string;
  runId: string;
  datasetId?: string;
  targetCountry?: string;
  sourceDomain?: string;
  status: string;
  itemsFetched: number;
  validJobs?: number;
  jobsSaved: number;
  duplicatesSkipped: number;
  rejectedRecords?: number;
  usageUsd: number | null;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface GmailAlertConfig {
  enabled: boolean;
  allowedSenders: string[];
  allowedDomains: string[];
  keywords: string[];
  excludedSenders: string[];
  selectedCountries: TargetCountryCode[];
  searchQuery: string;
  historicalScanDays: number;
  lastHistoryId: string;
  lastSyncAt: string | null;
}

export interface GmailSyncRunRecord {
  id: number;
  emailsScanned: number;
  alertsDetected: number;
  jobsExtracted: number;
  jobsSaved: number;
  duplicatesIgnored: number;
  outsideMarketCount: number;
  failedCount: number;
  errorMessage: string;
  syncedAt: string;
}

export interface WorkspaceApprovalConfig {
  autoReadAndClassify: boolean;
  autoPrepareDrafts: boolean;
  allowPreAuthorizedSending: boolean;
  allowMailboxOrganization: boolean;
  allowTrashActions: boolean;
  allowPermanentDelete: boolean;
  allowCalendarCreate: boolean;
  allowCalendarUpdate: boolean;
  requireConfirmBeforeCalendarCancel: boolean;
  allowDriveRead: boolean;
  allowDriveWrite: boolean;
  allowDocsRead: boolean;
  allowDocsWrite: boolean;
  disableAllAutomaticActions: boolean;
}

export interface WorkspaceAuditLog {
  id: number;
  userEmail: string;
  service: 'GMAIL' | 'CALENDAR' | 'DRIVE' | 'DOCS';
  action: string;
  targetId: string;
  targetLabel: string;
  success: boolean;
  responseSummary: string;
  createdAt: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
  trashed?: boolean;
}

export interface DriveDocumentLink {
  id: number;
  documentVersionId: number | null;
  applicationId: number | null;
  driveFileId: string;
  googleDocId: string;
  fileName: string;
  mimeType: string;
  folderId: string;
  webViewLink: string;
  syncedAt: string;
}

export interface PreAuthorizedAnswer {
  id: string;
  questionPattern: string;
  answer: string;
  authorized: boolean;
}

export interface AIModelConfig {
  jobMatching: string;
  resumeGeneration: string;
  coverLetterGeneration: string;
  recruiterEmailAnalysis: string;
  interviewPreparation: string;
}

export interface ShortlistThresholdConfig {
  priorityMin: number;
  strongMin: number;
  qualifiedMin: number;
  secondaryMin: number;
}

export interface SearchCriteriaConfig {
  jobTitles: string[];
  skills: string[];
  countries: string[];
  cities: string[];
  remoteOnly: boolean;
  experienceLevels: string[];
  minSalary: number;
  employmentTypes: string[];
  industries: string[];
  rssFeeds: string[];
  careerUrls: string[];
}

export interface AutomationSettings {
  autoApplyEnabled: boolean;
  emergencyStop: boolean;
  productionMode: boolean;
  minMatchScore: number;
  maxFreshnessDays: number;
  shortlistThresholds: ShortlistThresholdConfig;
  preferredJobTitles: string[];
  preferredCompanies: string[];
  excludedCompanies: string[];
  minSalary: number;
  preferredLocations: string[];
  maxApplicationsPerDay: number;
  maxApplicationsPerWeek: number;
  experienceFilters: string[];
  remotePreference: 'REMOTE' | 'HYBRID' | 'ONSITE' | 'ANY';
  autoSendFollowUps: boolean;
  followUpAfterDays: number;
  maxFollowUpsPerApplication: number;
  autoCreatePrepEvents: boolean;
  prepLeadMinutes: number;
  timeZone: string;
  preAuthorizedAnswers: PreAuthorizedAnswer[];
  aiRouting: AIRoutingSettings;
  aiModels: AIModelConfig;
  searchCriteria: SearchCriteriaConfig;
  enabledProviders: string[];
  markets: MarketConfig[];
  gmailAlerts: GmailAlertConfig;
  workspaceApprovals: WorkspaceApprovalConfig;
  apifyActors: ApifyActorConfig[];
  companyWatchlist?: CompanyWatchlistItem[];
  onboardingCompleted: boolean;
  passcodeEnabled: boolean;
}

export interface AutomationSchedule {
  id: number;
  taskKey: string;
  label: string;
  intervalMinutes: number;
  timeZone: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: string;
  lastSummary: string;
  retryCount: number;
  maxRetries: number;
}

export interface ErrorLogRecord {
  id: number;
  category: string;
  source: string;
  message: string;
  details: Record<string, unknown>;
  retryable: boolean;
  resolved: boolean;
  createdAt: string;
}

export interface DashboardAnalytics {
  kpis: {
    totalJobsDiscovered: number;
    matchingJobs: number;
    shortlistedJobs: number;
    applicationsPrepared: number;
    applicationsSubmitted: number;
    confirmedApplications: number;
    awaitingResponse: number;
    recruiterResponses: number;
    interviewsScheduled: number;
    offersReceived: number;
    rejections: number;
    pendingFollowUps: number;
    failedApplications: number;
    manualExceptions: number;
    dailySubmittedCount: number;
    weeklySubmittedCount: number;
  };
  countryMetrics: Array<{
    countryCode: TargetCountryCode;
    countryName: string;
    currency: MarketCurrency;
    jobsDiscovered: number;
    matchingJobs: number;
    applicationsCount: number;
    interviewsCount: number;
    avgMatchScore: number;
  }>;
  gmailAlertStats: {
    totalRuns: number;
    emailsScannedToday: number;
    alertsDetectedToday: number;
    jobsSavedToday: number;
    lastSyncAt: string | null;
  };
  providerHealth: {
    availableCount: number;
    configuredKeysCount: number;
    failedCount: number;
  };
  monthlyTrend: Array<{
    month: string;
    discovered: number;
    applied: number;
    interviews: number;
  }>;
  weeklyTrend: Array<{
    week: string;
    applied: number;
    responses: number;
  }>;
  scoreDistribution: Array<{
    bucket: string;
    label: string;
    count: number;
    percentage: number;
    color: string;
  }>;
  outcomesBreakdown: {
    positivePct: number;
    awaitingPct: number;
    declinedPct: number;
    totalTracked: number;
  };
  sourcePerformance: Array<{
    source: string;
    discovered: number;
    matched: number;
    applied: number;
    avgScore: number;
    conversionPct: number;
  }>;
  companyApplications: Array<{
    company: string;
    count: number;
    latestStatus: ApplicationStatus;
  }>;
  activityHeatmap: Array<{
    day: string;
    slots: number[];
  }>;
  recentActivity: ApplicationEvent[];
  upcomingFollowUps: Array<{
    applicationId: number;
    jobTitle: string;
    company: string;
    nextFollowUpDate: string;
    followUpCount: number;
  }>;
  upcomingInterviews: CalendarEventRecord[];
}

export type GoogleFeatureKey =
  | 'GMAIL_READ'
  | 'GMAIL_COMPOSE_SEND'
  | 'GMAIL_MODIFY'
  | 'CALENDAR'
  | 'DRIVE_DOCS';

export type GoogleOAuthClientType = 'DESKTOP' | 'WEB';

export type GoogleOAuthEnvironmentMode =
  | 'AI_STUDIO_PREVIEW'
  | 'DESKTOP_LOOPBACK'
  | 'HOSTED_WEB';

export type GoogleWizardStatus =
  | 'Configuration required'
  | 'Ready to connect'
  | 'Waiting for authorization'
  | 'Connected'
  | 'Permission partially granted'
  | 'Permission revoked'
  | 'Reconnection required'
  | 'Connection failed';

export type GoogleOAuthErrorCode =
  | 'access_denied'
  | 'redirect_uri_mismatch'
  | 'invalid_client'
  | 'invalid_grant'
  | 'insufficient_scope'
  | 'access_not_configured'
  | 'app_not_verified'
  | 'test_user_not_authorized'
  | 'revoked_access'
  | 'missing_credentials';

export interface GoogleFeatureState {
  key: GoogleFeatureKey;
  label: string;
  description: string;
  scopes: string[];
  accessLevel: 'RESTRICTED' | 'SENSITIVE';
  verificationNote: string;
  status: 'CONNECTED' | 'REVOKED' | 'NOT_GRANTED';
}

export interface GoogleOAuthStatus {
  serverOAuthConfigured: boolean;
  installationClientSource: 'ENV' | 'ADMIN_VAULT' | 'USER_VAULT' | 'NONE';
  clientType: GoogleOAuthClientType;
  clientSecretConfigured: boolean;
  environmentMode: GoogleOAuthEnvironmentMode;
  canStartOAuth: boolean;
  disabledReason: string;
  disabledResolution: string;
  recommendedRedirectUri: string;
  wizardStatus: GoogleWizardStatus;
  connected: boolean;
  needsReauth: boolean;
  googleEmail: string;
  grantedScopes: string[];
  expiresAt: string | null;
  updatedAt: string | null;
  featureStates: GoogleFeatureState[];
  verificationSummary: string;
  lastErrorCode?: GoogleOAuthErrorCode | null;
  lastErrorMessage?: string;
}

export interface AuthStatusResponse {
  activeUserId: string;
  passcodeProtectionActive: boolean;
  envPasscodeConfigured: boolean;
  storedPasscodeConfigured: boolean;
  needsInitialSetup: boolean;
  authenticated: boolean;
}

export interface LegalAcceptanceStatus {
  accepted: boolean;
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: string | null;
  userId: string;
}

export interface LegalDocumentSummary {
  key: string;
  title: string;
  filename: string;
  content: string;
}

export interface ApiKeyConsentStatus {
  accepted: boolean;
  consentVersion: string;
  acceptedAt: string | null;
  userId: string;
}

export const SUPPORT_TICKET_CATEGORIES = [
  { id: 'JOB_DISCOVERY_ISSUE', label: 'Job Discovery & Feeds' },
  { id: 'GMAIL_OAUTH_CONNECTION', label: 'Google OAuth & Gmail Connection' },
  { id: 'CALENDAR_SYNC_ISSUE', label: 'Google Calendar & Interview Sync' },
  { id: 'RESUME_UPLOAD_EXTRACTION', label: 'Resume Upload & Extraction' },
  { id: 'MATCH_SCORING_QUESTION', label: 'AI Match Scoring & Screening' },
  { id: 'COVER_LETTER_GENERATION', label: 'Resume & Cover Letter Studio' },
  { id: 'APPLICATION_TRACKER_SYNC', label: '18-Column Application Tracker' },
  { id: 'PORTAL_APPLICATION_EXCEPTION', label: 'External Portal & Manual Exception Queue' },
  { id: 'API_KEY_CONFIGURATION', label: 'AI Provider & API Key Setup' },
  { id: 'BACKUP_RESTORE_DATA', label: 'Backup, Restore & Migration' },
  { id: 'WINDOWS_INSTALLER_SETUP', label: 'Windows Installer & Local Startup' },
  { id: 'PRIVACY_LEGAL_DATA_REQUEST', label: 'Privacy, Consent & Legal Question' },
  { id: 'SECURITY_VULNERABILITY_REPORT', label: 'Security Concern' },
  { id: 'FEATURE_REQUEST_FEEDBACK', label: 'Feature Request & General Feedback' },
] as const;

export type SupportTicketCategory = (typeof SUPPORT_TICKET_CATEGORIES)[number]['id'];

export type SupportTicketStatus =
  | 'Submitted'
  | 'Received'
  | 'In Review'
  | 'Awaiting User Response'
  | 'Resolved'
  | 'Closed';

export type SupportTicketDeliveryMode =
  | 'WEBHOOK_DELIVERED'
  | 'WEBHOOK_FAILED'
  | 'LOCAL_ONLY_NOT_SENT_EXTERNALLY';

export interface SupportTicket {
  id: number;
  ticketCode: string;
  userId: string;
  userEmail: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  deliveryMode: SupportTicketDeliveryMode;
  deliveryNote: string;
  includeDiagnostics: boolean;
  diagnosticsJson: string;
  externalReference: string;
  createdAt: string;
  updatedAt: string;
}

export type EmailActivityCategory =
  | 'APPLICATION_SUBMISSION'
  | 'FOLLOW_UP_OUTREACH'
  | 'RECRUITER_CORRESPONDENCE'
  | 'INTERVIEW_SCHEDULING'
  | 'SUPPORT_REPORT'
  | 'OTHER';

export interface EmailActivityAuditRecord {
  id: number;
  userId: string;
  applicationId: number | null;
  jobTitle: string;
  company: string;
  category: EmailActivityCategory;
  recipient: string;
  subject: string;
  gmailMessageId: string;
  gmailThreadId: string;
  deliveryStatus: string;
  triggeredBy: string;
  attachmentCount: number;
  sentAt: string;
}

export interface ActivityMetadataConsent {
  enabled: boolean;
  consentVersion: string;
  updatedAt: string | null;
  withdrawnAt: string | null;
  note: string;
}

export interface ActivityShareHistoryRecord {
  id: number;
  userId: string;
  action: 'OPT_IN' | 'WITHDRAWN' | 'METADATA_EXPORT_PREVIEW';
  summary: string;
  payloadJson: string;
  createdAt: string;
}

export interface SystemEmailTemplate {
  key: string;
  title: string;
  usageScope: string;
  subject: string;
  body: string;
}

export interface SupportDiagnosticsReport {
  app: string;
  publisher: string;
  version: string;
  generatedAt: string;
  databaseEngine: string;
  databaseHealthy: boolean;
  nodeVersion: string;
  platform: string;
  arch: string;
  activeWorkspaceId: string;
  googleOAuthConfigured: boolean;
  googleOAuthConnected: boolean;
  aiProviderConfigured: boolean;
  activeAiProvider: string;
  enabledJobProviders: string[];
  enabledMarkets: string[];
  counts: {
    jobs: number;
    applications: number;
    documents: number;
    openErrors: number;
  };
  recentErrors: Array<{
    category: string;
    source: string;
    message: string;
    createdAt: string;
  }>;
  privacyGuarantee: string;
}

export const FEEDBACK_CATEGORIES = [
  { id: 'FEATURE_REQUEST', label: 'Feature Request' },
  { id: 'PRODUCT_IMPROVEMENT', label: 'Product Improvement Suggestion' },
  { id: 'BUG_REPORT', label: 'Bug Report' },
  { id: 'COMPLAINT', label: 'Complaint' },
  { id: 'GENERAL_FEEDBACK', label: 'General Feedback' },
  { id: 'INSTALLATION_PROBLEM', label: 'Installation Problem' },
  { id: 'INTEGRATION_ISSUE', label: 'Integration Issue' },
  { id: 'EXPERIENCE_FEEDBACK', label: 'Career OS Experience Feedback' },
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]['id'];

export interface FeedbackSubmission {
  id: number;
  referenceCode: string;
  userId: string;
  anonymous: boolean;
  contactName: string;
  contactEmail: string;
  allowFollowUp: boolean;
  category: FeedbackCategory;
  title: string;
  details: string;
  rating: number | null;
  deliveryMode: SupportTicketDeliveryMode;
  deliveryNote: string;
  createdAt: string;
}

export const BUSINESS_ENQUIRY_CATEGORIES = [
  'Custom AI Application Development',
  'Business Automation',
  'Workflow Engineering',
  'Web Application Development',
  'Enterprise Software',
  'AI Integrations',
  'Product Development',
  'Other Project Enquiries',
] as const;

export type BusinessEnquiryCategory = (typeof BUSINESS_ENQUIRY_CATEGORIES)[number];

export interface BusinessEnquiry {
  id: number;
  referenceCode: string;
  userId: string;
  name: string;
  organization: string;
  contactEmail: string;
  category: BusinessEnquiryCategory;
  description: string;
  expectedOutcome: string;
  marketingConsent: boolean;
  deliveryMode: SupportTicketDeliveryMode;
  deliveryNote: string;
  createdAt: string;
}

export interface ProductInsightsSummary {
  diagnosticsConsentEnabled: boolean;
  centralizedEndpointConfigured: boolean;
  scopeDisclosure: string;
  appVersion: string;
  installSuccessCount: number;
  installFailureCount: number;
  appLaunches: number;
  featureUsage: Array<{
    feature: string;
    count: number;
    avgDurationMs: number;
  }>;
  commonNonSensitiveErrors: Array<{
    category: string;
    count: number;
  }>;
  feedbackSummary: {
    totalFeedback: number;
    featureRequests: number;
    complaints: number;
    bugReports: number;
    averageRating: number | null;
    topPriorities: Array<{ title: string; category: string; referenceCode: string; createdAt: string }>;
  };
  supportSummary: {
    totalTickets: number;
    openTickets: number;
  };
  enquiriesCount: number;
  consentNote: string;
}


