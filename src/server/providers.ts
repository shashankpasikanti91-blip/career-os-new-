import type {
  CollectionMethod,
  JobProviderInfo,
  ProviderAccessCategory,
  TargetCountryCode,
} from '../types/career.ts';
import { listCredentialSummaries } from './credentials.ts';
import { getAutomationSettings, listJobSourceRuns } from './db.ts';

interface StaticProviderSpec {
  id: string;
  name: string;
  originalSource: string;
  collectionMethod: CollectionMethod;
  technicalProvider: string;
  countries: TargetCountryCode[];
  authType: JobProviderInfo['authType'];
  integrationMethod: string;
  apiEndpoint: string;
  requiredCredentials: string[];
  termsUrl: string;
  rateLimit: string;
  supportedParams: string[];
  baseStatus: JobProviderInfo['status'];
  credentialKey?: string;
  isFree: boolean;
  canToggle: boolean;
  accessCategory: ProviderAccessCategory;
  accessLabel: string;
  freeNote?: string;
  notes: string;
}

const PROVIDER_SPECS: StaticProviderSpec[] = [
  {
    id: 'MYCAREERSFUTURE',
    name: 'MyCareersFuture Singapore',
    originalSource: 'MyCareersFuture',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'MYCAREERSFUTURE',
    countries: ['SG'],
    authType: 'NONE',
    integrationMethod: 'Official Public JSON API',
    apiEndpoint: 'https://api.mycareersfuture.gov.sg/v2/jobs',
    requiredCredentials: [],
    termsUrl: 'https://www.mycareersfuture.gov.sg/terms-of-use',
    rateLimit: 'Public search API (respectful 1 req/sec)',
    supportedParams: ['search', 'limit', 'page'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'OFFICIAL_PUBLIC_API',
    accessLabel: 'Official Public API',
    freeNote: 'No API key required',
    notes: 'Live Singapore national jobs portal API returning SGD salary ranges; portal applications may require Singpass login externally.',
  },
  {
    id: 'REMOTEOK',
    name: 'Remote OK (Country-Filtered)',
    originalSource: 'Remote OK',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'REMOTEOK',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Free Public JSON Feed (Strict Country Filter)',
    apiEndpoint: 'https://remoteok.com/api',
    requiredCredentials: [],
    termsUrl: 'https://remoteok.com/legal',
    rateLimit: 'Respectful public feed cache',
    supportedParams: ['jobTitles', 'skills', 'enabledMarkets'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'FREE_PUBLIC_FEED',
    accessLabel: 'Free Public Feed',
    freeNote: 'Remote feed filtered strictly to Worldwide / APAC / enabled markets',
    notes: 'Public remote engineering listings with US-restricted roles automatically excluded unless US is enabled.',
  },
  {
    id: 'JOBICY',
    name: 'Jobicy Remote (Country-Filtered)',
    originalSource: 'Jobicy',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'JOBICY',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Free Public JSON API v2 (Strict Country Filter)',
    apiEndpoint: 'https://jobicy.com/api/v2/remote-jobs',
    requiredCredentials: [],
    termsUrl: 'https://jobicy.com/jobs-rss-feed',
    rateLimit: 'Respectful public feed',
    supportedParams: ['tag', 'count', 'enabledMarkets'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'FREE_PUBLIC_FEED',
    accessLabel: 'Free Public Feed',
    freeNote: 'Free remote job feed filtered to Anywhere / enabled countries',
    notes: 'Returns remote listings tagged by role with clear remote location eligibility filtering.',
  },
  {
    id: 'COMPANY_WATCHLIST',
    name: 'Company Career Watchlist (Greenhouse / Lever / Ashby)',
    originalSource: 'Direct Company Career Pages',
    collectionMethod: 'COMPANY_CAREER_FEED',
    technicalProvider: 'COMPANY_WATCHLIST',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Direct Public Employer ATS Endpoints',
    apiEndpoint: 'Greenhouse / Lever / Ashby / RSS',
    requiredCredentials: [],
    termsUrl: '',
    rateLimit: 'On-demand & scheduled per-company check',
    supportedParams: ['companyName', 'atsType', 'boardToken'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'OFFICIAL_PUBLIC_API',
    accessLabel: 'Free Direct Company Feed',
    freeNote: 'Zero-key direct checks against your chosen employers',
    notes: 'Tracks open positions straight from company career boards hosted on Greenhouse, Lever, Ashby, or public RSS feeds.',
  },
  {
    id: 'JSEARCH',
    name: 'JSearch (LinkedIn / Indeed / Glassdoor Aggregator)',
    originalSource: 'LinkedIn / Indeed / Glassdoor / Employers',
    collectionMethod: 'LICENSED_AGGREGATOR',
    technicalProvider: 'JSEARCH',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'API_KEY',
    integrationMethod: 'RapidAPI Licensed Aggregation API',
    apiEndpoint: 'https://jsearch.p.rapidapi.com/search',
    requiredCredentials: ['RapidAPI Key'],
    termsUrl: 'https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch',
    rateLimit: 'Per RapidAPI subscription tier',
    supportedParams: ['query', 'country', 'date_posted', 'employment_types', 'remote_jobs_only', 'page'],
    baseStatus: 'REQUIRES_API_KEY',
    credentialKey: 'JSEARCH',
    isFree: false,
    canToggle: true,
    accessCategory: 'PAID_API',
    accessLabel: 'Optional Paid API',
    notes: 'Executes separate per-country requests for India (in), Malaysia (my), Singapore (sg), and Australia (au). Distinguishes aggregator discovery from employer destination.',
  },
  {
    id: 'ADZUNA',
    name: 'Adzuna Jobs API',
    originalSource: 'Adzuna / Partner Job Boards',
    collectionMethod: 'LICENSED_AGGREGATOR',
    technicalProvider: 'ADZUNA',
    countries: ['IN', 'SG', 'AU'],
    authType: 'API_KEY',
    integrationMethod: 'Official Country-Indexed REST API',
    apiEndpoint: 'https://api.adzuna.com/v1/api/jobs/{country}/search/{page}',
    requiredCredentials: ['Adzuna App ID', 'Adzuna App Key'],
    termsUrl: 'https://developer.adzuna.com/terms',
    rateLimit: '25 req/min free developer tier',
    supportedParams: ['what', 'where', 'salary_min', 'full_time', 'results_per_page'],
    baseStatus: 'REQUIRES_API_KEY',
    credentialKey: 'ADZUNA',
    isFree: false,
    canToggle: true,
    accessCategory: 'PAID_API',
    accessLabel: 'Optional API Key (Free Dev Tier)',
    notes: 'Dedicated country endpoints for India (/in/), Singapore (/sg/), and Australia (/au/). Malaysia is covered via Watchlist and Gmail Alerts.',
  },
  {
    id: 'APIFY',
    name: 'Apify Configured Actors',
    originalSource: 'User-Configured Portal Actors (SEEK / JobStreet / LinkedIn / Naukri)',
    collectionMethod: 'APIFY_ACTOR',
    technicalProvider: 'APIFY',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'API_KEY',
    integrationMethod: 'User-Authorized Apify Actor SDK',
    apiEndpoint: 'https://api.apify.com/v2/acts/{actorId}/runs',
    requiredCredentials: ['Apify Personal API Token'],
    termsUrl: 'https://apify.com/terms-of-use',
    rateLimit: 'Per Apify account compute units & configured budget caps',
    supportedParams: ['actorId', 'inputJson', 'maxItemsPerRun', 'maxBudgetUsd'],
    baseStatus: 'REQUIRES_API_KEY',
    credentialKey: 'APIFY',
    isFree: false,
    canToggle: true,
    accessCategory: 'OPTIONAL_APIFY',
    accessLabel: 'Optional Apify Actor',
    notes: 'Optional power-user bridge executing only actors explicitly configured by you with strict item and budget caps.',
  },
  {
    id: 'SEEK_PARTNER',
    name: 'SEEK Partner API (SEEK / JobStreet)',
    originalSource: 'SEEK / JobStreet',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'SEEK_PARTNER',
    countries: ['AU', 'MY', 'SG'],
    authType: 'OAUTH_PARTNER',
    integrationMethod: 'SEEK Developer Partner OAuth API',
    apiEndpoint: 'https://graphql.seek.com/graphql',
    requiredCredentials: ['SEEK Partner Client ID', 'SEEK Partner Client Secret'],
    termsUrl: 'https://developer.seek.com/',
    rateLimit: 'Partner agreement quota',
    supportedParams: ['where', 'keywords', 'salaryRange', 'workTypes'],
    baseStatus: 'PARTNER_APPROVAL_REQUIRED',
    credentialKey: 'SEEK_PARTNER',
    isFree: false,
    canToggle: true,
    accessCategory: 'PARTNER_API',
    accessLabel: 'Partner Approval Required',
    notes: 'Requires approved SEEK Developer Partner access; otherwise use SEEK/JobStreet Gmail Job Alerts.',
  },
  {
    id: 'NAUKRI',
    name: 'Naukri.com (India)',
    originalSource: 'Naukri',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['IN'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Job Alert Parser (Read-Only) + Optional User Apify Actor',
    apiEndpoint: 'gmail://naukri.com',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://www.naukri.com/termsconditions',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'keywords', 'cities'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails',
    notes: 'No open public search API; Career OS splits multi-listing Naukri email alerts from your Gmail inbox into individual jobs.',
  },
  {
    id: 'NATIONAL_CAREER_SERVICE',
    name: 'National Career Service (India)',
    originalSource: 'National Career Service',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['IN'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Portal & Gmail Job Alert Parser (ncs.gov.in)',
    apiEndpoint: 'gmail://ncs.gov.in',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://www.ncs.gov.in/',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'keywords'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Official Indian portal via email alerts (no open public search API)',
    notes: 'NCS India does not expose an unauthenticated public search JSON API; Career OS monitors ncs.gov.in alert digests in Gmail.',
  },
  {
    id: 'FOUNDIT',
    name: 'Foundit India (Monster India)',
    originalSource: 'Foundit',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['IN', 'MY', 'SG'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Job Alert Parser',
    apiEndpoint: 'gmail://foundit.in',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://www.foundit.in/info/terms-of-use',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'keywords'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails',
    notes: 'Automatically parses Foundit India/SEA multi-job alert emails when Gmail Job Alert sync runs.',
  },
  {
    id: 'INSTAHYRE',
    name: 'Instahyre / Hirist / Cutshort / iimjobs (India)',
    originalSource: 'Instahyre / Hirist / Cutshort / iimjobs',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['IN'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Job Alert & Recruiter Invite Parser',
    apiEndpoint: 'gmail://instahyre.com',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://www.instahyre.com/terms/',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'keywords'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails',
    notes: 'Captures curated India tech & leadership alert emails cleanly without bypassing anti-bot controls.',
  },
  {
    id: 'JOBSTREET_MY',
    name: 'JobStreet Malaysia',
    originalSource: 'JobStreet',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['MY'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Alert Parser / SEEK Partner API',
    apiEndpoint: 'gmail://jobstreet.com',
    requiredCredentials: ['Google Workspace OAuth or SEEK Partner'],
    termsUrl: 'https://www.jobstreet.com.my/terms-and-conditions',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'cities'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails',
    notes: 'Extracts individual JobStreet Malaysia listings from Gmail job alert digests.',
  },
  {
    id: 'HIREDLY',
    name: 'Hiredly & MYFutureJobs (Malaysia)',
    originalSource: 'Hiredly / MYFutureJobs',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['MY'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Job Alert Parser',
    apiEndpoint: 'gmail://hiredly.com',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://my.hiredly.com/terms',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains', 'keywords'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails (myfuturejobs.gov.my & hiredly.com)',
    notes: 'Ingests Hiredly and MYFutureJobs (myfuturejobs.gov.my) email alerts into normalized MY jobs.',
  },
  {
    id: 'JOBSTREET_SG',
    name: 'JobStreet Singapore & FastJobs SG',
    originalSource: 'JobStreet / FastJobs',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['SG'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Job Alert Parser',
    apiEndpoint: 'gmail://jobstreet.com',
    requiredCredentials: ['Google Workspace OAuth'],
    termsUrl: 'https://www.jobstreet.com.sg/terms-and-conditions',
    rateLimit: 'Synced with Gmail alert delivery',
    supportedParams: ['allowedDomains'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail job alert emails',
    notes: 'Splits daily Singapore digest emails into individual tracked roles.',
  },
  {
    id: 'WORKFORCE_AU',
    name: 'Workforce Australia / Jora AU',
    originalSource: 'Workforce Australia / Jora',
    collectionMethod: 'GMAIL_ALERT',
    technicalProvider: 'GMAIL_API',
    countries: ['AU'],
    authType: 'GMAIL_ALERT',
    integrationMethod: 'Gmail Alert Parser + Adzuna AU + JSearch AU',
    apiEndpoint: 'gmail://jora.com',
    requiredCredentials: ['Google Workspace OAuth or Adzuna Key'],
    termsUrl: 'https://www.workforceaustralia.gov.au/',
    rateLimit: 'Per Gmail sync interval',
    supportedParams: ['cities', 'states', 'timeZone'],
    baseStatus: 'EMAIL_ALERTS_ONLY',
    isFree: true,
    canToggle: false,
    accessCategory: 'GMAIL_ALERT',
    accessLabel: 'Gmail Alert Ingestion',
    freeNote: 'Uses Gmail alerts (workforceaustralia.gov.au & jora.com)',
    notes: 'Australian roles are discovered via Watchlist, free remote feeds, Workforce Australia/Jora/SEEK Gmail alerts, or optional Adzuna/JSearch keys.',
  },
  {
    id: 'REMOTIVE',
    name: 'Remotive (Country-Filtered)',
    originalSource: 'Remotive',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'REMOTIVE',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Public Remote JSON API (Strict Country Filter)',
    apiEndpoint: 'https://remotive.com/api/remote-jobs',
    requiredCredentials: [],
    termsUrl: 'https://remotive.com/api-documentation',
    rateLimit: 'Respectful public feed',
    supportedParams: ['search', 'limit'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'FREE_PUBLIC_FEED',
    accessLabel: 'Free Public Feed',
    freeNote: 'No API key required; strict non-US filter',
    notes: 'Strictly excludes US-only remote listings unless Worldwide or your enabled countries (IN/MY/SG/AU) are permitted.',
  },
  {
    id: 'ARBEITNOW',
    name: 'Arbeitnow (Country-Filtered)',
    originalSource: 'Arbeitnow',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'ARBEITNOW',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Public Job Board JSON API (Strict Country Filter)',
    apiEndpoint: 'https://www.arbeitnow.com/api/job-board-api',
    requiredCredentials: [],
    termsUrl: 'https://www.arbeitnow.com/blog/job-board-api',
    rateLimit: 'Public paginated endpoint',
    supportedParams: ['page'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'FREE_PUBLIC_FEED',
    accessLabel: 'Free Public Feed',
    freeNote: 'No API key required',
    notes: 'Filtered strictly to listings open to your enabled markets.',
  },
  {
    id: 'RSS',
    name: 'Company Career Pages & RSS Feeds',
    originalSource: 'Employer Career Websites',
    collectionMethod: 'RSS_FEED',
    technicalProvider: 'RSS',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'RSS',
    integrationMethod: 'Public RSS/XML Feed Reader',
    apiEndpoint: 'https://*/feed.xml',
    requiredCredentials: [],
    termsUrl: '',
    rateLimit: '8s per feed timeout, SSRF guarded',
    supportedParams: ['rssFeeds'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'FREE_PUBLIC_FEED',
    accessLabel: 'Free RSS Feed',
    freeNote: 'No API key required',
    notes: 'Reads company ATS/career RSS feeds configured in Discovery or Market Preferences.',
  },
  {
    id: 'SAFE_TEST_ADAPTER',
    name: 'Safe Test Adapter (4-Country QA)',
    originalSource: 'Synthetic Test Fixture',
    collectionMethod: 'SAFE_TEST_ADAPTER',
    technicalProvider: 'SAFE_TEST_ADAPTER',
    countries: ['IN', 'MY', 'SG', 'AU'],
    authType: 'NONE',
    integrationMethod: 'Local Synthetic Verification Endpoint',
    apiEndpoint: '/api/test-adapter/submit',
    requiredCredentials: [],
    termsUrl: '',
    rateLimit: 'Unlimited local testing',
    supportedParams: ['countries'],
    baseStatus: 'AVAILABLE',
    isFree: true,
    canToggle: true,
    accessCategory: 'TEST_ADAPTER',
    accessLabel: 'Local Test Adapter',
    freeNote: 'Active only when Production Mode is OFF',
    notes: 'Provides deterministic IN/MY/SG/AU sample listings to safely verify matching, tailoring, and submission without touching real employers.',
  },
];

export async function listJobProviders(): Promise<JobProviderInfo[]> {
  const credentials = await listCredentialSummaries();
  const credMap = new Map(credentials.map((c) => [c.provider, c]));
  const settings = await getAutomationSettings();
  const runs = await listJobSourceRuns();

  return PROVIDER_SPECS.map((spec) => {
    let status = spec.baseStatus;
    let lastSuccessfulConnection: string | null = null;
    let lastError: string | null = null;

    if (spec.credentialKey) {
      const cred = credMap.get(spec.credentialKey);
      if (cred?.configured) {
        if (cred.lastTestStatus === 'FAILED') {
          status = 'AUTHENTICATION_FAILED';
          lastError = cred.lastTestMessage;
        } else if (cred.lastTestStatus === 'CONNECTED') {
          status = spec.id === 'APIFY' && settings.apifyActors.some((a) => a.enabled) ? 'APIFY_ACTOR_CONFIGURED' : 'CONNECTED';
          lastSuccessfulConnection = cred.lastTestedAt;
        } else if (spec.baseStatus === 'REQUIRES_API_KEY') {
          status = spec.id === 'APIFY' && settings.apifyActors.some((a) => a.enabled) ? 'APIFY_ACTOR_CONFIGURED' : 'AVAILABLE';
        }
      }
    }

    const matchingRuns = runs.filter(
      (r) =>
        r.providerId === spec.id ||
        (spec.authType === 'GMAIL_ALERT' && r.providerId === 'GMAIL_ALERTS' && r.originalSource.toLowerCase().includes(spec.originalSource.split(' ')[0].toLowerCase()))
    );
    const lastSuccessRun = matchingRuns.find((r) => r.status === 'OK' || r.status === 'SUCCEEDED');
    const lastFailRun = matchingRuns.find((r) => r.status === 'ERROR' || r.status === 'FAILED');

    if (lastSuccessRun && !lastSuccessfulConnection) {
      lastSuccessfulConnection = lastSuccessRun.startedAt;
    }
    if (lastFailRun && !lastError && (!lastSuccessRun || lastFailRun.startedAt > lastSuccessRun.startedAt)) {
      lastError = lastFailRun.errorMessage || 'Recent run failed';
    }

    const enabled = spec.canToggle
      ? (settings.enabledProviders || []).includes(spec.id)
      : settings.gmailAlerts?.enabled ?? true;

    return {
      id: spec.id,
      name: spec.name,
      originalSource: spec.originalSource,
      collectionMethod: spec.collectionMethod,
      technicalProvider: spec.technicalProvider,
      countries: spec.countries,
      authType: spec.authType,
      integrationMethod: spec.integrationMethod,
      apiEndpoint: spec.apiEndpoint,
      requiredCredentials: spec.requiredCredentials,
      termsUrl: spec.termsUrl,
      rateLimit: spec.rateLimit,
      supportedParams: spec.supportedParams,
      status,
      lastSuccessfulConnection,
      lastError,
      notes: spec.notes,
      isFree: spec.isFree,
      enabled,
      canToggle: spec.canToggle,
      accessCategory: spec.accessCategory,
      accessLabel: spec.accessLabel,
      freeNote: spec.freeNote,
      stats: {
        totalRuns: matchingRuns.length,
        retrievedCount: matchingRuns.reduce((acc, r) => acc + r.retrievedCount, 0),
        savedCount: matchingRuns.reduce((acc, r) => acc + r.savedCount, 0),
        duplicateCount: matchingRuns.reduce((acc, r) => acc + r.duplicateCount, 0),
        expiredCount: matchingRuns.reduce((acc, r) => acc + r.expiredCount, 0),
        estimatedCostUsd: Number(matchingRuns.reduce((acc, r) => acc + r.estimatedCostUsd, 0).toFixed(4)),
        lastRunAt: matchingRuns[0]?.startedAt || null,
      },
    };
  });
}

export async function testJobProviderConnection(providerId: string): Promise<{
  ok: boolean;
  providerId: string;
  status: string;
  message: string;
  sampleCount?: number;
}> {
  const id = String(providerId || '').toUpperCase();
  const spec = PROVIDER_SPECS.find((s) => s.id === id);
  if (!spec) {
    return { ok: false, providerId: id, status: 'UNKNOWN', message: `Unknown job provider "${id}".` };
  }

  const probeEndpoint = async (url: string, pickCount: (data: any) => number, label: string) => {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'CareerOS/2.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return {
          ok: false,
          providerId: id,
          status: 'CONNECTION_FAILED',
          message: `${label} returned HTTP ${res.status}.`,
        };
      }
      const data = await res.json();
      const count = pickCount(data);
      return {
        ok: true,
        providerId: id,
        status: 'CONNECTED',
        sampleCount: count,
        message: `${label} reachable (${count} live listings inspected).`,
      };
    } catch (err: any) {
      return {
        ok: false,
        providerId: id,
        status: 'CONNECTION_FAILED',
        message: `${label} connection error: ${err?.message || 'Timeout'}`,
      };
    }
  };

  if (id === 'MYCAREERSFUTURE') {
    return probeEndpoint(
      'https://api.mycareersfuture.gov.sg/v2/jobs?limit=3&page=0&search=software',
      (d) => (Array.isArray(d?.results) ? d.results.length : 0),
      'MyCareersFuture SG'
    );
  }
  if (id === 'REMOTEOK') {
    return probeEndpoint(
      'https://remoteok.com/api',
      (d) => (Array.isArray(d) ? Math.max(0, d.length - 1) : 0),
      'Remote OK'
    );
  }
  if (id === 'JOBICY') {
    return probeEndpoint(
      'https://jobicy.com/api/v2/remote-jobs?count=5',
      (d) => (Array.isArray(d?.jobs) ? d.jobs.length : 0),
      'Jobicy'
    );
  }
  if (id === 'REMOTIVE') {
    return probeEndpoint(
      'https://remotive.com/api/remote-jobs?limit=5&search=software',
      (d) => (Array.isArray(d?.jobs) ? d.jobs.length : 0),
      'Remotive'
    );
  }
  if (id === 'ARBEITNOW') {
    return probeEndpoint(
      'https://www.arbeitnow.com/api/job-board-api',
      (d) => (Array.isArray(d?.data) ? d.data.length : 0),
      'Arbeitnow'
    );
  }
  if (id === 'COMPANY_WATCHLIST') {
    const settings = await getAutomationSettings();
    const count = (settings.companyWatchlist || []).filter((w) => w.enabled).length;
    return {
      ok: true,
      providerId: id,
      status: 'AVAILABLE',
      sampleCount: count,
      message:
        count > 0
          ? `Watchlist ready with ${count} active employer career board(s). Use "Check Watchlist Now" to pull live roles.`
          : 'Watchlist ready. Add any company hosted on Greenhouse, Lever, Ashby, or RSS.',
    };
  }
  if (id === 'RSS') {
    const settings = await getAutomationSettings();
    const count = (settings.searchCriteria?.rssFeeds || []).length;
    return {
      ok: true,
      providerId: id,
      status: 'AVAILABLE',
      sampleCount: count,
      message: count > 0 ? `${count} RSS feed URL(s) configured.` : 'No custom RSS feed URLs added yet.',
    };
  }
  if (id === 'SAFE_TEST_ADAPTER') {
    return {
      ok: true,
      providerId: id,
      status: 'AVAILABLE',
      sampleCount: 5,
      message: 'Local synthetic 4-country test adapter is ready (active only when Production Mode is OFF).',
    };
  }
  if (spec.authType === 'GMAIL_ALERT') {
    const settings = await getAutomationSettings();
    return {
      ok: Boolean(settings.gmailAlerts?.enabled),
      providerId: id,
      status: 'EMAIL_ALERTS_ONLY',
      message: `Reads alert emails matching ${spec.apiEndpoint.replace('gmail://', '')} when Gmail Job Alert Sync runs.`,
    };
  }
  if (spec.credentialKey) {
    const credentials = await listCredentialSummaries();
    const cred = credentials.find((c) => c.provider === spec.credentialKey);
    if (!cred?.configured) {
      return {
        ok: false,
        providerId: id,
        status: 'REQUIRES_API_KEY',
        message: `${spec.name} is optional and has no API key configured in Settings yet.`,
      };
    }
    return {
      ok: cred.lastTestStatus !== 'FAILED',
      providerId: id,
      status: cred.lastTestStatus === 'CONNECTED' ? 'CONNECTED' : cred.lastTestStatus,
      message: cred.lastTestMessage || `${spec.name} credentials saved.`,
    };
  }
  return { ok: true, providerId: id, status: spec.baseStatus, message: spec.notes };
}
