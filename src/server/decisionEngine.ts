/**
 * Career OS — Deterministic Application Channel & Lifecycle Decision Engine
 * Copyright (c) 2026 Shashank Pasikanti (https://github.com/shashankpasikanti/Career-OS)
 * Licensed under GNU AGPL-3.0 (see LICENSE and NOTICE.md)
 */
import type { ApplicationChannelMethod, ApplicationDecision, ApplicationStatus, JobOpportunity } from '../types/career.ts';

export interface LifecycleStageInfo {
  status: ApplicationStatus;
  stageLabel: string;
  businessPhase: 'DISCOVERY' | 'PREPARATION' | 'SUBMISSION' | 'ENGAGEMENT' | 'CLOSED';
}

export const LIFECYCLE_STAGE_MAP: Record<ApplicationStatus, LifecycleStageInfo> = {
  NEW: { status: 'NEW', stageLabel: 'Discovered / Duplicate Checked', businessPhase: 'DISCOVERY' },
  MATCHED: { status: 'MATCHED', stageLabel: 'Screened', businessPhase: 'DISCOVERY' },
  SHORTLISTED: { status: 'SHORTLISTED', stageLabel: 'Shortlisted', businessPhase: 'DISCOVERY' },
  APPLICATION_PREPARED: { status: 'APPLICATION_PREPARED', stageLabel: 'Application Preparing', businessPhase: 'PREPARATION' },
  READY_TO_APPLY: { status: 'READY_TO_APPLY', stageLabel: 'Awaiting Approval', businessPhase: 'PREPARATION' },
  AUTO_SUBMITTED: { status: 'AUTO_SUBMITTED', stageLabel: 'Portal / Auto Submitted', businessPhase: 'SUBMISSION' },
  APPLIED_CONFIRMED: { status: 'APPLIED_CONFIRMED', stageLabel: 'Email / Portal Submitted', businessPhase: 'SUBMISSION' },
  AWAITING_RECRUITER_RESPONSE: { status: 'AWAITING_RECRUITER_RESPONSE', stageLabel: 'Acknowledgement / Follow-up', businessPhase: 'ENGAGEMENT' },
  RECRUITER_RESPONDED: { status: 'RECRUITER_RESPONDED', stageLabel: 'Recruiter Responded', businessPhase: 'ENGAGEMENT' },
  INTERVIEW_SCHEDULED: { status: 'INTERVIEW_SCHEDULED', stageLabel: 'Interview Scheduled', businessPhase: 'ENGAGEMENT' },
  INTERVIEW_COMPLETED: { status: 'INTERVIEW_COMPLETED', stageLabel: 'Interview Completed', businessPhase: 'ENGAGEMENT' },
  OFFER_RECEIVED: { status: 'OFFER_RECEIVED', stageLabel: 'Offer Received', businessPhase: 'CLOSED' },
  REJECTED: { status: 'REJECTED', stageLabel: 'Rejected / Closed', businessPhase: 'CLOSED' },
  WITHDRAWN: { status: 'WITHDRAWN', stageLabel: 'Withdrawn / Closed', businessPhase: 'CLOSED' },
  MANUAL_ACTION_REQUIRED: { status: 'MANUAL_ACTION_REQUIRED', stageLabel: 'Assessment / Manual Review', businessPhase: 'PREPARATION' },
  APPLICATION_FAILED: { status: 'APPLICATION_FAILED', stageLabel: 'Failed / Needs Review', businessPhase: 'CLOSED' },
};

const NO_REPLY_OR_GENERIC_PATTERNS = /^(no[-_.]?reply|noreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|notifications?|alerts?|support)@/i;
const PLACEHOLDER_EMAIL_DOMAINS = /(example\.com|example\.invalid|example\.org|test\.local|localhost)$/i;

export function isVerifiedSendableEmail(email?: string | null): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) return false;
  if (NO_REPLY_OR_GENERIC_PATTERNS.test(clean)) return false;
  if (PLACEHOLDER_EMAIL_DOMAINS.test(clean.split('@')[1] || '')) return false;
  return true;
}

const JOB_BOARD_HOST_HINTS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /linkedin\.com/i, name: 'LinkedIn' },
  { pattern: /naukri\.com/i, name: 'Naukri' },
  { pattern: /foundit\.(in|com)/i, name: 'Foundit' },
  { pattern: /indeed\./i, name: 'Indeed' },
  { pattern: /seek\.com(\.au)?/i, name: 'SEEK' },
  { pattern: /jobstreet\./i, name: 'JobStreet' },
  { pattern: /hiredly\.com/i, name: 'Hiredly' },
  { pattern: /instahyre\.com/i, name: 'Instahyre' },
  { pattern: /hirist\.tech/i, name: 'Hirist' },
  { pattern: /cutshort\.io/i, name: 'Cutshort' },
  { pattern: /iimjobs\.com/i, name: 'iimjobs' },
  { pattern: /adzuna\./i, name: 'Adzuna' },
  { pattern: /remotive\.com/i, name: 'Remotive' },
  { pattern: /arbeitnow\.com/i, name: 'Arbeitnow' },
  { pattern: /jora\.com/i, name: 'Jora' },
];

const ATS_PORTAL_HOST_HINTS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /mycareersfuture\.gov\.sg/i, name: 'MyCareersFuture Official Portal' },
  { pattern: /greenhouse\.io/i, name: 'Greenhouse ATS' },
  { pattern: /lever\.co/i, name: 'Lever ATS' },
  { pattern: /myworkdayjobs\.com/i, name: 'Workday ATS' },
  { pattern: /ashbyhq\.com/i, name: 'Ashby ATS' },
  { pattern: /smartrecruiters\.com/i, name: 'SmartRecruiters ATS' },
  { pattern: /icims\.com/i, name: 'iCIMS ATS' },
  { pattern: /bamboohr\.com/i, name: 'BambooHR ATS' },
  { pattern: /jobvite\.com/i, name: 'Jobvite ATS' },
  { pattern: /^careers?\./i, name: 'Company Career Portal' },
];

export function classifyJobApplicationMethod(job: Pick<
  JobOpportunity,
  'submissionMethod' | 'collectionMethod' | 'recruiterEmail' | 'recruiterName' | 'applyUrl' | 'originalUrl' | 'source' | 'originalSource' | 'company' | 'isExpired' | 'isOpen'
>): ApplicationDecision {
  const email = (job.recruiterEmail || '').trim();
  const url = (job.applyUrl || job.originalUrl || '').trim();
  const isHttp = /^https?:\/\/[^\s]+$/i.test(url);

  if (job.isExpired || job.isOpen === false) {
    return {
      method: 'MANUAL_REVIEW',
      canSendEmail: false,
      destination: url || email || '',
      portalName: job.originalSource || job.source || 'Expired Listing',
      reason: 'Listing appears expired or closed. Verify availability before applying.',
      requiresUserConfirmation: true,
    };
  }

  if (job.submissionMethod === 'SAFE_TEST_ADAPTER' || job.collectionMethod === 'SAFE_TEST_ADAPTER') {
    return {
      method: 'MANUAL_REVIEW',
      canSendEmail: false,
      destination: url || email || '/api/test-adapter/submit',
      portalName: 'Safe Test Adapter (Synthetic Fixture)',
      reason: 'Synthetic Test Mode fixture simulates portal confirmation locally without sending external mail.',
      requiresUserConfirmation: true,
    };
  }

  if (isVerifiedSendableEmail(email)) {
    const isAgency =
      /recruit|staffing|talent|headhunt|agency|consult/i.test(`${job.company} ${job.recruiterName} ${email}`);
    const method: ApplicationChannelMethod = isAgency ? 'RECRUITER_CONTACT' : 'EMAIL_APPLICATION';
    return {
      method,
      canSendEmail: true,
      destination: email,
      portalName: isAgency ? 'Direct Recruiter Contact' : 'Direct Hiring Email',
      reason: isAgency
        ? `Verified agency/recruiter contact (${email}) extracted from listing. Ready for confirmed Gmail send.`
        : `Verified employer hiring email (${email}) found. Ready for tailored attachment send via Gmail.`,
      requiresUserConfirmation: true,
    };
  }

  if (isHttp) {
    let hostname = '';
    try {
      hostname = new URL(url).hostname.toLowerCase();
    } catch {
      hostname = '';
    }

    for (const ats of ATS_PORTAL_HOST_HINTS) {
      if (ats.pattern.test(hostname) || /\/careers?\b/i.test(url)) {
        return {
          method: 'OFFICIAL_PORTAL',
          canSendEmail: false,
          destination: url,
          portalName: ats.name,
          reason: `Employer uses ${ats.name} with interactive portal attestation/auth. Open link to apply and record confirmation ID.`,
          requiresUserConfirmation: true,
        };
      }
    }

    for (const board of JOB_BOARD_HOST_HINTS) {
      if (board.pattern.test(hostname)) {
        return {
          method: 'JOB_BOARD',
          canSendEmail: false,
          destination: url,
          portalName: board.name,
          reason: `Listed on ${board.name} (external job board requiring logged-in user submission). Open listing with tailored documents ready.`,
          requiresUserConfirmation: true,
        };
      }
    }

    return {
      method: 'OFFICIAL_PORTAL',
      canSendEmail: false,
      destination: url,
      portalName: hostname || 'Employer Portal',
      reason: `Direct employer portal URL (${hostname || url}). Open portal, submit with tailored attachments, and confirm receipt.`,
      requiresUserConfirmation: true,
    };
  }

  return {
    method: 'MANUAL_REVIEW',
    canSendEmail: false,
    destination: email || url || '',
    portalName: job.originalSource || job.source || 'Unknown Source',
    reason: 'Neither a verified hiring email nor a valid public apply URL is attached. Inspect listing and supply target email or URL.',
    requiresUserConfirmation: true,
  };
}
