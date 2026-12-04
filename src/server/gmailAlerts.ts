/**
 * Career OS — Read-Only Gmail Job-Alert Parser & Pipeline Screening Connector
 * Copyright (c) 2026 Shashank Pasikanti (https://github.com/shashankpasikanti/Career-OS)
 * Licensed under GNU AGPL-3.0 (see LICENSE and NOTICE.md)
 */
import type { GmailSyncRunRecord } from '../types/career.ts';
import { extractJobsFromAlertEmailWithAI } from './ai.ts';
import { screenJobsIntoPipeline } from './automation.ts';
import {
  dbGet,
  getAutomationSettings,
  insertEmailLog,
  logError,
  recordGmailSyncRun,
  recordJobSourceRun,
  saveAutomationSettings,
} from './db.ts';
import {
  detectJobGeography,
  extractExperienceLevel,
  extractRecruiterEmail,
  isJobAllowedForEnabledMarkets,
  normalizeAndSaveDiscoveredJobs,
  stripHtml,
  validatePublicHttpUrl,
  type RawDiscoveredJob,
} from './discovery.ts';
import { getActiveUserId } from './userContext.ts';

export async function fetchFullJobDescriptionIfAccessible(url: string): Promise<{
  fetched: boolean;
  fullText: string;
  incompleteReason?: string;
}> {
  if (!url || !/^https?:\/\//i.test(url.trim())) {
    return { fetched: false, fullText: '', incompleteReason: 'No valid HTTP listing URL.' };
  }
  try {
    validatePublicHttpUrl(url.trim());
    const res = await fetch(url.trim(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CareerOS-JobReader/2.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain',
      },
    });
    if (!res.ok) {
      return {
        fetched: false,
        fullText: '',
        incompleteReason: `Portal returned HTTP ${res.status} (login or access restriction); using email snippet only.`,
      };
    }
    const html = await res.text();
    const cleaned = stripHtml(html);
    if (/sign in to view|log in to continue|captcha|access denied|enable javascript/i.test(cleaned.slice(0, 800)) || cleaned.length < 180) {
      return {
        fetched: false,
        fullText: '',
        incompleteReason: 'Listing requires interactive login or anti-bot verification; JD marked incomplete.',
      };
    }
    return { fetched: true, fullText: cleaned.slice(0, 6000) };
  } catch (err: any) {
    return {
      fetched: false,
      fullText: '',
      incompleteReason: `Could not retrieve full listing (${err?.message || 'network timeout'}); JD marked incomplete.`,
    };
  }
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf-8');
}

export function extractSenderEmailAddress(rawFrom: string): string {
  const bracketMatch = rawFrom.match(/<([^>]+)>/);
  const candidate = (bracketMatch ? bracketMatch[1] : rawFrom).trim().toLowerCase();
  const emailMatch = candidate.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/);
  return emailMatch ? emailMatch[0] : '';
}

export function extractMimeBodies(payload: any): { textBody: string; htmlBody: string } {
  let textBody = '';
  let htmlBody = '';

  const walk = (part: any) => {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (mime === 'text/plain') textBody += (textBody ? '\n' : '') + decoded;
      else if (mime === 'text/html') htmlBody += (htmlBody ? '\n' : '') + decoded;
      else if (!textBody && !htmlBody) textBody = decoded;
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  };

  walk(payload);
  return { textBody, htmlBody };
}

function getHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
}

function inferOriginalPortalName(senderEmail: string, subject: string, url: string): string {
  const hay = `${senderEmail} ${subject} ${url}`.toLowerCase();
  if (hay.includes('naukri')) return 'Naukri';
  if (hay.includes('foundit')) return 'Foundit';
  if (hay.includes('ncs.gov.in') || hay.includes('national career service')) return 'National Career Service';
  if (hay.includes('instahyre')) return 'Instahyre';
  if (hay.includes('hirist')) return 'Hirist';
  if (hay.includes('cutshort')) return 'Cutshort';
  if (hay.includes('iimjobs')) return 'iimjobs';
  if (hay.includes('jobstreet')) return 'JobStreet';
  if (hay.includes('myfuturejobs')) return 'MYFutureJobs';
  if (hay.includes('hiredly')) return 'Hiredly';
  if (hay.includes('mycareersfuture')) return 'MyCareersFuture';
  if (hay.includes('workforceaustralia')) return 'Workforce Australia';
  if (hay.includes('seek.com.au') || hay.includes('seek')) return 'SEEK';
  if (hay.includes('jora')) return 'Jora';
  if (hay.includes('linkedin')) return 'LinkedIn';
  if (hay.includes('indeed')) return 'Indeed';
  return 'Job Alert Email';
}

export function parseJobListingsDeterministic(params: {
  subject: string;
  sender: string;
  textBody: string;
  htmlBody: string;
}): Array<{
  title: string;
  company: string;
  location: string;
  countryCode: string;
  salaryText: string;
  employmentType: string;
  remoteType: string;
  applyUrl: string;
  recruiterEmail: string;
  description: string;
}> {
  const results: Array<{
    title: string;
    company: string;
    location: string;
    countryCode: string;
    salaryText: string;
    employmentType: string;
    remoteType: string;
    applyUrl: string;
    recruiterEmail: string;
    description: string;
  }> = [];

  if (params.htmlBody) {
    const linkRegex = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const seenUrls = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(params.htmlBody)) !== null) {
      const href = match[1];
      const anchorText = stripHtml(match[2]).trim();
      if (!href || anchorText.length < 4 || anchorText.length > 140) continue;
      if (/unsubscribe|preferences|privacy|manage alerts|view in browser|help center|settings/i.test(anchorText + ' ' + href)) {
        continue;
      }
      if (
        !/(job|jobs|career|opening|position|apply|naukri|foundit|ncs\.gov\.in|jobstreet|seek\.com\.au|mycareersfuture|myfuturejobs|workforceaustralia|hiredly|instahyre|hirist|linkedin\.com\/comm\/jobs|indeed)/i.test(
          href + ' ' + anchorText
        )
      ) {
        continue;
      }
      if (seenUrls.has(href)) continue;
      seenUrls.add(href);

      const snippetStart = Math.max(0, match.index - 80);
      const snippetEnd = Math.min(params.htmlBody.length, match.index + match[0].length + 280);
      const surrounding = stripHtml(params.htmlBody.slice(snippetStart, snippetEnd));
      const lines = surrounding
        .split(/\n|\s*\|\s*|\s*-\s*|\s*•\s*/)
        .map((l) => l.trim())
        .filter((l) => l.length > 1);

      const title = anchorText;
      const companyCandidate =
        lines.find(
          (l) =>
            l !== title &&
            l.length < 70 &&
            !/apply|view job|days ago|saved|full-time|part-time/i.test(l)
        ) || inferOriginalPortalName(params.sender, params.subject, href);
      const locationCandidate =
        lines.find((l) =>
          /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|chennai|malaysia|kuala lumpur|selangor|penang|singapore|australia|sydney|melbourne|brisbane|perth|adelaide|remote)\b/i.test(
            l
          )
        ) || '';

      const geo = detectJobGeography({
        location: locationCandidate,
        description: surrounding,
        applyUrl: href,
      });

      results.push({
        title,
        company: companyCandidate,
        location: locationCandidate || geo.city || geo.countryName || 'See email',
        countryCode: geo.countryCode,
        salaryText: surrounding.match(/(?:INR|MYR|SGD|AUD|RM|S\$|A\$|₹|\$)\s?[\d,]+(?:\s*-\s*[\d,]+)?/i)?.[0] || '',
        employmentType: /contract/i.test(surrounding) ? 'Contract' : 'Full-time',
        remoteType: /remote/i.test(surrounding) ? 'REMOTE' : /hybrid/i.test(surrounding) ? 'HYBRID' : 'ONSITE',
        applyUrl: href,
        recruiterEmail: extractRecruiterEmail(surrounding),
        description: surrounding,
      });

      if (results.length >= 25) break;
    }
  }

  if (results.length === 0 && params.textBody.trim()) {
    const blocks = params.textBody.split(/\n{2,}|-{4,}|={4,}/).filter((b) => b.trim().length > 25);
    for (const block of blocks.slice(0, 20)) {
      const urlMatch = block.match(/https?:\/\/[^\s)>\]]+/);
      if (!urlMatch) continue;
      const url = urlMatch[0];
      if (/unsubscribe|preferences|manage/i.test(url)) continue;
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const title = lines[0]?.slice(0, 120) || 'Job Alert Listing';
      const company = lines[1]?.slice(0, 80) || 'Employer';
      const locationLine = lines.find((l) =>
        /\b(india|bengaluru|bangalore|hyderabad|mumbai|malaysia|kuala lumpur|singapore|australia|sydney|melbourne|brisbane|perth|adelaide|remote)\b/i.test(
          l
        )
      );
      const geo = detectJobGeography({ location: locationLine || '', description: block, applyUrl: url });
      results.push({
        title,
        company,
        location: locationLine || geo.countryName || 'See listing',
        countryCode: geo.countryCode,
        salaryText: '',
        employmentType: 'Full-time',
        remoteType: /remote/i.test(block) ? 'REMOTE' : /hybrid/i.test(block) ? 'HYBRID' : 'ONSITE',
        applyUrl: url,
        recruiterEmail: extractRecruiterEmail(block),
        description: block.trim(),
      });
    }
  }

  return results;
}

export async function parseSingleAlertMessageToJobs(params: {
  gmailMessageId: string;
  threadId: string;
  sender: string;
  subject: string;
  receivedAt: string;
  textBody: string;
  htmlBody: string;
  aiModel?: string;
}): Promise<RawDiscoveredJob[]> {
  const combinedText = [params.textBody, stripHtml(params.htmlBody)].filter(Boolean).join('\n\n');
  let extracted = parseJobListingsDeterministic({
    subject: params.subject,
    sender: params.sender,
    textBody: params.textBody,
    htmlBody: params.htmlBody,
  });

  if (extracted.length === 0 || combinedText.length > 250) {
    const aiJobs = await extractJobsFromAlertEmailWithAI({
      subject: params.subject,
      sender: params.sender,
      bodyText: combinedText,
      model: params.aiModel,
    });
    if (aiJobs.length > extracted.length) {
      extracted = aiJobs;
    }
  }

  const verifiedSenderEmail = extractSenderEmailAddress(params.sender);

  return extracted
    .filter((item) => item.title && item.company)
    .map((item, idx) => {
      const geo = detectJobGeography({
        countryCode: item.countryCode,
        location: item.location,
        description: item.description,
        applyUrl: item.applyUrl,
      });
      const portalName = inferOriginalPortalName(verifiedSenderEmail || params.sender, params.subject, item.applyUrl);
      return {
        externalId: `${params.gmailMessageId}#${idx}`,
        source: `Gmail Alert · ${portalName}`,
        originalSource: portalName,
        collectionMethod: 'GMAIL_ALERT',
        technicalProvider: 'GMAIL_API',
        searchQuery: params.subject,
        title: item.title.trim(),
        company: item.company.trim(),
        companyInfo: `Extracted from Gmail job alert (${verifiedSenderEmail || params.sender})`,
        countryCode: geo.countryCode,
        countryName: geo.countryName,
        city: geo.city,
        region: geo.region,
        location: item.location || geo.city || geo.countryName || 'Unspecified',
        remoteType: (['REMOTE', 'HYBRID', 'ONSITE'].includes((item.remoteType || '').toUpperCase())
          ? item.remoteType.toUpperCase()
          : 'ONSITE') as RawDiscoveredJob['remoteType'],
        remoteEligibleCountries: geo.remoteEligibleCountries,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency:
          geo.countryCode === 'IN'
            ? 'INR'
            : geo.countryCode === 'MY'
            ? 'MYR'
            : geo.countryCode === 'SG'
            ? 'SGD'
            : geo.countryCode === 'AU'
            ? 'AUD'
            : 'USD',
        salaryText: item.salaryText || '',
        experienceLevel: extractExperienceLevel(`${item.title} ${item.description}`),
        employmentType: item.employmentType || 'Full-time',
        industry: 'Technology',
        description: item.description || `Discovered from Gmail job alert "${params.subject}"`,
        applyUrl: item.applyUrl || '',
        originalUrl: item.applyUrl || '',
        submissionMethod: item.recruiterEmail ? 'GMAIL_DIRECT' : 'EXTERNAL_PORTAL',
        recruiterName: '',
        recruiterEmail: item.recruiterEmail || '',
        postedAt: params.receivedAt || null,
        gmailMessageId: params.gmailMessageId,
        gmailThreadId: params.threadId,
        emailSender: verifiedSenderEmail || params.sender,
        emailSubject: params.subject,
        emailReceivedAt: params.receivedAt,
        listingIndex: idx,
      };
    });
}

export async function syncGmailJobAlerts(accessToken: string, options: { fullRescan?: boolean } = {}): Promise<GmailSyncRunRecord> {
  if (!accessToken) {
    throw new Error('Google OAuth access token is required to read Gmail job alerts.');
  }

  const settings = await getAutomationSettings();
  const alertCfg = settings.gmailAlerts;
  const enabledCountries = alertCfg.selectedCountries.length
    ? alertCfg.selectedCountries
    : settings.markets.filter((m) => m.enabled).map((m) => m.countryCode);

  const startedAt = new Date().toISOString();
  let emailsScanned = 0;
  let alertsDetected = 0;
  let jobsExtracted = 0;
  let jobsSaved = 0;
  let duplicatesIgnored = 0;
  let outsideMarketCount = 0;
  let failedCount = 0;
  let newestHistoryId = alertCfg.lastHistoryId || '';

  try {
    const messageRefMap = new Map<string, { id: string; threadId: string }>();

    // Incremental sync via read-only Gmail History API when lastHistoryId is present and fullRescan is not requested
    if (alertCfg.lastHistoryId && !options.fullRescan) {
      const histRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(
          alertCfg.lastHistoryId
        )}&historyTypes=messageAdded&maxResults=50`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (histRes.ok) {
        const histData = (await histRes.json()) as {
          historyId?: string;
          history?: Array<{ messagesAdded?: Array<{ message?: { id: string; threadId?: string } }> }>;
        };
        if (histData.historyId) newestHistoryId = String(histData.historyId);
        for (const h of histData.history || []) {
          for (const added of h.messagesAdded || []) {
            if (added.message?.id) {
              messageRefMap.set(added.message.id, {
                id: added.message.id,
                threadId: added.message.threadId || '',
              });
            }
          }
        }
      }
    }

    // Fallback to scoped search query if initial run, fullRescan, or history returned nothing/expired
    if (messageRefMap.size === 0) {
      const afterEpoch = Math.floor((Date.now() - (alertCfg.historicalScanDays || 14) * 86400_000) / 1000);
      const domainFilter = alertCfg.allowedDomains.slice(0, 10).map((d) => `from:${d}`).join(' OR ');
      const senderFilter = (alertCfg.allowedSenders || []).slice(0, 5).map((s) => `from:${s}`).join(' OR ');
      const combinedQuery = alertCfg.searchQuery || `(${[domainFilter, senderFilter].filter(Boolean).join(' OR ')})`;
      const query = encodeURIComponent(`${combinedQuery} after:${afterEpoch}`);

      // STRICTLY READ-ONLY on alert messages: uses GET format=full only. Never modifies read status, labels, or trash!
      const listRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${query}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!listRes.ok) {
        const errBody = await listRes.text();
        throw new Error(`Gmail Job Alert list error (${listRes.status}): ${errBody}`);
      }

      const listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
      for (const m of listData.messages || []) {
        messageRefMap.set(m.id, m);
      }
    }

    const messageRefs = Array.from(messageRefMap.values());
    emailsScanned = messageRefs.length;

    const sourceRun = await recordJobSourceRun({
      providerId: 'GMAIL_ALERTS',
      originalSource: 'LinkedIn / Naukri / JobStreet / SEEK / Foundit Alerts',
      collectionMethod: 'GMAIL_ALERT',
      targetCountry: enabledCountries.join(','),
      querySummary: alertCfg.allowedDomains.slice(0, 5).join(', '),
      status: 'OK',
      requestsMade: 1 + messageRefs.length,
      retrievedCount: 0,
      savedCount: 0,
      duplicateCount: 0,
      expiredCount: 0,
      rejectedCount: 0,
      estimatedCostUsd: 0,
      errorMessage: '',
      startedAt,
      finishedAt: null,
    });

    const allCandidates: RawDiscoveredJob[] = [];

    const userId = getActiveUserId();
    for (const ref of messageRefs) {
      const alreadyImported = !options.fullRescan
        ? await dbGet('SELECT id FROM email_logs WHERE user_id = ? AND gmail_message_id = ?', [userId, ref.id])
        : null;
      if (alreadyImported) continue;

      const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!msgRes.ok) {
        failedCount += 1;
        continue;
      }

      const msg = (await msgRes.json()) as any;
      if (msg.historyId && String(msg.historyId) > newestHistoryId) {
        newestHistoryId = String(msg.historyId);
      }

      const headers = msg.payload?.headers;
      const subject = getHeader(headers, 'Subject') || '(Job Alert)';
      const sender = getHeader(headers, 'From');
      const senderEmail = extractSenderEmailAddress(sender);
      const senderDomain = senderEmail.split('@')[1] || '';
      const recipient = getHeader(headers, 'To');
      const dateStr = getHeader(headers, 'Date');
      const receivedAt = dateStr ? new Date(dateStr).toISOString() : new Date().toISOString();

      if (alertCfg.excludedSenders.some((ex) => senderEmail.includes(ex.toLowerCase()))) {
        continue;
      }

      const { textBody, htmlBody } = extractMimeBodies(msg.payload);
      // Validate actual email domain rather than spoofable display name!
      const isAlertDomain = alertCfg.allowedDomains.some(
        (d) => senderDomain === d.toLowerCase() || senderDomain.endsWith(`.${d.toLowerCase()}`)
      );
      const isAlertKeyword = alertCfg.keywords.some((k) =>
        `${subject} ${textBody.slice(0, 600)}`.toLowerCase().includes(k.toLowerCase())
      );

      if (!isAlertDomain && !isAlertKeyword) {
        continue;
      }

      alertsDetected += 1;

      const parsedJobs = await parseSingleAlertMessageToJobs({
        gmailMessageId: msg.id,
        threadId: msg.threadId || '',
        sender,
        subject,
        receivedAt,
        textBody,
        htmlBody,
        aiModel: settings.aiModels.recruiterEmailAnalysis,
      });

      jobsExtracted += parsedJobs.length;
      const allowedJobs = parsedJobs.filter((j) => {
        const ok = isJobAllowedForEnabledMarkets(j, enabledCountries);
        if (!ok) outsideMarketCount += 1;
        return ok;
      });
      for (const aj of allowedJobs) {
        if (aj.applyUrl && aj.description.length < 400) {
          const fullJd = await fetchFullJobDescriptionIfAccessible(aj.applyUrl);
          if (fullJd.fetched && fullJd.fullText.length > aj.description.length) {
            aj.description = `${fullJd.fullText}\n\n[Source Alert Snippet]\n${aj.description}`;
          } else if (fullJd.incompleteReason) {
            aj.description = `${aj.description}\n\n[JD Status: Incomplete — ${fullJd.incompleteReason}]`;
          }
        }
      }
      allCandidates.push(...allowedJobs.map((j) => ({ ...j, sourceRunId: sourceRun.id })));

      if (!alreadyImported) {
        await insertEmailLog({
          applicationId: null,
          gmailMessageId: msg.id,
          threadId: msg.threadId || '',
          direction: 'INBOUND',
          sender,
          recipient,
          subject,
          snippet: msg.snippet || '',
          bodyText: (textBody || stripHtml(htmlBody)).slice(0, 12000),
          classification: 'JOB_ALERT',
          extractedData: { jobsExtracted: parsedJobs.length, jobsAccepted: allowedJobs.length, verifiedSenderDomain: senderDomain },
          deliveryStatus: 'ALERT_INGESTED_READONLY',
          sentAt: receivedAt,
        });
      }
    }

    const saveRes = await normalizeAndSaveDiscoveredJobs(allCandidates, enabledCountries, { sourceRunId: sourceRun.id });
    jobsSaved = saveRes.inserted;
    duplicatesIgnored = saveRes.duplicatesSkipped;

    if (saveRes.insertedJobs.length > 0) {
      await screenJobsIntoPipeline(saveRes.insertedJobs, { limit: 12 });
    }

    await saveAutomationSettings({
      gmailAlerts: {
        ...alertCfg,
        lastHistoryId: newestHistoryId,
        lastSyncAt: new Date().toISOString(),
      },
    });

    return recordGmailSyncRun({
      emailsScanned,
      alertsDetected,
      jobsExtracted,
      jobsSaved,
      duplicatesIgnored,
      outsideMarketCount,
      failedCount,
      errorMessage: '',
      syncedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    await logError('GMAIL_ALERT', 'syncGmailJobAlerts', err.message || 'Gmail alert sync failed');
    await recordGmailSyncRun({
      emailsScanned,
      alertsDetected,
      jobsExtracted,
      jobsSaved,
      duplicatesIgnored,
      outsideMarketCount,
      failedCount: failedCount + 1,
      errorMessage: err.message || 'Sync failed',
      syncedAt: new Date().toISOString(),
    });
    throw err;
  }
}
