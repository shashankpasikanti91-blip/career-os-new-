/**
 * Career OS — Four-Country Job Discovery, Canonical Normalization & Deduplication
 * Copyright (c) 2026 Shashank Pasikanti (https://github.com/shashankpasikanti/Career-OS)
 * Derived from AienTech/Dossier architecture · Licensed under AGPL-3.0
 */
import crypto from 'node:crypto';
import net from 'node:net';
import type {
  CollectionMethod,
  CompanyWatchlistItem,
  JobFreshnessStatus,
  JobOpportunity,
  MarketConfig,
  SearchCriteriaConfig,
  SubmissionMethod,
  TargetCountryCode,
} from '../types/career.ts';
import { getProviderSecrets } from './credentials.ts';
import {
  DB_ENGINE,
  dbAll,
  dbGet,
  dbInsertAndGetId,
  dbRun,
  getAutomationSettings,
  logError,
  mapJobRow,
  recordJobSourceObservation,
  recordJobSourceRun,
  recordMergeCandidate,
  recordRawJobRecord,
  saveAutomationSettings,
} from './db.ts';
import { getActiveUserId } from './userContext.ts';

export interface DiscoveryResult {
  fetched: number;
  inserted: number;
  duplicatesSkipped: number;
  outsideMarketFiltered: number;
  mergeCandidatesFlagged: number;
  expiredFiltered: number;
  providerStatus: Array<{
    provider: string;
    countryCode?: string;
    status: 'OK' | 'SKIPPED' | 'ERROR';
    fetched: number;
    message: string;
  }>;
  insertedJobs: JobOpportunity[];
}

export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeKeyPart(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizeCompanyKeyPart(val: string): string {
  return normalizeKeyPart(val)
    .replace(/\b(pte ltd|pty ltd|sdn bhd|pvt ltd|private limited|co ltd|limited|ltd|inc|llc|corp|gmbh|plc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccard(a: string, b: string): number {
  const ta = new Set(normalizeKeyPart(a).split(' ').filter(Boolean));
  const tb = new Set(normalizeKeyPart(b).split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) {
    if (tb.has(t)) inter += 1;
  }
  return inter / (ta.size + tb.size - inter);
}

export function canonicalizeJobUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    for (const param of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'ref',
      'refId',
      'trk',
      'trkEmail',
      'tracking',
      'trackingId',
      'midToken',
      'midSig',
      'eid',
      'otpToken',
      'src',
      'xp',
      'sid',
    ]) {
      u.searchParams.delete(param);
    }
    let cleanPath = u.pathname;
    if (/linkedin\.com$/i.test(u.hostname) && cleanPath.startsWith('/comm/jobs/view/')) {
      cleanPath = cleanPath.replace(/^\/comm\/jobs\/view\//, '/jobs/view/');
    }
    return `${u.origin}${cleanPath}`.toLowerCase().replace(/\/+$/, '');
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function buildDedupeKey(company: string, title: string, location: string, externalId?: string, url?: string): string {
  const cleanUrl = canonicalizeJobUrl(url || '');
  const normCompany = normalizeCompanyKeyPart(company) || normalizeKeyPart(company);
  const base = `${normCompany}::${normalizeKeyPart(title)}::${normalizeKeyPart(location || 'remote')}`;
  const material = cleanUrl && !cleanUrl.includes('/api/test-adapter') ? `${base}::${cleanUrl}` : base || externalId || '';
  const hash = crypto.createHash('sha256').update(material).digest('hex').slice(0, 24);
  return `${(normCompany || normalizeKeyPart(company)).slice(0, 20) || 'job'}_${hash}`;
}

export function validatePublicHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error(`Blocked non-public host: ${host}`);
  }
  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254)
    ) {
      throw new Error(`Blocked private IPv4 address: ${host}`);
    }
  }
  return parsed;
}

export function extractRequirementsFromText(description: string): string[] {
  const keywords = [
    'TypeScript', 'JavaScript', 'React', 'Next.js', 'Vue', 'Angular', 'Node.js', 'Express',
    'Python', 'FastAPI', 'Django', 'PostgreSQL', 'SQL', 'Redis', 'MongoDB',
    'Docker', 'Kubernetes', 'Terraform', 'AWS', 'GCP', 'Azure', 'Linux', 'CI/CD',
    'Go', 'Java', 'Spring Boot', 'Kotlin', 'Swift', 'Rust', 'GraphQL', 'REST',
    'Kafka', 'Spark', 'Tailwind', 'Playwright', 'Figma', 'PowerBI', 'Tableau',
    'Machine Learning', 'LLM', 'AI',
  ];
  const lower = description.toLowerCase();
  return keywords.filter((kw) => lower.includes(kw.toLowerCase())).slice(0, 12);
}

export function extractExperienceLevel(text: string, fallback = 'Mid-Senior'): string {
  const clean = (text || '').slice(0, 2500);
  const yrMatch = clean.match(/\b(\d{1,2}\s*(?:\+|to|-)?\s*\d{0,2}\s*(?:yrs?|years?)(?:\s+of)?(?:\s+experience)?)/i);
  if (yrMatch) return yrMatch[1].replace(/\s+/g, ' ').trim();
  if (/\b(principal|staff|distinguished|architect)\b/i.test(clean)) return 'Staff / Principal';
  if (/\b(senior|sr\.?|lead)\b/i.test(clean)) return 'Senior';
  if (/\b(junior|jr\.?|entry[- ]level|graduate|fresher)\b/i.test(clean)) return 'Entry / Junior';
  return fallback;
}

export function sanitizeAtsBoardToken(raw: string): string {
  const trimmed = (raw || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      const parts = u.pathname.split('/').filter(Boolean);
      const candidate = parts[parts.length - 1] || '';
      if (/^[a-zA-Z0-9._-]{2,80}$/.test(candidate)) return candidate;
    } catch {
      // fall through to validation error
    }
  }
  if (!/^[a-zA-Z0-9._-]{2,80}$/.test(trimmed)) {
    throw new Error('Board token must be 2–80 characters (letters, numbers, ".", "_", or "-").');
  }
  return trimmed;
}

export function extractRecruiterEmail(text: string): string {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0] : '';
}

export function verifyJobFreshness(
  job: Pick<RawDiscoveredJob, 'postedAt' | 'expiresAt' | 'description' | 'applyUrl' | 'title'> & {
    isExpired?: boolean;
    isOpen?: boolean;
  },
  maxFreshnessDays = 30
): { freshnessStatus: JobFreshnessStatus; isOpen: boolean; isExpired: boolean; reason: string } {
  const nowMs = Date.now();
  if (job.isExpired || job.isOpen === false) {
    return { freshnessStatus: 'EXPIRED', isOpen: false, isExpired: true, reason: 'Listing previously marked expired or closed.' };
  }
  if (job.expiresAt) {
    const expMs = new Date(job.expiresAt).getTime();
    if (!Number.isNaN(expMs) && expMs < nowMs) {
      return { freshnessStatus: 'EXPIRED', isOpen: false, isExpired: true, reason: `Expired on ${job.expiresAt}.` };
    }
  }
  const lowerDesc = `${job.title || ''} ${(job.description || '').slice(0, 1500)}`.toLowerCase();
  if (
    /\b(position filled|no longer accepting applications|job has closed|role is closed|vacancy closed)\b/i.test(
      lowerDesc
    )
  ) {
    return { freshnessStatus: 'CLOSED', isOpen: false, isExpired: true, reason: 'Job description indicates vacancy is closed.' };
  }
  if (job.postedAt) {
    const postedMs = new Date(job.postedAt).getTime();
    if (!Number.isNaN(postedMs)) {
      const ageDays = (nowMs - postedMs) / 86400_000;
      if (ageDays > maxFreshnessDays) {
        return {
          freshnessStatus: 'EXPIRED',
          isOpen: false,
          isExpired: true,
          reason: `Posted ${Math.round(ageDays)} days ago (exceeds ${maxFreshnessDays}-day freshness cutoff).`,
        };
      }
      return { freshnessStatus: 'NEW', isOpen: true, isExpired: false, reason: `Posted ${Math.round(ageDays)} days ago.` };
    }
  }
  if (!job.applyUrl) {
    return {
      freshnessStatus: 'APPLICATION_UNAVAILABLE',
      isOpen: true,
      isExpired: false,
      reason: 'Missing direct application URL.',
    };
  }
  return { freshnessStatus: 'POSSIBLY_ACTIVE', isOpen: true, isExpired: false, reason: 'Recently retrieved; posting age unspecified.' };
}

export async function verifyJobUrlActive(jobId: number): Promise<JobOpportunity> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]);
  if (!row) throw new Error('Job not found.');
  const job = mapJobRow(row);
  const now = new Date().toISOString();

  if (job.submissionMethod === 'SAFE_TEST_ADAPTER' || job.applyUrl.startsWith('/api/test-adapter')) {
    await dbRun(
      'UPDATE jobs SET freshness_status = ?, last_verified_at = ?, is_open = ?, is_expired = ? WHERE id = ? AND user_id = ?',
      [
        'VERIFIED_ACTIVE',
        now,
        DB_ENGINE === 'postgres' ? true : 1,
        DB_ENGINE === 'postgres' ? false : 0,
        jobId,
        userId,
      ]
    );
    return mapJobRow((await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]))!);
  }

  const targetUrl = job.applyUrl || job.originalUrl;
  if (!targetUrl) {
    await dbRun('UPDATE jobs SET freshness_status = ?, last_verified_at = ? WHERE id = ? AND user_id = ?', [
      'APPLICATION_UNAVAILABLE',
      now,
      jobId,
      userId,
    ]);
    return mapJobRow((await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]))!);
  }

  try {
    validatePublicHttpUrl(targetUrl);
    const res = await fetch(targetUrl, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'CareerOS-FreshnessCheck/2.0' },
    });
    let nextStatus: JobFreshnessStatus = 'POSSIBLY_ACTIVE';
    let isOpen = true;
    let isExpired = false;
    if (res.status >= 200 && res.status < 400) {
      nextStatus = 'VERIFIED_ACTIVE';
    } else if (res.status === 404 || res.status === 410) {
      nextStatus = 'CLOSED';
      isOpen = false;
      isExpired = true;
    } else if (res.status >= 500) {
      nextStatus = 'SOURCE_UNAVAILABLE';
    } else {
      nextStatus = 'REQUIRES_RECHECK';
    }
    await dbRun(
      'UPDATE jobs SET freshness_status = ?, last_verified_at = ?, is_open = ?, is_expired = ? WHERE id = ? AND user_id = ?',
      [
        nextStatus,
        now,
        DB_ENGINE === 'postgres' ? isOpen : isOpen ? 1 : 0,
        DB_ENGINE === 'postgres' ? isExpired : isExpired ? 1 : 0,
        jobId,
        userId,
      ]
    );
  } catch {
    await dbRun('UPDATE jobs SET freshness_status = ?, last_verified_at = ? WHERE id = ? AND user_id = ?', [
      'SOURCE_UNAVAILABLE',
      now,
      jobId,
      userId,
    ]);
  }
  return mapJobRow((await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [jobId, userId]))!);
}

const COUNTRY_NAME_MAP: Record<string, { code: TargetCountryCode; name: string; currency: string }> = {
  IN: { code: 'IN', name: 'India', currency: 'INR' },
  MY: { code: 'MY', name: 'Malaysia', currency: 'MYR' },
  SG: { code: 'SG', name: 'Singapore', currency: 'SGD' },
  AU: { code: 'AU', name: 'Australia', currency: 'AUD' },
  US: { code: 'US', name: 'United States', currency: 'USD' },
};

const CITY_COUNTRY_HINTS: Array<{ pattern: RegExp; code: TargetCountryCode; city: string; region: string }> = [
  { pattern: /\b(bengaluru|bangalore)\b/i, code: 'IN', city: 'Bengaluru', region: 'Karnataka' },
  { pattern: /\bhyderabad\b/i, code: 'IN', city: 'Hyderabad', region: 'Telangana' },
  { pattern: /\bpune\b/i, code: 'IN', city: 'Pune', region: 'Maharashtra' },
  { pattern: /\bmumbai\b/i, code: 'IN', city: 'Mumbai', region: 'Maharashtra' },
  { pattern: /\b(gurugram|gurgaon|noida|new delhi|delhi ncr)\b/i, code: 'IN', city: 'Delhi NCR', region: 'NCR' },
  { pattern: /\bchennai\b/i, code: 'IN', city: 'Chennai', region: 'Tamil Nadu' },
  { pattern: /\bkuala lumpur\b/i, code: 'MY', city: 'Kuala Lumpur', region: 'WP Kuala Lumpur' },
  { pattern: /\b(petaling jaya|cyberjaya|selangor|subang)\b/i, code: 'MY', city: 'Selangor', region: 'Selangor' },
  { pattern: /\b(penang|georgetown)\b/i, code: 'MY', city: 'Penang', region: 'Pulau Pinang' },
  { pattern: /\bjohor bahru\b/i, code: 'MY', city: 'Johor Bahru', region: 'Johor' },
  { pattern: /\bsingapore\b/i, code: 'SG', city: 'Singapore', region: 'Central Region' },
  { pattern: /\bsydney\b/i, code: 'AU', city: 'Sydney', region: 'NSW' },
  { pattern: /\bmelbourne\b/i, code: 'AU', city: 'Melbourne', region: 'VIC' },
  { pattern: /\bbrisbane\b/i, code: 'AU', city: 'Brisbane', region: 'QLD' },
  { pattern: /\bperth\b/i, code: 'AU', city: 'Perth', region: 'WA' },
  { pattern: /\badelaide\b/i, code: 'AU', city: 'Adelaide', region: 'SA' },
  { pattern: /\bcanberra\b/i, code: 'AU', city: 'Canberra', region: 'ACT' },
];

export function inferAustralianTimeZone(locationText: string): string {
  const lower = locationText.toLowerCase();
  if (lower.includes('perth') || /\bwa\b/.test(lower)) return 'Australia/Perth';
  if (lower.includes('adelaide') || /\bsa\b/.test(lower)) return 'Australia/Adelaide';
  if (lower.includes('brisbane') || lower.includes('gold coast') || /\bqld\b/.test(lower)) return 'Australia/Brisbane';
  if (lower.includes('melbourne') || /\bvic\b/.test(lower)) return 'Australia/Melbourne';
  return 'Australia/Sydney';
}

export function detectJobGeography(raw: {
  countryCode?: string;
  location?: string;
  description?: string;
  applyUrl?: string;
  salaryCurrency?: string;
}): {
  countryCode: string;
  countryName: string;
  city: string;
  region: string;
  remoteEligibleCountries: string[];
  isUsRestricted: boolean;
} {
  const loc = (raw.location || '').trim();
  const hay = `${loc} ${(raw.description || '').slice(0, 1200)} ${raw.applyUrl || ''}`;
  const explicit = (raw.countryCode || '').toUpperCase().trim();

  let code = explicit;
  let city = '';
  let region = '';

  for (const hint of CITY_COUNTRY_HINTS) {
    if (hint.pattern.test(loc) || hint.pattern.test(hay)) {
      if (!code) code = hint.code;
      city = hint.city;
      region = hint.region;
      break;
    }
  }

  if (!code) {
    if (/\bindia\b|naukri\.com|foundit\.in|instahyre\.com|hirist\.tech/i.test(hay)) code = 'IN';
    else if (/\bmalaysia\b|jobstreet\.com\.my|hiredly\.com/i.test(hay)) code = 'MY';
    else if (/\bsingapore\b|mycareersfuture\.gov\.sg|jobstreet\.com\.sg/i.test(hay)) code = 'SG';
    else if (/\baustralia\b|seek\.com\.au|jora\.com/i.test(hay)) code = 'AU';
    else if (
      /\bunited states\b|\busa\b|,\s*(ca|ny|tx|wa|ma|il|fl|va|co|ga)\b|\bremote\s*\(?(us|usa)\b|\bus-only\b|\bus work authorization\b/i.test(
        loc + ' ' + hay.slice(0, 400)
      )
    ) {
      code = 'US';
    }
  }

  const eligible: string[] = [];
  if (/\bindia\b|\bapac\b|\bworldwide\b|\banywhere\b|\bglobal\b/i.test(loc)) eligible.push('IN');
  if (/\bmalaysia\b|\bapac\b|\bworldwide\b|\banywhere\b|\bglobal\b/i.test(loc)) eligible.push('MY');
  if (/\bsingapore\b|\bapac\b|\bworldwide\b|\banywhere\b|\bglobal\b/i.test(loc)) eligible.push('SG');
  if (/\baustralia\b|\bapac\b|\bworldwide\b|\banywhere\b|\bglobal\b/i.test(loc)) eligible.push('AU');
  if (code && !eligible.includes(code)) eligible.push(code);

  const isUsRestricted =
    code === 'US' ||
    (/\b(usa only|us only|united states only|us citizens|must reside in the us|authorized to work in the us)\b/i.test(hay) &&
      !eligible.some((c) => ['IN', 'MY', 'SG', 'AU'].includes(c)));

  const meta = COUNTRY_NAME_MAP[code];
  return {
    countryCode: meta?.code || code || '',
    countryName: meta?.name || '',
    city,
    region,
    remoteEligibleCountries: Array.from(new Set(eligible)),
    isUsRestricted,
  };
}

export function isJobAllowedForEnabledMarkets(
  job: Pick<RawDiscoveredJob, 'countryCode' | 'remoteType' | 'remoteEligibleCountries' | 'location' | 'description' | 'applyUrl'>,
  enabledCountryCodes: string[]
): boolean {
  const geo = detectJobGeography(job);
  const effectiveCode = job.countryCode || geo.countryCode;
  const usEnabled = enabledCountryCodes.includes('US');

  if (geo.isUsRestricted && !usEnabled) {
    return false;
  }
  if (effectiveCode && enabledCountryCodes.includes(effectiveCode)) {
    return true;
  }
  const eligible = Array.from(new Set([...(job.remoteEligibleCountries || []), ...geo.remoteEligibleCountries]));
  if (job.remoteType === 'REMOTE' && eligible.some((c) => enabledCountryCodes.includes(c))) {
    return true;
  }
  return false;
}

export interface RawDiscoveredJob {
  externalId: string;
  source: string;
  originalSource?: string;
  collectionMethod?: CollectionMethod;
  technicalProvider?: string;
  searchQuery?: string;
  sourceRunId?: number | null;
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
  applyUrl: string;
  originalUrl: string;
  submissionMethod: SubmissionMethod;
  recruiterName: string;
  recruiterEmail: string;
  postedAt?: string | null;
  expiresAt?: string | null;
  gmailMessageId?: string;
  gmailThreadId?: string;
  emailSender?: string;
  emailSubject?: string;
  emailReceivedAt?: string;
  listingIndex?: number | null;
}

function matchesSearchCriteria(job: RawDiscoveredJob, criteria: SearchCriteriaConfig): boolean {
  if (criteria.remoteOnly && job.remoteType !== 'REMOTE' && !job.location.toLowerCase().includes('remote')) {
    return false;
  }
  if (criteria.jobTitles.length > 0) {
    const haystack = `${job.title} ${job.description.slice(0, 400)}`.toLowerCase();
    const titleOrSkillHit =
      criteria.jobTitles.some((t) => haystack.includes(t.toLowerCase())) ||
      criteria.skills.some((s) => haystack.includes(s.toLowerCase()));
    if (!titleOrSkillHit) return false;
  }
  return true;
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string> = {}, timeoutMs = 10000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CareerOS/2.0 (+https://localhost)',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMyCareersFutureSg(market: MarketConfig): Promise<RawDiscoveredJob[]> {
  const qStr = market.jobTitles[0] || 'Software Engineer';
  const q = encodeURIComponent(qStr);
  const data = await fetchJsonWithTimeout(`https://api.mycareersfuture.gov.sg/v2/jobs?limit=15&page=0&search=${q}`);
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((j: any) => {
    const desc = stripHtml(`${j.description || ''}\n${j.rolesAndResponsibilities || ''}`);
    const salMin = j.salary?.minimum ? Number(j.salary.minimum) : null;
    const salMax = j.salary?.maximum ? Number(j.salary.maximum) : null;
    const url = j.metadata?.jobPostUrl || `https://www.mycareersfuture.gov.sg/job/${j.uuid || ''}`;
    return {
      externalId: String(j.uuid || url),
      source: 'MyCareersFuture SG',
      originalSource: 'MyCareersFuture',
      collectionMethod: 'OFFICIAL_API',
      technicalProvider: 'MYCAREERSFUTURE',
      searchQuery: qStr,
      title: j.title || 'Singapore Role',
      company: j.postedCompany?.name || j.hiringCompany?.name || 'Singapore Employer',
      companyInfo: j.postedCompany?.description ? stripHtml(j.postedCompany.description).slice(0, 200) : 'Singapore Verified Employer',
      countryCode: 'SG',
      countryName: 'Singapore',
      city: 'Singapore',
      region: j.address?.districts?.[0]?.region || 'Central Region',
      location: 'Singapore',
      remoteType: /remote|hybrid/i.test(desc) ? (/hybrid/i.test(desc) ? 'HYBRID' : 'REMOTE') : 'ONSITE',
      remoteEligibleCountries: ['SG'],
      salaryMin: salMin,
      salaryMax: salMax,
      salaryCurrency: 'SGD',
      salaryText: salMin ? `SGD ${salMin.toLocaleString()} - ${(salMax || salMin).toLocaleString()}/mo` : '',
      experienceLevel: j.minimumYearsExperience ? `${j.minimumYearsExperience}+ yrs` : market.experienceLevel,
      employmentType: j.employmentTypes?.[0]?.employmentType || 'Full-time',
      industry: j.categories?.[0]?.category || 'Information Technology',
      description: desc || 'Listed on MyCareersFuture Singapore.',
      applyUrl: url,
      originalUrl: url,
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: '',
      recruiterEmail: extractRecruiterEmail(desc),
      postedAt: j.metadata?.newPostingDate || null,
      expiresAt: j.metadata?.expiryDate || null,
    };
  });
}

async function fetchRemotiveJobs(criteria: SearchCriteriaConfig): Promise<RawDiscoveredJob[]> {
  const qStr = criteria.jobTitles[0] || 'software';
  const search = encodeURIComponent(qStr);
  const data = await fetchJsonWithTimeout(`https://remotive.com/api/remote-jobs?limit=25&search=${search}`);
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  return jobs.map((j: any) => {
    const desc = stripHtml(j.description || '');
    const loc = j.candidate_required_location || 'Worldwide';
    const geo = detectJobGeography({ location: loc, description: desc, applyUrl: j.url });
    return {
      externalId: String(j.id || j.url),
      source: 'Remotive',
      originalSource: 'Remotive',
      collectionMethod: 'OFFICIAL_API',
      technicalProvider: 'REMOTIVE',
      searchQuery: qStr,
      title: j.title || 'Untitled Role',
      company: j.company_name || 'Unknown Company',
      companyInfo: j.category || '',
      countryCode: geo.countryCode,
      countryName: geo.countryName,
      city: geo.city,
      region: geo.region,
      location: loc,
      remoteType: 'REMOTE',
      remoteEligibleCountries: geo.remoteEligibleCountries,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD',
      salaryText: j.salary || '',
      experienceLevel: 'Mid-Senior',
      employmentType: j.job_type || 'Full-time',
      industry: j.category || 'Technology',
      description: desc,
      applyUrl: j.url || '',
      originalUrl: j.url || '',
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: '',
      recruiterEmail: extractRecruiterEmail(desc),
      postedAt: j.publication_date || null,
    };
  });
}

async function fetchArbeitnowJobs(): Promise<RawDiscoveredJob[]> {
  const data = await fetchJsonWithTimeout('https://www.arbeitnow.com/api/job-board-api');
  const jobs = Array.isArray(data?.data) ? data.data : [];
  return jobs.slice(0, 20).map((j: any) => {
    const desc = stripHtml(j.description || '');
    const loc = j.location || (j.remote ? 'Remote' : 'Europe');
    const geo = detectJobGeography({ location: loc, description: desc, applyUrl: j.url });
    return {
      externalId: String(j.slug || j.url),
      source: 'Arbeitnow',
      originalSource: 'Arbeitnow',
      collectionMethod: 'OFFICIAL_API',
      technicalProvider: 'ARBEITNOW',
      searchQuery: 'default',
      title: j.title || 'Untitled Role',
      company: j.company_name || 'Unknown Company',
      companyInfo: Array.isArray(j.tags) ? j.tags.join(', ') : '',
      countryCode: geo.countryCode,
      countryName: geo.countryName,
      city: geo.city,
      region: geo.region,
      location: loc,
      remoteType: j.remote ? 'REMOTE' : 'HYBRID',
      remoteEligibleCountries: geo.remoteEligibleCountries,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'EUR',
      salaryText: '',
      experienceLevel: extractExperienceLevel(`${j.title} ${desc}`, 'Mid-Level'),
      employmentType: Array.isArray(j.job_types) && j.job_types[0] ? j.job_types[0] : 'Full-time',
      industry: 'Technology',
      description: desc,
      applyUrl: j.url || '',
      originalUrl: j.url || '',
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: '',
      recruiterEmail: extractRecruiterEmail(desc),
    };
  });
}

export function normalizeRemoteOkJob(j: any, searchQuery = 'remoteok'): RawDiscoveredJob | null {
  if (!j || (!j.position && !j.title) || (!j.id && !j.url)) {
    // Index 0 of remoteok.com/api is a legal metadata object without position/id
    return null;
  }
  const title = String(j.position || j.title || '').trim();
  const company = String(j.company || 'Remote OK Employer').trim();
  if (!title || !company) return null;
  const desc = stripHtml(String(j.description || ''));
  const tags = Array.isArray(j.tags) ? j.tags.map((t: unknown) => String(t)).filter(Boolean) : [];
  const loc = String(j.location || 'Worldwide').trim() || 'Worldwide';
  const url = String(j.apply_url || j.url || '').trim();
  const originalUrl = String(j.url || url).trim();
  const geo = detectJobGeography({ location: loc, description: desc, applyUrl: url });
  const salaryMin = typeof j.salary_min === 'number' && j.salary_min > 0 ? Math.round(j.salary_min) : null;
  const salaryMax = typeof j.salary_max === 'number' && j.salary_max > 0 ? Math.round(j.salary_max) : null;
  const postedAt =
    typeof j.date === 'string' && j.date
      ? j.date
      : typeof j.epoch === 'number'
      ? new Date(j.epoch * 1000).toISOString()
      : null;

  return {
    externalId: String(j.id || j.slug || url),
    source: 'Remote OK',
    originalSource: 'Remote OK',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'REMOTEOK',
    searchQuery,
    title,
    company,
    companyInfo: tags.slice(0, 6).join(', '),
    countryCode: geo.countryCode,
    countryName: geo.countryName,
    city: geo.city,
    region: geo.region,
    location: loc,
    remoteType: 'REMOTE',
    remoteEligibleCountries: geo.remoteEligibleCountries,
    salaryMin,
    salaryMax,
    salaryCurrency: 'USD',
    salaryText: salaryMin ? `USD ${salaryMin.toLocaleString()} - ${(salaryMax || salaryMin).toLocaleString()}` : '',
    experienceLevel: extractExperienceLevel(`${title} ${desc}`),
    employmentType: 'Full-time',
    industry: tags[0] || 'Technology',
    description: desc || `${title} at ${company} via Remote OK.`,
    applyUrl: url,
    originalUrl,
    submissionMethod: 'EXTERNAL_PORTAL',
    recruiterName: '',
    recruiterEmail: extractRecruiterEmail(desc),
    postedAt,
  };
}

async function fetchRemoteOkJobs(criteria: SearchCriteriaConfig): Promise<RawDiscoveredJob[]> {
  const data = await fetchJsonWithTimeout('https://remoteok.com/api');
  const rows = Array.isArray(data) ? data : [];
  const qStr = criteria.jobTitles[0] || 'software';
  const normalized: RawDiscoveredJob[] = [];
  for (const item of rows) {
    const mapped = normalizeRemoteOkJob(item, qStr);
    if (mapped) normalized.push(mapped);
    if (normalized.length >= 40) break;
  }
  return normalized;
}

export function normalizeJobicyJob(j: any, searchQuery = 'jobicy'): RawDiscoveredJob | null {
  if (!j || !j.jobTitle || !j.url) return null;
  const title = stripHtml(String(j.jobTitle || '')).trim();
  const company = stripHtml(String(j.companyName || 'Remote Employer')).trim();
  if (!title || !company) return null;
  const desc = stripHtml(String(j.jobDescription || j.jobExcerpt || '')).trim();
  const loc = String(j.jobGeo || 'Anywhere').trim() || 'Anywhere';
  const url = String(j.url || '').trim();
  const geo = detectJobGeography({ location: loc, description: desc, applyUrl: url });
  const salaryMin = j.annualSalaryMin ? Math.round(Number(j.annualSalaryMin)) : null;
  const salaryMax = j.annualSalaryMax ? Math.round(Number(j.annualSalaryMax)) : null;
  const currency = String(j.salaryCurrency || COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD').toUpperCase();

  return {
    externalId: String(j.id || url),
    source: 'Jobicy',
    originalSource: 'Jobicy',
    collectionMethod: 'OFFICIAL_API',
    technicalProvider: 'JOBICY',
    searchQuery,
    title,
    company,
    companyInfo: Array.isArray(j.jobIndustry) ? j.jobIndustry.join(', ') : String(j.jobIndustry || ''),
    countryCode: geo.countryCode,
    countryName: geo.countryName,
    city: geo.city,
    region: geo.region,
    location: loc,
    remoteType: 'REMOTE',
    remoteEligibleCountries: geo.remoteEligibleCountries,
    salaryMin: salaryMin && !Number.isNaN(salaryMin) ? salaryMin : null,
    salaryMax: salaryMax && !Number.isNaN(salaryMax) ? salaryMax : null,
    salaryCurrency: currency,
    salaryText: salaryMin && !Number.isNaN(salaryMin) ? `${currency} ${salaryMin.toLocaleString()} - ${(salaryMax || salaryMin).toLocaleString()}` : '',
    experienceLevel: String(j.jobLevel || extractExperienceLevel(`${title} ${desc}`)),
    employmentType: Array.isArray(j.jobType) && j.jobType[0] ? String(j.jobType[0]) : 'Full-time',
    industry: Array.isArray(j.jobIndustry) && j.jobIndustry[0] ? String(j.jobIndustry[0]) : 'Technology',
    description: desc || `${title} at ${company} via Jobicy.`,
    applyUrl: url,
    originalUrl: url,
    submissionMethod: 'EXTERNAL_PORTAL',
    recruiterName: '',
    recruiterEmail: extractRecruiterEmail(desc),
    postedAt: typeof j.pubDate === 'string' && j.pubDate ? new Date(j.pubDate).toISOString() : null,
  };
}

async function fetchJobicyJobs(criteria: SearchCriteriaConfig): Promise<RawDiscoveredJob[]> {
  const tag = encodeURIComponent((criteria.jobTitles[0] || 'software').split(' ')[0].toLowerCase());
  const data = await fetchJsonWithTimeout(`https://jobicy.com/api/v2/remote-jobs?count=30&tag=${tag}`);
  const rows = Array.isArray(data?.jobs) ? data.jobs : [];
  const normalized: RawDiscoveredJob[] = [];
  for (const item of rows) {
    const mapped = normalizeJobicyJob(item, tag);
    if (mapped) normalized.push(mapped);
  }
  return normalized;
}

export function normalizeGreenhouseJob(
  j: any,
  companyName: string,
  boardToken: string,
  fallbackCountries: TargetCountryCode[] = []
): RawDiscoveredJob | null {
  if (!j || !j.title || !j.absolute_url) return null;
  const loc = String(j.location?.name || '').trim();
  const desc = stripHtml(String(j.content || ''));
  const geo = detectJobGeography({
    countryCode: fallbackCountries.length === 1 ? fallbackCountries[0] : '',
    location: loc,
    description: desc,
    applyUrl: j.absolute_url,
  });
  const eligible = Array.from(new Set([...geo.remoteEligibleCountries, ...(geo.countryCode ? [] : fallbackCountries)]));
  return {
    externalId: `gh_${boardToken}_${j.id || j.absolute_url}`,
    source: `Company Watchlist · ${companyName}`,
    originalSource: `${companyName} Careers (Greenhouse)`,
    collectionMethod: 'COMPANY_CAREER_FEED',
    technicalProvider: 'COMPANY_WATCHLIST',
    searchQuery: `greenhouse:${boardToken}`,
    title: String(j.title).trim(),
    company: companyName,
    companyInfo: `Direct employer careers board via Greenhouse (${boardToken})`,
    countryCode: geo.countryCode || (fallbackCountries.length === 1 ? fallbackCountries[0] : ''),
    countryName: geo.countryName,
    city: geo.city,
    region: geo.region,
    location: loc || 'See career page',
    remoteType: /remote/i.test(loc + ' ' + desc) ? 'REMOTE' : /hybrid/i.test(loc + ' ' + desc) ? 'HYBRID' : 'ONSITE',
    remoteEligibleCountries: eligible,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD',
    salaryText: '',
    experienceLevel: extractExperienceLevel(`${j.title} ${desc}`),
    employmentType: 'Full-time',
    industry: j.departments?.[0]?.name || 'Technology',
    description: desc || `Direct career listing at ${companyName}.`,
    applyUrl: String(j.absolute_url),
    originalUrl: String(j.absolute_url),
    submissionMethod: 'EXTERNAL_PORTAL',
    recruiterName: '',
    recruiterEmail: extractRecruiterEmail(desc),
    postedAt: j.updated_at || null,
  };
}

export function normalizeLeverJob(
  j: any,
  companyName: string,
  boardToken: string,
  fallbackCountries: TargetCountryCode[] = []
): RawDiscoveredJob | null {
  if (!j || !j.text || !j.hostedUrl) return null;
  const loc = String(j.categories?.location || '').trim();
  const desc = stripHtml(`${j.descriptionPlain || j.description || ''}\n${j.additionalPlain || ''}`);
  const geo = detectJobGeography({
    countryCode: fallbackCountries.length === 1 ? fallbackCountries[0] : '',
    location: loc,
    description: desc,
    applyUrl: j.hostedUrl,
  });
  const eligible = Array.from(new Set([...geo.remoteEligibleCountries, ...(geo.countryCode ? [] : fallbackCountries)]));
  const workplace = String(j.workplaceType || '').toLowerCase();
  return {
    externalId: `lever_${boardToken}_${j.id || j.hostedUrl}`,
    source: `Company Watchlist · ${companyName}`,
    originalSource: `${companyName} Careers (Lever)`,
    collectionMethod: 'COMPANY_CAREER_FEED',
    technicalProvider: 'COMPANY_WATCHLIST',
    searchQuery: `lever:${boardToken}`,
    title: String(j.text).trim(),
    company: companyName,
    companyInfo: `Direct employer careers board via Lever (${boardToken})`,
    countryCode: geo.countryCode || (fallbackCountries.length === 1 ? fallbackCountries[0] : ''),
    countryName: geo.countryName,
    city: geo.city,
    region: geo.region,
    location: loc || 'See career page',
    remoteType: workplace === 'remote' || /remote/i.test(loc) ? 'REMOTE' : workplace === 'hybrid' || /hybrid/i.test(loc) ? 'HYBRID' : 'ONSITE',
    remoteEligibleCountries: eligible,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD',
    salaryText: '',
    experienceLevel: extractExperienceLevel(`${j.text} ${desc}`),
    employmentType: String(j.categories?.commitment || 'Full-time'),
    industry: String(j.categories?.team || j.categories?.department || 'Technology'),
    description: desc || `Direct career listing at ${companyName}.`,
    applyUrl: String(j.applyUrl || j.hostedUrl),
    originalUrl: String(j.hostedUrl),
    submissionMethod: 'EXTERNAL_PORTAL',
    recruiterName: '',
    recruiterEmail: extractRecruiterEmail(desc),
    postedAt: typeof j.createdAt === 'number' ? new Date(j.createdAt).toISOString() : null,
  };
}

export function normalizeAshbyJob(
  j: any,
  companyName: string,
  boardToken: string,
  fallbackCountries: TargetCountryCode[] = []
): RawDiscoveredJob | null {
  if (!j || !j.title || (!j.jobUrl && !j.applyUrl)) return null;
  const loc = String(j.location || j.locationName || '').trim();
  const desc = stripHtml(String(j.descriptionPlain || j.descriptionHtml || ''));
  const url = String(j.applyUrl || j.jobUrl || '');
  const geo = detectJobGeography({
    countryCode: fallbackCountries.length === 1 ? fallbackCountries[0] : '',
    location: loc,
    description: desc,
    applyUrl: url,
  });
  const eligible = Array.from(new Set([...geo.remoteEligibleCountries, ...(geo.countryCode ? [] : fallbackCountries)]));
  return {
    externalId: `ashby_${boardToken}_${j.id || url}`,
    source: `Company Watchlist · ${companyName}`,
    originalSource: `${companyName} Careers (Ashby)`,
    collectionMethod: 'COMPANY_CAREER_FEED',
    technicalProvider: 'COMPANY_WATCHLIST',
    searchQuery: `ashby:${boardToken}`,
    title: String(j.title).trim(),
    company: companyName,
    companyInfo: `Direct employer careers board via Ashby (${boardToken})`,
    countryCode: geo.countryCode || (fallbackCountries.length === 1 ? fallbackCountries[0] : ''),
    countryName: geo.countryName,
    city: geo.city,
    region: geo.region,
    location: loc || 'See career page',
    remoteType: j.isRemote || /remote/i.test(loc) ? 'REMOTE' : /hybrid/i.test(loc) ? 'HYBRID' : 'ONSITE',
    remoteEligibleCountries: eligible,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD',
    salaryText: '',
    experienceLevel: extractExperienceLevel(`${j.title} ${desc}`),
    employmentType: String(j.employmentType || 'Full-time'),
    industry: String(j.departmentName || j.team || 'Technology'),
    description: desc || `Direct career listing at ${companyName}.`,
    applyUrl: url,
    originalUrl: String(j.jobUrl || url),
    submissionMethod: 'EXTERNAL_PORTAL',
    recruiterName: '',
    recruiterEmail: extractRecruiterEmail(desc),
    postedAt: j.publishedAt || null,
  };
}

export async function fetchSingleWatchlistCompanyJobs(item: CompanyWatchlistItem): Promise<RawDiscoveredJob[]> {
  if (item.atsType === 'RSS') {
    const rssJobs = await fetchRssFeeds([item.boardToken]);
    return rssJobs.map((j) => ({
      ...j,
      company: item.companyName || j.company,
      source: `Company Watchlist · ${item.companyName}`,
      originalSource: `${item.companyName} Careers (RSS)`,
      collectionMethod: 'COMPANY_CAREER_FEED',
      technicalProvider: 'COMPANY_WATCHLIST',
      countryCode: j.countryCode || (item.countryCodes.length === 1 ? item.countryCodes[0] : ''),
      remoteEligibleCountries: Array.from(
        new Set([...j.remoteEligibleCountries, ...(j.countryCode ? [] : item.countryCodes)])
      ),
    }));
  }

  const token = sanitizeAtsBoardToken(item.boardToken);
  if (item.atsType === 'GREENHOUSE') {
    const data = await fetchJsonWithTimeout(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`
    );
    const list = Array.isArray(data?.jobs) ? data.jobs : [];
    return list
      .slice(0, 30)
      .map((j: any) => normalizeGreenhouseJob(j, item.companyName, token, item.countryCodes))
      .filter((x: RawDiscoveredJob | null): x is RawDiscoveredJob => Boolean(x));
  }
  if (item.atsType === 'LEVER') {
    const data = await fetchJsonWithTimeout(
      `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`
    );
    const list = Array.isArray(data) ? data : [];
    return list
      .slice(0, 30)
      .map((j: any) => normalizeLeverJob(j, item.companyName, token, item.countryCodes))
      .filter((x: RawDiscoveredJob | null): x is RawDiscoveredJob => Boolean(x));
  }
  const data = await fetchJsonWithTimeout(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}`
  );
  const list = Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data?.jobPostings) ? data.jobPostings : [];
  return list
    .slice(0, 30)
    .map((j: any) => normalizeAshbyJob(j, item.companyName, token, item.countryCodes))
    .filter((x: RawDiscoveredJob | null): x is RawDiscoveredJob => Boolean(x));
}

export async function fetchCompanyWatchlistJobs(
  watchlist: CompanyWatchlistItem[],
  enabledCountryCodes: string[],
  persistStats = false
): Promise<{
  jobs: RawDiscoveredJob[];
  updatedWatchlist: CompanyWatchlistItem[];
  checkedCount: number;
  errors: string[];
}> {
  const allJobs: RawDiscoveredJob[] = [];
  const errors: string[] = [];
  const updatedWatchlist: CompanyWatchlistItem[] = [];
  let checkedCount = 0;

  for (const item of watchlist) {
    if (!item.enabled) {
      updatedWatchlist.push(item);
      continue;
    }
    checkedCount += 1;
    const nowIso = new Date().toISOString();
    try {
      const companyJobs = await fetchSingleWatchlistCompanyJobs(item);
      const filtered = companyJobs.filter((j) => isJobAllowedForEnabledMarkets(j, enabledCountryCodes));
      allJobs.push(...filtered);
      updatedWatchlist.push({
        ...item,
        lastCheckedAt: nowIso,
        lastJobCount: filtered.length,
        lastError: '',
      });
    } catch (err: any) {
      const msg = String(err?.message || 'Watchlist fetch failed').slice(0, 220);
      errors.push(`${item.companyName}: ${msg}`);
      updatedWatchlist.push({
        ...item,
        lastCheckedAt: nowIso,
        lastJobCount: 0,
        lastError: msg,
      });
    }
  }

  if (persistStats) {
    await saveAutomationSettings({ companyWatchlist: updatedWatchlist });
  }
  return { jobs: allJobs, updatedWatchlist, checkedCount, errors };
}

async function fetchJSearchForMarket(market: MarketConfig): Promise<{ jobs: RawDiscoveredJob[]; skipped?: string }> {
  const secrets = await getProviderSecrets('JSEARCH');
  const key = (secrets.apiKey || '').trim();
  if (!key) {
    return { jobs: [], skipped: `JSearch RapidAPI key is not configured for ${market.countryName}.` };
  }
  const title = market.jobTitles[0] || 'Software Engineer';
  const cityHint = market.cities[0] || market.countryName;
  const queryText = `${title} in ${cityHint}, ${market.countryName}`;
  const data = await fetchJsonWithTimeout(
    `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(queryText)}&country=${market.countryCode.toLowerCase()}&num_pages=1`,
    {
      'X-RapidAPI-Key': key,
      'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
    }
  );
  const rows = Array.isArray(data?.data) ? data.data : [];
  return {
    jobs: rows.slice(0, 12).map((j: any) => {
      const currency = j.job_salary_currency || market.currency;
      const loc = [j.job_city, j.job_state, j.job_country || market.countryName].filter(Boolean).join(', ');
      return {
        externalId: String(j.job_id),
        source: `JSearch (${market.countryCode})`,
        originalSource: j.job_publisher || 'Employer / LinkedIn / Indeed',
        collectionMethod: 'LICENSED_AGGREGATOR',
        technicalProvider: 'JSEARCH',
        searchQuery: queryText,
        title: j.job_title || 'Role',
        company: j.employer_name || 'Company',
        companyInfo: j.employer_company_type || '',
        countryCode: (j.job_country || market.countryCode).toUpperCase(),
        countryName: market.countryName,
        city: j.job_city || '',
        region: j.job_state || '',
        location: loc || market.countryName,
        remoteType: j.job_is_remote ? 'REMOTE' : 'HYBRID',
        remoteEligibleCountries: [market.countryCode],
        salaryMin: j.job_min_salary ? Number(j.job_min_salary) : null,
        salaryMax: j.job_max_salary ? Number(j.job_max_salary) : null,
        salaryCurrency: currency,
        salaryText: j.job_min_salary ? `${currency} ${j.job_min_salary} - ${j.job_max_salary || j.job_min_salary}` : '',
        experienceLevel: market.experienceLevel,
        employmentType: j.job_employment_type || 'Full-time',
        industry: 'Technology',
        description: stripHtml(j.job_description || ''),
        applyUrl: j.job_apply_link || '',
        originalUrl: j.job_google_link || j.job_apply_link || '',
        submissionMethod: 'EXTERNAL_PORTAL',
        recruiterName: '',
        recruiterEmail: '',
        postedAt: j.job_posted_at_datetime_utc || null,
      };
    }),
  };
}

async function fetchAdzunaForMarket(market: MarketConfig): Promise<{ jobs: RawDiscoveredJob[]; skipped?: string }> {
  const adzunaCountryMap: Partial<Record<TargetCountryCode, string>> = { IN: 'in', SG: 'sg', AU: 'au', US: 'us' };
  const adzunaCountry = adzunaCountryMap[market.countryCode];
  if (!adzunaCountry) {
    return { jobs: [], skipped: `Adzuna does not publish an official endpoint for ${market.countryName}.` };
  }
  const secrets = await getProviderSecrets('ADZUNA');
  const appId = (secrets.appId || '').trim();
  const appKey = (secrets.appKey || '').trim();
  if (!appId || !appKey) {
    return { jobs: [], skipped: `Adzuna App ID / App Key not configured (${market.countryCode}).` };
  }
  const whatRaw = market.jobTitles[0] || 'software engineer';
  const data = await fetchJsonWithTimeout(
    `https://api.adzuna.com/v1/api/jobs/${adzunaCountry}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(
      appKey
    )}&results_per_page=15&what=${encodeURIComponent(whatRaw)}`
  );
  const rows = Array.isArray(data?.results) ? data.results : [];
  return {
    jobs: rows.map((j: any) => ({
      externalId: String(j.id),
      source: `Adzuna (${market.countryCode})`,
      originalSource: 'Adzuna',
      collectionMethod: 'LICENSED_AGGREGATOR',
      technicalProvider: 'ADZUNA',
      searchQuery: whatRaw,
      title: j.title || 'Role',
      company: j.company?.display_name || 'Company',
      companyInfo: j.category?.label || '',
      countryCode: market.countryCode,
      countryName: market.countryName,
      city: j.location?.area?.[2] || market.cities[0] || '',
      region: j.location?.area?.[1] || '',
      location: j.location?.display_name || market.countryName,
      remoteType: (j.title + ' ' + j.description).toLowerCase().includes('remote') ? 'REMOTE' : 'HYBRID',
      remoteEligibleCountries: [market.countryCode],
      salaryMin: j.salary_min ? Math.round(Number(j.salary_min)) : null,
      salaryMax: j.salary_max ? Math.round(Number(j.salary_max)) : null,
      salaryCurrency: market.currency,
      salaryText: j.salary_min
        ? `${market.currency} ${Math.round(j.salary_min).toLocaleString()} - ${Math.round(j.salary_max || j.salary_min).toLocaleString()}`
        : '',
      experienceLevel: market.experienceLevel,
      employmentType: j.contract_time || 'Full-time',
      industry: j.category?.label || 'Technology',
      description: stripHtml(j.description || ''),
      applyUrl: j.redirect_url || '',
      originalUrl: j.redirect_url || '',
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: '',
      recruiterEmail: '',
      postedAt: j.created || null,
    })),
  };
}

async function fetchRssFeeds(feeds: string[]): Promise<RawDiscoveredJob[]> {
  const results: RawDiscoveredJob[] = [];
  for (const feedUrl of feeds) {
    const clean = feedUrl.trim();
    if (!clean) continue;
    validatePublicHttpUrl(clean);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(clean, {
        headers: { 'User-Agent': 'CareerOS/2.0' },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
      for (const item of items.slice(0, 10)) {
        const titleMatch = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/i);
        const descMatch = item.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);
        const title = stripHtml(titleMatch?.[1] || 'RSS Opportunity');
        const link = stripHtml(linkMatch?.[1] || clean);
        const desc = stripHtml(descMatch?.[1] || '');
        const geo = detectJobGeography({ location: '', description: desc, applyUrl: link });
        results.push({
          externalId: link,
          source: 'RSS Feed',
          originalSource: new URL(clean).hostname.replace(/^www\./, ''),
          collectionMethod: 'RSS_FEED',
          technicalProvider: 'RSS',
          searchQuery: clean,
          title,
          company: new URL(clean).hostname.replace(/^www\./, ''),
          companyInfo: `RSS feed: ${clean}`,
          countryCode: geo.countryCode,
          countryName: geo.countryName,
          city: geo.city,
          region: geo.region,
          location: geo.city ? `${geo.city}, ${geo.countryName}` : desc.toLowerCase().includes('remote') ? 'Remote' : 'See listing',
          remoteType: 'REMOTE',
          remoteEligibleCountries: geo.remoteEligibleCountries,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: COUNTRY_NAME_MAP[geo.countryCode]?.currency || 'USD',
          salaryText: '',
          experienceLevel: 'Mid-Senior',
          employmentType: 'Full-time',
          industry: 'Technology',
          description: desc,
          applyUrl: link,
          originalUrl: link,
          submissionMethod: 'EXTERNAL_PORTAL',
          recruiterName: '',
          recruiterEmail: extractRecruiterEmail(desc),
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return results;
}

export function generateSafeTestAdapterJobs(enabledCountries: string[] = ['IN', 'MY', 'SG', 'AU']): RawDiscoveredJob[] {
  const nowIso = new Date().toISOString();
  const pool: RawDiscoveredJob[] = [
    {
      externalId: 'TEST_IN_001',
      source: 'Safe Test Adapter',
      originalSource: 'Synthetic Test Fixture',
      collectionMethod: 'SAFE_TEST_ADAPTER',
      technicalProvider: 'SAFE_TEST_ADAPTER',
      searchQuery: 'safe-test-4-countries',
      title: 'Senior Full Stack TypeScript Engineer',
      company: 'Indus Cloud Test Systems',
      companyInfo: 'India engineering verification org for Career OS.',
      countryCode: 'IN',
      countryName: 'India',
      city: 'Bengaluru',
      region: 'Karnataka',
      location: 'Bengaluru, Karnataka, India (Hybrid)',
      remoteType: 'HYBRID',
      remoteEligibleCountries: ['IN'],
      salaryMin: 3200000,
      salaryMax: 4400000,
      salaryCurrency: 'INR',
      salaryText: 'INR 32,00,000 - 44,00,000',
      experienceLevel: 'Senior',
      employmentType: 'Full-time',
      industry: 'SaaS & Cloud',
      description:
        'Safe Test Adapter listing (India): Seeking a Senior Full Stack Engineer skilled in TypeScript, React, Node.js, PostgreSQL, and Docker. Asia/Kolkata overlap.',
      applyUrl: '/api/test-adapter/submit',
      originalUrl: '/api/test-adapter/submit?ref=TEST_IN_001',
      submissionMethod: 'SAFE_TEST_ADAPTER',
      recruiterName: 'Rohan Nair (Test Recruiter)',
      recruiterEmail: 'recruiting-in@example.invalid',
      postedAt: nowIso,
    },
    {
      externalId: 'TEST_MY_001',
      source: 'Safe Test Adapter',
      originalSource: 'Synthetic Test Fixture',
      collectionMethod: 'SAFE_TEST_ADAPTER',
      technicalProvider: 'SAFE_TEST_ADAPTER',
      searchQuery: 'safe-test-4-countries',
      title: 'Lead Platform Software Engineer',
      company: 'Petronas Digital Test Labs',
      companyInfo: 'Malaysia engineering verification org for Career OS.',
      countryCode: 'MY',
      countryName: 'Malaysia',
      city: 'Kuala Lumpur',
      region: 'WP Kuala Lumpur',
      location: 'Kuala Lumpur, Malaysia (Hybrid)',
      remoteType: 'HYBRID',
      remoteEligibleCountries: ['MY'],
      salaryMin: 132000,
      salaryMax: 168000,
      salaryCurrency: 'MYR',
      salaryText: 'MYR 132,000 - 168,000',
      experienceLevel: 'Senior',
      employmentType: 'Full-time',
      industry: 'FinTech & Enterprise',
      description:
        'Safe Test Adapter listing (Malaysia): Build reliable PostgreSQL and Node.js backend APIs, TypeScript React dashboards, and workflow automation in Kuala Lumpur (Asia/Kuala_Lumpur).',
      applyUrl: '/api/test-adapter/submit',
      originalUrl: '/api/test-adapter/submit?ref=TEST_MY_001',
      submissionMethod: 'SAFE_TEST_ADAPTER',
      recruiterName: 'Aisyah Rahman (Test Recruiter)',
      recruiterEmail: 'recruiting-my@example.invalid',
      postedAt: nowIso,
    },
    {
      externalId: 'TEST_SG_001',
      source: 'Safe Test Adapter',
      originalSource: 'Synthetic Test Fixture',
      collectionMethod: 'SAFE_TEST_ADAPTER',
      technicalProvider: 'SAFE_TEST_ADAPTER',
      searchQuery: 'safe-test-4-countries',
      title: 'AI Automation Platform Engineer',
      company: 'Marina Bay Robotics Test',
      companyInfo: 'Singapore verification employer for Career OS.',
      countryCode: 'SG',
      countryName: 'Singapore',
      city: 'Singapore',
      region: 'Central Region',
      location: 'Singapore (Remote / Hybrid SG)',
      remoteType: 'REMOTE',
      remoteEligibleCountries: ['SG'],
      salaryMin: 115000,
      salaryMax: 145000,
      salaryCurrency: 'SGD',
      salaryText: 'SGD 115,000 - 145,000',
      experienceLevel: 'Senior',
      employmentType: 'Full-time',
      industry: 'AI & Automation',
      description:
        'Safe Test Adapter listing (Singapore): Design server-side LLM orchestration with TypeScript, Gemini API, Express, and PostgreSQL (Asia/Singapore).',
      applyUrl: '/api/test-adapter/submit',
      originalUrl: '/api/test-adapter/submit?ref=TEST_SG_001',
      submissionMethod: 'SAFE_TEST_ADAPTER',
      recruiterName: 'Wei Lin Tan (Test Recruiter)',
      recruiterEmail: 'talent-sg@example.invalid',
      postedAt: nowIso,
    },
    {
      externalId: 'TEST_AU_001',
      source: 'Safe Test Adapter',
      originalSource: 'Synthetic Test Fixture',
      collectionMethod: 'SAFE_TEST_ADAPTER',
      technicalProvider: 'SAFE_TEST_ADAPTER',
      searchQuery: 'safe-test-4-countries',
      title: 'Senior Full Stack Engineer',
      company: 'Harbour Bridge Digital Test',
      companyInfo: 'Australia verification employer for Career OS.',
      countryCode: 'AU',
      countryName: 'Australia',
      city: 'Sydney',
      region: 'NSW',
      location: 'Sydney, NSW, Australia (Hybrid)',
      remoteType: 'HYBRID',
      remoteEligibleCountries: ['AU'],
      salaryMin: 155000,
      salaryMax: 185000,
      salaryCurrency: 'AUD',
      salaryText: 'AUD 155,000 - 185,000',
      experienceLevel: 'Senior',
      employmentType: 'Full-time',
      industry: 'Developer Tools',
      description:
        'Safe Test Adapter listing (Australia - Sydney AEST/AEDT): Seeking TypeScript, React, Node.js, AWS, and PostgreSQL engineer.',
      applyUrl: '/api/test-adapter/submit',
      originalUrl: '/api/test-adapter/submit?ref=TEST_AU_001',
      submissionMethod: 'SAFE_TEST_ADAPTER',
      recruiterName: 'Chloe Bennett (Test Recruiter)',
      recruiterEmail: 'talent-au@example.invalid',
      postedAt: nowIso,
    },
    {
      externalId: 'TEST_AU_002',
      source: 'Safe Test Adapter',
      originalSource: 'Synthetic Test Fixture',
      collectionMethod: 'SAFE_TEST_ADAPTER',
      technicalProvider: 'SAFE_TEST_ADAPTER',
      searchQuery: 'safe-test-4-countries',
      title: 'Staff Embedded Robotics Architect',
      company: 'Perth Mining Automation Test',
      companyInfo: 'Synthetic WA role with external portal / manual verification behavior.',
      countryCode: 'AU',
      countryName: 'Australia',
      city: 'Perth',
      region: 'WA',
      location: 'Perth, WA, Australia (Onsite)',
      remoteType: 'ONSITE',
      remoteEligibleCountries: ['AU'],
      salaryMin: 195000,
      salaryMax: 225000,
      salaryCurrency: 'AUD',
      salaryText: 'AUD 195,000 - 225,000',
      experienceLevel: 'Staff',
      employmentType: 'Full-time',
      industry: 'Robotics',
      description:
        'Australia/Perth AWST role requiring bare-metal C++, RTOS, and onsite attendance. External CAPTCHA portal routes cleanly to Manual-Exception Queue.',
      applyUrl: 'https://example.invalid/careers/captcha-portal',
      originalUrl: 'https://example.invalid/careers/captcha-portal',
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: '',
      recruiterEmail: '',
      postedAt: nowIso,
    },
  ];
  return pool.filter((j) => enabledCountries.includes(j.countryCode));
}

function computeDuplicateConfidence(
  raw: RawDiscoveredJob,
  countryCode: string,
  existing: Record<string, any>
): { confidence: number; signals: string[] } {
  const signals: string[] = [];
  let score = 0;

  const normRawCompany = normalizeCompanyKeyPart(raw.company) || normalizeKeyPart(raw.company);
  const normExCompany = normalizeCompanyKeyPart(existing.company || '') || normalizeKeyPart(existing.company || '');
  const sameCompany = normRawCompany !== '' && normRawCompany === normExCompany;
  const titleSim = tokenJaccard(raw.title, existing.title || '');
  const descHash = crypto.createHash('sha256').update(raw.description || '').digest('hex').slice(0, 24);
  const rawCanonUrl = canonicalizeJobUrl(raw.applyUrl || raw.originalUrl);
  const exCanonUrl = canonicalizeJobUrl(existing.apply_url || existing.original_url || '');

  if (sameCompany) {
    score += 0.35;
    signals.push('Exact normalized employer match');
  } else if (tokenJaccard(normRawCompany, normExCompany) >= 0.7) {
    score += 0.22;
    signals.push('High employer name similarity');
  }

  if (titleSim >= 0.99) {
    score += 0.35;
    signals.push('Exact normalized title match');
  } else if (titleSim >= 0.7) {
    score += 0.22;
    signals.push(`Title similarity ${(titleSim * 100).toFixed(0)}%`);
  }

  if (countryCode && existing.country_code && countryCode === existing.country_code) {
    score += 0.12;
    signals.push(`Matching country (${countryCode})`);
  }

  if (rawCanonUrl && exCanonUrl && rawCanonUrl === exCanonUrl && !rawCanonUrl.includes('/api/test-adapter')) {
    score += 0.45;
    signals.push('Canonical application URL match');
  }

  if (existing.jd_content_hash && existing.jd_content_hash === descHash) {
    score += 0.25;
    signals.push('Identical job description fingerprint');
  }

  return { confidence: Math.min(1, Number(score.toFixed(2))), signals };
}

export async function normalizeAndSaveDiscoveredJobs(
  candidates: RawDiscoveredJob[],
  enabledCountryCodes: string[],
  options: { sourceRunId?: number | null } = {}
): Promise<{
  inserted: number;
  duplicatesSkipped: number;
  outsideMarketFiltered: number;
  mergeCandidatesFlagged: number;
  expiredFiltered: number;
  insertedJobs: JobOpportunity[];
}> {
  const userId = getActiveUserId();
  let inserted = 0;
  let duplicatesSkipped = 0;
  let outsideMarketFiltered = 0;
  let mergeCandidatesFlagged = 0;
  let expiredFiltered = 0;
  const insertedJobs: JobOpportunity[] = [];
  const now = new Date().toISOString();
  const settings = await getAutomationSettings();
  const existingRows = await dbAll('SELECT * FROM jobs WHERE user_id = ? ORDER BY id DESC LIMIT 500', [userId]);

  for (const raw of candidates) {
    const rawRecordId = await recordRawJobRecord({
      technicalProvider: raw.technicalProvider || raw.source,
      collectionMethod: raw.collectionMethod || 'OFFICIAL_API',
      originalSource: raw.originalSource || raw.source,
      sourceRunId: raw.sourceRunId ?? options.sourceRunId ?? null,
      externalId: raw.externalId,
      payload: raw,
    });

    if (!isJobAllowedForEnabledMarkets(raw, enabledCountryCodes)) {
      outsideMarketFiltered += 1;
      continue;
    }

    const geo = detectJobGeography(raw);
    const countryCode = raw.countryCode || geo.countryCode || '';
    const countryName = raw.countryName || geo.countryName || '';
    const city = raw.city || geo.city || '';
    const region = raw.region || geo.region || '';
    const eligible = Array.from(new Set([...(raw.remoteEligibleCountries || []), ...geo.remoteEligibleCountries]));
    const dedupeKey = buildDedupeKey(raw.company, raw.title, raw.location, raw.externalId, raw.applyUrl || raw.originalUrl);
    const jdContentHash = crypto
      .createHash('sha256')
      .update(`${raw.title}::${raw.company}::${raw.description || ''}`)
      .digest('hex')
      .slice(0, 24);

    const freshness = verifyJobFreshness(raw, settings.maxFreshnessDays || 30);
    if (freshness.isExpired) expiredFiltered += 1;

    // 1. Exact dedupe_key check OR high-confidence cross-source match (> 0.8)
    let matchedCanonical = await dbGet('SELECT * FROM jobs WHERE user_id = ? AND dedupe_key = ?', [userId, dedupeKey]);
    let matchConfidence = matchedCanonical ? 1.0 : 0;
    let matchReason = matchedCanonical ? 'Exact dedupe_key match' : '';
    let borderCandidate: { row: Record<string, any>; confidence: number; signals: string[] } | null = null;

    if (!matchedCanonical) {
      for (const row of existingRows) {
        const sim = computeDuplicateConfidence(raw, countryCode, row);
        if (sim.confidence > 0.8) {
          matchedCanonical = row;
          matchConfidence = sim.confidence;
          matchReason = sim.signals.join('; ');
          break;
        }
        if (sim.confidence >= 0.5 && !borderCandidate) {
          borderCandidate = { row, confidence: sim.confidence, signals: sim.signals };
        }
      }
    }

    if (matchedCanonical) {
      duplicatesSkipped += 1;
      await recordJobSourceObservation({
        jobId: Number(matchedCanonical.id),
        rawRecordId,
        sourceRunId: raw.sourceRunId ?? options.sourceRunId ?? null,
        originalSource: raw.originalSource || raw.source,
        collectionMethod: raw.collectionMethod || 'OFFICIAL_API',
        technicalProvider: raw.technicalProvider || raw.source,
        originalUrl: raw.originalUrl || raw.applyUrl || '',
        applyUrl: raw.applyUrl || '',
        searchQuery: raw.searchQuery || '',
        countryCode,
        confidenceScore: matchConfidence,
        mergeReason: matchReason,
        observedAt: now,
      });
      const existingDesc = String(matchedCanonical.description || '');
      const shouldEnrichDesc =
        raw.description &&
        raw.description.length > existingDesc.length + 120 &&
        (existingDesc.length < 250 || existingDesc.includes('[JD Status: Incomplete'));
      const enrichedDesc = shouldEnrichDesc ? raw.description : existingDesc;
      const enrichedRecruiter = String(matchedCanonical.recruiter_email || '').trim() || raw.recruiterEmail || '';
      await dbRun(
        'UPDATE jobs SET source_count = source_count + 1, last_verified_at = ?, recruiter_email = ?, description = ? WHERE id = ? AND user_id = ?',
        [now, enrichedRecruiter, enrichedDesc, Number(matchedCanonical.id), userId]
      );
      continue;
    }

    const reqs = extractRequirementsFromText(raw.description);
    const id = await dbInsertAndGetId(
      `INSERT INTO jobs (
        user_id, dedupe_key, external_id, source, original_source, collection_method, technical_provider,
        freshness_status, source_count, jd_content_hash, title, company, company_info,
        country_code, country_name, city, region, location,
        remote_type, work_arrangement, remote_eligible_countries_json,
        salary_min, salary_max, salary_currency, salary_text, experience_level, employment_type,
        industry, description, requirements_json, apply_url, original_url, submission_method,
        recruiter_name, recruiter_email, posted_at, expires_at,
        gmail_message_id, gmail_thread_id, email_sender, email_subject, email_received_at, listing_index,
        is_open, is_expired, discovered_at, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        dedupeKey,
        raw.externalId,
        raw.source,
        raw.originalSource || raw.source,
        raw.collectionMethod || 'OFFICIAL_API',
        raw.technicalProvider || raw.source,
        freshness.freshnessStatus,
        1,
        jdContentHash,
        raw.title,
        raw.company,
        raw.companyInfo,
        countryCode,
        countryName,
        city,
        region,
        raw.location,
        raw.remoteType,
        raw.remoteType,
        JSON.stringify(eligible),
        raw.salaryMin,
        raw.salaryMax,
        raw.salaryCurrency || COUNTRY_NAME_MAP[countryCode]?.currency || 'USD',
        raw.salaryText,
        raw.experienceLevel,
        raw.employmentType,
        raw.industry,
        raw.description,
        JSON.stringify(reqs),
        raw.applyUrl,
        raw.originalUrl,
        raw.submissionMethod,
        raw.recruiterName,
        raw.recruiterEmail,
        raw.postedAt || null,
        raw.expiresAt || null,
        raw.gmailMessageId || '',
        raw.gmailThreadId || '',
        raw.emailSender || '',
        raw.emailSubject || '',
        raw.emailReceivedAt || null,
        raw.listingIndex ?? null,
        DB_ENGINE === 'postgres' ? freshness.isOpen : freshness.isOpen ? 1 : 0,
        DB_ENGINE === 'postgres' ? freshness.isExpired : freshness.isExpired ? 1 : 0,
        now,
        now,
      ]
    );

    await recordJobSourceObservation({
      jobId: id,
      rawRecordId,
      sourceRunId: raw.sourceRunId ?? options.sourceRunId ?? null,
      originalSource: raw.originalSource || raw.source,
      collectionMethod: raw.collectionMethod || 'OFFICIAL_API',
      technicalProvider: raw.technicalProvider || raw.source,
      originalUrl: raw.originalUrl || raw.applyUrl || '',
      applyUrl: raw.applyUrl || '',
      searchQuery: raw.searchQuery || '',
      countryCode,
      confidenceScore: 1,
      mergeReason: 'Initial canonical discovery',
      observedAt: now,
    });

    if (borderCandidate) {
      await recordMergeCandidate({
        primaryJobId: Number(borderCandidate.row.id),
        duplicateJobId: id,
        confidenceScore: borderCandidate.confidence,
        matchSignals: borderCandidate.signals,
      });
      mergeCandidatesFlagged += 1;
    }

    inserted += 1;
    const row = await dbGet('SELECT * FROM jobs WHERE id = ? AND user_id = ?', [id, userId]);
    if (row) {
      existingRows.unshift(row);
      insertedJobs.push(mapJobRow(row));
    }
  }

  return { inserted, duplicatesSkipped, outsideMarketFiltered, mergeCandidatesFlagged, expiredFiltered, insertedJobs };
}

export async function runJobDiscovery(requestedProviders?: string[], requestedCountries?: string[]): Promise<DiscoveryResult> {
  const settings = await getAutomationSettings();
  const baseProviders =
    requestedProviders && requestedProviders.length > 0 ? requestedProviders : [...settings.enabledProviders];
  if (!settings.productionMode && (!requestedProviders || requestedProviders.length === 0) && !baseProviders.includes('SAFE_TEST_ADAPTER')) {
    baseProviders.push('SAFE_TEST_ADAPTER');
  }
  const providers = baseProviders;
  const activeMarkets = settings.markets.filter(
    (m) => m.enabled && (!requestedCountries || requestedCountries.length === 0 || requestedCountries.includes(m.countryCode))
  );
  const enabledCountryCodes = activeMarkets.map((m) => m.countryCode);
  const criteria = settings.searchCriteria;

  const providerStatus: DiscoveryResult['providerStatus'] = [];
  let totalFetched = 0;
  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalOutside = 0;
  let totalMergeFlagged = 0;
  let totalExpired = 0;
  const allInsertedJobs: JobOpportunity[] = [];

  for (const provider of providers) {
    const startedAt = new Date().toISOString();
    const candidates: RawDiscoveredJob[] = [];
    let reqCount = 0;
    let collectionMethod: CollectionMethod = 'OFFICIAL_API';
    let originalSource = provider;

    try {
      if (provider === 'MYCAREERSFUTURE') {
        originalSource = 'MyCareersFuture';
        collectionMethod = 'OFFICIAL_API';
        const sgMarket = activeMarkets.find((m) => m.countryCode === 'SG');
        if (!sgMarket) {
          providerStatus.push({ provider: 'MyCareersFuture SG', countryCode: 'SG', status: 'SKIPPED', fetched: 0, message: 'Singapore market is disabled.' });
          continue;
        }
        reqCount = 1;
        const list = await fetchMyCareersFutureSg(sgMarket);
        candidates.push(...list);
        providerStatus.push({ provider: 'MyCareersFuture SG', countryCode: 'SG', status: 'OK', fetched: list.length, message: `Fetched ${list.length} Singapore listings.` });
      } else if (provider === 'JSEARCH') {
        originalSource = 'JSearch Aggregator';
        collectionMethod = 'LICENSED_AGGREGATOR';
        for (const market of activeMarkets) {
          reqCount += 1;
          const res = await fetchJSearchForMarket(market);
          if (res.skipped) {
            providerStatus.push({ provider: 'JSearch', countryCode: market.countryCode, status: 'SKIPPED', fetched: 0, message: res.skipped });
          } else {
            candidates.push(...res.jobs);
            providerStatus.push({ provider: 'JSearch', countryCode: market.countryCode, status: 'OK', fetched: res.jobs.length, message: `Fetched ${res.jobs.length} ${market.countryName} jobs.` });
          }
        }
      } else if (provider === 'ADZUNA') {
        originalSource = 'Adzuna';
        collectionMethod = 'LICENSED_AGGREGATOR';
        for (const market of activeMarkets) {
          reqCount += 1;
          const res = await fetchAdzunaForMarket(market);
          if (res.skipped) {
            providerStatus.push({ provider: 'Adzuna', countryCode: market.countryCode, status: 'SKIPPED', fetched: 0, message: res.skipped });
          } else {
            candidates.push(...res.jobs);
            providerStatus.push({ provider: 'Adzuna', countryCode: market.countryCode, status: 'OK', fetched: res.jobs.length, message: `Fetched ${res.jobs.length} ${market.countryName} jobs.` });
          }
        }
      } else if (provider === 'REMOTEOK') {
        originalSource = 'Remote OK';
        collectionMethod = 'OFFICIAL_API';
        reqCount = 1;
        const list = await fetchRemoteOkJobs(criteria);
        const filtered = list.filter((j) => matchesSearchCriteria(j, criteria) && isJobAllowedForEnabledMarkets(j, enabledCountryCodes));
        candidates.push(...filtered);
        providerStatus.push({
          provider: 'Remote OK',
          status: 'OK',
          fetched: list.length,
          message: `Fetched ${list.length} remote jobs; ${filtered.length} matched criteria for ${enabledCountryCodes.join(', ')}.`,
        });
      } else if (provider === 'JOBICY') {
        originalSource = 'Jobicy';
        collectionMethod = 'OFFICIAL_API';
        reqCount = 1;
        const list = await fetchJobicyJobs(criteria);
        const filtered = list.filter((j) => matchesSearchCriteria(j, criteria) && isJobAllowedForEnabledMarkets(j, enabledCountryCodes));
        candidates.push(...filtered);
        providerStatus.push({
          provider: 'Jobicy',
          status: 'OK',
          fetched: list.length,
          message: `Fetched ${list.length} remote jobs; ${filtered.length} matched criteria for ${enabledCountryCodes.join(', ')}.`,
        });
      } else if (provider === 'REMOTIVE') {
        originalSource = 'Remotive';
        collectionMethod = 'OFFICIAL_API';
        reqCount = 1;
        const list = await fetchRemotiveJobs(criteria);
        const filtered = list.filter((j) => matchesSearchCriteria(j, criteria) && isJobAllowedForEnabledMarkets(j, enabledCountryCodes));
        candidates.push(...filtered);
        providerStatus.push({
          provider: 'Remotive',
          status: 'OK',
          fetched: list.length,
          message: `Fetched ${list.length} remote jobs; ${filtered.length} eligible for ${enabledCountryCodes.join(', ')}.`,
        });
      } else if (provider === 'ARBEITNOW') {
        originalSource = 'Arbeitnow';
        collectionMethod = 'OFFICIAL_API';
        reqCount = 1;
        const list = await fetchArbeitnowJobs();
        const filtered = list.filter((j) => isJobAllowedForEnabledMarkets(j, enabledCountryCodes));
        candidates.push(...filtered);
        providerStatus.push({
          provider: 'Arbeitnow',
          status: 'OK',
          fetched: list.length,
          message: `Fetched ${list.length} listings; ${filtered.length} eligible for ${enabledCountryCodes.join(', ')}.`,
        });
      } else if (provider === 'COMPANY_WATCHLIST') {
        originalSource = 'Company Career Watchlist';
        collectionMethod = 'COMPANY_CAREER_FEED';
        const watchlist = settings.companyWatchlist || [];
        if (watchlist.filter((w) => w.enabled).length === 0) {
          providerStatus.push({
            provider: 'Company Watchlist',
            status: 'SKIPPED',
            fetched: 0,
            message: 'No enabled companies in Watchlist yet. Add Greenhouse, Lever, Ashby, or RSS career boards in Sources & Health.',
          });
          continue;
        }
        const wlRes = await fetchCompanyWatchlistJobs(watchlist, enabledCountryCodes, true);
        reqCount = wlRes.checkedCount;
        candidates.push(...wlRes.jobs);
        providerStatus.push({
          provider: 'Company Watchlist',
          status: wlRes.errors.length > 0 && wlRes.jobs.length === 0 ? 'ERROR' : 'OK',
          fetched: wlRes.jobs.length,
          message:
            wlRes.errors.length > 0
              ? `Checked ${wlRes.checkedCount} boards (${wlRes.jobs.length} eligible). Issues: ${wlRes.errors.slice(0, 2).join('; ')}`
              : `Checked ${wlRes.checkedCount} company career boards; ${wlRes.jobs.length} eligible listings.`,
        });
      } else if (provider === 'RSS') {
        originalSource = 'RSS Feeds';
        collectionMethod = 'RSS_FEED';
        reqCount = (criteria.rssFeeds || []).length;
        const rssJobs = await fetchRssFeeds(criteria.rssFeeds || []);
        candidates.push(...rssJobs);
        providerStatus.push({ provider: 'RSS Feeds', status: 'OK', fetched: rssJobs.length, message: `Parsed ${rssJobs.length} RSS jobs.` });
      } else if (provider === 'SAFE_TEST_ADAPTER') {
        if (settings.productionMode) {
          providerStatus.push({
            provider: 'Safe Test Adapter',
            status: 'SKIPPED',
            fetched: 0,
            message: 'Skipped because Production Mode is active (synthetic test fixtures disabled).',
          });
          continue;
        }
        originalSource = 'Synthetic Test Fixture';
        collectionMethod = 'SAFE_TEST_ADAPTER';
        reqCount = 1;
        const testJobs = generateSafeTestAdapterJobs(enabledCountryCodes);
        candidates.push(...testJobs);
        providerStatus.push({
          provider: 'Safe Test Adapter',
          status: 'OK',
          fetched: testJobs.length,
          message: `Loaded ${testJobs.length} regional synthetic verification listings (${enabledCountryCodes.join(', ')}).`,
        });
      } else {
        continue;
      }

      const userId = getActiveUserId();
      const runRec = await recordJobSourceRun({
        providerId: provider,
        originalSource,
        collectionMethod,
        targetCountry: enabledCountryCodes.join(','),
        querySummary: (criteria.jobTitles || []).slice(0, 3).join(', ') || 'Default Market Criteria',
        status: 'OK',
        requestsMade: reqCount,
        retrievedCount: candidates.length,
        savedCount: 0,
        duplicateCount: 0,
        expiredCount: 0,
        rejectedCount: 0,
        estimatedCostUsd: 0,
        errorMessage: '',
        startedAt,
        finishedAt: new Date().toISOString(),
      });

      const saved = await normalizeAndSaveDiscoveredJobs(candidates, enabledCountryCodes, { sourceRunId: runRec.id });
      await dbRun(
        'UPDATE job_source_runs SET saved_count = ?, duplicate_count = ?, expired_count = ?, rejected_count = ? WHERE id = ? AND user_id = ?',
        [saved.inserted, saved.duplicatesSkipped, saved.expiredFiltered, saved.outsideMarketFiltered, runRec.id, userId]
      );

      totalFetched += candidates.length;
      totalInserted += saved.inserted;
      totalDuplicates += saved.duplicatesSkipped;
      totalOutside += saved.outsideMarketFiltered;
      totalMergeFlagged += saved.mergeCandidatesFlagged;
      totalExpired += saved.expiredFiltered;
      allInsertedJobs.push(...saved.insertedJobs);
    } catch (err: any) {
      await logError('JOB_SOURCE', provider, err.message || 'Discovery error');
      await recordJobSourceRun({
        providerId: provider,
        originalSource,
        collectionMethod,
        targetCountry: enabledCountryCodes.join(','),
        querySummary: (criteria.jobTitles || []).slice(0, 3).join(', '),
        status: 'ERROR',
        requestsMade: reqCount,
        retrievedCount: 0,
        savedCount: 0,
        duplicateCount: 0,
        expiredCount: 0,
        rejectedCount: 0,
        estimatedCostUsd: 0,
        errorMessage: String(err.message || 'Provider request failed.').slice(0, 300),
        startedAt,
        finishedAt: new Date().toISOString(),
      });
      providerStatus.push({ provider, status: 'ERROR', fetched: 0, message: err.message || 'Provider request failed.' });
    }
  }

  return {
    fetched: totalFetched,
    inserted: totalInserted,
    duplicatesSkipped: totalDuplicates,
    outsideMarketFiltered: totalOutside,
    mergeCandidatesFlagged: totalMergeFlagged,
    expiredFiltered: totalExpired,
    providerStatus,
    insertedJobs: allInsertedJobs,
  };
}

export async function markExpiredJobs(): Promise<{ checked: number; expiredMarked: number }> {
  const userId = getActiveUserId();
  const settings = await getAutomationSettings();
  const maxDays = Math.max(1, settings.maxFreshnessDays || 30);
  const now = new Date().toISOString();
  const cutoffIso = new Date(Date.now() - maxDays * 86400_000).toISOString();
  const res = await dbRun(
    `UPDATE jobs
     SET is_open = ?, is_expired = ?, freshness_status = 'EXPIRED'
     WHERE user_id = ?
       AND ((expires_at IS NOT NULL AND expires_at < ?) OR (posted_at IS NOT NULL AND posted_at < ?))
       AND is_expired = ?`,
    [
      DB_ENGINE === 'postgres' ? false : 0,
      DB_ENGINE === 'postgres' ? true : 1,
      userId,
      now,
      cutoffIso,
      DB_ENGINE === 'postgres' ? false : 0,
    ]
  );
  return { checked: 1, expiredMarked: res.changes };
}
