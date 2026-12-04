import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import {
  APPLICATION_STATUSES,
  type AIProviderId,
  type AIUsageLog,
  type AIUsageSummary,
  type ApifyRunRecord,
  type ApplicationAttemptRecord,
  type ApplicationEvent,
  type ApplicationStatus,
  type AutomationSchedule,
  type AutomationSettings,
  type CalendarEventRecord,
  type CareerProfile,
  type CollectionMethod,
  type DashboardAnalytics,
  type DocumentVersion,
  type DriveDocumentLink,
  type EmailLog,
  type ErrorLogRecord,
  type GmailSyncRunRecord,
  type JobApplication,
  type JobFreshnessStatus,
  type JobMatch,
  type JobMergeCandidate,
  type JobOpportunity,
  type JobSourceObservation,
  type JobSourceRunRecord,
  type JobWithMatch,
  type MarketConfig,
  type ProfileVersionRecord,
  type ShortlistDecisionRecord,
  type ShortlistPriorityTier,
  type SubmissionOutcome,
  type TargetCountryCode,
  type UploadedResumeRecord,
  type UserWorkspace,
  type WorkspaceAuditLog,
  type LegalAcceptanceStatus,
  type ApiKeyConsentStatus,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketStatus,
  type SupportTicketDeliveryMode,
  type EmailActivityAuditRecord,
  type EmailActivityCategory,
  type ActivityMetadataConsent,
  type ActivityShareHistoryRecord,
  type FeedbackSubmission,
  type FeedbackCategory,
  type BusinessEnquiry,
  type BusinessEnquiryCategory,
  type ProductInsightsSummary,
} from '../types/career.ts';
import { DEFAULT_USER_ID, getActiveUserId } from './userContext.ts';
import { classifyJobApplicationMethod, LIFECYCLE_STAGE_MAP } from './decisionEngine.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads', 'resumes');
export const DOCUMENTS_DIR = path.join(DATA_DIR, 'generated');

for (const dir of [DATA_DIR, UPLOADS_DIR, DOCUMENTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function isPostgresConfigured(): boolean {
  return Boolean((process.env.DATABASE_URL || '').trim() || (process.env.POSTGRES_HOST || '').trim());
}

export type DbEngine = 'postgres' | 'sqlite';
export const DB_ENGINE: DbEngine = isPostgresConfigured() ? 'postgres' : 'sqlite';

let pgPool: Pool | null = null;
let sqliteDb: DatabaseSync | null = null;

function createPgPool(): Pool {
  if (pgPool) return pgPool;
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    pgPool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      connectionTimeoutMillis: 10000,
    });
  } else {
    pgPool = new Pool({
      host: process.env.POSTGRES_HOST || '127.0.0.1',
      port: Number(process.env.POSTGRES_PORT || 5432),
      database: process.env.POSTGRES_DB || 'career_os',
      user: process.env.POSTGRES_USER || 'career_os',
      password: process.env.POSTGRES_PASSWORD || '',
      max: 10,
      connectionTimeoutMillis: 10000,
    });
  }
  pgPool.on('error', (err) => {
    console.error('PostgreSQL pool error:', err.message);
  });
  return pgPool;
}

function getSqliteDb(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  const dbPath = path.join(DATA_DIR, 'career-os.db');
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  return sqliteDb;
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function dbAll<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
  if (DB_ENGINE === 'postgres') {
    const res = await createPgPool().query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }
  return getSqliteDb().prepare(sql).all(...params) as T[];
}

export async function dbGet<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | undefined> {
  if (DB_ENGINE === 'postgres') {
    const res = await createPgPool().query(toPgPlaceholders(sql), params);
    return res.rows[0] as T | undefined;
  }
  return getSqliteDb().prepare(sql).get(...params) as T | undefined;
}

export async function dbRun(sql: string, params: any[] = []): Promise<{ changes: number; lastInsertRowid: number }> {
  if (DB_ENGINE === 'postgres') {
    const res = await createPgPool().query(toPgPlaceholders(sql), params);
    return { changes: res.rowCount || 0, lastInsertRowid: 0 };
  }
  const info = getSqliteDb().prepare(sql).run(...params);
  return { changes: Number(info.changes || 0), lastInsertRowid: Number(info.lastInsertRowid || 0) };
}

export async function dbInsertAndGetId(sql: string, params: any[] = []): Promise<number> {
  if (DB_ENGINE === 'postgres') {
    const pgSql = `${toPgPlaceholders(sql)} RETURNING id`;
    const res = await createPgPool().query(pgSql, params);
    return Number(res.rows[0]?.id || 0);
  }
  const info = getSqliteDb().prepare(sql).run(...params);
  return Number(info.lastInsertRowid || 0);
}

export async function checkDatabaseHealth(): Promise<{ engine: DbEngine; ok: boolean; error?: string }> {
  try {
    if (DB_ENGINE === 'postgres') {
      await createPgPool().query('SELECT 1 AS ok');
    } else {
      getSqliteDb().prepare('SELECT 1 AS ok').get();
    }
    return { engine: DB_ENGINE, ok: true };
  } catch (err: any) {
    return { engine: DB_ENGINE, ok: false, error: err.message };
  }
}

export const DEFAULT_MARKETS: MarketConfig[] = [
  {
    countryCode: 'IN',
    countryName: 'India',
    enabled: true,
    cities: ['Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Chennai'],
    states: ['Karnataka', 'Telangana', 'Maharashtra', 'Delhi', 'Tamil Nadu'],
    remotePreference: 'ANY',
    jobTitles: ['Software Engineer', 'Full Stack Engineer', 'Backend Engineer', 'AI Engineer'],
    skills: ['TypeScript', 'React', 'Node.js', 'Python', 'PostgreSQL', 'AWS'],
    experienceLevel: 'Mid-Senior',
    salaryMin: 1800000,
    salaryMax: 4500000,
    currency: 'INR',
    employmentTypes: ['Full-time'],
    timeZone: 'Asia/Kolkata',
    availableTimeZones: ['Asia/Kolkata'],
    workAuthorization: 'Authorized to work in India',
  },
  {
    countryCode: 'MY',
    countryName: 'Malaysia',
    enabled: true,
    cities: ['Kuala Lumpur', 'Petaling Jaya', 'Cyberjaya', 'Penang', 'Johor Bahru'],
    states: ['WP Kuala Lumpur', 'Selangor', 'Pulau Pinang', 'Johor'],
    remotePreference: 'ANY',
    jobTitles: ['Software Engineer', 'Full Stack Developer', 'Senior Software Engineer'],
    skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker'],
    experienceLevel: 'Mid-Senior',
    salaryMin: 84000,
    salaryMax: 180000,
    currency: 'MYR',
    employmentTypes: ['Full-time'],
    timeZone: 'Asia/Kuala_Lumpur',
    availableTimeZones: ['Asia/Kuala_Lumpur'],
    workAuthorization: 'Work authorization / EP eligible in Malaysia',
  },
  {
    countryCode: 'SG',
    countryName: 'Singapore',
    enabled: true,
    cities: ['Singapore'],
    states: ['Central Region', 'One-North', 'Marina Bay'],
    remotePreference: 'ANY',
    jobTitles: ['Software Engineer', 'Full Stack Engineer', 'Platform Engineer'],
    skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Cloud'],
    experienceLevel: 'Mid-Senior',
    salaryMin: 84000,
    salaryMax: 165000,
    currency: 'SGD',
    employmentTypes: ['Full-time'],
    timeZone: 'Asia/Singapore',
    availableTimeZones: ['Asia/Singapore'],
    workAuthorization: 'Singapore Citizen / PR / EP eligible',
  },
  {
    countryCode: 'AU',
    countryName: 'Australia',
    enabled: true,
    cities: ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide'],
    states: ['NSW', 'VIC', 'QLD', 'WA', 'SA'],
    remotePreference: 'ANY',
    jobTitles: ['Software Engineer', 'Full Stack Developer', 'Senior Engineer'],
    skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS'],
    experienceLevel: 'Mid-Senior',
    salaryMin: 120000,
    salaryMax: 195000,
    currency: 'AUD',
    employmentTypes: ['Full-time'],
    timeZone: 'Australia/Sydney',
    availableTimeZones: [
      'Australia/Sydney',
      'Australia/Melbourne',
      'Australia/Brisbane',
      'Australia/Perth',
      'Australia/Adelaide',
    ],
    workAuthorization: 'Australian working rights / sponsorship',
  },
];

export function buildDefaultSettings(): AutomationSettings {
  return {
    productionMode: false,
    autoApplyEnabled: false,
    emergencyStop: false,
    minMatchScore: 80,
    maxFreshnessDays: 30,
    shortlistThresholds: {
      priorityMin: 90,
      strongMin: 85,
      qualifiedMin: 80,
      secondaryMin: 70,
    },
    preferredJobTitles: ['Software Engineer', 'Full Stack Engineer', 'Backend Engineer', 'AI Engineer'],
    preferredCompanies: [],
    excludedCompanies: [],
    minSalary: 0,
    preferredLocations: ['Bengaluru', 'Kuala Lumpur', 'Singapore', 'Sydney', 'Melbourne'],
    maxApplicationsPerDay: 5,
    maxApplicationsPerWeek: 20,
    experienceFilters: ['Mid-Level', 'Senior'],
    remotePreference: 'ANY',
    autoSendFollowUps: false,
    followUpAfterDays: 7,
    maxFollowUpsPerApplication: 2,
    autoCreatePrepEvents: true,
    prepLeadMinutes: 60,
    timeZone: process.env.CAREER_OS_TIMEZONE || 'Asia/Singapore',
    preAuthorizedAnswers: [
      {
        id: 'auth-work',
        questionPattern: 'Are you legally authorized to work',
        answer: 'Yes, per verified career profile and market work authorization.',
        authorized: false,
      },
      {
        id: 'auth-notice',
        questionPattern: 'What is your notice period',
        answer: 'Per verified career profile notice period.',
        authorized: false,
      },
    ],
    aiRouting: {
      activeProvider: 'GEMINI',
      allowExplicitFallback: false,
      responseCachingEnabled: true,
      monthlyBudgetUsd: 5,
    },
    aiModels: {
      jobMatching: 'gemini-4-hydrogen',
      resumeGeneration: 'gemini-4-hydrogen',
      coverLetterGeneration: 'gemini-4-hydrogen',
      recruiterEmailAnalysis: 'gemini-3.1-flash-lite',
      interviewPreparation: 'gemini-4-hydrogen',
    },
    searchCriteria: {
      jobTitles: ['Software Engineer', 'Full Stack Engineer', 'AI Engineer'],
      skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
      countries: ['IN', 'MY', 'SG', 'AU'],
      cities: ['Bengaluru', 'Kuala Lumpur', 'Singapore', 'Sydney'],
      remoteOnly: false,
      experienceLevels: ['Mid-Level', 'Senior'],
      minSalary: 0,
      employmentTypes: ['Full-time'],
      industries: ['Software', 'Technology', 'AI', 'FinTech'],
      rssFeeds: [],
      careerUrls: [],
    },
    enabledProviders: [
      'MYCAREERSFUTURE',
      'REMOTEOK',
      'JOBICY',
      'REMOTIVE',
      'ARBEITNOW',
      'COMPANY_WATCHLIST',
      'RSS',
      'SAFE_TEST_ADAPTER',
    ],
    markets: DEFAULT_MARKETS,
    gmailAlerts: {
      enabled: true,
      allowedSenders: [],
      allowedDomains: [
        'naukri.com',
        'foundit.in',
        'ncs.gov.in',
        'linkedin.com',
        'indeed.com',
        'jobstreet.com',
        'seek.com.au',
        'hiredly.com',
        'myfuturejobs.gov.my',
        'mycareersfuture.gov.sg',
        'workforceaustralia.gov.au',
        'instahyre.com',
        'hirist.tech',
        'cutshort.io',
        'iimjobs.com',
        'jora.com',
      ],
      keywords: ['job alert', 'jobs matching', 'recommended jobs', 'new openings', 'hiring'],
      excludedSenders: [],
      selectedCountries: ['IN', 'MY', 'SG', 'AU'],
      searchQuery:
        '(naukri OR foundit OR ncs.gov.in OR linkedin OR indeed OR jobstreet OR seek OR hiredly OR myfuturejobs OR mycareersfuture OR workforceaustralia OR "job alert")',
      historicalScanDays: 14,
      lastHistoryId: '',
      lastSyncAt: null,
    },
    workspaceApprovals: {
      autoReadAndClassify: true,
      autoPrepareDrafts: true,
      allowPreAuthorizedSending: false,
      allowMailboxOrganization: true,
      allowTrashActions: false,
      allowPermanentDelete: false,
      allowCalendarCreate: true,
      allowCalendarUpdate: false,
      requireConfirmBeforeCalendarCancel: true,
      allowDriveRead: true,
      allowDriveWrite: true,
      allowDocsRead: true,
      allowDocsWrite: true,
      disableAllAutomaticActions: false,
    },
    apifyActors: [],
    companyWatchlist: [],
    onboardingCompleted: false,
    passcodeEnabled: false,
  };
}

let initialized = false;

export async function initDatabase(): Promise<void> {
  if (initialized) return;

  if (DB_ENGINE === 'postgres') {
    const pool = createPgPool();
    // Fail loudly if PostgreSQL is unreachable — never silently fall back to SQLite!
    await pool.query('SELECT 1');
    const schemaPath = path.resolve(process.cwd(), 'deploy', 'postgres-schema.sql');
    if (fs.existsSync(schemaPath)) {
      const ddl = fs.readFileSync(schemaPath, 'utf-8');
      await pool.query(ddl);
    }
    await runPostgresMigrations(pool);
  } else {
    const sdb = getSqliteDb();
    runSqliteMigrations(sdb);
  }

  await seedInitialRows();
  initialized = true;
}

async function runPostgresMigrations(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      role_label TEXT NOT NULL DEFAULT 'Workspace',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS google_oauth_tokens (
      user_id TEXT PRIMARY KEY,
      google_email TEXT NOT NULL DEFAULT '',
      encrypted_tokens_blob TEXT NOT NULL DEFAULT '',
      granted_scopes_json TEXT NOT NULL DEFAULT '[]',
      expires_at TIMESTAMPTZ,
      needs_reauth BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const userScopedTables = [
    'auth_config',
    'career_profiles',
    'profile_versions',
    'uploaded_resumes',
    'jobs',
    'job_source_runs',
    'raw_job_records',
    'job_source_observations',
    'job_merge_candidates',
    'job_matches',
    'shortlist_decisions',
    'document_versions',
    'applications',
    'application_attempts',
    'application_events',
    'email_logs',
    'calendar_events',
    'drive_document_links',
    'ai_usage_logs',
    'automation_settings',
    'automation_schedules',
    'error_logs',
    'encrypted_credentials',
    'apify_runs',
    'gmail_sync_runs',
    'workspace_audit_logs',
  ];

  for (const tbl of userScopedTables) {
    await pool.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT 'user-1'`);
  }

  // Upgrade legacy single-row constraints idempotently when upgrading existing PostgreSQL 16 volumes
  const pgUpgrades = [
    'ALTER TABLE career_profiles DROP CONSTRAINT IF EXISTS career_profiles_id_check',
    'ALTER TABLE automation_settings DROP CONSTRAINT IF EXISTS automation_settings_id_check',
    'ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_dedupe_key_key',
    'ALTER TABLE automation_schedules DROP CONSTRAINT IF EXISTS automation_schedules_task_key_key',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_career_profiles_user_id ON career_profiles(user_id)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_automation_settings_user_id ON automation_settings(user_id)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_user_dedupe ON jobs(user_id, dedupe_key)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_schedules_user_task ON automation_schedules(user_id, task_key)',
    'CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id)',
    'ALTER TABLE encrypted_credentials ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE encrypted_credentials ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ',
    'ALTER TABLE encrypted_credentials ADD COLUMN IF NOT EXISTS usage_count INTEGER NOT NULL DEFAULT 0',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_credentials_user_provider ON encrypted_credentials(user_id, provider)',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS source_listing_id TEXT NOT NULL DEFAULT \'\'',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS match_report_id INTEGER REFERENCES job_matches(id) ON DELETE SET NULL',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS gmail_message_id TEXT NOT NULL DEFAULT \'\'',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS gmail_thread_id TEXT NOT NULL DEFAULT \'\'',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS calendar_event_id INTEGER',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS portal_confirmation_id TEXT NOT NULL DEFAULT \'\'',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS application_channel TEXT NOT NULL DEFAULT \'UNKNOWN\'',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS decision_reason TEXT NOT NULL DEFAULT \'\'',
    'ALTER TABLE jobs ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE',
  ];
  for (const stmt of pgUpgrades) {
    try {
      await pool.query(stmt);
    } catch {
      // Constraint/index may already be migrated
    }
  }
}

function sqliteTableHasColumn(sdb: DatabaseSync, table: string, col: string): boolean {
  const tableExists = sdb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table) as
    | { name?: string }
    | undefined;
  if (!tableExists) return false;
  const cols = (sdb.prepare(`PRAGMA table_info('${table}')`).all() as Array<{ name: string }>).map((c) => c.name);
  return cols.includes(col);
}

function sqliteTableExists(sdb: DatabaseSync, table: string): boolean {
  const row = sdb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table) as
    | { name?: string }
    | undefined;
  return Boolean(row?.name);
}

function runSqliteMigrations(sdb: DatabaseSync): void {
  // Check if any pre-multi-user tables need non-destructive rebuild (preserving every row with user_id='user-1')
  const needsAuthRebuild = sqliteTableExists(sdb, 'auth_config') && !sqliteTableHasColumn(sdb, 'auth_config', 'user_id');
  const needsProfileRebuild = sqliteTableExists(sdb, 'career_profiles') && !sqliteTableHasColumn(sdb, 'career_profiles', 'user_id');
  const needsSettingsRebuild = sqliteTableExists(sdb, 'automation_settings') && !sqliteTableHasColumn(sdb, 'automation_settings', 'user_id');
  const needsCredentialsRebuild =
    sqliteTableExists(sdb, 'encrypted_credentials') && !sqliteTableHasColumn(sdb, 'encrypted_credentials', 'user_id');
  const needsSchedulesRebuild =
    sqliteTableExists(sdb, 'automation_schedules') && !sqliteTableHasColumn(sdb, 'automation_schedules', 'user_id');
  const needsJobsRebuild = sqliteTableExists(sdb, 'jobs') && !sqliteTableHasColumn(sdb, 'jobs', 'user_id');

  sdb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      role_label TEXT NOT NULL DEFAULT 'Workspace',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  if (
    needsAuthRebuild ||
    needsProfileRebuild ||
    needsSettingsRebuild ||
    needsCredentialsRebuild ||
    needsSchedulesRebuild ||
    needsJobsRebuild
  ) {
    // PRAGMA foreign_keys MUST be toggled outside an active transaction in SQLite!
    sdb.exec('PRAGMA foreign_keys = OFF;');
    sdb.exec('BEGIN TRANSACTION;');
    try {
      if (needsAuthRebuild) {
        sdb.exec(`
          CREATE TABLE auth_config_new (
            user_id TEXT PRIMARY KEY DEFAULT 'user-1',
            passcode_hash TEXT NOT NULL DEFAULT '',
            passcode_salt TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
          );
          INSERT INTO auth_config_new (user_id, passcode_hash, passcode_salt, updated_at)
          SELECT 'user-1', passcode_hash, passcode_salt, updated_at FROM auth_config;
          DROP TABLE auth_config;
          ALTER TABLE auth_config_new RENAME TO auth_config;
        `);
      }

      if (needsProfileRebuild) {
        sdb.exec(`
          CREATE TABLE career_profiles_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
            full_name TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL DEFAULT '',
            current_location TEXT NOT NULL DEFAULT '',
            preferred_locations_json TEXT NOT NULL DEFAULT '[]',
            preferred_job_titles_json TEXT NOT NULL DEFAULT '[]',
            years_experience REAL NOT NULL DEFAULT 0,
            summary TEXT NOT NULL DEFAULT '',
            experiences_json TEXT NOT NULL DEFAULT '[]',
            technical_skills_json TEXT NOT NULL DEFAULT '[]',
            professional_skills_json TEXT NOT NULL DEFAULT '[]',
            education_json TEXT NOT NULL DEFAULT '[]',
            certifications_json TEXT NOT NULL DEFAULT '[]',
            projects_json TEXT NOT NULL DEFAULT '[]',
            achievements_json TEXT NOT NULL DEFAULT '[]',
            portfolio_url TEXT NOT NULL DEFAULT '',
            linkedin_url TEXT NOT NULL DEFAULT '',
            github_url TEXT NOT NULL DEFAULT '',
            current_salary TEXT NOT NULL DEFAULT '',
            expected_salary TEXT NOT NULL DEFAULT '',
            notice_period TEXT NOT NULL DEFAULT '',
            employment_types_json TEXT NOT NULL DEFAULT '["Full-time"]',
            remote_preference TEXT NOT NULL DEFAULT 'REMOTE',
            work_authorization TEXT NOT NULL DEFAULT '',
            base_resume_text TEXT NOT NULL DEFAULT '',
            verified_by_user INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
          );
          INSERT INTO career_profiles_new (
            id, user_id, full_name, email, phone, current_location, preferred_locations_json,
            preferred_job_titles_json, years_experience, summary, experiences_json,
            technical_skills_json, professional_skills_json, education_json, certifications_json,
            projects_json, achievements_json, portfolio_url, linkedin_url, github_url,
            current_salary, expected_salary, notice_period, employment_types_json,
            remote_preference, work_authorization, base_resume_text, verified_by_user, updated_at
          )
          SELECT
            id, 'user-1', full_name, email, phone, current_location, preferred_locations_json,
            preferred_job_titles_json, years_experience, summary, experiences_json,
            technical_skills_json, professional_skills_json, education_json, certifications_json,
            projects_json, achievements_json, portfolio_url, linkedin_url, github_url,
            current_salary, expected_salary, notice_period, employment_types_json,
            remote_preference, work_authorization, base_resume_text, verified_by_user, updated_at
          FROM career_profiles;
          DROP TABLE career_profiles;
          ALTER TABLE career_profiles_new RENAME TO career_profiles;
        `);
      }

      if (needsSettingsRebuild) {
        sdb.exec(`
          CREATE TABLE automation_settings_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
            settings_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          INSERT INTO automation_settings_new (id, user_id, settings_json, updated_at)
          SELECT id, 'user-1', settings_json, updated_at FROM automation_settings;
          DROP TABLE automation_settings;
          ALTER TABLE automation_settings_new RENAME TO automation_settings;
        `);
      }

      if (needsCredentialsRebuild) {
        sdb.exec(`
          CREATE TABLE encrypted_credentials_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL DEFAULT 'user-1',
            provider TEXT NOT NULL,
            encrypted_blob TEXT NOT NULL,
            masked_values_json TEXT NOT NULL DEFAULT '{}',
            enabled INTEGER NOT NULL DEFAULT 1,
            last_tested_at TEXT,
            last_test_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
            last_test_message TEXT NOT NULL DEFAULT '',
            last_used_at TEXT,
            usage_count INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            UNIQUE(user_id, provider)
          );
          INSERT INTO encrypted_credentials_new (
            user_id, provider, encrypted_blob, masked_values_json, enabled,
            last_tested_at, last_test_status, last_test_message, updated_at
          )
          SELECT
            'user-1', provider, encrypted_blob, masked_values_json, 1,
            last_tested_at, last_test_status, last_test_message, updated_at
          FROM encrypted_credentials;
          DROP TABLE encrypted_credentials;
          ALTER TABLE encrypted_credentials_new RENAME TO encrypted_credentials;
        `);
      }

      if (needsSchedulesRebuild) {
        sdb.exec(`
          CREATE TABLE automation_schedules_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL DEFAULT 'user-1',
            task_key TEXT NOT NULL,
            label TEXT NOT NULL,
            interval_minutes INTEGER NOT NULL DEFAULT 1440,
            time_zone TEXT NOT NULL DEFAULT 'UTC',
            enabled INTEGER NOT NULL DEFAULT 0,
            last_run_at TEXT,
            next_run_at TEXT,
            last_status TEXT NOT NULL DEFAULT 'IDLE',
            last_summary TEXT NOT NULL DEFAULT '',
            retry_count INTEGER NOT NULL DEFAULT 0,
            max_retries INTEGER NOT NULL DEFAULT 3,
            UNIQUE(user_id, task_key)
          );
          INSERT INTO automation_schedules_new (
            id, user_id, task_key, label, interval_minutes, time_zone, enabled,
            last_run_at, next_run_at, last_status, last_summary, retry_count, max_retries
          )
          SELECT
            id, 'user-1', task_key, label, interval_minutes, time_zone, enabled,
            last_run_at, next_run_at, last_status, last_summary, retry_count, max_retries
          FROM automation_schedules;
          DROP TABLE automation_schedules;
          ALTER TABLE automation_schedules_new RENAME TO automation_schedules;
        `);
      }

      if (needsJobsRebuild) {
        const existingCols = (sdb.prepare("PRAGMA table_info('jobs')").all() as Array<{ name: string }>).map((c) => c.name);
        sdb.exec(`
          CREATE TABLE jobs_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL DEFAULT 'user-1',
            dedupe_key TEXT NOT NULL,
            external_id TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL,
            original_source TEXT NOT NULL DEFAULT '',
            collection_method TEXT NOT NULL DEFAULT 'OFFICIAL_API',
            technical_provider TEXT NOT NULL DEFAULT '',
            freshness_status TEXT NOT NULL DEFAULT 'NEW',
            source_count INTEGER NOT NULL DEFAULT 1,
            jd_content_hash TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            company TEXT NOT NULL,
            company_info TEXT NOT NULL DEFAULT '',
            country_code TEXT NOT NULL DEFAULT '',
            country_name TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            region TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            remote_type TEXT NOT NULL DEFAULT 'REMOTE',
            work_arrangement TEXT NOT NULL DEFAULT 'REMOTE',
            remote_eligible_countries_json TEXT NOT NULL DEFAULT '[]',
            salary_min INTEGER,
            salary_max INTEGER,
            salary_currency TEXT NOT NULL DEFAULT 'USD',
            salary_text TEXT NOT NULL DEFAULT '',
            experience_level TEXT NOT NULL DEFAULT '',
            employment_type TEXT NOT NULL DEFAULT 'Full-time',
            industry TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL,
            requirements_json TEXT NOT NULL DEFAULT '[]',
            apply_url TEXT NOT NULL DEFAULT '',
            original_url TEXT NOT NULL DEFAULT '',
            submission_method TEXT NOT NULL DEFAULT 'EXTERNAL_PORTAL',
            recruiter_name TEXT NOT NULL DEFAULT '',
            recruiter_email TEXT NOT NULL DEFAULT '',
            posted_at TEXT,
            is_open INTEGER NOT NULL DEFAULT 1,
            is_expired INTEGER NOT NULL DEFAULT 0,
            discovered_at TEXT NOT NULL,
            last_verified_at TEXT,
            expires_at TEXT,
            gmail_message_id TEXT NOT NULL DEFAULT '',
            gmail_thread_id TEXT NOT NULL DEFAULT '',
            email_sender TEXT NOT NULL DEFAULT '',
            email_subject TEXT NOT NULL DEFAULT '',
            email_received_at TEXT,
            listing_index INTEGER,
            UNIQUE(user_id, dedupe_key)
          );
        `);
        const copyCols = existingCols.filter((c) => c !== 'user_id');
        sdb.exec(`
          INSERT INTO jobs_new (user_id, ${copyCols.join(', ')})
          SELECT 'user-1', ${copyCols.join(', ')} FROM jobs;
          DROP TABLE jobs;
          ALTER TABLE jobs_new RENAME TO jobs;
        `);
      }

      sdb.exec('COMMIT;');
    } catch (err) {
      sdb.exec('ROLLBACK;');
      throw err;
    } finally {
      sdb.exec('PRAGMA foreign_keys = ON;');
    }
  }

  sdb.exec(`
    CREATE TABLE IF NOT EXISTS auth_config (
      user_id TEXT PRIMARY KEY DEFAULT 'user-1',
      passcode_hash TEXT NOT NULL DEFAULT '',
      passcode_salt TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS career_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
      full_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      current_location TEXT NOT NULL DEFAULT '',
      preferred_locations_json TEXT NOT NULL DEFAULT '[]',
      preferred_job_titles_json TEXT NOT NULL DEFAULT '[]',
      years_experience REAL NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      experiences_json TEXT NOT NULL DEFAULT '[]',
      technical_skills_json TEXT NOT NULL DEFAULT '[]',
      professional_skills_json TEXT NOT NULL DEFAULT '[]',
      education_json TEXT NOT NULL DEFAULT '[]',
      certifications_json TEXT NOT NULL DEFAULT '[]',
      projects_json TEXT NOT NULL DEFAULT '[]',
      achievements_json TEXT NOT NULL DEFAULT '[]',
      portfolio_url TEXT NOT NULL DEFAULT '',
      linkedin_url TEXT NOT NULL DEFAULT '',
      github_url TEXT NOT NULL DEFAULT '',
      current_salary TEXT NOT NULL DEFAULT '',
      expected_salary TEXT NOT NULL DEFAULT '',
      notice_period TEXT NOT NULL DEFAULT '',
      employment_types_json TEXT NOT NULL DEFAULT '["Full-time"]',
      remote_preference TEXT NOT NULL DEFAULT 'REMOTE',
      work_authorization TEXT NOT NULL DEFAULT '',
      base_resume_text TEXT NOT NULL DEFAULT '',
      verified_by_user INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      dedupe_key TEXT NOT NULL,
      external_id TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL,
      original_source TEXT NOT NULL DEFAULT '',
      collection_method TEXT NOT NULL DEFAULT 'OFFICIAL_API',
      technical_provider TEXT NOT NULL DEFAULT '',
      freshness_status TEXT NOT NULL DEFAULT 'NEW',
      source_count INTEGER NOT NULL DEFAULT 1,
      jd_content_hash TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      company_info TEXT NOT NULL DEFAULT '',
      country_code TEXT NOT NULL DEFAULT '',
      country_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      remote_type TEXT NOT NULL DEFAULT 'REMOTE',
      work_arrangement TEXT NOT NULL DEFAULT 'REMOTE',
      remote_eligible_countries_json TEXT NOT NULL DEFAULT '[]',
      salary_min INTEGER,
      salary_max INTEGER,
      salary_currency TEXT NOT NULL DEFAULT 'USD',
      salary_text TEXT NOT NULL DEFAULT '',
      experience_level TEXT NOT NULL DEFAULT '',
      employment_type TEXT NOT NULL DEFAULT 'Full-time',
      industry TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      requirements_json TEXT NOT NULL DEFAULT '[]',
      apply_url TEXT NOT NULL DEFAULT '',
      original_url TEXT NOT NULL DEFAULT '',
      submission_method TEXT NOT NULL DEFAULT 'EXTERNAL_PORTAL',
      recruiter_name TEXT NOT NULL DEFAULT '',
      recruiter_email TEXT NOT NULL DEFAULT '',
      posted_at TEXT,
      is_open INTEGER NOT NULL DEFAULT 1,
      is_expired INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      discovered_at TEXT NOT NULL,
      last_verified_at TEXT,
      expires_at TEXT,
      gmail_message_id TEXT NOT NULL DEFAULT '',
      gmail_thread_id TEXT NOT NULL DEFAULT '',
      email_sender TEXT NOT NULL DEFAULT '',
      email_subject TEXT NOT NULL DEFAULT '',
      email_received_at TEXT,
      listing_index INTEGER,
      UNIQUE(user_id, dedupe_key)
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(source);
    CREATE INDEX IF NOT EXISTS idx_jobs_country ON jobs(country_code);
    CREATE INDEX IF NOT EXISTS idx_jobs_discovered_at ON jobs(discovered_at);

    CREATE TABLE IF NOT EXISTS job_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
      overall_score INTEGER NOT NULL,
      category TEXT NOT NULL,
      shortlist_tier TEXT NOT NULL DEFAULT 'NOT_SHORTLISTED',
      technical_score INTEGER NOT NULL DEFAULT 0,
      experience_score INTEGER NOT NULL DEFAULT 0,
      title_score INTEGER NOT NULL DEFAULT 0,
      industry_score INTEGER NOT NULL DEFAULT 0,
      location_score INTEGER NOT NULL DEFAULT 0,
      salary_score INTEGER NOT NULL DEFAULT 0,
      education_score INTEGER NOT NULL DEFAULT 0,
      seniority_score INTEGER NOT NULL DEFAULT 0,
      employment_type_score INTEGER NOT NULL DEFAULT 0,
      tools_platforms_score INTEGER NOT NULL DEFAULT 0,
      role_alignment_score INTEGER NOT NULL DEFAULT 0,
      matching_skills_json TEXT NOT NULL DEFAULT '[]',
      missing_skills_json TEXT NOT NULL DEFAULT '[]',
      experience_gaps_json TEXT NOT NULL DEFAULT '[]',
      important_requirements_json TEXT NOT NULL DEFAULT '[]',
      concerns_json TEXT NOT NULL DEFAULT '[]',
      mandatory_checks_json TEXT NOT NULL DEFAULT '[]',
      evidence_quotes_json TEXT NOT NULL DEFAULT '[]',
      screening_report_json TEXT,
      recommendation TEXT NOT NULL DEFAULT '',
      reasons_json TEXT NOT NULL DEFAULT '[]',
      ai_provider TEXT NOT NULL DEFAULT 'GEMINI',
      model_used TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      prompt_version TEXT NOT NULL DEFAULT 'v2.0',
      scoring_version TEXT NOT NULL DEFAULT '100pt-v2',
      jd_content_hash TEXT NOT NULL DEFAULT '',
      profile_version_id INTEGER,
      evaluated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER,
      job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
      doc_type TEXT NOT NULL,
      version_number INTEGER NOT NULL DEFAULT 1,
      template_name TEXT NOT NULL DEFAULT 'Modern Executive',
      title TEXT NOT NULL,
      content_markdown TEXT NOT NULL,
      keywords_used_json TEXT NOT NULL DEFAULT '[]',
      content_hash TEXT NOT NULL DEFAULT '',
      ai_provider TEXT NOT NULL DEFAULT '',
      ai_model TEXT NOT NULL DEFAULT '',
      prompt_version TEXT NOT NULL DEFAULT 'v2.0',
      approval_status TEXT NOT NULL DEFAULT 'DRAFT',
      country_style TEXT NOT NULL DEFAULT 'SG',
      writing_approach TEXT NOT NULL DEFAULT 'STANDARD_PROFESSIONAL',
      parent_version_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'NEW',
      match_score INTEGER,
      tailored_resume_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
      cover_letter_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
      application_email_subject TEXT NOT NULL DEFAULT '',
      application_email_body TEXT NOT NULL DEFAULT '',
      email_message_id TEXT NOT NULL DEFAULT '',
      source_listing_id TEXT NOT NULL DEFAULT '',
      match_report_id INTEGER REFERENCES job_matches(id) ON DELETE SET NULL,
      gmail_message_id TEXT NOT NULL DEFAULT '',
      gmail_thread_id TEXT NOT NULL DEFAULT '',
      calendar_event_id INTEGER,
      portal_confirmation_id TEXT NOT NULL DEFAULT '',
      application_channel TEXT NOT NULL DEFAULT 'UNKNOWN',
      decision_reason TEXT NOT NULL DEFAULT '',
      submission_confirmation TEXT NOT NULL DEFAULT '',
      submission_method TEXT NOT NULL DEFAULT '',
      submission_outcome TEXT NOT NULL DEFAULT 'PREPARED',
      application_destination TEXT NOT NULL DEFAULT '',
      discovery_method TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT NOT NULL DEFAULT '',
      manual_action_reason TEXT NOT NULL DEFAULT '',
      date_discovered TEXT NOT NULL,
      date_shortlisted TEXT,
      date_applied TEXT,
      applied_at_iso TEXT,
      time_zone TEXT NOT NULL DEFAULT 'UTC',
      last_updated_at TEXT NOT NULL,
      next_follow_up_date TEXT,
      follow_up_count INTEGER NOT NULL DEFAULT 0,
      interview_date TEXT,
      offer_date TEXT,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS application_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      summary TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
      gmail_message_id TEXT NOT NULL DEFAULT '',
      thread_id TEXT NOT NULL DEFAULT '',
      direction TEXT NOT NULL,
      sender TEXT NOT NULL DEFAULT '',
      recipient TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      snippet TEXT NOT NULL DEFAULT '',
      body_text TEXT NOT NULL DEFAULT '',
      classification TEXT NOT NULL DEFAULT 'OTHER',
      extracted_json TEXT NOT NULL DEFAULT '{}',
      delivery_status TEXT NOT NULL DEFAULT '',
      needs_confirmation INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
      google_event_id TEXT NOT NULL DEFAULT '',
      event_kind TEXT NOT NULL DEFAULT 'INTERVIEW',
      company TEXT NOT NULL,
      job_title TEXT NOT NULL,
      interview_type TEXT NOT NULL DEFAULT 'Video Call',
      start_iso TEXT NOT NULL,
      end_iso TEXT NOT NULL,
      time_zone TEXT NOT NULL DEFAULT 'UTC',
      meeting_link TEXT NOT NULL DEFAULT '',
      recruiter_email TEXT NOT NULL DEFAULT '',
      attendees_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
      settings_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      task_key TEXT NOT NULL,
      label TEXT NOT NULL,
      interval_minutes INTEGER NOT NULL DEFAULT 1440,
      time_zone TEXT NOT NULL DEFAULT 'UTC',
      enabled INTEGER NOT NULL DEFAULT 0,
      last_run_at TEXT,
      next_run_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'IDLE',
      last_summary TEXT NOT NULL DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      UNIQUE(user_id, task_key)
    );

    CREATE TABLE IF NOT EXISTS error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      category TEXT NOT NULL,
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      retryable INTEGER NOT NULL DEFAULT 1,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      provider TEXT NOT NULL,
      encrypted_blob TEXT NOT NULL,
      masked_values_json TEXT NOT NULL DEFAULT '{}',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_tested_at TEXT,
      last_test_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
      last_test_message TEXT NOT NULL DEFAULT '',
      last_used_at TEXT,
      usage_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, provider)
    );

    CREATE TABLE IF NOT EXISTS uploaded_resumes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      extraction_status TEXT NOT NULL DEFAULT 'PENDING',
      extraction_error TEXT NOT NULL DEFAULT '',
      is_primary_base INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS apify_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      actor_id TEXT NOT NULL,
      actor_version TEXT NOT NULL DEFAULT '',
      run_id TEXT NOT NULL DEFAULT '',
      dataset_id TEXT NOT NULL DEFAULT '',
      target_country TEXT NOT NULL DEFAULT '',
      source_domain TEXT NOT NULL DEFAULT '',
      input_config_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL,
      items_fetched INTEGER NOT NULL DEFAULT 0,
      valid_jobs INTEGER NOT NULL DEFAULT 0,
      jobs_saved INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      rejected_records INTEGER NOT NULL DEFAULT 0,
      usage_usd REAL,
      error_message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS gmail_sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      emails_scanned INTEGER NOT NULL DEFAULT 0,
      alerts_detected INTEGER NOT NULL DEFAULT 0,
      jobs_extracted INTEGER NOT NULL DEFAULT 0,
      jobs_saved INTEGER NOT NULL DEFAULT 0,
      duplicates_ignored INTEGER NOT NULL DEFAULT 0,
      outside_market_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      user_email TEXT NOT NULL DEFAULT '',
      service TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      target_label TEXT NOT NULL DEFAULT '',
      success INTEGER NOT NULL DEFAULT 1,
      response_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profile_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      profile_hash TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      verified_by_user INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_source_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      provider_id TEXT NOT NULL,
      original_source TEXT NOT NULL DEFAULT '',
      collection_method TEXT NOT NULL DEFAULT 'OFFICIAL_API',
      target_country TEXT NOT NULL DEFAULT '',
      query_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'OK',
      requests_made INTEGER NOT NULL DEFAULT 1,
      retrieved_count INTEGER NOT NULL DEFAULT 0,
      saved_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      expired_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS raw_job_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      technical_provider TEXT NOT NULL,
      collection_method TEXT NOT NULL,
      original_source TEXT NOT NULL,
      source_run_id INTEGER,
      external_id TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      ingested_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_source_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      raw_record_id INTEGER,
      source_run_id INTEGER,
      original_source TEXT NOT NULL,
      collection_method TEXT NOT NULL,
      technical_provider TEXT NOT NULL,
      original_url TEXT NOT NULL DEFAULT '',
      apply_url TEXT NOT NULL DEFAULT '',
      search_query TEXT NOT NULL DEFAULT '',
      country_code TEXT NOT NULL DEFAULT '',
      confidence_score REAL NOT NULL DEFAULT 1.0,
      merge_reason TEXT NOT NULL DEFAULT '',
      observed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_merge_candidates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      primary_job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      duplicate_job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      confidence_score REAL NOT NULL DEFAULT 0.65,
      match_signals_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
      resolved_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shortlist_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      match_id INTEGER,
      shortlist_tier TEXT NOT NULL,
      decision_status TEXT NOT NULL,
      threshold_used INTEGER NOT NULL DEFAULT 80,
      reason TEXT NOT NULL DEFAULT '',
      decided_by TEXT NOT NULL DEFAULT 'ENGINE',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS application_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      idempotency_key TEXT NOT NULL UNIQUE,
      submission_method TEXT NOT NULL,
      submission_outcome TEXT NOT NULL,
      external_reference TEXT NOT NULL DEFAULT '',
      request_summary TEXT NOT NULL DEFAULT '',
      response_summary TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS drive_document_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      document_version_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
      application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
      drive_file_id TEXT NOT NULL DEFAULT '',
      google_doc_id TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT '',
      folder_id TEXT NOT NULL DEFAULT '',
      web_view_link TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      task_type TEXT NOT NULL,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      cached INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'SUCCESS',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_analysis_cache (
      cache_key TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      task_type TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT
    );

    CREATE TABLE IF NOT EXISTS google_oauth_tokens (
      user_id TEXT PRIMARY KEY,
      google_email TEXT NOT NULL DEFAULT '',
      encrypted_tokens_blob TEXT NOT NULL DEFAULT '',
      granted_scopes_json TEXT NOT NULL DEFAULT '[]',
      expires_at TEXT,
      needs_reauth INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS legal_acceptances (
      user_id TEXT PRIMARY KEY,
      terms_version TEXT NOT NULL DEFAULT '2026.1',
      privacy_version TEXT NOT NULL DEFAULT '2026.1',
      accepted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_key_consents (
      user_id TEXT PRIMARY KEY,
      consent_version TEXT NOT NULL DEFAULT '2026.1',
      accepted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      user_email TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted',
      delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
      delivery_note TEXT NOT NULL DEFAULT '',
      include_diagnostics INTEGER NOT NULL DEFAULT 0,
      diagnostics_json TEXT NOT NULL DEFAULT '',
      external_reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_activity_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
      job_title TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'OTHER',
      recipient TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      gmail_message_id TEXT NOT NULL DEFAULT '',
      gmail_thread_id TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT '',
      triggered_by TEXT NOT NULL DEFAULT 'USER',
      attachment_count INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_metadata_consent (
      user_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      consent_version TEXT NOT NULL DEFAULT '2026.1',
      updated_at TEXT,
      withdrawn_at TEXT
    );

    CREATE TABLE IF NOT EXISTS activity_share_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      action TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      event_name TEXT NOT NULL,
      feature_key TEXT NOT NULL DEFAULT 'general',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'OK',
      error_category TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '1.2.0',
      transmitted_remotely INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      anonymous INTEGER NOT NULL DEFAULT 0,
      contact_name TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      allow_follow_up INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT NOT NULL,
      rating INTEGER,
      delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
      delivery_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS business_enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL DEFAULT 'user-1',
      name TEXT NOT NULL,
      organization TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      expected_outcome TEXT NOT NULL DEFAULT '',
      marketing_consent INTEGER NOT NULL DEFAULT 0,
      delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
      delivery_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const ensureColumns = (table: string, defs: Array<[string, string]>) => {
    const existingCols = (sdb.prepare(`PRAGMA table_info('${table}')`).all() as Array<{ name: string }>).map((c) => c.name);
    for (const [col, def] of defs) {
      if (!existingCols.includes(col)) {
        sdb.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
      }
    }
  };

  for (const tbl of [
    'profile_versions',
    'uploaded_resumes',
    'job_source_runs',
    'raw_job_records',
    'job_source_observations',
    'job_merge_candidates',
    'job_matches',
    'shortlist_decisions',
    'document_versions',
    'applications',
    'application_attempts',
    'application_events',
    'email_logs',
    'calendar_events',
    'drive_document_links',
    'ai_usage_logs',
    'error_logs',
    'apify_runs',
    'gmail_sync_runs',
    'workspace_audit_logs',
  ]) {
    ensureColumns(tbl, [['user_id', "TEXT NOT NULL DEFAULT 'user-1'"]]);
  }

  ensureColumns('jobs', [['is_archived', 'INTEGER NOT NULL DEFAULT 0']]);

  ensureColumns('encrypted_credentials', [
    ['enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['last_used_at', 'TEXT'],
    ['usage_count', 'INTEGER NOT NULL DEFAULT 0'],
  ]);

  ensureColumns('applications', [
    ['source_listing_id', "TEXT NOT NULL DEFAULT ''"],
    ['match_report_id', 'INTEGER REFERENCES job_matches(id) ON DELETE SET NULL'],
    ['gmail_message_id', "TEXT NOT NULL DEFAULT ''"],
    ['gmail_thread_id', "TEXT NOT NULL DEFAULT ''"],
    ['calendar_event_id', 'INTEGER'],
    ['portal_confirmation_id', "TEXT NOT NULL DEFAULT ''"],
    ['application_channel', "TEXT NOT NULL DEFAULT 'UNKNOWN'"],
    ['decision_reason', "TEXT NOT NULL DEFAULT ''"],
  ]);
}

async function seedInitialRows(): Promise<void> {
  const now = new Date().toISOString();
  const initialUsers: Array<{ id: string; displayName: string; email: string; roleLabel: string }> = [
    { id: 'user-1', displayName: 'Primary Workspace', email: '', roleLabel: 'Primary' },
    { id: 'user-2', displayName: 'Workspace 2', email: '', roleLabel: 'Member' },
    { id: 'user-3', displayName: 'Workspace 3', email: '', roleLabel: 'Member' },
  ];

  for (const u of initialUsers) {
    const exists = await dbGet('SELECT id FROM users WHERE id = ?', [u.id]);
    if (!exists) {
      await dbRun(
        'INSERT INTO users (id, display_name, email, role_label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [u.id, u.displayName, u.email, u.roleLabel, now, now]
      );
    }
  }

  const defaults = buildDefaultSettings();
  const schedules = [
    { taskKey: 'JOB_DISCOVERY', label: 'Multi-Country Job Discovery', intervalMinutes: 1440 },
    { taskKey: 'JOB_MATCHING', label: 'AI Job Matching', intervalMinutes: 720 },
    { taskKey: 'APPLICATION_PREP', label: 'Application Preparation', intervalMinutes: 720 },
    { taskKey: 'AUTO_APPLY', label: 'Authorized Auto-Applications', intervalMinutes: 360 },
    { taskKey: 'GMAIL_SYNC', label: 'Gmail Job Alerts & Reply Sync', intervalMinutes: 60 },
    { taskKey: 'FOLLOW_UP_ENGINE', label: 'Follow-Up Processing', intervalMinutes: 1440 },
    { taskKey: 'CALENDAR_SYNC', label: 'Calendar Synchronization', intervalMinutes: 120 },
    { taskKey: 'APIFY_SYNC', label: 'Apify Scheduled Actors', intervalMinutes: 1440 },
    { taskKey: 'DAILY_REPORT', label: 'Daily Career Summary Report', intervalMinutes: 1440 },
  ];
  const tz = process.env.CAREER_OS_TIMEZONE || 'Asia/Singapore';

  for (const u of initialUsers) {
    const profileExists = await dbGet('SELECT id FROM career_profiles WHERE user_id = ?', [u.id]);
    if (!profileExists) {
      await dbRun('INSERT INTO career_profiles (user_id, full_name, email, updated_at) VALUES (?, ?, ?, ?)', [
        u.id,
        '',
        '',
        now,
      ]);
    }

    const settingsRow = await dbGet('SELECT id, settings_json FROM automation_settings WHERE user_id = ?', [u.id]);
    if (!settingsRow) {
      await dbRun('INSERT INTO automation_settings (user_id, settings_json, updated_at) VALUES (?, ?, ?)', [
        u.id,
        JSON.stringify(defaults),
        now,
      ]);
    } else {
      const current = parseJson<Partial<AutomationSettings>>(settingsRow.settings_json, {});
      const merged: AutomationSettings = {
        ...defaults,
        ...current,
        productionMode: current.productionMode ?? false,
        markets: current.markets && current.markets.length > 0 ? current.markets : defaults.markets,
        gmailAlerts: { ...defaults.gmailAlerts, ...(current.gmailAlerts || {}) },
        workspaceApprovals: { ...defaults.workspaceApprovals, ...(current.workspaceApprovals || {}) },
        apifyActors: current.apifyActors || [],
        companyWatchlist: current.companyWatchlist || [],
      };
      await dbRun('UPDATE automation_settings SET settings_json = ? WHERE user_id = ?', [JSON.stringify(merged), u.id]);
    }

    for (const s of schedules) {
      const existing = await dbGet('SELECT id FROM automation_schedules WHERE user_id = ? AND task_key = ?', [
        u.id,
        s.taskKey,
      ]);
      if (!existing) {
        await dbRun(
          `INSERT INTO automation_schedules (user_id, task_key, label, interval_minutes, time_zone, enabled)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [u.id, s.taskKey, s.label, s.intervalMinutes, tz, DB_ENGINE === 'postgres' ? false : 0]
        );
      }
    }
  }
}

export async function ensureUserWorkspaceSeeded(userId: string): Promise<void> {
  const existing = await dbGet('SELECT id FROM users WHERE id = ?', [userId]);
  if (!existing) return;
  const now = new Date().toISOString();
  const profile = await dbGet('SELECT id FROM career_profiles WHERE user_id = ?', [userId]);
  if (!profile) {
    await dbRun('INSERT INTO career_profiles (user_id, full_name, email, updated_at) VALUES (?, ?, ?, ?)', [
      userId,
      '',
      '',
      now,
    ]);
  }
  const settings = await dbGet('SELECT id FROM automation_settings WHERE user_id = ?', [userId]);
  if (!settings) {
    await dbRun('INSERT INTO automation_settings (user_id, settings_json, updated_at) VALUES (?, ?, ?)', [
      userId,
      JSON.stringify(buildDefaultSettings()),
      now,
    ]);
  }
}

export async function listUserWorkspaces(): Promise<UserWorkspace[]> {
  const rows = await dbAll('SELECT * FROM users ORDER BY id ASC');
  const authRows = await dbAll<{ user_id: string }>('SELECT user_id FROM auth_config WHERE passcode_hash <> ?', ['']);
  const passcodeUsers = new Set(authRows.map((a) => String(a.user_id)));
  const envPasscode = Boolean((process.env.CAREER_OS_PASSCODE || '').trim());
  return rows.map((r) => ({
    id: String(r.id),
    displayName: r.display_name || String(r.id),
    email: r.email || '',
    roleLabel: r.role_label || 'Workspace',
    hasPasscode: envPasscode || passcodeUsers.has(String(r.id)),
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));
}

export async function getUserWorkspace(userId: string): Promise<UserWorkspace | null> {
  const r = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
  if (!r) return null;
  const authRow = await dbGet<{ passcode_hash: string }>('SELECT passcode_hash FROM auth_config WHERE user_id = ?', [
    userId,
  ]);
  const envPasscode = Boolean((process.env.CAREER_OS_PASSCODE || '').trim());
  return {
    id: String(r.id),
    displayName: r.display_name || String(r.id),
    email: r.email || '',
    roleLabel: r.role_label || 'Workspace',
    hasPasscode: envPasscode || Boolean(authRow?.passcode_hash),
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export async function updateUserWorkspace(
  userId: string,
  patch: Partial<Pick<UserWorkspace, 'displayName' | 'email' | 'roleLabel'>>
): Promise<UserWorkspace> {
  const current = await getUserWorkspace(userId);
  if (!current) throw new Error(`Workspace "${userId}" not found.`);
  const now = new Date().toISOString();
  const nextName = typeof patch.displayName === 'string' && patch.displayName.trim() ? patch.displayName.trim() : current.displayName;
  const nextEmail = typeof patch.email === 'string' ? patch.email.trim() : current.email;
  const nextRole = typeof patch.roleLabel === 'string' && patch.roleLabel.trim() ? patch.roleLabel.trim() : current.roleLabel;
  await dbRun('UPDATE users SET display_name = ?, email = ?, role_label = ?, updated_at = ? WHERE id = ?', [
    nextName,
    nextEmail,
    nextRole,
    now,
    userId,
  ]);
  return (await getUserWorkspace(userId))!;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toIso(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toIsoNullable(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export async function getCareerProfile(): Promise<CareerProfile> {
  const userId = getActiveUserId();
  let row = (await dbGet('SELECT * FROM career_profiles WHERE user_id = ?', [userId])) as Record<string, any> | undefined;
  if (!row) {
    const now = new Date().toISOString();
    await dbRun('INSERT INTO career_profiles (user_id, full_name, email, updated_at) VALUES (?, ?, ?, ?)', [
      userId,
      '',
      '',
      now,
    ]);
    row = (await dbGet('SELECT * FROM career_profiles WHERE user_id = ?', [userId])) as Record<string, any>;
  }
  return {
    id: Number(row.id),
    fullName: row.full_name || '',
    email: row.email || '',
    phone: row.phone || '',
    currentLocation: row.current_location || '',
    preferredLocations: parseJson(row.preferred_locations_json, []),
    preferredJobTitles: parseJson(row.preferred_job_titles_json, []),
    yearsExperience: Number(row.years_experience || 0),
    summary: row.summary || '',
    experiences: parseJson(row.experiences_json, []),
    technicalSkills: parseJson(row.technical_skills_json, []),
    professionalSkills: parseJson(row.professional_skills_json, []),
    education: parseJson(row.education_json, []),
    certifications: parseJson(row.certifications_json, []),
    projects: parseJson(row.projects_json, []),
    achievements: parseJson(row.achievements_json, []),
    portfolioUrl: row.portfolio_url || '',
    linkedinUrl: row.linkedin_url || '',
    githubUrl: row.github_url || '',
    currentSalary: row.current_salary || '',
    expectedSalary: row.expected_salary || '',
    noticePeriod: row.notice_period || '',
    employmentTypes: parseJson(row.employment_types_json, ['Full-time']),
    remotePreference: (row.remote_preference || 'REMOTE') as CareerProfile['remotePreference'],
    workAuthorization: row.work_authorization || '',
    baseResumeText: row.base_resume_text || '',
    verifiedByUser: Boolean(row.verified_by_user),
    updatedAt: toIso(row.updated_at),
  };
}

export async function saveCareerProfile(input: Partial<CareerProfile>): Promise<CareerProfile> {
  const userId = getActiveUserId();
  const current = await getCareerProfile();
  const merged: CareerProfile = {
    ...current,
    ...input,
    id: current.id,
    updatedAt: new Date().toISOString(),
  };

  await dbRun(
    `UPDATE career_profiles SET
      full_name = ?, email = ?, phone = ?, current_location = ?,
      preferred_locations_json = ?, preferred_job_titles_json = ?,
      years_experience = ?, summary = ?, experiences_json = ?,
      technical_skills_json = ?, professional_skills_json = ?,
      education_json = ?, certifications_json = ?, projects_json = ?,
      achievements_json = ?, portfolio_url = ?, linkedin_url = ?, github_url = ?,
      current_salary = ?, expected_salary = ?, notice_period = ?,
      employment_types_json = ?, remote_preference = ?, work_authorization = ?,
      base_resume_text = ?, verified_by_user = ?, updated_at = ?
    WHERE user_id = ?`,
    [
      merged.fullName,
      merged.email,
      merged.phone,
      merged.currentLocation,
      JSON.stringify(merged.preferredLocations),
      JSON.stringify(merged.preferredJobTitles),
      merged.yearsExperience,
      merged.summary,
      JSON.stringify(merged.experiences),
      JSON.stringify(merged.technicalSkills),
      JSON.stringify(merged.professionalSkills),
      JSON.stringify(merged.education),
      JSON.stringify(merged.certifications),
      JSON.stringify(merged.projects),
      JSON.stringify(merged.achievements),
      merged.portfolioUrl,
      merged.linkedinUrl,
      merged.githubUrl,
      merged.currentSalary,
      merged.expectedSalary,
      merged.noticePeriod,
      JSON.stringify(merged.employmentTypes),
      merged.remotePreference,
      merged.workAuthorization,
      merged.baseResumeText,
      DB_ENGINE === 'postgres' ? merged.verifiedByUser : merged.verifiedByUser ? 1 : 0,
      merged.updatedAt,
      userId,
    ]
  );

  if (merged.baseResumeText.trim()) {
    const existingBase = await dbGet(
      "SELECT id, content_markdown FROM document_versions WHERE user_id = ? AND doc_type = 'BASE_RESUME' ORDER BY version_number DESC LIMIT 1",
      [userId]
    );
    if (!existingBase || existingBase.content_markdown !== merged.baseResumeText) {
      const countRow = await dbGet(
        "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM document_versions WHERE user_id = ? AND doc_type = 'BASE_RESUME'",
        [userId]
      );
      await dbRun(
        `INSERT INTO document_versions (user_id, application_id, job_id, doc_type, version_number, template_name, title, content_markdown, keywords_used_json, created_at)
         VALUES (?, NULL, NULL, 'BASE_RESUME', ?, 'Original Base Resume', ?, ?, ?, ?)`,
        [
          userId,
          Number(countRow?.max_ver || 0) + 1,
          `${merged.fullName || 'Candidate'} Base Resume`,
          merged.baseResumeText,
          JSON.stringify(merged.technicalSkills),
          merged.updatedAt,
        ]
      );
    }
  }

  const savedProfile = await getCareerProfile();
  const profileHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        fullName: savedProfile.fullName,
        email: savedProfile.email,
        yearsExperience: savedProfile.yearsExperience,
        experiences: savedProfile.experiences,
        technicalSkills: savedProfile.technicalSkills,
        education: savedProfile.education,
        certifications: savedProfile.certifications,
        workAuthorization: savedProfile.workAuthorization,
      })
    )
    .digest('hex')
    .slice(0, 24);
  const latestPv = await dbGet<{ profile_hash: string }>(
    'SELECT profile_hash FROM profile_versions WHERE user_id = ? ORDER BY id DESC LIMIT 1',
    [userId]
  );
  if (!latestPv || latestPv.profile_hash !== profileHash) {
    await dbRun(
      'INSERT INTO profile_versions (user_id, profile_hash, snapshot_json, verified_by_user, created_at) VALUES (?, ?, ?, ?, ?)',
      [
        userId,
        profileHash,
        JSON.stringify(savedProfile),
        DB_ENGINE === 'postgres' ? savedProfile.verifiedByUser : savedProfile.verifiedByUser ? 1 : 0,
        merged.updatedAt,
      ]
    );
  }

  return savedProfile;
}

export async function getLatestProfileVersion(): Promise<ProfileVersionRecord | null> {
  const userId = getActiveUserId();
  const row = await dbGet(
    'SELECT id, profile_hash, verified_by_user, created_at FROM profile_versions WHERE user_id = ? ORDER BY id DESC LIMIT 1',
    [userId]
  );
  if (!row) return null;
  return {
    id: Number(row.id),
    profileHash: row.profile_hash,
    verifiedByUser: Boolean(row.verified_by_user),
    createdAt: toIso(row.created_at),
  };
}

export async function getAutomationSettings(): Promise<AutomationSettings> {
  const userId = getActiveUserId();
  let row = await dbGet('SELECT settings_json FROM automation_settings WHERE user_id = ?', [userId]);
  const defaults = buildDefaultSettings();
  if (!row) {
    const now = new Date().toISOString();
    await dbRun('INSERT INTO automation_settings (user_id, settings_json, updated_at) VALUES (?, ?, ?)', [
      userId,
      JSON.stringify(defaults),
      now,
    ]);
    row = { settings_json: JSON.stringify(defaults) };
  }
  const parsed = parseJson<Partial<AutomationSettings>>(row?.settings_json, {});
  return {
    ...defaults,
    ...parsed,
    productionMode: parsed.productionMode ?? defaults.productionMode,
    aiModels: { ...defaults.aiModels, ...(parsed.aiModels || {}) },
    searchCriteria: { ...defaults.searchCriteria, ...(parsed.searchCriteria || {}) },
    markets: parsed.markets && parsed.markets.length > 0 ? parsed.markets : defaults.markets,
    gmailAlerts: { ...defaults.gmailAlerts, ...(parsed.gmailAlerts || {}) },
    workspaceApprovals: { ...defaults.workspaceApprovals, ...(parsed.workspaceApprovals || {}) },
    apifyActors: parsed.apifyActors || [],
    companyWatchlist: parsed.companyWatchlist || [],
  };
}

export async function saveAutomationSettings(patch: Partial<AutomationSettings>): Promise<AutomationSettings> {
  const userId = getActiveUserId();
  const current = await getAutomationSettings();
  const next: AutomationSettings = {
    ...current,
    ...patch,
    aiModels: { ...current.aiModels, ...(patch.aiModels || {}) },
    searchCriteria: { ...current.searchCriteria, ...(patch.searchCriteria || {}) },
    gmailAlerts: { ...current.gmailAlerts, ...(patch.gmailAlerts || {}) },
    workspaceApprovals: { ...current.workspaceApprovals, ...(patch.workspaceApprovals || {}) },
    markets: patch.markets || current.markets,
    apifyActors: patch.apifyActors || current.apifyActors,
    companyWatchlist: patch.companyWatchlist ?? current.companyWatchlist ?? [],
  };
  await dbRun('UPDATE automation_settings SET settings_json = ?, updated_at = ? WHERE user_id = ?', [
    JSON.stringify(next),
    new Date().toISOString(),
    userId,
  ]);
  return next;
}

export function mapJobRow(row: Record<string, any>): JobOpportunity {
  return {
    id: Number(row.id),
    dedupeKey: row.dedupe_key,
    externalId: row.external_id || '',
    source: row.source,
    originalSource: row.original_source || row.source || '',
    collectionMethod: (row.collection_method || 'OFFICIAL_API') as CollectionMethod,
    technicalProvider: row.technical_provider || row.source || '',
    freshnessStatus: (row.freshness_status || (row.is_expired ? 'EXPIRED' : 'NEW')) as JobFreshnessStatus,
    sourceCount: Number(row.source_count || 1),
    jdContentHash: row.jd_content_hash || '',
    title: row.title,
    company: row.company,
    companyInfo: row.company_info || '',
    countryCode: row.country_code || '',
    countryName: row.country_name || '',
    city: row.city || '',
    region: row.region || '',
    location: row.location || '',
    remoteType: (row.remote_type || 'REMOTE') as JobOpportunity['remoteType'],
    remoteEligibleCountries: parseJson(row.remote_eligible_countries_json, []),
    salaryMin: row.salary_min !== null && row.salary_min !== undefined ? Number(row.salary_min) : null,
    salaryMax: row.salary_max !== null && row.salary_max !== undefined ? Number(row.salary_max) : null,
    salaryCurrency: row.salary_currency || 'USD',
    salaryText: row.salary_text || '',
    experienceLevel: row.experience_level || '',
    employmentType: row.employment_type || 'Full-time',
    industry: row.industry || '',
    description: row.description,
    requirements: parseJson(row.requirements_json, []),
    applyUrl: row.apply_url || '',
    originalUrl: row.original_url || '',
    submissionMethod: (row.submission_method || 'EXTERNAL_PORTAL') as JobOpportunity['submissionMethod'],
    recruiterName: row.recruiter_name || '',
    recruiterEmail: row.recruiter_email || '',
    postedAt: toIsoNullable(row.posted_at),
    discoveredAt: toIso(row.discovered_at),
    lastVerifiedAt: toIsoNullable(row.last_verified_at),
    expiresAt: toIsoNullable(row.expires_at),
    isOpen: Boolean(row.is_open),
    isExpired: Boolean(row.is_expired),
    isArchived: Boolean(row.is_archived),
    workArrangement: (row.work_arrangement || row.remote_type || 'REMOTE') as JobOpportunity['workArrangement'],
    gmailMessageId: row.gmail_message_id || '',
    gmailThreadId: row.gmail_thread_id || '',
    emailSender: row.email_sender || '',
    emailSubject: row.email_subject || '',
    emailReceivedAt: toIsoNullable(row.email_received_at) || undefined,
    listingIndex: row.listing_index !== null && row.listing_index !== undefined ? Number(row.listing_index) : null,
  };
}

export function mapMatchRow(row: Record<string, any>): JobMatch {
  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    overallScore: Number(row.overall_score),
    category: row.category as JobMatch['category'],
    shortlistTier: (row.shortlist_tier || 'NOT_SHORTLISTED') as ShortlistPriorityTier,
    technicalScore: Number(row.technical_score),
    experienceScore: Number(row.experience_score),
    titleScore: Number(row.title_score),
    industryScore: Number(row.industry_score),
    locationScore: Number(row.location_score),
    salaryScore: Number(row.salary_score),
    educationScore: Number(row.education_score),
    seniorityScore: Number(row.seniority_score),
    employmentTypeScore: Number(row.employment_type_score),
    toolsPlatformsScore: Number(row.tools_platforms_score || 0),
    roleAlignmentScore: Number(row.role_alignment_score || 0),
    matchingSkills: parseJson(row.matching_skills_json, []),
    missingSkills: parseJson(row.missing_skills_json, []),
    experienceGaps: parseJson(row.experience_gaps_json, []),
    importantRequirements: parseJson(row.important_requirements_json, []),
    concerns: parseJson(row.concerns_json, []),
    mandatoryChecks: parseJson(row.mandatory_checks_json, []),
    evidenceQuotes: parseJson(row.evidence_quotes_json, []),
    screeningReport: parseJson(row.screening_report_json, null),
    recommendation: row.recommendation || '',
    reasons: parseJson(row.reasons_json, []),
    aiProvider: row.ai_provider || 'GEMINI',
    modelUsed: row.model_used || 'gemini-4-hydrogen',
    promptVersion: row.prompt_version || 'v2.0',
    scoringVersion: row.scoring_version || '100pt-v2',
    jdContentHash: row.jd_content_hash || '',
    profileVersionId: row.profile_version_id ? Number(row.profile_version_id) : null,
    evaluatedAt: toIso(row.evaluated_at),
  };
}

export async function listJobsWithMatches(): Promise<JobWithMatch[]> {
  const userId = getActiveUserId();
  const jobRows = await dbAll(
    'SELECT * FROM jobs WHERE user_id = ? AND (is_archived IS NULL OR is_archived = ?) ORDER BY discovered_at DESC, id DESC',
    [userId, DB_ENGINE === 'postgres' ? false : 0]
  );
  const matchRows = await dbAll('SELECT * FROM job_matches WHERE user_id = ?', [userId]);
  const appRows = await dbAll('SELECT id, job_id, status FROM applications WHERE user_id = ?', [userId]);

  const matchByJob = new Map<number, JobMatch>();
  for (const m of matchRows) {
    matchByJob.set(Number(m.job_id), mapMatchRow(m));
  }
  const appByJob = new Map<number, { id: number; status: ApplicationStatus }>();
  for (const a of appRows) {
    appByJob.set(Number(a.job_id), { id: Number(a.id), status: a.status as ApplicationStatus });
  }

  return jobRows.map((row) => {
    const job = mapJobRow(row);
    const app = appByJob.get(job.id);
    return {
      ...job,
      match: matchByJob.get(job.id) || null,
      applicationId: app ? app.id : null,
      applicationStatus: app ? app.status : null,
    };
  });
}

export async function getJobById(jobId: number): Promise<JobWithMatch | null> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!row) return null;
  const job = mapJobRow(row);
  const matchRow = await dbGet('SELECT * FROM job_matches WHERE job_id = ? AND user_id = ?', [jobId, userId]);
  const appRow = await dbGet('SELECT id, status FROM applications WHERE job_id = ? AND user_id = ?', [jobId, userId]);
  return {
    ...job,
    match: matchRow ? mapMatchRow(matchRow) : null,
    applicationId: appRow ? Number(appRow.id) : null,
    applicationStatus: appRow ? (appRow.status as ApplicationStatus) : null,
  };
}

export async function upsertJobMatch(jobId: number, match: Omit<JobMatch, 'id' | 'jobId'>): Promise<JobMatch> {
  const userId = getActiveUserId();
  const jobOwned = await dbGet('SELECT id FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!jobOwned) throw new Error(`Job ${jobId} not found in active workspace.`);

  await dbRun(
    `INSERT INTO job_matches (
      user_id, job_id, overall_score, category, shortlist_tier, technical_score, experience_score, title_score,
      industry_score, location_score, salary_score, education_score, seniority_score, employment_type_score,
      tools_platforms_score, role_alignment_score,
      matching_skills_json, missing_skills_json, experience_gaps_json, important_requirements_json,
      concerns_json, mandatory_checks_json, evidence_quotes_json, screening_report_json,
      recommendation, reasons_json, ai_provider, model_used, prompt_version, scoring_version,
      jd_content_hash, profile_version_id, evaluated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(job_id) DO UPDATE SET
      overall_score = excluded.overall_score,
      category = excluded.category,
      shortlist_tier = excluded.shortlist_tier,
      technical_score = excluded.technical_score,
      experience_score = excluded.experience_score,
      title_score = excluded.title_score,
      industry_score = excluded.industry_score,
      location_score = excluded.location_score,
      salary_score = excluded.salary_score,
      education_score = excluded.education_score,
      seniority_score = excluded.seniority_score,
      employment_type_score = excluded.employment_type_score,
      tools_platforms_score = excluded.tools_platforms_score,
      role_alignment_score = excluded.role_alignment_score,
      matching_skills_json = excluded.matching_skills_json,
      missing_skills_json = excluded.missing_skills_json,
      experience_gaps_json = excluded.experience_gaps_json,
      important_requirements_json = excluded.important_requirements_json,
      concerns_json = excluded.concerns_json,
      mandatory_checks_json = excluded.mandatory_checks_json,
      evidence_quotes_json = excluded.evidence_quotes_json,
      screening_report_json = excluded.screening_report_json,
      recommendation = excluded.recommendation,
      reasons_json = excluded.reasons_json,
      ai_provider = excluded.ai_provider,
      model_used = excluded.model_used,
      prompt_version = excluded.prompt_version,
      scoring_version = excluded.scoring_version,
      jd_content_hash = excluded.jd_content_hash,
      profile_version_id = excluded.profile_version_id,
      evaluated_at = excluded.evaluated_at`,
    [
      userId,
      jobId,
      match.overallScore,
      match.category,
      match.shortlistTier || 'NOT_SHORTLISTED',
      match.technicalScore,
      match.experienceScore,
      match.titleScore,
      match.industryScore,
      match.locationScore,
      match.salaryScore,
      match.educationScore,
      match.seniorityScore,
      match.employmentTypeScore,
      match.toolsPlatformsScore || 0,
      match.roleAlignmentScore || 0,
      JSON.stringify(match.matchingSkills),
      JSON.stringify(match.missingSkills),
      JSON.stringify(match.experienceGaps),
      JSON.stringify(match.importantRequirements),
      JSON.stringify(match.concerns),
      JSON.stringify(match.mandatoryChecks || []),
      JSON.stringify(match.evidenceQuotes || []),
      match.screeningReport ? JSON.stringify(match.screeningReport) : null,
      match.recommendation,
      JSON.stringify(match.reasons),
      match.aiProvider || 'GEMINI',
      match.modelUsed,
      match.promptVersion || 'v2.0',
      match.scoringVersion || '100pt-v2',
      match.jdContentHash || '',
      match.profileVersionId ?? null,
      match.evaluatedAt,
    ]
  );

  await dbRun('UPDATE applications SET match_score = ?, last_updated_at = ? WHERE job_id = ? AND user_id = ?', [
    match.overallScore,
    new Date().toISOString(),
    jobId,
    userId,
  ]);

  const saved = (await dbGet('SELECT * FROM job_matches WHERE job_id = ? AND user_id = ?', [jobId, userId]))!;
  return mapMatchRow(saved);
}

export async function ensureApplicationForJob(
  jobId: number,
  initialStatus: ApplicationStatus = 'NEW',
  summary = 'Application record initialized'
): Promise<JobApplication> {
  const userId = getActiveUserId();
  const existing = await dbGet('SELECT id FROM applications WHERE job_id = ? AND user_id = ?', [jobId, userId]);
  if (existing) {
    return (await getApplicationById(Number(existing.id)))!;
  }

  const jobRow = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!jobRow) throw new Error(`Job ${jobId} not found`);
  const mappedJob = mapJobRow(jobRow);
  const matchRow = await dbGet<{ id: number; overall_score: number }>(
    'SELECT id, overall_score FROM job_matches WHERE job_id = ? AND user_id = ?',
    [jobId, userId]
  );
  const decision = classifyJobApplicationMethod(mappedJob);
  const settings = await getAutomationSettings();
  const marketTz = settings.markets.find((m) => m.countryCode === jobRow.country_code)?.timeZone;
  const now = new Date().toISOString();

  const appId = await dbInsertAndGetId(
    `INSERT INTO applications (
      user_id, job_id, source_listing_id, match_report_id, status, match_score,
      submission_method, submission_outcome, application_channel, decision_reason,
      application_destination, discovery_method, date_discovered,
      date_shortlisted, time_zone, last_updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      jobId,
      mappedJob.externalId || mappedJob.dedupeKey || '',
      matchRow ? Number(matchRow.id) : null,
      initialStatus,
      matchRow ? Number(matchRow.overall_score) : null,
      jobRow.submission_method || 'EXTERNAL_PORTAL',
      'PREPARED',
      decision.method,
      decision.reason,
      decision.destination || jobRow.apply_url || jobRow.recruiter_email || '',
      jobRow.collection_method || jobRow.source || '',
      toIso(jobRow.discovered_at) || now,
      initialStatus === 'SHORTLISTED' ? now : null,
      marketTz || settings.timeZone || 'UTC',
      now,
    ]
  );

  await recordApplicationEvent(appId, 'CREATED', null, initialStatus, summary, {
    actorUserId: userId,
    actionSource: 'SYSTEM',
    evidence: decision.reason,
  });
  return (await getApplicationById(appId))!;
}

export async function createManualApplication(input: {
  title: string;
  company: string;
  countryCode?: string;
  location?: string;
  source?: string;
  discoveryMethod?: string;
  applyUrl?: string;
  status?: ApplicationStatus;
  matchScore?: number | null;
  submissionMethod?: JobOpportunity['submissionMethod'];
  dateApplied?: string | null;
  nextFollowUpDate?: string | null;
  interviewDate?: string | null;
  submissionConfirmation?: string;
  notes?: string;
  description?: string;
}): Promise<JobApplication> {
  const userId = getActiveUserId();
  const title = (input.title || '').trim();
  const company = (input.company || '').trim();
  if (!title || !company) {
    throw new Error('Job title and company name are required.');
  }

  const now = new Date().toISOString();
  const countryCode = (input.countryCode || 'SG').toUpperCase();
  const countryNameMap: Record<string, string> = {
    IN: 'India',
    MY: 'Malaysia',
    SG: 'Singapore',
    AU: 'Australia',
  };
  const dedupeKey = `manual_${crypto.randomBytes(8).toString('hex')}`;
  const settings = await getAutomationSettings();
  const market = settings.markets.find((m) => m.countryCode === countryCode);
  const safeStatus: ApplicationStatus =
    input.status && APPLICATION_STATUSES.includes(input.status) ? input.status : 'SHORTLISTED';
  const applyUrl = (input.applyUrl || '').trim();

  const jobId = await dbInsertAndGetId(
    `INSERT INTO jobs (
      user_id, dedupe_key, external_id, source, original_source, collection_method, technical_provider,
      freshness_status, source_count, jd_content_hash, title, company, company_info,
      country_code, country_name, city, region, location,
      remote_type, work_arrangement, remote_eligible_countries_json,
      salary_currency, experience_level, employment_type, industry,
      description, requirements_json, apply_url, original_url, submission_method,
      is_open, is_expired, discovered_at, last_verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      dedupeKey,
      dedupeKey,
      input.source?.trim() || 'Manual Entry',
      input.source?.trim() || 'Manual Entry',
      'MANUAL_ENTRY',
      'MANUAL',
      'VERIFIED_ACTIVE',
      1,
      crypto.createHash('sha256').update(`${title}::${company}::${dedupeKey}`).digest('hex').slice(0, 24),
      title,
      company,
      '',
      countryCode,
      countryNameMap[countryCode] || '',
      '',
      '',
      (input.location || countryNameMap[countryCode] || '').trim(),
      'HYBRID',
      'HYBRID',
      JSON.stringify(countryCode ? [countryCode] : []),
      market?.currency || 'SGD',
      '',
      'Full-time',
      '',
      (input.description || `Tracked manually: ${title} at ${company}`).trim(),
      '[]',
      applyUrl,
      applyUrl,
      input.submissionMethod || 'EXTERNAL_PORTAL',
      DB_ENGINE === 'postgres' ? true : 1,
      DB_ENGINE === 'postgres' ? false : 0,
      now,
      now,
    ]
  );

  const isApplied = ['AUTO_SUBMITTED', 'APPLIED_CONFIRMED', 'AWAITING_RECRUITER_RESPONSE', 'RECRUITER_RESPONDED', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'].includes(safeStatus);
  const dateApplied = input.dateApplied || (isApplied ? now.slice(0, 10) : null);

  const appId = await dbInsertAndGetId(
    `INSERT INTO applications (
      user_id, job_id, status, match_score, submission_confirmation, submission_method, submission_outcome,
      application_destination, discovery_method, date_discovered, date_shortlisted,
      date_applied, applied_at_iso, time_zone, last_updated_at, next_follow_up_date,
      interview_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      jobId,
      safeStatus,
      input.matchScore !== undefined && input.matchScore !== null && !Number.isNaN(Number(input.matchScore))
        ? Math.max(0, Math.min(100, Number(input.matchScore)))
        : null,
      (input.submissionConfirmation || '').trim(),
      input.submissionMethod || 'EXTERNAL_PORTAL',
      isApplied ? 'SUBMITTED_CONFIRMED' : 'PREPARED',
      applyUrl,
      input.discoveryMethod?.trim() || 'Manual Entry',
      now,
      safeStatus === 'SHORTLISTED' ? now : null,
      dateApplied,
      dateApplied ? `${dateApplied}T09:00:00.000Z` : null,
      market?.timeZone || settings.timeZone || 'Asia/Singapore',
      now,
      input.nextFollowUpDate || null,
      input.interviewDate || null,
      (input.notes || '').trim(),
    ]
  );

  await recordApplicationEvent(appId, 'CREATED', null, safeStatus, `Added manual application for ${title} at ${company}.`, {
    source: input.source || 'Manual Entry',
  });
  return (await getApplicationById(appId))!;
}

export async function importApplicationsBatch(
  rows: Array<Record<string, any>>
): Promise<{ imported: number; skipped: number; applications: JobApplication[] }> {
  let imported = 0;
  let skipped = 0;
  const applications: JobApplication[] = [];

  for (const r of rows.slice(0, 200)) {
    const title = String(r.title || r.jobTitle || r['Job Title'] || '').trim();
    const company = String(r.company || r.Company || '').trim();
    if (!title || !company) {
      skipped += 1;
      continue;
    }
    const rawStatus = String(r.status || r.Status || r['Current Status'] || 'SHORTLISTED').toUpperCase().replace(/\s+/g, '_');
    const status = APPLICATION_STATUSES.includes(rawStatus as ApplicationStatus)
      ? (rawStatus as ApplicationStatus)
      : 'SHORTLISTED';
    const rawScore = r.matchScore ?? r['Match Score'] ?? r.score;
    const score = rawScore !== undefined && rawScore !== '' && !Number.isNaN(Number(rawScore)) ? Number(rawScore) : null;
    const created = await createManualApplication({
      title,
      company,
      countryCode: String(r.countryCode || r.Country || r.country || 'SG').slice(0, 2),
      location: String(r.location || r.Location || ''),
      source: String(r.source || r['Job Source'] || r.Source || 'Imported Record'),
      discoveryMethod: String(r.discoveryMethod || r['Discovery Method'] || 'Batch Import'),
      applyUrl: String(r.applyUrl || r['Application Link'] || r.url || ''),
      status,
      matchScore: score,
      dateApplied: r.dateApplied || r['Applied Date'] || null,
      nextFollowUpDate: r.nextFollowUpDate || r['Next Follow-up'] || null,
      interviewDate: r.interviewDate || r['Interview Date'] || null,
      submissionConfirmation: String(r.submissionConfirmation || r.Confirmation || ''),
      notes: String(r.notes || r.Notes || ''),
    });
    applications.push(created);
    imported += 1;
  }

  return { imported, skipped, applications };
}

export async function recordApplicationEvent(
  applicationId: number,
  eventType: string,
  fromStatus: ApplicationStatus | null,
  toStatus: ApplicationStatus | null,
  summary: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const userId = getActiveUserId();
  const enrichedMeta = {
    actorUserId: userId,
    actionSource: metadata.actionSource || 'SYSTEM',
    ...metadata,
  };
  await dbRun(
    `INSERT INTO application_events (user_id, application_id, event_type, from_status, to_status, summary, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, applicationId, eventType, fromStatus, toStatus, summary, JSON.stringify(enrichedMeta), new Date().toISOString()]
  );
}

export async function updateApplicationStatus(
  applicationId: number,
  nextStatus: ApplicationStatus,
  summary: string,
  extraFields: Partial<{
    submissionConfirmation: string;
    submissionOutcome: SubmissionOutcome;
    idempotencyKey: string;
    emailMessageId: string;
    gmailMessageId: string;
    gmailThreadId: string;
    calendarEventId: number | null;
    portalConfirmationId: string;
    applicationChannel: string;
    decisionReason: string;
    applicationDestination: string;
    manualActionReason: string;
    nextFollowUpDate: string | null;
    followUpCount: number;
    interviewDate: string | null;
    offerDate: string | null;
    notes: string;
    applicationEmailSubject: string;
    applicationEmailBody: string;
    tailoredResumeId: number;
    coverLetterId: number;
    actionSource: string;
    evidence: string;
  }> = {}
): Promise<JobApplication> {
  const userId = getActiveUserId();
  const current = await dbGet('SELECT * FROM applications WHERE id = ? AND user_id = ?', [applicationId, userId]);
  if (!current) throw new Error(`Application ${applicationId} not found`);

  const prevStatus = current.status as ApplicationStatus;
  const now = new Date().toISOString();
  const dateOnly = now.slice(0, 10);

  const dateShortlisted =
    nextStatus === 'SHORTLISTED' && !current.date_shortlisted ? now : current.date_shortlisted;
  const isSubmittedStatus = nextStatus === 'AUTO_SUBMITTED' || nextStatus === 'APPLIED_CONFIRMED';
  const dateApplied = isSubmittedStatus && !current.date_applied ? dateOnly : current.date_applied;
  const appliedAtIso = isSubmittedStatus && !current.applied_at_iso ? now : current.applied_at_iso;

  const canonicalGmailMsgId = extraFields.gmailMessageId ?? extraFields.emailMessageId ?? null;

  await dbRun(
    `UPDATE applications SET
      status = ?,
      date_shortlisted = ?,
      date_applied = ?,
      applied_at_iso = ?,
      last_updated_at = ?,
      submission_confirmation = COALESCE(?, submission_confirmation),
      submission_outcome = COALESCE(?, submission_outcome),
      idempotency_key = COALESCE(?, idempotency_key),
      email_message_id = COALESCE(?, email_message_id),
      gmail_message_id = COALESCE(?, gmail_message_id),
      gmail_thread_id = COALESCE(?, gmail_thread_id),
      calendar_event_id = ?,
      portal_confirmation_id = COALESCE(?, portal_confirmation_id),
      application_channel = COALESCE(?, application_channel),
      decision_reason = COALESCE(?, decision_reason),
      application_destination = COALESCE(?, application_destination),
      manual_action_reason = COALESCE(?, manual_action_reason),
      next_follow_up_date = ?,
      follow_up_count = COALESCE(?, follow_up_count),
      interview_date = ?,
      offer_date = COALESCE(?, offer_date),
      notes = COALESCE(?, notes),
      application_email_subject = COALESCE(?, application_email_subject),
      application_email_body = COALESCE(?, application_email_body),
      tailored_resume_id = COALESCE(?, tailored_resume_id),
      cover_letter_id = COALESCE(?, cover_letter_id)
    WHERE id = ? AND user_id = ?`,
    [
      nextStatus,
      dateShortlisted,
      dateApplied,
      appliedAtIso,
      now,
      extraFields.submissionConfirmation ?? null,
      extraFields.submissionOutcome ?? null,
      extraFields.idempotencyKey ?? null,
      canonicalGmailMsgId,
      canonicalGmailMsgId,
      extraFields.gmailThreadId ?? null,
      extraFields.calendarEventId !== undefined ? extraFields.calendarEventId : current.calendar_event_id ?? null,
      extraFields.portalConfirmationId ?? null,
      extraFields.applicationChannel ?? null,
      extraFields.decisionReason ?? null,
      extraFields.applicationDestination ?? null,
      extraFields.manualActionReason ?? null,
      extraFields.nextFollowUpDate !== undefined ? extraFields.nextFollowUpDate : current.next_follow_up_date,
      extraFields.followUpCount ?? null,
      extraFields.interviewDate !== undefined ? extraFields.interviewDate : current.interview_date,
      extraFields.offerDate ?? null,
      extraFields.notes ?? null,
      extraFields.applicationEmailSubject ?? null,
      extraFields.applicationEmailBody ?? null,
      extraFields.tailoredResumeId ?? null,
      extraFields.coverLetterId ?? null,
      applicationId,
      userId,
    ]
  );

  if (prevStatus !== nextStatus || summary) {
    await recordApplicationEvent(
      applicationId,
      'STATUS_CHANGE',
      prevStatus,
      nextStatus,
      summary,
      {
        ...(extraFields as Record<string, unknown>),
        actorUserId: userId,
        actionSource: extraFields.actionSource || 'CAREER_OS',
        evidence: extraFields.evidence || extraFields.submissionConfirmation || summary,
      }
    );
  }

  return (await getApplicationById(applicationId))!;
}

export async function findApplicationByThreadOrMessage(
  threadId?: string,
  referencedMessageIds: string[] = []
): Promise<JobApplication | null> {
  const userId = getActiveUserId();
  if (threadId && threadId.trim()) {
    const appRow = await dbGet<{ id: number }>(
      'SELECT id FROM applications WHERE user_id = ? AND gmail_thread_id = ? LIMIT 1',
      [userId, threadId.trim()]
    );
    if (appRow) return getApplicationById(Number(appRow.id));

    const logRow = await dbGet<{ application_id: number | null }>(
      'SELECT application_id FROM email_logs WHERE user_id = ? AND thread_id = ? AND application_id IS NOT NULL ORDER BY id DESC LIMIT 1',
      [userId, threadId.trim()]
    );
    if (logRow?.application_id) return getApplicationById(Number(logRow.application_id));
  }

  for (const refId of referencedMessageIds) {
    const clean = refId.replace(/[<>]/g, '').trim();
    if (!clean) continue;
    const byMsg = await dbGet<{ id: number }>(
      'SELECT id FROM applications WHERE user_id = ? AND (gmail_message_id = ? OR email_message_id = ?) LIMIT 1',
      [userId, clean, clean]
    );
    if (byMsg) return getApplicationById(Number(byMsg.id));

    const logMsg = await dbGet<{ application_id: number | null }>(
      'SELECT application_id FROM email_logs WHERE user_id = ? AND gmail_message_id = ? AND application_id IS NOT NULL LIMIT 1',
      [userId, clean]
    );
    if (logMsg?.application_id) return getApplicationById(Number(logMsg.application_id));
  }
  return null;
}

export async function getApplicationById(applicationId: number): Promise<JobApplication | null> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM applications WHERE id = ? AND user_id = ?', [applicationId, userId]);
  if (!row) return null;

  const jobRow = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [Number(row.job_id), userId]);
  const matchRow = await dbGet('SELECT * FROM job_matches WHERE job_id = ? AND user_id = ?', [Number(row.job_id), userId]);
  const eventRows = await dbAll(
    'SELECT * FROM application_events WHERE application_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC',
    [applicationId, userId]
  );

  const mappedJob = jobRow ? mapJobRow(jobRow) : undefined;
  const computedDecision = mappedJob ? classifyJobApplicationMethod(mappedJob) : null;
  const status = row.status as ApplicationStatus;

  return {
    id: Number(row.id),
    userId: String(row.user_id || userId),
    jobId: Number(row.job_id),
    sourceListingId: row.source_listing_id || mappedJob?.externalId || mappedJob?.dedupeKey || '',
    matchReportId: row.match_report_id ? Number(row.match_report_id) : matchRow ? Number(matchRow.id) : null,
    status,
    lifecycleStageLabel: LIFECYCLE_STAGE_MAP[status]?.stageLabel || status,
    matchScore: row.match_score !== null && row.match_score !== undefined ? Number(row.match_score) : null,
    tailoredResumeId: row.tailored_resume_id ? Number(row.tailored_resume_id) : null,
    coverLetterId: row.cover_letter_id ? Number(row.cover_letter_id) : null,
    applicationEmailSubject: row.application_email_subject || '',
    applicationEmailBody: row.application_email_body || '',
    emailMessageId: row.email_message_id || row.gmail_message_id || '',
    gmailMessageId: row.gmail_message_id || row.email_message_id || '',
    gmailThreadId: row.gmail_thread_id || '',
    calendarEventId: row.calendar_event_id ? Number(row.calendar_event_id) : null,
    portalConfirmationId: row.portal_confirmation_id || '',
    applicationChannel: (row.application_channel && row.application_channel !== 'UNKNOWN'
      ? row.application_channel
      : computedDecision?.method || 'MANUAL_REVIEW') as JobApplication['applicationChannel'],
    decisionReason: row.decision_reason || computedDecision?.reason || '',
    submissionConfirmation: row.submission_confirmation || '',
    submissionMethod: row.submission_method || '',
    submissionOutcome: (row.submission_outcome || 'PREPARED') as SubmissionOutcome,
    applicationDestination: row.application_destination || jobRow?.apply_url || '',
    discoveryMethod: row.discovery_method || jobRow?.collection_method || '',
    idempotencyKey: row.idempotency_key || '',
    manualActionReason: row.manual_action_reason || '',
    dateDiscovered: toIso(row.date_discovered),
    dateShortlisted: toIsoNullable(row.date_shortlisted),
    dateApplied: toIsoNullable(row.date_applied),
    appliedAtIso: toIsoNullable(row.applied_at_iso),
    timeZone: row.time_zone || 'UTC',
    lastUpdatedAt: toIso(row.last_updated_at),
    nextFollowUpDate: toIsoNullable(row.next_follow_up_date),
    followUpCount: Number(row.follow_up_count || 0),
    interviewDate: toIsoNullable(row.interview_date),
    offerDate: toIsoNullable(row.offer_date),
    notes: row.notes || '',
    job: mappedJob,
    match: matchRow ? mapMatchRow(matchRow) : null,
    events: eventRows.map((e) => ({
      id: Number(e.id),
      applicationId: Number(e.application_id),
      eventType: e.event_type,
      fromStatus: (e.from_status || null) as ApplicationStatus | null,
      toStatus: (e.to_status || null) as ApplicationStatus | null,
      summary: e.summary,
      metadata: parseJson(e.metadata_json, {}),
      createdAt: toIso(e.created_at),
    })),
  };
}

export async function listApplications(): Promise<JobApplication[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT id FROM applications WHERE user_id = ? ORDER BY last_updated_at DESC, id DESC', [userId]);
  const results: JobApplication[] = [];
  for (const r of rows) {
    const app = await getApplicationById(Number(r.id));
    if (app) results.push(app);
  }
  return results;
}

function mapDocumentRow(row: Record<string, any>): DocumentVersion {
  return {
    id: Number(row.id),
    applicationId: row.application_id ? Number(row.application_id) : null,
    jobId: row.job_id ? Number(row.job_id) : null,
    docType: row.doc_type as DocumentVersion['docType'],
    versionNumber: Number(row.version_number),
    templateName: row.template_name,
    title: row.title,
    contentMarkdown: row.content_markdown,
    keywordsUsed: parseJson(row.keywords_used_json, []),
    contentHash: row.content_hash || '',
    aiProvider: row.ai_provider || '',
    aiModel: row.ai_model || '',
    promptVersion: row.prompt_version || 'v2.0',
    approvalStatus: (row.approval_status || 'DRAFT') as DocumentVersion['approvalStatus'],
    countryStyle: row.country_style || 'SG',
    writingApproach: row.writing_approach || 'STANDARD_PROFESSIONAL',
    parentVersionId: row.parent_version_id ? Number(row.parent_version_id) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at || row.created_at),
  };
}

export async function saveDocumentVersion(input: {
  applicationId?: number | null;
  jobId?: number | null;
  docType: DocumentVersion['docType'];
  templateName: string;
  title: string;
  contentMarkdown: string;
  keywordsUsed: string[];
  aiProvider?: string;
  aiModel?: string;
  promptVersion?: string;
  approvalStatus?: DocumentVersion['approvalStatus'];
  countryStyle?: string;
  writingApproach?: string;
  parentVersionId?: number | null;
}): Promise<DocumentVersion> {
  const userId = getActiveUserId();
  const maxRow = await dbGet(
    'SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM document_versions WHERE user_id = ? AND doc_type = ? AND COALESCE(job_id, 0) = COALESCE(?, 0)',
    [userId, input.docType, input.jobId ?? null]
  );
  const versionNumber = Number(maxRow?.max_ver || 0) + 1;
  const now = new Date().toISOString();
  const contentHash = crypto.createHash('sha256').update(input.contentMarkdown).digest('hex').slice(0, 24);

  const id = await dbInsertAndGetId(
    `INSERT INTO document_versions (
      user_id, application_id, job_id, doc_type, version_number, template_name, title,
      content_markdown, keywords_used_json, content_hash, ai_provider, ai_model,
      prompt_version, approval_status, country_style, writing_approach, parent_version_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.applicationId ?? null,
      input.jobId ?? null,
      input.docType,
      versionNumber,
      input.templateName,
      input.title,
      input.contentMarkdown,
      JSON.stringify(input.keywordsUsed),
      contentHash,
      input.aiProvider || '',
      input.aiModel || '',
      input.promptVersion || 'v2.0',
      input.approvalStatus || 'DRAFT',
      input.countryStyle || 'SG',
      input.writingApproach || 'STANDARD_PROFESSIONAL',
      input.parentVersionId ?? null,
      now,
      now,
    ]
  );

  return (await getDocumentVersionById(id))!;
}

export async function getDocumentVersionById(id: number): Promise<DocumentVersion | null> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM document_versions WHERE id = ? AND user_id = ?', [id, userId]);
  if (!row) return null;
  return mapDocumentRow(row);
}

export async function listDocumentVersions(jobId?: number): Promise<DocumentVersion[]> {
  const userId = getActiveUserId();
  const rows = jobId
    ? await dbAll('SELECT * FROM document_versions WHERE user_id = ? AND job_id = ? ORDER BY created_at DESC, id DESC', [
        userId,
        jobId,
      ])
    : await dbAll('SELECT * FROM document_versions WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]);
  return rows.map(mapDocumentRow);
}

export async function updateDocumentApproval(
  id: number,
  approvalStatus: DocumentVersion['approvalStatus']
): Promise<DocumentVersion> {
  const userId = getActiveUserId();
  await dbRun('UPDATE document_versions SET approval_status = ?, updated_at = ? WHERE id = ? AND user_id = ?', [
    approvalStatus,
    new Date().toISOString(),
    id,
    userId,
  ]);
  const updated = await getDocumentVersionById(id);
  if (!updated) throw new Error('Document not found.');
  return updated;
}

export async function insertUploadedResume(input: Omit<UploadedResumeRecord, 'id' | 'createdAt'>): Promise<UploadedResumeRecord> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  if (input.isPrimaryBase) {
    await dbRun('UPDATE uploaded_resumes SET is_primary_base = ? WHERE user_id = ?', [
      DB_ENGINE === 'postgres' ? false : 0,
      userId,
    ]);
  }
  const id = await dbInsertAndGetId(
    `INSERT INTO uploaded_resumes (
      user_id, original_filename, mime_type, file_size, sha256, storage_path,
      extraction_status, extraction_error, is_primary_base, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.originalFilename,
      input.mimeType,
      input.fileSize,
      input.sha256,
      input.storagePath,
      input.extractionStatus,
      input.extractionError,
      DB_ENGINE === 'postgres' ? input.isPrimaryBase : input.isPrimaryBase ? 1 : 0,
      now,
    ]
  );
  const row = (await dbGet('SELECT * FROM uploaded_resumes WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapUploadedResumeRow(row);
}

function mapUploadedResumeRow(row: Record<string, any>): UploadedResumeRecord {
  return {
    id: Number(row.id),
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    sha256: row.sha256,
    storagePath: row.storage_path,
    extractionStatus: row.extraction_status as UploadedResumeRecord['extractionStatus'],
    extractionError: row.extraction_error || '',
    isPrimaryBase: Boolean(row.is_primary_base),
    createdAt: toIso(row.created_at),
  };
}

export async function listUploadedResumes(): Promise<UploadedResumeRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM uploaded_resumes WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]);
  return rows.map(mapUploadedResumeRow);
}

export async function getUploadedResumeById(id: number): Promise<UploadedResumeRecord | null> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM uploaded_resumes WHERE id = ? AND user_id = ?', [id, userId]);
  return row ? mapUploadedResumeRow(row) : null;
}

export async function insertEmailLog(input: Omit<EmailLog, 'id'>): Promise<EmailLog> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO email_logs (
      user_id, application_id, gmail_message_id, thread_id, direction, sender, recipient,
      subject, snippet, body_text, classification, extracted_json, delivery_status, needs_confirmation, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.applicationId,
      input.gmailMessageId,
      input.threadId,
      input.direction,
      input.sender,
      input.recipient,
      input.subject,
      input.snippet,
      input.bodyText,
      input.classification,
      JSON.stringify(input.extractedData || {}),
      input.deliveryStatus,
      DB_ENGINE === 'postgres' ? Boolean(input.needsConfirmation) : input.needsConfirmation ? 1 : 0,
      input.sentAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM email_logs WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapEmailLogRow(row);
}

export function mapEmailLogRow(row: Record<string, any>): EmailLog {
  return {
    id: Number(row.id),
    applicationId: row.application_id ? Number(row.application_id) : null,
    gmailMessageId: row.gmail_message_id || '',
    threadId: row.thread_id || '',
    direction: row.direction as EmailLog['direction'],
    sender: row.sender || '',
    recipient: row.recipient || '',
    subject: row.subject,
    snippet: row.snippet || '',
    bodyText: row.body_text || '',
    classification: row.classification as EmailLog['classification'],
    extractedData: parseJson(row.extracted_json, {}),
    deliveryStatus: row.delivery_status || '',
    needsConfirmation: Boolean(row.needs_confirmation),
    sentAt: toIso(row.sent_at),
  };
}

export async function listEmailLogs(): Promise<EmailLog[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM email_logs WHERE user_id = ? ORDER BY sent_at DESC, id DESC LIMIT 200', [userId]);
  return rows.map(mapEmailLogRow);
}

export async function insertCalendarEvent(input: Omit<CalendarEventRecord, 'id' | 'createdAt'>): Promise<CalendarEventRecord> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  const id = await dbInsertAndGetId(
    `INSERT INTO calendar_events (
      user_id, application_id, google_event_id, event_kind, company, job_title,
      interview_type, start_iso, end_iso, time_zone, meeting_link,
      recruiter_email, attendees_json, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.applicationId,
      input.googleEventId,
      input.eventKind,
      input.company,
      input.jobTitle,
      input.interviewType,
      input.startIso,
      input.endIso,
      input.timeZone,
      input.meetingLink,
      input.recruiterEmail,
      JSON.stringify(input.attendees || []),
      input.status,
      now,
    ]
  );
  const row = (await dbGet('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapCalendarEventRow(row);
}

export function mapCalendarEventRow(row: Record<string, any>): CalendarEventRecord {
  return {
    id: Number(row.id),
    applicationId: row.application_id ? Number(row.application_id) : null,
    googleEventId: row.google_event_id || '',
    eventKind: row.event_kind as CalendarEventRecord['eventKind'],
    company: row.company,
    jobTitle: row.job_title,
    interviewType: row.interview_type || 'Video Call',
    startIso: toIso(row.start_iso),
    endIso: toIso(row.end_iso),
    timeZone: row.time_zone || 'UTC',
    meetingLink: row.meeting_link || '',
    recruiterEmail: row.recruiter_email || '',
    attendees: parseJson(row.attendees_json, []),
    status: row.status as CalendarEventRecord['status'],
    createdAt: toIso(row.created_at),
  };
}

export async function listCalendarEvents(): Promise<CalendarEventRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM calendar_events WHERE user_id = ? ORDER BY start_iso ASC, id DESC', [userId]);
  return rows.map(mapCalendarEventRow);
}

export async function listSchedules(): Promise<AutomationSchedule[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM automation_schedules WHERE user_id = ? ORDER BY id ASC', [userId]);
  return rows.map((r) => ({
    id: Number(r.id),
    taskKey: r.task_key,
    label: r.label,
    intervalMinutes: Number(r.interval_minutes),
    timeZone: r.time_zone || 'UTC',
    enabled: Boolean(r.enabled),
    lastRunAt: toIsoNullable(r.last_run_at),
    nextRunAt: toIsoNullable(r.next_run_at),
    lastStatus: r.last_status || 'IDLE',
    lastSummary: r.last_summary || '',
    retryCount: Number(r.retry_count || 0),
    maxRetries: Number(r.max_retries || 3),
  }));
}

export async function logError(
  category: string,
  source: string,
  message: string,
  details: Record<string, unknown> = {},
  retryable = true
): Promise<ErrorLogRecord> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  const id = await dbInsertAndGetId(
    `INSERT INTO error_logs (user_id, category, source, message, details_json, retryable, resolved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      category,
      source,
      message,
      JSON.stringify(details),
      DB_ENGINE === 'postgres' ? retryable : retryable ? 1 : 0,
      DB_ENGINE === 'postgres' ? false : 0,
      now,
    ]
  );
  const row = (await dbGet('SELECT * FROM error_logs WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    category: row.category,
    source: row.source,
    message: row.message,
    details: parseJson(row.details_json, {}),
    retryable: Boolean(row.retryable),
    resolved: Boolean(row.resolved),
    createdAt: toIso(row.created_at),
  };
}

export async function listErrorLogs(): Promise<ErrorLogRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM error_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100', [userId]);
  return rows.map((row) => ({
    id: Number(row.id),
    category: row.category,
    source: row.source,
    message: row.message,
    details: parseJson(row.details_json, {}),
    retryable: Boolean(row.retryable),
    resolved: Boolean(row.resolved),
    createdAt: toIso(row.created_at),
  }));
}

export async function resolveErrorLog(id: number): Promise<void> {
  const userId = getActiveUserId();
  await dbRun('UPDATE error_logs SET resolved = ? WHERE id = ? AND user_id = ?', [
    DB_ENGINE === 'postgres' ? true : 1,
    id,
    userId,
  ]);
}

export async function recordApifyRun(
  input: Omit<ApifyRunRecord, 'id'> & { inputConfig?: Record<string, unknown> }
): Promise<ApifyRunRecord> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO apify_runs (
      user_id, actor_id, actor_version, run_id, dataset_id, target_country, source_domain,
      input_config_json, status, items_fetched, valid_jobs, jobs_saved,
      duplicates_skipped, rejected_records, usage_usd, error_message, started_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.actorId,
      input.actorVersion || '',
      input.runId,
      input.datasetId || '',
      input.targetCountry || '',
      input.sourceDomain || '',
      JSON.stringify(input.inputConfig || {}),
      input.status,
      input.itemsFetched,
      input.validJobs ?? 0,
      input.jobsSaved,
      input.duplicatesSkipped,
      input.rejectedRecords ?? 0,
      input.usageUsd,
      input.errorMessage,
      input.startedAt,
      input.finishedAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM apify_runs WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapApifyRunRow(row);
}

function mapApifyRunRow(row: Record<string, any>): ApifyRunRecord {
  return {
    id: Number(row.id),
    actorId: row.actor_id,
    actorVersion: row.actor_version || '',
    runId: row.run_id,
    datasetId: row.dataset_id || '',
    targetCountry: row.target_country || '',
    sourceDomain: row.source_domain || '',
    status: row.status,
    itemsFetched: Number(row.items_fetched),
    validJobs: Number(row.valid_jobs || 0),
    jobsSaved: Number(row.jobs_saved),
    duplicatesSkipped: Number(row.duplicates_skipped),
    rejectedRecords: Number(row.rejected_records || 0),
    usageUsd: row.usage_usd !== null ? Number(row.usage_usd) : null,
    errorMessage: row.error_message,
    startedAt: toIso(row.started_at),
    finishedAt: toIsoNullable(row.finished_at),
  };
}

export async function listApifyRuns(): Promise<ApifyRunRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM apify_runs WHERE user_id = ? ORDER BY started_at DESC, id DESC LIMIT 30', [userId]);
  return rows.map(mapApifyRunRow);
}

export async function recordGmailSyncRun(input: Omit<GmailSyncRunRecord, 'id'>): Promise<GmailSyncRunRecord> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO gmail_sync_runs (user_id, emails_scanned, alerts_detected, jobs_extracted, jobs_saved, duplicates_ignored, outside_market_count, failed_count, error_message, synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.emailsScanned,
      input.alertsDetected,
      input.jobsExtracted,
      input.jobsSaved,
      input.duplicatesIgnored,
      input.outsideMarketCount,
      input.failedCount,
      input.errorMessage,
      input.syncedAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM gmail_sync_runs WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    emailsScanned: Number(row.emails_scanned),
    alertsDetected: Number(row.alerts_detected),
    jobsExtracted: Number(row.jobs_extracted),
    jobsSaved: Number(row.jobs_saved),
    duplicatesIgnored: Number(row.duplicates_ignored),
    outsideMarketCount: Number(row.outside_market_count),
    failedCount: Number(row.failed_count),
    errorMessage: row.error_message,
    syncedAt: toIso(row.synced_at),
  };
}

export async function listGmailSyncRuns(): Promise<GmailSyncRunRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM gmail_sync_runs WHERE user_id = ? ORDER BY synced_at DESC, id DESC LIMIT 25', [userId]);
  return rows.map((row) => ({
    id: Number(row.id),
    emailsScanned: Number(row.emails_scanned),
    alertsDetected: Number(row.alerts_detected),
    jobsExtracted: Number(row.jobs_extracted),
    jobsSaved: Number(row.jobs_saved),
    duplicatesIgnored: Number(row.duplicates_ignored),
    outsideMarketCount: Number(row.outside_market_count),
    failedCount: Number(row.failed_count),
    errorMessage: row.error_message,
    syncedAt: toIso(row.synced_at),
  }));
}

export async function recordWorkspaceAudit(input: Omit<WorkspaceAuditLog, 'id' | 'createdAt'>): Promise<void> {
  const userId = getActiveUserId();
  await dbRun(
    `INSERT INTO workspace_audit_logs (user_id, user_email, service, action, target_id, target_label, success, response_summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.userEmail,
      input.service,
      input.action,
      input.targetId,
      input.targetLabel,
      DB_ENGINE === 'postgres' ? input.success : input.success ? 1 : 0,
      input.responseSummary,
      new Date().toISOString(),
    ]
  );
}

export async function listWorkspaceAuditLogs(): Promise<WorkspaceAuditLog[]> {
  const userId = getActiveUserId();
  const rows = await dbAll(
    'SELECT * FROM workspace_audit_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100',
    [userId]
  );
  return rows.map((row) => ({
    id: Number(row.id),
    userEmail: row.user_email,
    service: row.service as WorkspaceAuditLog['service'],
    action: row.action,
    targetId: row.target_id,
    targetLabel: row.target_label,
    success: Boolean(row.success),
    responseSummary: row.response_summary,
    createdAt: toIso(row.created_at),
  }));
}

export async function computeDashboardAnalytics(): Promise<DashboardAnalytics> {
  const userId = getActiveUserId();
  const settings = await getAutomationSettings();
  const allJobs = await listJobsWithMatches();
  const jobs = settings.productionMode
    ? allJobs.filter((j) => j.submissionMethod !== 'SAFE_TEST_ADAPTER' && j.collectionMethod !== 'SAFE_TEST_ADAPTER')
    : allJobs;
  const allApps = await listApplications();
  const apps = settings.productionMode
    ? allApps.filter((a) => a.job?.submissionMethod !== 'SAFE_TEST_ADAPTER' && a.job?.collectionMethod !== 'SAFE_TEST_ADAPTER')
    : allApps;
  const calendar = await listCalendarEvents();
  const gmailRuns = await listGmailSyncRuns();
  const credRows = await dbAll('SELECT provider, last_test_status, enabled FROM encrypted_credentials WHERE user_id = ?', [
    userId,
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);

  const matchingJobs = jobs.filter((j) => j.match && j.match.overallScore >= settings.minMatchScore).length;
  const submittedStatuses: ApplicationStatus[] = [
    'AUTO_SUBMITTED',
    'APPLIED_CONFIRMED',
    'AWAITING_RECRUITER_RESPONSE',
    'RECRUITER_RESPONDED',
    'INTERVIEW_SCHEDULED',
    'INTERVIEW_COMPLETED',
    'OFFER_RECEIVED',
  ];

  const kpis = {
    totalJobsDiscovered: jobs.length,
    matchingJobs,
    shortlistedJobs: apps.filter((a) => a.status === 'SHORTLISTED').length,
    applicationsPrepared: apps.filter((a) => a.status === 'APPLICATION_PREPARED' || a.status === 'READY_TO_APPLY').length,
    applicationsSubmitted: apps.filter((a) => submittedStatuses.includes(a.status)).length,
    confirmedApplications: apps.filter((a) => a.status === 'APPLIED_CONFIRMED' || Boolean(a.submissionConfirmation)).length,
    awaitingResponse: apps.filter((a) => ['AWAITING_RECRUITER_RESPONSE', 'APPLIED_CONFIRMED', 'AUTO_SUBMITTED'].includes(a.status)).length,
    recruiterResponses: apps.filter((a) => a.status === 'RECRUITER_RESPONDED').length,
    interviewsScheduled: apps.filter((a) => a.status === 'INTERVIEW_SCHEDULED' || a.status === 'INTERVIEW_COMPLETED').length,
    offersReceived: apps.filter((a) => a.status === 'OFFER_RECEIVED').length,
    rejections: apps.filter((a) => a.status === 'REJECTED').length,
    pendingFollowUps: apps.filter(
      (a) =>
        a.nextFollowUpDate &&
        a.nextFollowUpDate <= today &&
        ['APPLIED_CONFIRMED', 'AWAITING_RECRUITER_RESPONSE', 'AUTO_SUBMITTED'].includes(a.status)
    ).length,
    failedApplications: apps.filter((a) => a.status === 'APPLICATION_FAILED').length,
    manualExceptions: apps.filter((a) => a.status === 'MANUAL_ACTION_REQUIRED').length,
    dailySubmittedCount: apps.filter((a) => a.dateApplied === today).length,
    weeklySubmittedCount: apps.filter((a) => a.dateApplied && a.dateApplied >= sevenDaysAgo).length,
  };

  const targetCountries: Array<{ code: TargetCountryCode; name: string; currency: MarketConfig['currency'] }> = [
    { code: 'IN', name: 'India', currency: 'INR' },
    { code: 'MY', name: 'Malaysia', currency: 'MYR' },
    { code: 'SG', name: 'Singapore', currency: 'SGD' },
    { code: 'AU', name: 'Australia', currency: 'AUD' },
  ];

  const countryMetrics = targetCountries.map((c) => {
    const cJobs = jobs.filter((j) => j.countryCode === c.code || j.remoteEligibleCountries.includes(c.code));
    const cMatched = cJobs.filter((j) => j.match && j.match.overallScore >= settings.minMatchScore);
    const cScored = cJobs.filter((j) => j.match !== null);
    const cApps = apps.filter((a) => a.job?.countryCode === c.code);
    const cInterviews = cApps.filter((a) => ['INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'].includes(a.status));
    return {
      countryCode: c.code,
      countryName: c.name,
      currency: c.currency,
      jobsDiscovered: cJobs.length,
      matchingJobs: cMatched.length,
      applicationsCount: cApps.length,
      interviewsCount: cInterviews.length,
      avgMatchScore: cScored.length
        ? Math.round(cScored.reduce((acc, j) => acc + (j.match?.overallScore || 0), 0) / cScored.length)
        : 0,
    };
  });

  const todayRuns = gmailRuns.filter((r) => r.syncedAt.startsWith(today));
  const gmailAlertStats = {
    totalRuns: gmailRuns.length,
    emailsScannedToday: todayRuns.reduce((s, r) => s + r.emailsScanned, 0),
    alertsDetectedToday: todayRuns.reduce((s, r) => s + r.alertsDetected, 0),
    jobsSavedToday: todayRuns.reduce((s, r) => s + r.jobsSaved, 0),
    lastSyncAt: gmailRuns[0]?.syncedAt || settings.gmailAlerts.lastSyncAt,
  };

  const providerHealth = {
    availableCount: settings.enabledProviders.length,
    configuredKeysCount: credRows.filter((c) => c.enabled !== 0 && c.enabled !== false).length,
    failedCount: credRows.filter((c) => c.last_test_status === 'FAILED').length,
  };

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyTrend: DashboardAnalytics['monthlyTrend'] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyTrend.push({
      month: monthNames[d.getMonth()],
      discovered: jobs.filter((j) => j.discoveredAt.startsWith(key)).length,
      applied: apps.filter((a) => (a.dateApplied || '').startsWith(key)).length,
      interviews: apps.filter((a) => (a.interviewDate || '').startsWith(key)).length,
    });
  }

  const weeklyTrend: DashboardAnalytics['weeklyTrend'] = [];
  for (let w = 3; w >= 0; w--) {
    const start = new Date(Date.now() - (w + 1) * 7 * 86400_000).toISOString().slice(0, 10);
    const end = new Date(Date.now() - w * 7 * 86400_000).toISOString().slice(0, 10);
    weeklyTrend.push({
      week: `W${4 - w}`,
      applied: apps.filter((a) => a.dateApplied && a.dateApplied >= start && a.dateApplied <= end).length,
      responses: apps.filter(
        (a) =>
          ['RECRUITER_RESPONDED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED'].includes(a.status) &&
          a.lastUpdatedAt.slice(0, 10) >= start &&
          a.lastUpdatedAt.slice(0, 10) <= end
      ).length,
    });
  }

  const matched = jobs.filter((j) => j.match !== null);
  const totalMatched = matched.length || 1;
  const buckets = [
    { bucket: '90-100', label: 'Excellent', min: 90, max: 100, color: '#FF7A45' },
    { bucket: '80-89', label: 'Strong', min: 80, max: 89, color: '#D946EF' },
    { bucket: '70-79', label: 'Possible', min: 70, max: 79, color: '#4ADE80' },
    { bucket: '<70', label: 'Below 70', min: 0, max: 69, color: '#38BDF8' },
  ];
  const scoreDistribution = buckets.map((b) => {
    const count = matched.filter((j) => j.match!.overallScore >= b.min && j.match!.overallScore <= b.max).length;
    return {
      bucket: b.bucket,
      label: b.label,
      count,
      percentage: matched.length ? Math.round((count / totalMatched) * 100) : 0,
      color: b.color,
    };
  });

  const positiveCount = apps.filter((a) =>
    ['RECRUITER_RESPONDED', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'].includes(a.status)
  ).length;
  const awaitingCount = apps.filter((a) =>
    [
      'NEW',
      'MATCHED',
      'SHORTLISTED',
      'APPLICATION_PREPARED',
      'READY_TO_APPLY',
      'AUTO_SUBMITTED',
      'APPLIED_CONFIRMED',
      'AWAITING_RECRUITER_RESPONSE',
    ].includes(a.status)
  ).length;
  const declinedCount = apps.filter((a) => ['REJECTED', 'WITHDRAWN', 'APPLICATION_FAILED'].includes(a.status)).length;
  const totalOutcomes = positiveCount + awaitingCount + declinedCount;
  const outcomesBreakdown = totalOutcomes
    ? {
        positivePct: Math.round((positiveCount / totalOutcomes) * 100),
        awaitingPct: Math.round((awaitingCount / totalOutcomes) * 100),
        declinedPct: Math.max(
          0,
          100 - Math.round((positiveCount / totalOutcomes) * 100) - Math.round((awaitingCount / totalOutcomes) * 100)
        ),
        totalTracked: totalOutcomes,
      }
    : { positivePct: 0, awaitingPct: 0, declinedPct: 0, totalTracked: 0 };

  const sourceMap = new Map<string, { discovered: number; matched: number; applied: number; scoreSum: number; scoreCount: number }>();
  for (const j of jobs) {
    const entry = sourceMap.get(j.source) || { discovered: 0, matched: 0, applied: 0, scoreSum: 0, scoreCount: 0 };
    entry.discovered += 1;
    if (j.match) {
      entry.scoreSum += j.match.overallScore;
      entry.scoreCount += 1;
      if (j.match.overallScore >= settings.minMatchScore) entry.matched += 1;
    }
    if (j.applicationStatus && submittedStatuses.includes(j.applicationStatus)) {
      entry.applied += 1;
    }
    sourceMap.set(j.source, entry);
  }
  const sourcePerformance = Array.from(sourceMap.entries()).map(([source, s]) => ({
    source,
    discovered: s.discovered,
    matched: s.matched,
    applied: s.applied,
    avgScore: s.scoreCount ? Math.round(s.scoreSum / s.scoreCount) : 0,
    conversionPct: s.discovered ? Math.round((s.applied / s.discovered) * 100) : 0,
  }));

  const companyMap = new Map<string, { count: number; latestStatus: ApplicationStatus }>();
  for (const a of apps) {
    const company = a.job?.company || 'Unknown';
    const prev = companyMap.get(company);
    companyMap.set(company, { count: (prev?.count || 0) + 1, latestStatus: a.status });
  }
  const companyApplications = Array.from(companyMap.entries())
    .map(([company, val]) => ({ company, ...val }))
    .slice(0, 8);

  const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const heatmapGrid: number[][] = Array.from({ length: 7 }, () => Array(8).fill(0));
  const eventRows = await dbAll('SELECT created_at FROM application_events WHERE user_id = ? ORDER BY id DESC LIMIT 500', [userId]);
  for (const ev of eventRows) {
    const dt = new Date(toIso(ev.created_at));
    if (!Number.isNaN(dt.getTime())) {
      const dayIdx = dt.getDay();
      const slotIdx = Math.min(7, Math.floor(dt.getHours() / 3));
      heatmapGrid[dayIdx][slotIdx] += 1;
    }
  }
  const activityHeatmap = dayLabels.map((day, idx) => ({
    day,
    slots: heatmapGrid[idx],
  }));

  const recentEventsRows = await dbAll(
    'SELECT * FROM application_events WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 12',
    [userId]
  );
  const recentActivity: ApplicationEvent[] = recentEventsRows.map((e) => ({
    id: Number(e.id),
    applicationId: Number(e.application_id),
    eventType: e.event_type,
    fromStatus: (e.from_status || null) as ApplicationStatus | null,
    toStatus: (e.to_status || null) as ApplicationStatus | null,
    summary: e.summary,
    metadata: parseJson(e.metadata_json, {}),
    createdAt: toIso(e.created_at),
  }));

  const upcomingFollowUps = apps
    .filter((a) => Boolean(a.nextFollowUpDate))
    .map((a) => ({
      applicationId: a.id,
      jobTitle: a.job?.title || 'Role',
      company: a.job?.company || 'Company',
      nextFollowUpDate: a.nextFollowUpDate!,
      followUpCount: a.followUpCount,
    }))
    .slice(0, 6);

  return {
    kpis,
    countryMetrics,
    gmailAlertStats,
    providerHealth,
    monthlyTrend,
    weeklyTrend,
    scoreDistribution,
    outcomesBreakdown,
    sourcePerformance,
    companyApplications,
    activityHeatmap,
    recentActivity,
    upcomingFollowUps,
    upcomingInterviews: calendar.filter((c) => c.status !== 'CANCELLED').slice(0, 8),
  };
}

export async function recordJobSourceRun(input: Omit<JobSourceRunRecord, 'id'>): Promise<JobSourceRunRecord> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO job_source_runs (
      user_id, provider_id, original_source, collection_method, target_country, query_summary,
      status, requests_made, retrieved_count, saved_count, duplicate_count,
      expired_count, rejected_count, estimated_cost_usd, error_message, started_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.providerId,
      input.originalSource,
      input.collectionMethod,
      input.targetCountry,
      input.querySummary,
      input.status,
      input.requestsMade,
      input.retrievedCount,
      input.savedCount,
      input.duplicateCount,
      input.expiredCount,
      input.rejectedCount,
      input.estimatedCostUsd,
      input.errorMessage,
      input.startedAt,
      input.finishedAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM job_source_runs WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapSourceRunRow(row);
}

function mapSourceRunRow(row: Record<string, any>): JobSourceRunRecord {
  return {
    id: Number(row.id),
    providerId: row.provider_id,
    originalSource: row.original_source || '',
    collectionMethod: (row.collection_method || 'OFFICIAL_API') as CollectionMethod,
    targetCountry: row.target_country || '',
    querySummary: row.query_summary || '',
    status: row.status || 'OK',
    requestsMade: Number(row.requests_made || 0),
    retrievedCount: Number(row.retrieved_count || 0),
    savedCount: Number(row.saved_count || 0),
    duplicateCount: Number(row.duplicate_count || 0),
    expiredCount: Number(row.expired_count || 0),
    rejectedCount: Number(row.rejected_count || 0),
    estimatedCostUsd: Number(row.estimated_cost_usd || 0),
    errorMessage: row.error_message || '',
    startedAt: toIso(row.started_at),
    finishedAt: toIsoNullable(row.finished_at),
  };
}

export async function listJobSourceRuns(limit = 50): Promise<JobSourceRunRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM job_source_runs WHERE user_id = ? ORDER BY started_at DESC, id DESC LIMIT ?', [
    userId,
    limit,
  ]);
  return rows.map(mapSourceRunRow);
}

export async function recordRawJobRecord(input: {
  technicalProvider: string;
  collectionMethod: CollectionMethod;
  originalSource: string;
  sourceRunId?: number | null;
  externalId: string;
  payload: unknown;
}): Promise<number> {
  const userId = getActiveUserId();
  const payloadStr = JSON.stringify(input.payload || {});
  const payloadHash = crypto.createHash('sha256').update(payloadStr).digest('hex').slice(0, 32);
  return dbInsertAndGetId(
    `INSERT INTO raw_job_records (
      user_id, technical_provider, collection_method, original_source, source_run_id, external_id, payload_json, payload_hash, ingested_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.technicalProvider,
      input.collectionMethod,
      input.originalSource,
      input.sourceRunId ?? null,
      input.externalId || '',
      payloadStr.slice(0, 50000),
      payloadHash,
      new Date().toISOString(),
    ]
  );
}

export async function recordJobSourceObservation(input: Omit<JobSourceObservation, 'id'>): Promise<JobSourceObservation> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO job_source_observations (
      user_id, job_id, raw_record_id, source_run_id, original_source, collection_method,
      technical_provider, original_url, apply_url, search_query, country_code,
      confidence_score, merge_reason, observed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.jobId,
      input.rawRecordId ?? null,
      input.sourceRunId ?? null,
      input.originalSource,
      input.collectionMethod,
      input.technicalProvider,
      input.originalUrl,
      input.applyUrl,
      input.searchQuery,
      input.countryCode,
      input.confidenceScore,
      input.mergeReason,
      input.observedAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM job_source_observations WHERE id = ? AND user_id = ?', [id, userId]))!;
  return mapObservationRow(row);
}

function mapObservationRow(row: Record<string, any>): JobSourceObservation {
  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    rawRecordId: row.raw_record_id ? Number(row.raw_record_id) : null,
    sourceRunId: row.source_run_id ? Number(row.source_run_id) : null,
    originalSource: row.original_source,
    collectionMethod: row.collection_method as CollectionMethod,
    technicalProvider: row.technical_provider,
    originalUrl: row.original_url || '',
    applyUrl: row.apply_url || '',
    searchQuery: row.search_query || '',
    countryCode: row.country_code || '',
    confidenceScore: Number(row.confidence_score || 1),
    mergeReason: row.merge_reason || '',
    observedAt: toIso(row.observed_at),
  };
}

export async function listJobSourceObservations(jobId?: number): Promise<JobSourceObservation[]> {
  const userId = getActiveUserId();
  const rows = jobId
    ? await dbAll('SELECT * FROM job_source_observations WHERE user_id = ? AND job_id = ? ORDER BY observed_at DESC, id DESC', [
        userId,
        jobId,
      ])
    : await dbAll('SELECT * FROM job_source_observations WHERE user_id = ? ORDER BY observed_at DESC, id DESC LIMIT 200', [
        userId,
      ]);
  return rows.map(mapObservationRow);
}

export async function recordMergeCandidate(input: {
  primaryJobId: number;
  duplicateJobId: number;
  confidenceScore: number;
  matchSignals: string[];
}): Promise<void> {
  const userId = getActiveUserId();
  const existing = await dbGet(
    'SELECT id FROM job_merge_candidates WHERE user_id = ? AND ((primary_job_id = ? AND duplicate_job_id = ?) OR (primary_job_id = ? AND duplicate_job_id = ?))',
    [userId, input.primaryJobId, input.duplicateJobId, input.duplicateJobId, input.primaryJobId]
  );
  if (existing) return;
  await dbRun(
    `INSERT INTO job_merge_candidates (user_id, primary_job_id, duplicate_job_id, confidence_score, match_signals_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'PENDING_REVIEW', ?)`,
    [
      userId,
      input.primaryJobId,
      input.duplicateJobId,
      input.confidenceScore,
      JSON.stringify(input.matchSignals),
      new Date().toISOString(),
    ]
  );
}

export async function listMergeCandidates(): Promise<JobMergeCandidate[]> {
  const userId = getActiveUserId();
  const rows = await dbAll(
    `SELECT c.*, j1.title AS primary_title, j1.company AS primary_company,
            j2.title AS duplicate_title, j2.company AS duplicate_company
     FROM job_merge_candidates c
     LEFT JOIN jobs j1 ON j1.id = c.primary_job_id
     LEFT JOIN jobs j2 ON j2.id = c.duplicate_job_id
     WHERE c.user_id = ?
     ORDER BY c.created_at DESC, c.id DESC LIMIT 50`,
    [userId]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    primaryJobId: Number(r.primary_job_id),
    duplicateJobId: Number(r.duplicate_job_id),
    primaryTitle: r.primary_title || '',
    primaryCompany: r.primary_company || '',
    duplicateTitle: r.duplicate_title || '',
    duplicateCompany: r.duplicate_company || '',
    confidenceScore: Number(r.confidence_score || 0.65),
    matchSignals: parseJson(r.match_signals_json, []),
    status: r.status as JobMergeCandidate['status'],
    createdAt: toIso(r.created_at),
  }));
}

export async function resolveMergeCandidate(candidateId: number, decision: 'MERGED' | 'KEPT_SEPARATE'): Promise<void> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM job_merge_candidates WHERE id = ? AND user_id = ?', [candidateId, userId]);
  if (!row) throw new Error('Merge candidate not found.');
  const now = new Date().toISOString();

  if (decision === 'MERGED') {
    const primaryId = Number(row.primary_job_id);
    const dupId = Number(row.duplicate_job_id);
    await dbRun('UPDATE job_source_observations SET job_id = ?, merge_reason = ? WHERE job_id = ? AND user_id = ?', [
      primaryId,
      'User-confirmed manual duplicate merge',
      dupId,
      userId,
    ]);
    await dbRun('UPDATE jobs SET source_count = source_count + 1 WHERE id = ? AND user_id = ?', [primaryId, userId]);
    const dupApp = await dbGet('SELECT id FROM applications WHERE job_id = ? AND user_id = ?', [dupId, userId]);
    if (!dupApp) {
      await dbRun('UPDATE jobs SET is_open = ?, freshness_status = ? WHERE id = ? AND user_id = ?', [
        DB_ENGINE === 'postgres' ? false : 0,
        'CLOSED',
        dupId,
        userId,
      ]);
    }
  }

  await dbRun('UPDATE job_merge_candidates SET status = ?, resolved_at = ? WHERE id = ? AND user_id = ?', [
    decision,
    now,
    candidateId,
    userId,
  ]);
}

export async function recordShortlistDecision(input: Omit<ShortlistDecisionRecord, 'id' | 'createdAt'>): Promise<void> {
  const userId = getActiveUserId();
  await dbRun(
    `INSERT INTO shortlist_decisions (user_id, job_id, match_id, shortlist_tier, decision_status, threshold_used, reason, decided_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.jobId,
      input.matchId ?? null,
      input.shortlistTier,
      input.decisionStatus,
      input.thresholdUsed,
      input.reason,
      input.decidedBy,
      new Date().toISOString(),
    ]
  );
}

export async function recordApplicationAttempt(input: Omit<ApplicationAttemptRecord, 'id'>): Promise<ApplicationAttemptRecord> {
  const userId = getActiveUserId();
  const id = await dbInsertAndGetId(
    `INSERT INTO application_attempts (
      user_id, application_id, idempotency_key, submission_method, submission_outcome,
      external_reference, request_summary, response_summary, error_message, started_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.applicationId,
      input.idempotencyKey,
      input.submissionMethod,
      input.submissionOutcome,
      input.externalReference,
      input.requestSummary,
      input.responseSummary,
      input.errorMessage,
      input.startedAt,
      input.finishedAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM application_attempts WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    applicationId: Number(row.application_id),
    idempotencyKey: row.idempotency_key,
    submissionMethod: row.submission_method,
    submissionOutcome: row.submission_outcome as SubmissionOutcome,
    externalReference: row.external_reference || '',
    requestSummary: row.request_summary || '',
    responseSummary: row.response_summary || '',
    errorMessage: row.error_message || '',
    startedAt: toIso(row.started_at),
    finishedAt: toIsoNullable(row.finished_at),
  };
}

export async function updateApplicationAttempt(
  id: number,
  patch: Partial<{
    submissionOutcome: SubmissionOutcome;
    externalReference: string;
    responseSummary: string;
    errorMessage: string;
    finishedAt: string;
  }>
): Promise<void> {
  const userId = getActiveUserId();
  await dbRun(
    `UPDATE application_attempts SET
      submission_outcome = COALESCE(?, submission_outcome),
      external_reference = COALESCE(?, external_reference),
      response_summary = COALESCE(?, response_summary),
      error_message = COALESCE(?, error_message),
      finished_at = COALESCE(?, finished_at)
     WHERE id = ? AND user_id = ?`,
    [
      patch.submissionOutcome ?? null,
      patch.externalReference ?? null,
      patch.responseSummary ?? null,
      patch.errorMessage ?? null,
      patch.finishedAt ?? new Date().toISOString(),
      id,
      userId,
    ]
  );
}

export async function listApplicationAttempts(applicationId?: number): Promise<ApplicationAttemptRecord[]> {
  const userId = getActiveUserId();
  const rows = applicationId
    ? await dbAll('SELECT * FROM application_attempts WHERE user_id = ? AND application_id = ? ORDER BY started_at DESC', [
        userId,
        applicationId,
      ])
    : await dbAll('SELECT * FROM application_attempts WHERE user_id = ? ORDER BY started_at DESC LIMIT 100', [userId]);
  return rows.map((row) => ({
    id: Number(row.id),
    applicationId: Number(row.application_id),
    idempotencyKey: row.idempotency_key,
    submissionMethod: row.submission_method,
    submissionOutcome: row.submission_outcome as SubmissionOutcome,
    externalReference: row.external_reference || '',
    requestSummary: row.request_summary || '',
    responseSummary: row.response_summary || '',
    errorMessage: row.error_message || '',
    startedAt: toIso(row.started_at),
    finishedAt: toIsoNullable(row.finished_at),
  }));
}

export async function recordAIUsage(input: Omit<AIUsageLog, 'id' | 'createdAt'>): Promise<void> {
  const userId = getActiveUserId();
  await dbRun(
    `INSERT INTO ai_usage_logs (
      user_id, provider, model, task_type, input_tokens, output_tokens, total_tokens,
      estimated_cost_usd, cached, status, latency_ms, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.provider,
      input.model,
      input.taskType,
      input.inputTokens,
      input.outputTokens,
      input.totalTokens,
      input.estimatedCostUsd,
      DB_ENGINE === 'postgres' ? input.cached : input.cached ? 1 : 0,
      input.status,
      input.latencyMs,
      input.errorMessage || '',
      new Date().toISOString(),
    ]
  );
}

export async function getAIUsageSummary(): Promise<AIUsageSummary> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM ai_usage_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 250', [
    userId,
  ]);
  const logs: AIUsageLog[] = rows.map((r) => ({
    id: Number(r.id),
    provider: r.provider as AIProviderId,
    model: r.model,
    taskType: r.task_type,
    inputTokens: Number(r.input_tokens || 0),
    outputTokens: Number(r.output_tokens || 0),
    totalTokens: Number(r.total_tokens || 0),
    estimatedCostUsd: Number(r.estimated_cost_usd || 0),
    cached: Boolean(r.cached),
    status: r.status as AIUsageLog['status'],
    latencyMs: Number(r.latency_ms || 0),
    errorMessage: r.error_message || '',
    createdAt: toIso(r.created_at),
  }));

  const byProvMap = new Map<string, { provider: string; calls: number; tokens: number; costUsd: number }>();
  for (const l of logs) {
    const cur = byProvMap.get(l.provider) || { provider: l.provider, calls: 0, tokens: 0, costUsd: 0 };
    cur.calls += 1;
    cur.tokens += l.totalTokens;
    cur.costUsd = Number((cur.costUsd + l.estimatedCostUsd).toFixed(6));
    byProvMap.set(l.provider, cur);
  }

  return {
    totalCalls: logs.length,
    cacheHits: logs.filter((l) => l.cached || l.status === 'CACHE_HIT').length,
    failedCalls: logs.filter((l) => l.status === 'FAILED').length,
    totalTokens: logs.reduce((acc, l) => acc + l.totalTokens, 0),
    totalEstimatedCostUsd: Number(logs.reduce((acc, l) => acc + l.estimatedCostUsd, 0).toFixed(6)),
    byProvider: Array.from(byProvMap.values()),
    recentLogs: logs.slice(0, 25),
  };
}

export async function getCachedAIResponse(cacheKey: string): Promise<string | null> {
  const row = await dbGet<{ response_json: unknown; expires_at: unknown }>(
    'SELECT response_json, expires_at FROM ai_analysis_cache WHERE cache_key = ?',
    [cacheKey]
  );
  if (!row) return null;
  const exp = toIsoNullable(row.expires_at);
  if (exp && exp < new Date().toISOString()) {
    await dbRun('DELETE FROM ai_analysis_cache WHERE cache_key = ?', [cacheKey]);
    return null;
  }
  return typeof row.response_json === 'string' ? row.response_json : JSON.stringify(row.response_json);
}

export async function setCachedAIResponse(params: {
  cacheKey: string;
  provider: string;
  model: string;
  taskType: string;
  responseJson: string;
  ttlHours?: number;
}): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (params.ttlHours || 72) * 3600_000).toISOString();
  await dbRun(
    `INSERT INTO ai_analysis_cache (cache_key, provider, model, task_type, response_json, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       response_json = excluded.response_json,
       created_at = excluded.created_at,
       expires_at = excluded.expires_at`,
    [params.cacheKey, params.provider, params.model, params.taskType, params.responseJson, now.toISOString(), expiresAt]
  );
}

export async function recordDriveDocumentLink(
  input: Omit<DriveDocumentLink, 'id' | 'syncedAt'>
): Promise<DriveDocumentLink> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  const id = await dbInsertAndGetId(
    `INSERT INTO drive_document_links (
      user_id, document_version_id, application_id, drive_file_id, google_doc_id, file_name, mime_type, folder_id, web_view_link, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.documentVersionId ?? null,
      input.applicationId ?? null,
      input.driveFileId,
      input.googleDocId,
      input.fileName,
      input.mimeType,
      input.folderId,
      input.webViewLink,
      now,
    ]
  );
  const row = (await dbGet('SELECT * FROM drive_document_links WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    documentVersionId: row.document_version_id ? Number(row.document_version_id) : null,
    applicationId: row.application_id ? Number(row.application_id) : null,
    driveFileId: row.drive_file_id || '',
    googleDocId: row.google_doc_id || '',
    fileName: row.file_name,
    mimeType: row.mime_type || '',
    folderId: row.folder_id || '',
    webViewLink: row.web_view_link || '',
    syncedAt: toIso(row.synced_at),
  };
}

export async function listDriveDocumentLinks(): Promise<DriveDocumentLink[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM drive_document_links WHERE user_id = ? ORDER BY synced_at DESC, id DESC LIMIT 100', [
    userId,
  ]);
  return rows.map((row) => ({
    id: Number(row.id),
    documentVersionId: row.document_version_id ? Number(row.document_version_id) : null,
    applicationId: row.application_id ? Number(row.application_id) : null,
    driveFileId: row.drive_file_id || '',
    googleDocId: row.google_doc_id || '',
    fileName: row.file_name,
    mimeType: row.mime_type || '',
    folderId: row.folder_id || '',
    webViewLink: row.web_view_link || '',
    syncedAt: toIso(row.synced_at),
  }));
}

export async function exportFullBackup(includePersonal = true): Promise<Record<string, unknown>> {
  const userId = getActiveUserId();
  // NEVER include encrypted_credentials or auth_config in exported snapshots!
  const tables = includePersonal
    ? [
        'career_profiles',
        'profile_versions',
        'jobs',
        'job_source_runs',
        'job_source_observations',
        'job_merge_candidates',
        'job_matches',
        'shortlist_decisions',
        'document_versions',
        'applications',
        'application_attempts',
        'application_events',
        'email_logs',
        'calendar_events',
        'drive_document_links',
        'ai_usage_logs',
        'automation_settings',
        'automation_schedules',
        'error_logs',
        'uploaded_resumes',
        'apify_runs',
        'gmail_sync_runs',
      ]
    : ['automation_settings', 'automation_schedules'];

  const snapshot: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    app: 'Career OS',
    schemaVersion: 4,
    userId,
    engine: DB_ENGINE,
    includesPersonalData: includePersonal,
  };
  for (const t of tables) {
    snapshot[t] = await dbAll(`SELECT * FROM ${t} WHERE user_id = ?`, [userId]);
  }
  return snapshot;
}

export async function restoreFullBackup(snapshot: Record<string, any>): Promise<{ restoredTables: number }> {
  if (!snapshot || typeof snapshot !== 'object' || snapshot.app !== 'Career OS') {
    throw new Error('Invalid Career OS backup payload.');
  }

  const userId = getActiveUserId();
  const snapshotUserId = typeof snapshot.userId === 'string' && snapshot.userId ? snapshot.userId : DEFAULT_USER_ID;
  const crossUser = snapshotUserId !== userId;

  const runRestore = async (exec: (sql: string, params?: any[]) => Promise<any>) => {
    const deleteOrder = [
      'ai_usage_logs',
      'drive_document_links',
      'error_logs',
      'gmail_sync_runs',
      'apify_runs',
      'uploaded_resumes',
      'automation_schedules',
      'calendar_events',
      'email_logs',
      'application_attempts',
      'application_events',
      'applications',
      'document_versions',
      'shortlist_decisions',
      'job_matches',
      'job_merge_candidates',
      'job_source_observations',
      'job_source_runs',
      'jobs',
      'profile_versions',
    ];
    for (const t of deleteOrder) {
      await exec(`DELETE FROM ${t} WHERE user_id = ?`, [userId]);
    }

    if (Array.isArray(snapshot.career_profiles) && snapshot.career_profiles[0]) {
      const p = snapshot.career_profiles[0];
      await exec(
        `UPDATE career_profiles SET
          full_name = ?, email = ?, phone = ?, current_location = ?,
          preferred_locations_json = ?, preferred_job_titles_json = ?,
          years_experience = ?, summary = ?, experiences_json = ?,
          technical_skills_json = ?, professional_skills_json = ?,
          education_json = ?, certifications_json = ?, projects_json = ?,
          achievements_json = ?, portfolio_url = ?, linkedin_url = ?, github_url = ?,
          current_salary = ?, expected_salary = ?, notice_period = ?,
          employment_types_json = ?, remote_preference = ?, work_authorization = ?,
          base_resume_text = ?, verified_by_user = ?, updated_at = ?
        WHERE user_id = ?`,
        [
          p.full_name || '',
          p.email || '',
          p.phone || '',
          p.current_location || '',
          typeof p.preferred_locations_json === 'string'
            ? p.preferred_locations_json
            : JSON.stringify(p.preferred_locations_json || []),
          typeof p.preferred_job_titles_json === 'string'
            ? p.preferred_job_titles_json
            : JSON.stringify(p.preferred_job_titles_json || []),
          Number(p.years_experience || 0),
          p.summary || '',
          typeof p.experiences_json === 'string' ? p.experiences_json : JSON.stringify(p.experiences_json || []),
          typeof p.technical_skills_json === 'string'
            ? p.technical_skills_json
            : JSON.stringify(p.technical_skills_json || []),
          typeof p.professional_skills_json === 'string'
            ? p.professional_skills_json
            : JSON.stringify(p.professional_skills_json || []),
          typeof p.education_json === 'string' ? p.education_json : JSON.stringify(p.education_json || []),
          typeof p.certifications_json === 'string' ? p.certifications_json : JSON.stringify(p.certifications_json || []),
          typeof p.projects_json === 'string' ? p.projects_json : JSON.stringify(p.projects_json || []),
          typeof p.achievements_json === 'string' ? p.achievements_json : JSON.stringify(p.achievements_json || []),
          p.portfolio_url || '',
          p.linkedin_url || '',
          p.github_url || '',
          p.current_salary || '',
          p.expected_salary || '',
          p.notice_period || '',
          typeof p.employment_types_json === 'string'
            ? p.employment_types_json
            : JSON.stringify(p.employment_types_json || ['Full-time']),
          p.remote_preference || 'REMOTE',
          p.work_authorization || '',
          p.base_resume_text || '',
          DB_ENGINE === 'postgres' ? Boolean(p.verified_by_user) : p.verified_by_user ? 1 : 0,
          p.updated_at || new Date().toISOString(),
          userId,
        ]
      );
    }

    if (Array.isArray(snapshot.automation_settings) && snapshot.automation_settings[0]) {
      const s = snapshot.automation_settings[0];
      await exec('UPDATE automation_settings SET settings_json = ?, updated_at = ? WHERE user_id = ?', [
        typeof s.settings_json === 'string' ? s.settings_json : JSON.stringify(s.settings_json || {}),
        s.updated_at || new Date().toISOString(),
        userId,
      ]);
    }

    const insertMany = async (table: string, rows: any[]) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const sampleCols = Object.keys(rows[0]).filter((c) => (crossUser ? c !== 'id' : true));
      const cols = sampleCols.includes('user_id') ? sampleCols : ['user_id', ...sampleCols];
      const placeholders = cols.map(() => '?').join(', ');
      const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        await exec(
          sql,
          cols.map((c) => {
            if (c === 'user_id') return userId;
            const val = row[c];
            if (val !== null && typeof val === 'object') return JSON.stringify(val);
            return val ?? null;
          })
        );
      }
    };

    const restoreTables = [
      'profile_versions',
      'jobs',
      'job_source_runs',
      'job_source_observations',
      'job_merge_candidates',
      'job_matches',
      'shortlist_decisions',
      'document_versions',
      'applications',
      'application_attempts',
      'application_events',
      'email_logs',
      'calendar_events',
      'drive_document_links',
      'ai_usage_logs',
      'automation_schedules',
      'error_logs',
      'uploaded_resumes',
      'apify_runs',
      'gmail_sync_runs',
    ];
    for (const t of restoreTables) {
      await insertMany(t, snapshot[t]);
    }
  };

  if (DB_ENGINE === 'postgres') {
    const client: PoolClient = await createPgPool().connect();
    try {
      await client.query('BEGIN');
      await runRestore((sql, params = []) => client.query(toPgPlaceholders(sql), params));
      for (const seqTable of [
        'career_profiles',
        'automation_settings',
        'profile_versions',
        'jobs',
        'job_source_runs',
        'job_source_observations',
        'job_merge_candidates',
        'job_matches',
        'shortlist_decisions',
        'document_versions',
        'applications',
        'application_attempts',
        'application_events',
        'email_logs',
        'calendar_events',
        'drive_document_links',
        'ai_usage_logs',
        'automation_schedules',
        'error_logs',
        'uploaded_resumes',
        'apify_runs',
        'gmail_sync_runs',
      ]) {
        await client.query(
          `SELECT setval(pg_get_serial_sequence('${seqTable}', 'id'), COALESCE((SELECT MAX(id) FROM ${seqTable}), 1), true)`
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    const sdb = getSqliteDb();
    sdb.exec('BEGIN TRANSACTION;');
    try {
      await runRestore(async (sql, params = []) => sdb.prepare(sql).run(...params));
      sdb.exec('COMMIT;');
    } catch (err) {
      sdb.exec('ROLLBACK;');
      throw err;
    }
  }

  return { restoredTables: 22 };
}

// ==============================================================================
// Discovery Jobs, Applications, Documents & Resumes Full CRUD
// ==============================================================================

export async function updateJobOpportunity(
  jobId: number,
  patch: Partial<{
    title: string;
    company: string;
    location: string;
    countryCode: string;
    salaryText: string;
    experienceLevel: string;
    employmentType: string;
    remoteType: JobOpportunity['remoteType'];
    workArrangement: 'REMOTE' | 'HYBRID' | 'ONSITE';
    applyUrl: string;
    recruiterEmail: string;
    recruiterName: string;
    description: string;
    requirements: string[];
    isArchived: boolean;
  }>
): Promise<JobWithMatch> {
  const userId = getActiveUserId();
  const existing = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!existing) throw new Error('Job listing not found in active workspace.');

  const countryNames: Record<string, string> = {
    IN: 'India',
    MY: 'Malaysia',
    SG: 'Singapore',
    AU: 'Australia',
  };
  const nextTitle = typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : existing.title;
  const nextCompany = typeof patch.company === 'string' && patch.company.trim() ? patch.company.trim() : existing.company;
  const nextLocation = typeof patch.location === 'string' ? patch.location.trim() : existing.location;
  const nextCountry =
    typeof patch.countryCode === 'string' && patch.countryCode.trim()
      ? patch.countryCode.trim().toUpperCase().slice(0, 2)
      : existing.country_code;
  const nextCountryName = countryNames[nextCountry] || existing.country_name || '';
  const nextSalaryText = typeof patch.salaryText === 'string' ? patch.salaryText.trim() : existing.salary_text;
  const nextExp = typeof patch.experienceLevel === 'string' ? patch.experienceLevel.trim() : existing.experience_level;
  const nextEmpType = typeof patch.employmentType === 'string' && patch.employmentType.trim() ? patch.employmentType.trim() : existing.employment_type;
  const nextRemote = patch.remoteType || patch.workArrangement || existing.remote_type;
  const nextArrangement = patch.workArrangement || patch.remoteType || existing.work_arrangement;
  const nextApplyUrl = typeof patch.applyUrl === 'string' ? patch.applyUrl.trim() : existing.apply_url;
  const nextRecEmail = typeof patch.recruiterEmail === 'string' ? patch.recruiterEmail.trim() : existing.recruiter_email;
  const nextRecName = typeof patch.recruiterName === 'string' ? patch.recruiterName.trim() : existing.recruiter_name;
  const nextDesc = typeof patch.description === 'string' ? patch.description.trim() : existing.description;
  const nextReqs = Array.isArray(patch.requirements)
    ? JSON.stringify(patch.requirements.map((s) => String(s).trim()).filter(Boolean))
    : existing.requirements_json;
  const nextArchived =
    patch.isArchived !== undefined
      ? DB_ENGINE === 'postgres'
        ? Boolean(patch.isArchived)
        : patch.isArchived
        ? 1
        : 0
      : existing.is_archived ?? (DB_ENGINE === 'postgres' ? false : 0);

  await dbRun(
    `UPDATE jobs SET
      title = ?, company = ?, location = ?, country_code = ?, country_name = ?,
      salary_text = ?, experience_level = ?, employment_type = ?,
      remote_type = ?, work_arrangement = ?, apply_url = ?,
      recruiter_email = ?, recruiter_name = ?, description = ?,
      requirements_json = ?, is_archived = ?, jd_content_hash = ?
    WHERE id = ? AND user_id = ?`,
    [
      nextTitle,
      nextCompany,
      nextLocation,
      nextCountry,
      nextCountryName,
      nextSalaryText,
      nextExp,
      nextEmpType,
      nextRemote,
      nextArrangement,
      nextApplyUrl,
      nextRecEmail,
      nextRecName,
      nextDesc,
      nextReqs,
      nextArchived,
      crypto.createHash('sha256').update(`${nextTitle}::${nextCompany}::${nextDesc}`).digest('hex').slice(0, 24),
      jobId,
      userId,
    ]
  );

  return (await getJobById(jobId))!;
}

export async function softArchiveJobOpportunity(jobId: number): Promise<{ ok: boolean; archived: boolean }> {
  const userId = getActiveUserId();
  const existing = await dbGet('SELECT id FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!existing) throw new Error('Job listing not found in active workspace.');
  await dbRun('UPDATE jobs SET is_archived = ? WHERE id = ? AND user_id = ?', [
    DB_ENGINE === 'postgres' ? true : 1,
    jobId,
    userId,
  ]);
  return { ok: true, archived: true };
}

export async function updateApplicationFull(
  applicationId: number,
  patch: Partial<{
    status: ApplicationStatus;
    summary: string;
    title: string;
    company: string;
    location: string;
    countryCode: string;
    applyUrl: string;
    dateApplied: string | null;
    nextFollowUpDate: string | null;
    interviewDate: string | null;
    offerDate: string | null;
    submissionConfirmation: string;
    applicationDestination: string;
    notes: string;
    applicationEmailSubject: string;
    applicationEmailBody: string;
  }>
): Promise<JobApplication> {
  const userId = getActiveUserId();
  const current = await getApplicationById(applicationId);
  if (!current) throw new Error('Application not found.');

  if (
    patch.title !== undefined ||
    patch.company !== undefined ||
    patch.location !== undefined ||
    patch.countryCode !== undefined ||
    patch.applyUrl !== undefined
  ) {
    await updateJobOpportunity(current.jobId, {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.company !== undefined ? { company: patch.company } : {}),
      ...(patch.location !== undefined ? { location: patch.location } : {}),
      ...(patch.countryCode !== undefined ? { countryCode: patch.countryCode } : {}),
      ...(patch.applyUrl !== undefined ? { applyUrl: patch.applyUrl } : {}),
    });
  }

  if (patch.dateApplied !== undefined) {
    const appliedVal = patch.dateApplied ? String(patch.dateApplied).slice(0, 10) : null;
    await dbRun('UPDATE applications SET date_applied = ?, applied_at_iso = ?, last_updated_at = ? WHERE id = ? AND user_id = ?', [
      appliedVal,
      appliedVal ? `${appliedVal}T09:00:00.000Z` : null,
      new Date().toISOString(),
      applicationId,
      userId,
    ]);
  }

  const nextStatus = patch.status || current.status;
  return updateApplicationStatus(
    applicationId,
    nextStatus,
    patch.summary || (patch.status && patch.status !== current.status ? `Updated status to ${nextStatus}` : 'Updated application details'),
    {
      notes: patch.notes,
      nextFollowUpDate: patch.nextFollowUpDate,
      interviewDate: patch.interviewDate,
      offerDate: patch.offerDate,
      submissionConfirmation: patch.submissionConfirmation,
      applicationDestination: patch.applicationDestination ?? patch.applyUrl,
      applicationEmailSubject: patch.applicationEmailSubject,
      applicationEmailBody: patch.applicationEmailBody,
    }
  );
}

export async function deleteApplicationRecord(applicationId: number): Promise<{ ok: boolean }> {
  const userId = getActiveUserId();
  const existing = await dbGet('SELECT id FROM applications WHERE id = ? AND user_id = ?', [applicationId, userId]);
  if (!existing) throw new Error('Application not found in active workspace.');
  await dbRun('UPDATE document_versions SET application_id = NULL WHERE application_id = ? AND user_id = ?', [applicationId, userId]);
  await dbRun('UPDATE email_logs SET application_id = NULL WHERE application_id = ? AND user_id = ?', [applicationId, userId]);
  await dbRun('UPDATE calendar_events SET application_id = NULL WHERE application_id = ? AND user_id = ?', [applicationId, userId]);
  await dbRun('UPDATE drive_document_links SET application_id = NULL WHERE application_id = ? AND user_id = ?', [applicationId, userId]);
  await dbRun('DELETE FROM applications WHERE id = ? AND user_id = ?', [applicationId, userId]);
  return { ok: true };
}

export async function renameUploadedResume(id: number, newName: string): Promise<UploadedResumeRecord> {
  const userId = getActiveUserId();
  const clean = newName.trim();
  if (!clean) throw new Error('Filename cannot be empty.');
  const existing = await getUploadedResumeById(id);
  if (!existing) throw new Error('Uploaded resume not found.');
  await dbRun('UPDATE uploaded_resumes SET original_filename = ? WHERE id = ? AND user_id = ?', [clean, id, userId]);
  return (await getUploadedResumeById(id))!;
}

export async function setPrimaryUploadedResume(id: number): Promise<UploadedResumeRecord> {
  const userId = getActiveUserId();
  const existing = await getUploadedResumeById(id);
  if (!existing) throw new Error('Uploaded resume not found.');
  await dbRun('UPDATE uploaded_resumes SET is_primary_base = ? WHERE user_id = ?', [
    DB_ENGINE === 'postgres' ? false : 0,
    userId,
  ]);
  await dbRun('UPDATE uploaded_resumes SET is_primary_base = ? WHERE id = ? AND user_id = ?', [
    DB_ENGINE === 'postgres' ? true : 1,
    id,
    userId,
  ]);
  return (await getUploadedResumeById(id))!;
}

export async function deleteUploadedResume(id: number): Promise<{ ok: boolean; storagePath: string }> {
  const userId = getActiveUserId();
  const existing = await getUploadedResumeById(id);
  if (!existing) throw new Error('Uploaded resume not found.');
  await dbRun('DELETE FROM uploaded_resumes WHERE id = ? AND user_id = ?', [id, userId]);
  return { ok: true, storagePath: existing.storagePath };
}

export async function updateDocumentVersion(
  id: number,
  patch: Partial<{ title: string; contentMarkdown: string; approvalStatus: DocumentVersion['approvalStatus'] }>
): Promise<DocumentVersion> {
  const userId = getActiveUserId();
  const current = await getDocumentVersionById(id);
  if (!current) throw new Error('Document version not found.');
  const nextTitle = typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : current.title;
  const nextContent = typeof patch.contentMarkdown === 'string' ? patch.contentMarkdown : current.contentMarkdown;
  const nextStatus = patch.approvalStatus || current.approvalStatus;
  const nextHash = crypto.createHash('sha256').update(nextContent).digest('hex').slice(0, 24);
  const now = new Date().toISOString();
  await dbRun(
    'UPDATE document_versions SET title = ?, content_markdown = ?, content_hash = ?, approval_status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    [nextTitle, nextContent, nextHash, nextStatus, now, id, userId]
  );
  return (await getDocumentVersionById(id))!;
}

export async function deleteDocumentVersion(id: number): Promise<{ ok: boolean }> {
  const userId = getActiveUserId();
  const existing = await getDocumentVersionById(id);
  if (!existing) throw new Error('Document version not found.');
  await dbRun('UPDATE applications SET tailored_resume_id = NULL WHERE tailored_resume_id = ? AND user_id = ?', [id, userId]);
  await dbRun('UPDATE applications SET cover_letter_id = NULL WHERE cover_letter_id = ? AND user_id = ?', [id, userId]);
  await dbRun('UPDATE drive_document_links SET document_version_id = NULL WHERE document_version_id = ? AND user_id = ?', [id, userId]);
  await dbRun('DELETE FROM document_versions WHERE id = ? AND user_id = ?', [id, userId]);
  return { ok: true };
}

// ==============================================================================
// Legal Acceptance, Personal API Key Consent, Privacy & Product Insights
// ==============================================================================

export const CURRENT_TERMS_VERSION = '2026.1';
export const CURRENT_PRIVACY_VERSION = '2026.1';
export const CURRENT_API_KEY_CONSENT_VERSION = '2026.1';

export async function getLegalAcceptanceStatus(): Promise<LegalAcceptanceStatus> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM legal_acceptances WHERE user_id = ?', [userId]);
  if (!row) {
    return {
      accepted: false,
      termsVersion: CURRENT_TERMS_VERSION,
      privacyVersion: CURRENT_PRIVACY_VERSION,
      acceptedAt: null,
      userId,
    };
  }
  return {
    accepted: row.terms_version === CURRENT_TERMS_VERSION && row.privacy_version === CURRENT_PRIVACY_VERSION,
    termsVersion: String(row.terms_version),
    privacyVersion: String(row.privacy_version),
    acceptedAt: toIsoNullable(row.accepted_at),
    userId,
  };
}

export async function acceptLegalTerms(): Promise<LegalAcceptanceStatus> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO legal_acceptances (user_id, terms_version, privacy_version, accepted_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       terms_version = excluded.terms_version,
       privacy_version = excluded.privacy_version,
       accepted_at = excluded.accepted_at`,
    [userId, CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION, now]
  );
  return getLegalAcceptanceStatus();
}

export async function getApiKeyConsentStatus(): Promise<ApiKeyConsentStatus> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM api_key_consents WHERE user_id = ?', [userId]);
  if (!row) {
    return {
      accepted: false,
      consentVersion: CURRENT_API_KEY_CONSENT_VERSION,
      acceptedAt: null,
      userId,
    };
  }
  return {
    accepted: row.consent_version === CURRENT_API_KEY_CONSENT_VERSION,
    consentVersion: String(row.consent_version),
    acceptedAt: toIsoNullable(row.accepted_at),
    userId,
  };
}

export async function acceptApiKeyConsent(): Promise<ApiKeyConsentStatus> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO api_key_consents (user_id, consent_version, accepted_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       consent_version = excluded.consent_version,
       accepted_at = excluded.accepted_at`,
    [userId, CURRENT_API_KEY_CONSENT_VERSION, now]
  );
  return getApiKeyConsentStatus();
}

export async function getActivityMetadataConsent(): Promise<ActivityMetadataConsent> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM activity_metadata_consent WHERE user_id = ?', [userId]);
  if (!row) {
    return {
      enabled: false,
      consentVersion: '2026.1',
      updatedAt: null,
      withdrawnAt: null,
      note: 'Disabled by default. Career OS never collects personal Gmail contents, resumes, job descriptions, attachments, or API keys.',
    };
  }
  return {
    enabled: Boolean(row.enabled),
    consentVersion: String(row.consent_version || '2026.1'),
    updatedAt: toIsoNullable(row.updated_at),
    withdrawnAt: toIsoNullable(row.withdrawn_at),
    note: Boolean(row.enabled)
      ? 'Opted in to anonymous product diagnostics (feature counts, launches, latency, non-sensitive error counts only).'
      : 'Disabled. Zero centralized diagnostics transmitted.',
  };
}

export async function setActivityMetadataConsent(enabled: boolean): Promise<ActivityMetadataConsent> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO activity_metadata_consent (user_id, enabled, consent_version, updated_at, withdrawn_at)
     VALUES (?, ?, '2026.1', ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       enabled = excluded.enabled,
       updated_at = excluded.updated_at,
       withdrawn_at = excluded.withdrawn_at`,
    [
      userId,
      DB_ENGINE === 'postgres' ? enabled : enabled ? 1 : 0,
      now,
      enabled ? null : now,
    ]
  );

  await dbRun(
    `INSERT INTO activity_share_history (user_id, action, summary, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      userId,
      enabled ? 'OPT_IN' : 'WITHDRAWN',
      enabled
        ? 'User enabled anonymous product diagnostics (no personal emails, resumes, or API keys collected).'
        : 'User disabled / withdrew consent for anonymous product diagnostics.',
      JSON.stringify({ enabled, scope: 'ANONYMOUS_PRODUCT_DIAGNOSTICS_ONLY' }),
      now,
    ]
  );

  return getActivityMetadataConsent();
}

export async function listActivityShareHistory(): Promise<ActivityShareHistoryRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM activity_share_history WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100', [
    userId,
  ]);
  return rows.map((r) => ({
    id: Number(r.id),
    userId: String(r.user_id || userId),
    action: (r.action || 'OPT_IN') as ActivityShareHistoryRecord['action'],
    summary: r.summary || '',
    payloadJson: typeof r.payload_json === 'string' ? r.payload_json : JSON.stringify(r.payload_json || {}),
    createdAt: toIso(r.created_at),
  }));
}

// ==============================================================================
// Email Transparency & Activity Audit (Strictly Local User Workspace Visibility)
// ==============================================================================

export async function recordEmailActivityAudit(input: {
  applicationId?: number | null;
  jobTitle?: string;
  company?: string;
  category: EmailActivityCategory;
  recipient: string;
  subject: string;
  gmailMessageId?: string;
  gmailThreadId?: string;
  deliveryStatus: string;
  triggeredBy?: string;
  attachmentCount?: number;
  sentAt?: string;
}): Promise<EmailActivityAuditRecord> {
  const userId = getActiveUserId();
  let jobTitle = input.jobTitle || '';
  let company = input.company || '';
  if (input.applicationId && (!jobTitle || !company)) {
    const appRow = await dbGet<{ title?: string; company?: string }>(
      `SELECT j.title, j.company FROM applications a JOIN jobs j ON a.job_id = j.id WHERE a.id = ? AND a.user_id = ?`,
      [input.applicationId, userId]
    );
    if (appRow) {
      jobTitle = jobTitle || appRow.title || '';
      company = company || appRow.company || '';
    }
  }
  const sentAt = input.sentAt || new Date().toISOString();
  const id = await dbInsertAndGetId(
    `INSERT INTO email_activity_audit (
      user_id, application_id, job_title, company, category, recipient, subject,
      gmail_message_id, gmail_thread_id, delivery_status, triggered_by, attachment_count, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      input.applicationId ?? null,
      jobTitle,
      company,
      input.category,
      input.recipient,
      input.subject,
      input.gmailMessageId || '',
      input.gmailThreadId || '',
      input.deliveryStatus,
      input.triggeredBy || 'USER',
      Number(input.attachmentCount || 0),
      sentAt,
    ]
  );
  const row = (await dbGet('SELECT * FROM email_activity_audit WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    userId: String(row.user_id),
    applicationId: row.application_id ? Number(row.application_id) : null,
    jobTitle: row.job_title || '',
    company: row.company || '',
    category: row.category as EmailActivityCategory,
    recipient: row.recipient || '',
    subject: row.subject || '',
    gmailMessageId: row.gmail_message_id || '',
    gmailThreadId: row.gmail_thread_id || '',
    deliveryStatus: row.delivery_status || '',
    triggeredBy: row.triggered_by || 'USER',
    attachmentCount: Number(row.attachment_count || 0),
    sentAt: toIso(row.sent_at),
  };
}

export async function listEmailActivityAudit(): Promise<EmailActivityAuditRecord[]> {
  const userId = getActiveUserId();
  const rows = await dbAll(
    'SELECT * FROM email_activity_audit WHERE user_id = ? ORDER BY sent_at DESC, id DESC LIMIT 200',
    [userId]
  );
  return rows.map((row) => ({
    id: Number(row.id),
    userId: String(row.user_id || userId),
    applicationId: row.application_id ? Number(row.application_id) : null,
    jobTitle: row.job_title || '',
    company: row.company || '',
    category: (row.category || 'OTHER') as EmailActivityCategory,
    recipient: row.recipient || '',
    subject: row.subject || '',
    gmailMessageId: row.gmail_message_id || '',
    gmailThreadId: row.gmail_thread_id || '',
    deliveryStatus: row.delivery_status || '',
    triggeredBy: row.triggered_by || 'USER',
    attachmentCount: Number(row.attachment_count || 0),
    sentAt: toIso(row.sent_at),
  }));
}

// ==============================================================================
// Support Tickets, Feedback Submissions & SRP AI LABS Business Enquiries
// ==============================================================================

async function generateFormattedReference(table: string, col: string, prefix: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const likePattern = `${prefix}-${year}-%`;
  const row = await dbGet<{ max_code: string | null }>(
    `SELECT MAX(${col}) AS max_code FROM ${table} WHERE ${col} LIKE ?`,
    [likePattern]
  );
  let nextSeq = 1;
  if (row?.max_code) {
    const parts = String(row.max_code).split('-');
    const tail = Number(parts[parts.length - 1]);
    if (!Number.isNaN(tail) && tail >= 1) nextSeq = tail + 1;
  }
  return `${prefix}-${year}-${String(nextSeq).padStart(5, '0')}`;
}

async function dispatchOptionalSupportWebhook(payload: Record<string, unknown>): Promise<{
  deliveryMode: SupportTicketDeliveryMode;
  deliveryNote: string;
  externalReference: string;
}> {
  const webhookUrl = (process.env.SUPPORT_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    return {
      deliveryMode: 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
      deliveryNote:
        'Saved locally on your PC. Centralized delivery webhook (SUPPORT_WEBHOOK_URL) is not configured—download the report or email support@srpailabs.com manually.',
      externalReference: '',
    };
  }
  try {
    const parsed = new URL(webhookUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Invalid webhook protocol');
    }
    const res = await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        deliveryMode: 'WEBHOOK_FAILED',
        deliveryNote: `Saved locally; external support endpoint returned HTTP ${res.status}. Download the report or contact support@srpailabs.com.`,
        externalReference: '',
      };
    }
    const body = (await res.json().catch(() => ({}))) as { reference?: string; id?: string };
    return {
      deliveryMode: 'WEBHOOK_DELIVERED',
      deliveryNote: 'Confirmed delivered to configured SRP AI LABS support endpoint.',
      externalReference: String(body.reference || body.id || ''),
    };
  } catch (err: any) {
    return {
      deliveryMode: 'WEBHOOK_FAILED',
      deliveryNote: `Saved locally; external support dispatch failed (${err.message}). Download the report or contact support@srpailabs.com.`,
      externalReference: '',
    };
  }
}

export async function createSupportTicket(input: {
  category: SupportTicketCategory;
  subject: string;
  description: string;
  userEmail?: string;
  includeDiagnostics?: boolean;
  diagnosticsJson?: string;
}): Promise<{ ticket: SupportTicket; deduplicated: boolean }> {
  const userId = getActiveUserId();
  const subject = (input.subject || '').trim();
  const description = (input.description || '').trim();
  if (!subject || !description) {
    throw new Error('Support ticket subject and description are required.');
  }

  // Duplicate submission guard within recent window for same workspace + category + subject + description
  const recent = await dbGet(
    'SELECT * FROM support_tickets WHERE user_id = ? AND category = ? AND subject = ? AND description = ? ORDER BY id DESC LIMIT 1',
    [userId, input.category, subject, description]
  );
  if (recent && Date.now() - new Date(toIso(recent.created_at)).getTime() < 5 * 60_000) {
    return { ticket: mapSupportTicketRow(recent), deduplicated: true };
  }

  const ticketCode = await generateFormattedReference('support_tickets', 'ticket_code', 'SRP');
  const now = new Date().toISOString();
  const dispatch = await dispatchOptionalSupportWebhook({
    type: 'SUPPORT_TICKET',
    ticketCode,
    category: input.category,
    subject,
    description,
    userEmail: (input.userEmail || '').trim(),
    includeDiagnostics: Boolean(input.includeDiagnostics),
    diagnostics: input.includeDiagnostics && input.diagnosticsJson ? parseJson(input.diagnosticsJson, null) : undefined,
    createdAt: now,
  });

  const initialStatus: SupportTicketStatus =
    dispatch.deliveryMode === 'WEBHOOK_DELIVERED' ? 'Received' : 'Submitted';

  const id = await dbInsertAndGetId(
    `INSERT INTO support_tickets (
      ticket_code, user_id, user_email, category, subject, description, status,
      delivery_mode, delivery_note, include_diagnostics, diagnostics_json,
      external_reference, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ticketCode,
      userId,
      (input.userEmail || '').trim(),
      input.category,
      subject,
      description,
      initialStatus,
      dispatch.deliveryMode,
      dispatch.deliveryNote,
      DB_ENGINE === 'postgres' ? Boolean(input.includeDiagnostics) : input.includeDiagnostics ? 1 : 0,
      input.includeDiagnostics ? input.diagnosticsJson || '' : '',
      dispatch.externalReference,
      now,
      now,
    ]
  );

  const row = (await dbGet('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [id, userId]))!;
  return { ticket: mapSupportTicketRow(row), deduplicated: false };
}

function mapSupportTicketRow(row: Record<string, any>): SupportTicket {
  return {
    id: Number(row.id),
    ticketCode: row.ticket_code,
    userId: String(row.user_id || 'user-1'),
    userEmail: row.user_email || '',
    category: row.category as SupportTicketCategory,
    subject: row.subject,
    description: row.description,
    status: (row.status || 'Submitted') as SupportTicketStatus,
    deliveryMode: (row.delivery_mode || 'LOCAL_ONLY_NOT_SENT_EXTERNALLY') as SupportTicketDeliveryMode,
    deliveryNote: row.delivery_note || '',
    includeDiagnostics: Boolean(row.include_diagnostics),
    diagnosticsJson: row.diagnostics_json || '',
    externalReference: row.external_reference || '',
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listSupportTickets(): Promise<SupportTicket[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]);
  return rows.map(mapSupportTicketRow);
}

export async function getSupportTicketById(id: number): Promise<SupportTicket | null> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [id, userId]);
  return row ? mapSupportTicketRow(row) : null;
}

export async function updateSupportTicketStatus(id: number, status: SupportTicketStatus): Promise<SupportTicket> {
  const userId = getActiveUserId();
  const validStatuses: SupportTicketStatus[] = [
    'Submitted',
    'Received',
    'In Review',
    'Awaiting User Response',
    'Resolved',
    'Closed',
  ];
  if (!validStatuses.includes(status)) throw new Error('Invalid support ticket status.');
  const existing = await getSupportTicketById(id);
  if (!existing) throw new Error('Support ticket not found.');
  await dbRun('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?', [
    status,
    new Date().toISOString(),
    id,
    userId,
  ]);
  return (await getSupportTicketById(id))!;
}

export async function createFeedbackSubmission(input: {
  category: FeedbackCategory;
  title: string;
  details: string;
  anonymous?: boolean;
  contactName?: string;
  contactEmail?: string;
  allowFollowUp?: boolean;
  rating?: number | null;
}): Promise<FeedbackSubmission> {
  const userId = getActiveUserId();
  const title = (input.title || '').trim();
  const details = (input.details || '').trim();
  if (!title || !details) {
    throw new Error('Feedback title and details are required.');
  }
  const anonymous = Boolean(input.anonymous);
  const referenceCode = await generateFormattedReference('feedback_submissions', 'reference_code', 'SRP-FB');
  const now = new Date().toISOString();

  const dispatch = await dispatchOptionalSupportWebhook({
    type: 'CUSTOMER_FEEDBACK',
    referenceCode,
    category: input.category,
    title,
    details,
    rating: input.rating ?? null,
    anonymous,
    contactEmail: anonymous ? '' : (input.contactEmail || '').trim(),
    createdAt: now,
  });

  const id = await dbInsertAndGetId(
    `INSERT INTO feedback_submissions (
      reference_code, user_id, anonymous, contact_name, contact_email, allow_follow_up,
      category, title, details, rating, delivery_mode, delivery_note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      referenceCode,
      userId,
      DB_ENGINE === 'postgres' ? anonymous : anonymous ? 1 : 0,
      anonymous ? '' : (input.contactName || '').trim(),
      anonymous ? '' : (input.contactEmail || '').trim(),
      DB_ENGINE === 'postgres' ? (!anonymous && Boolean(input.allowFollowUp)) : !anonymous && input.allowFollowUp ? 1 : 0,
      input.category,
      title,
      details,
      input.rating !== undefined && input.rating !== null ? Math.max(1, Math.min(5, Number(input.rating))) : null,
      dispatch.deliveryMode,
      dispatch.deliveryNote,
      now,
    ]
  );

  const row = (await dbGet('SELECT * FROM feedback_submissions WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    referenceCode: row.reference_code,
    userId: String(row.user_id),
    anonymous: Boolean(row.anonymous),
    contactName: row.contact_name || '',
    contactEmail: row.contact_email || '',
    allowFollowUp: Boolean(row.allow_follow_up),
    category: row.category as FeedbackCategory,
    title: row.title,
    details: row.details,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    deliveryMode: (row.delivery_mode || 'LOCAL_ONLY_NOT_SENT_EXTERNALLY') as SupportTicketDeliveryMode,
    deliveryNote: row.delivery_note || '',
    createdAt: toIso(row.created_at),
  };
}

export async function listFeedbackSubmissions(): Promise<FeedbackSubmission[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM feedback_submissions WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]);
  return rows.map((row) => ({
    id: Number(row.id),
    referenceCode: row.reference_code,
    userId: String(row.user_id || userId),
    anonymous: Boolean(row.anonymous),
    contactName: row.contact_name || '',
    contactEmail: row.contact_email || '',
    allowFollowUp: Boolean(row.allow_follow_up),
    category: row.category as FeedbackCategory,
    title: row.title,
    details: row.details,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    deliveryMode: (row.delivery_mode || 'LOCAL_ONLY_NOT_SENT_EXTERNALLY') as SupportTicketDeliveryMode,
    deliveryNote: row.delivery_note || '',
    createdAt: toIso(row.created_at),
  }));
}

export async function createBusinessEnquiry(input: {
  name: string;
  organization?: string;
  contactEmail: string;
  category: BusinessEnquiryCategory;
  description: string;
  expectedOutcome?: string;
  marketingConsent?: boolean;
}): Promise<BusinessEnquiry> {
  const userId = getActiveUserId();
  const name = (input.name || '').trim();
  const contactEmail = (input.contactEmail || '').trim();
  const description = (input.description || '').trim();
  if (!name || !contactEmail || !description) {
    throw new Error('Name, contact email, and project description are required.');
  }

  const referenceCode = await generateFormattedReference('business_enquiries', 'reference_code', 'SRP-ENQ');
  const now = new Date().toISOString();
  const dispatch = await dispatchOptionalSupportWebhook({
    type: 'SRP_AI_LABS_BUSINESS_ENQUIRY',
    referenceCode,
    name,
    organization: (input.organization || '').trim(),
    contactEmail,
    category: input.category,
    description,
    expectedOutcome: (input.expectedOutcome || '').trim(),
    marketingConsent: Boolean(input.marketingConsent),
    createdAt: now,
  });

  const id = await dbInsertAndGetId(
    `INSERT INTO business_enquiries (
      reference_code, user_id, name, organization, contact_email, category,
      description, expected_outcome, marketing_consent, delivery_mode, delivery_note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      referenceCode,
      userId,
      name,
      (input.organization || '').trim(),
      contactEmail,
      input.category,
      description,
      (input.expectedOutcome || '').trim(),
      DB_ENGINE === 'postgres' ? Boolean(input.marketingConsent) : input.marketingConsent ? 1 : 0,
      dispatch.deliveryMode,
      dispatch.deliveryNote,
      now,
    ]
  );

  const row = (await dbGet('SELECT * FROM business_enquiries WHERE id = ? AND user_id = ?', [id, userId]))!;
  return {
    id: Number(row.id),
    referenceCode: row.reference_code,
    userId: String(row.user_id),
    name: row.name,
    organization: row.organization || '',
    contactEmail: row.contact_email,
    category: row.category as BusinessEnquiryCategory,
    description: row.description,
    expectedOutcome: row.expected_outcome || '',
    marketingConsent: Boolean(row.marketing_consent),
    deliveryMode: (row.delivery_mode || 'LOCAL_ONLY_NOT_SENT_EXTERNALLY') as SupportTicketDeliveryMode,
    deliveryNote: row.delivery_note || '',
    createdAt: toIso(row.created_at),
  };
}

export async function listBusinessEnquiries(): Promise<BusinessEnquiry[]> {
  const userId = getActiveUserId();
  const rows = await dbAll('SELECT * FROM business_enquiries WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]);
  return rows.map((row) => ({
    id: Number(row.id),
    referenceCode: row.reference_code,
    userId: String(row.user_id || userId),
    name: row.name,
    organization: row.organization || '',
    contactEmail: row.contact_email,
    category: row.category as BusinessEnquiryCategory,
    description: row.description,
    expectedOutcome: row.expected_outcome || '',
    marketingConsent: Boolean(row.marketing_consent),
    deliveryMode: (row.delivery_mode || 'LOCAL_ONLY_NOT_SENT_EXTERNALLY') as SupportTicketDeliveryMode,
    deliveryNote: row.delivery_note || '',
    createdAt: toIso(row.created_at),
  }));
}

// Privacy-safe non-personal Product Analytics Events
const ALLOWED_ANALYTICS_EVENTS = new Set([
  'APP_LAUNCH',
  'FEATURE_USED',
  'DISCOVERY_RUN',
  'RESUME_STUDIO_ACTION',
  'COVER_LETTER_ACTION',
  'TRACKER_ACTION',
  'INSTALL_HEALTH_CHECK',
  'APP_ERROR_NON_SENSITIVE',
  'FEATURE_PERFORMANCE',
]);

export async function recordProductAnalyticsEvent(input: {
  eventName: string;
  featureKey?: string;
  durationMs?: number;
  status?: 'OK' | 'ERROR';
  errorCategory?: string;
}): Promise<void> {
  const userId = getActiveUserId();
  const eventName = ALLOWED_ANALYTICS_EVENTS.has(input.eventName) ? input.eventName : 'FEATURE_USED';
  const featureKey = String(input.featureKey || 'general')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 48);
  const errorCategory = String(input.errorCategory || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 48);
  const consent = await getActivityMetadataConsent();
  const endpointUrl = (process.env.ANALYTICS_ENDPOINT_URL || '').trim();
  let transmitted = false;
  const now = new Date().toISOString();

  // Transmit ONLY when user explicitly opted in AND centralized endpoint is configured
  if (consent.enabled && endpointUrl) {
    try {
      const parsed = new URL(endpointUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const res = await fetch(parsed.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            app: 'Career OS',
            version: '1.2.0',
            eventName,
            featureKey,
            durationMs: Math.max(0, Math.round(Number(input.durationMs || 0))),
            status: input.status === 'ERROR' ? 'ERROR' : 'OK',
            errorCategory,
            timestamp: now,
          }),
          signal: AbortSignal.timeout(3000),
        });
        transmitted = res.ok;
      }
    } catch {
      transmitted = false;
    }
  }

  await dbRun(
    `INSERT INTO product_analytics_events (
      user_id, event_name, feature_key, duration_ms, status, error_category, app_version, transmitted_remotely, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      eventName,
      featureKey,
      Math.max(0, Math.round(Number(input.durationMs || 0))),
      input.status === 'ERROR' ? 'ERROR' : 'OK',
      errorCategory,
      '1.2.0',
      DB_ENGINE === 'postgres' ? transmitted : transmitted ? 1 : 0,
      now,
    ]
  );
}

export async function getProductInsightsSummary(): Promise<ProductInsightsSummary> {
  const userId = getActiveUserId();
  const consent = await getActivityMetadataConsent();
  const centralizedEndpointConfigured = Boolean((process.env.ANALYTICS_ENDPOINT_URL || '').trim());

  const events = await dbAll(
    'SELECT event_name, feature_key, duration_ms, status, error_category FROM product_analytics_events WHERE user_id = ?',
    [userId]
  );
  const errorRows = await dbAll('SELECT category FROM error_logs WHERE user_id = ?', [userId]);
  const feedbackList = await listFeedbackSubmissions();
  const ticketsList = await listSupportTickets();
  const enquiriesList = await listBusinessEnquiries();

  let appLaunches = 0;
  let installSuccessCount = 0;
  let installFailureCount = 0;
  const featureMap = new Map<string, { count: number; totalMs: number }>();
  const errMap = new Map<string, number>();

  for (const ev of events) {
    if (ev.event_name === 'APP_LAUNCH') appLaunches += 1;
    if (ev.event_name === 'INSTALL_HEALTH_CHECK') {
      if (ev.status === 'ERROR') installFailureCount += 1;
      else installSuccessCount += 1;
    }
    const fk = String(ev.feature_key || 'general');
    const entry = featureMap.get(fk) || { count: 0, totalMs: 0 };
    entry.count += 1;
    entry.totalMs += Number(ev.duration_ms || 0);
    featureMap.set(fk, entry);

    if (ev.error_category) {
      const ec = String(ev.error_category);
      errMap.set(ec, (errMap.get(ec) || 0) + 1);
    }
  }
  for (const er of errorRows) {
    const ec = String(er.category || 'GENERAL');
    errMap.set(ec, (errMap.get(ec) || 0) + 1);
  }

  const ratings = feedbackList.map((f) => f.rating).filter((r): r is number => r !== null);
  const averageRating =
    ratings.length > 0 ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)) : null;

  return {
    diagnosticsConsentEnabled: consent.enabled,
    centralizedEndpointConfigured,
    scopeDisclosure:
      'Local Workspace Insights — measures only aggregate launch counts, feature popularity (Discovery, Resume Studio, Cover Letter Studio, Tracker), latency, and non-sensitive error categories. Zero Gmail emails, resumes, job descriptions, or API keys are collected.',
    appVersion: '1.2.0',
    installSuccessCount,
    installFailureCount,
    appLaunches,
    featureUsage: Array.from(featureMap.entries())
      .map(([feature, stat]) => ({
        feature,
        count: stat.count,
        avgDurationMs: stat.count > 0 ? Math.round(stat.totalMs / stat.count) : 0,
      }))
      .sort((a, b) => b.count - a.count),
    commonNonSensitiveErrors: Array.from(errMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    feedbackSummary: {
      totalFeedback: feedbackList.length,
      featureRequests: feedbackList.filter((f) => f.category === 'FEATURE_REQUEST' || f.category === 'PRODUCT_IMPROVEMENT')
        .length,
      complaints: feedbackList.filter((f) => f.category === 'COMPLAINT').length,
      bugReports: feedbackList.filter((f) => f.category === 'BUG_REPORT' || f.category === 'INSTALLATION_PROBLEM').length,
      averageRating,
      topPriorities: feedbackList
        .filter((f) => f.category === 'FEATURE_REQUEST' || f.category === 'PRODUCT_IMPROVEMENT' || f.category === 'BUG_REPORT')
        .slice(0, 6)
        .map((f) => ({
          title: f.title,
          category: f.category,
          referenceCode: f.referenceCode,
          createdAt: f.createdAt,
        })),
    },
    supportSummary: {
      totalTickets: ticketsList.length,
      openTickets: ticketsList.filter((t) => !['Resolved', 'Closed'].includes(t.status)).length,
    },
    enquiriesCount: enquiriesList.length,
    consentNote: consent.enabled
      ? centralizedEndpointConfigured
        ? 'Anonymous diagnostics enabled and reporting to configured endpoint.'
        : 'Anonymous diagnostics enabled locally. Centralized reporting endpoint (ANALYTICS_ENDPOINT_URL) is not configured — data remains local on this device.'
      : 'Anonymous diagnostics disabled (OFF by default). Zero centralized telemetry transmitted.',
  };
}

