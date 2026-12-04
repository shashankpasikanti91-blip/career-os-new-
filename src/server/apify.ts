import crypto from 'node:crypto';
import { ApifyClient } from 'apify-client';
import type { ApifyActorConfig, ApifyRunRecord } from '../types/career.ts';
import { getProviderSecrets } from './credentials.ts';
import { dbGet, getAutomationSettings, logError, recordApifyRun, recordJobSourceRun } from './db.ts';
import { getActiveUserId } from './userContext.ts';
import {
  detectJobGeography,
  extractRecruiterEmail,
  normalizeAndSaveDiscoveredJobs,
  stripHtml,
  type RawDiscoveredJob,
} from './discovery.ts';

export function normalizeApifyDatasetItems(
  rawItems: Record<string, any>[],
  actor: ApifyActorConfig
): { valid: RawDiscoveredJob[]; rejectedCount: number } {
  const valid: RawDiscoveredJob[] = [];
  let rejectedCount = 0;

  for (const item of rawItems) {
    const title = String(item.title || item.jobTitle || item.positionName || '').trim();
    const company = String(item.company || item.companyName || item.employerName || '').trim();
    if (!title || !company) {
      rejectedCount += 1;
      continue;
    }

    const location = String(item.location || item.city || item.place || actor.countries[0] || '').trim();
    const description = stripHtml(String(item.description || item.jobDescription || item.summary || title));
    const url = String(item.url || item.jobUrl || item.applyUrl || item.link || '').trim();
    const geo = detectJobGeography({
      countryCode: item.countryCode || actor.countries[0] || '',
      location,
      description,
      applyUrl: url,
    });

    valid.push({
      externalId: String(item.id || item.jobId || url || `${actor.actorId}-${title}-${company}`),
      source: `Apify: ${actor.name}`,
      originalSource: actor.sourceDomain || actor.name,
      collectionMethod: 'APIFY_ACTOR',
      technicalProvider: 'APIFY',
      searchQuery: actor.actorId,
      title,
      company,
      companyInfo: String(item.companyInfo || item.industry || ''),
      countryCode: geo.countryCode || actor.countries[0] || '',
      countryName: geo.countryName,
      city: geo.city,
      region: geo.region,
      location: location || geo.countryName || 'Flexible',
      remoteType: /remote/i.test(`${title} ${location} ${item.workType || ''}`)
        ? 'REMOTE'
        : /hybrid/i.test(`${title} ${location} ${item.workType || ''}`)
        ? 'HYBRID'
        : 'ONSITE',
      remoteEligibleCountries: geo.remoteEligibleCountries.length > 0 ? geo.remoteEligibleCountries : actor.countries,
      salaryMin: item.salaryMin ? Number(item.salaryMin) : null,
      salaryMax: item.salaryMax ? Number(item.salaryMax) : null,
      salaryCurrency: String(item.currency || ''),
      salaryText: String(item.salary || item.salaryText || ''),
      experienceLevel: String(item.experienceLevel || 'Mid-Senior'),
      employmentType: String(item.employmentType || item.contractType || 'Full-time'),
      industry: String(item.industry || 'Technology'),
      description,
      applyUrl: url,
      originalUrl: url,
      submissionMethod: 'EXTERNAL_PORTAL',
      recruiterName: String(item.recruiterName || ''),
      recruiterEmail: String(item.recruiterEmail || extractRecruiterEmail(description)),
      postedAt: item.postedAt ? String(item.postedAt) : null,
    });
  }

  return { valid, rejectedCount };
}

export async function runApifyActorDiscovery(actorConfigId?: string, forceRun = false): Promise<ApifyRunRecord[]> {
  const secrets = await getProviderSecrets('APIFY');
  const token = (secrets.apiToken || '').trim();
  if (!token) {
    throw new Error('Apify API token is not configured. Save your token in Settings -> AI & API Integrations.');
  }

  const settings = await getAutomationSettings();
  const enabledCountries = settings.markets.filter((m) => m.enabled).map((m) => m.countryCode);
  const actors = settings.apifyActors.filter((a) => a.enabled && (!actorConfigId || a.id === actorConfigId));
  if (actors.length === 0) {
    throw new Error('No enabled Apify actors configured. Review and enable an actor first.');
  }

  const client = new ApifyClient({ token });
  const runs: ApifyRunRecord[] = [];

  for (const actor of actors) {
    const startedAt = new Date().toISOString();
    try {
      let inputObj: Record<string, unknown> = {};
      if (actor.inputJson?.trim()) {
        inputObj = JSON.parse(actor.inputJson);
      }

      // Unchanged-search throttle: avoid launching duplicate paid actor runs within 15 minutes
      const inputHash = crypto.createHash('sha256').update(JSON.stringify(inputObj)).digest('hex').slice(0, 16);
      if (!forceRun) {
        const userId = getActiveUserId();
        const fifteenMinsAgo = new Date(Date.now() - 15 * 60_000).toISOString();
        const recentSame = await dbGet<{ id: number }>(
          "SELECT id FROM apify_runs WHERE user_id = ? AND actor_id = ? AND status = 'SUCCEEDED' AND started_at >= ?",
          [userId, actor.actorId, fifteenMinsAgo]
        );
        if (recentSame) {
          const skippedRecord = await recordApifyRun({
            actorId: actor.actorId,
            actorVersion: actor.actorVersion || '',
            runId: `throttled-${inputHash}`,
            datasetId: '',
            targetCountry: actor.countries.join(','),
            sourceDomain: actor.sourceDomain || '',
            inputConfig: inputObj,
            status: 'THROTTLED_UNCHANGED_SEARCH',
            itemsFetched: 0,
            validJobs: 0,
            jobsSaved: 0,
            duplicatesSkipped: 0,
            rejectedRecords: 0,
            usageUsd: 0,
            errorMessage: 'Skipped repeat execution within 15 minutes for unchanged input configuration.',
            startedAt,
            finishedAt: new Date().toISOString(),
          });
          runs.push(skippedRecord);
          continue;
        }
      }

      const maxItems = Math.max(1, Math.min(200, actor.maxItemsPerRun || 25));
      const run = await client.actor(actor.actorId).call(inputObj, {
        memory: 512,
        timeout: 120,
      });

      const dataset = await client.dataset(run.defaultDatasetId).listItems({ limit: maxItems });
      const rawItems = Array.isArray(dataset.items) ? dataset.items : [];
      const { valid, rejectedCount } = normalizeApifyDatasetItems(rawItems, actor);

      const usageUsd = typeof (run as any).usageTotalUsd === 'number' ? Number((run as any).usageTotalUsd) : 0;
      const runStatus =
        rawItems.length > 0 && valid.length === 0 ? 'SUCCEEDED_NO_VALID_JOBS' : run.status || 'SUCCEEDED';

      const sourceRun = await recordJobSourceRun({
        providerId: 'APIFY',
        originalSource: actor.sourceDomain || actor.name,
        collectionMethod: 'APIFY_ACTOR',
        targetCountry: actor.countries.join(','),
        querySummary: `${actor.actorId} (max ${maxItems})`,
        status: runStatus,
        requestsMade: 1,
        retrievedCount: rawItems.length,
        savedCount: 0,
        duplicateCount: 0,
        expiredCount: 0,
        rejectedCount,
        estimatedCostUsd: usageUsd,
        errorMessage: valid.length === 0 && rawItems.length > 0 ? 'Actor completed but extracted 0 valid job records.' : '',
        startedAt,
        finishedAt: new Date().toISOString(),
      });

      const saved = await normalizeAndSaveDiscoveredJobs(valid, enabledCountries, { sourceRunId: sourceRun.id });
      const record = await recordApifyRun({
        actorId: actor.actorId,
        actorVersion: actor.actorVersion || String((run as any).buildNumber || ''),
        runId: run.id,
        datasetId: run.defaultDatasetId || '',
        targetCountry: actor.countries.join(','),
        sourceDomain: actor.sourceDomain || actor.name,
        inputConfig: inputObj,
        status: runStatus,
        itemsFetched: rawItems.length,
        validJobs: valid.length,
        jobsSaved: saved.inserted,
        duplicatesSkipped: saved.duplicatesSkipped,
        rejectedRecords: rejectedCount + saved.outsideMarketFiltered,
        usageUsd,
        errorMessage:
          valid.length === 0 && rawItems.length > 0
            ? 'Dataset extraction failed schema validation (0 valid jobs; no fake records inserted).'
            : '',
        startedAt,
        finishedAt: new Date().toISOString(),
      });
      runs.push(record);
    } catch (err: any) {
      await logError('APIFY', actor.actorId, err.message || 'Apify run failed');
      const record = await recordApifyRun({
        actorId: actor.actorId,
        actorVersion: actor.actorVersion || '',
        runId: '',
        datasetId: '',
        targetCountry: actor.countries.join(','),
        sourceDomain: actor.sourceDomain || '',
        status: 'FAILED',
        itemsFetched: 0,
        validJobs: 0,
        jobsSaved: 0,
        duplicatesSkipped: 0,
        rejectedRecords: 0,
        usageUsd: null,
        errorMessage: err.message || 'Apify actor run failed.',
        startedAt,
        finishedAt: new Date().toISOString(),
      });
      runs.push(record);
    }
  }

  return runs;
}
