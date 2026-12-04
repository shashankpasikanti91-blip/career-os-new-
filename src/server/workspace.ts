import crypto from 'node:crypto';
import type {
  ApplicationStatus,
  CalendarEventRecord,
  DocumentVersion,
  DriveDocumentLink,
  DriveFileItem,
  EmailActivityCategory,
  EmailLog,
} from '../types/career.ts';
import { analyzeRecruiterEmail } from './ai.ts';
import {
  DB_ENGINE,
  dbGet,
  dbRun,
  findApplicationByThreadOrMessage,
  getAutomationSettings,
  insertCalendarEvent,
  insertEmailLog,
  listApplications,
  listCalendarEvents,
  logError,
  mapCalendarEventRow,
  mapEmailLogRow,
  recordApplicationEvent,
  recordDriveDocumentLink,
  recordEmailActivityAudit,
  recordWorkspaceAudit,
  updateApplicationStatus,
} from './db.ts';
import { exportDocumentToDocxBuffer, exportDocumentToPdfBuffer } from './exporter.ts';
import { extractMimeBodies } from './gmailAlerts.ts';
import { getActiveUserId } from './userContext.ts';

function getHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
}

function encodeRfc2047Utf8(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (!clean) return '';
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf-8').toString('base64')}?=`;
}

function wrapBase6476(b64: string): string {
  return b64.replace(/(.{1,76})/g, '$1\r\n').trimEnd();
}

export interface EmailAttachmentPayload {
  filename: string;
  mimeType: string;
  content: Buffer;
}

export function encodeRfc2822Email(params: {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
  attachments?: EmailAttachmentPayload[];
}): string {
  const headers: string[] = [
    'MIME-Version: 1.0',
    `To: ${params.to.trim()}`,
  ];
  if (params.cc?.trim()) headers.push(`Cc: ${params.cc.trim()}`);
  if (params.bcc?.trim()) headers.push(`Bcc: ${params.bcc.trim()}`);
  headers.push(`Subject: ${encodeRfc2047Utf8(params.subject)}`);
  if (params.inReplyTo?.trim()) headers.push(`In-Reply-To: ${params.inReplyTo.trim()}`);
  if (params.references?.trim()) headers.push(`References: ${params.references.trim()}`);

  const attachments = (params.attachments || []).filter((a) => a && a.content && a.content.length > 0);
  const bodyB64 = wrapBase6476(Buffer.from(params.body || '', 'utf-8').toString('base64'));

  let rawMime = '';
  if (attachments.length === 0) {
    rawMime = [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bodyB64,
    ].join('\r\n');
  } else {
    const boundary = `careeros_mix_${crypto.randomBytes(12).toString('hex')}`;
    const parts: string[] = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bodyB64,
    ];
    for (const att of attachments) {
      const safeName = att.filename.replace(/["\r\n]/g, '_');
      parts.push(
        `--${boundary}`,
        `Content-Type: ${att.mimeType}; name="${encodeRfc2047Utf8(safeName)}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${encodeRfc2047Utf8(safeName)}"`,
        '',
        wrapBase6476(att.content.toString('base64'))
      );
    }
    parts.push(`--${boundary}--`);
    rawMime = parts.join('\r\n');
  }

  return Buffer.from(rawMime, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function syncGmailMessages(accessToken: string): Promise<{
  fetched: number;
  newlyAnalyzed: number;
  emails: EmailLog[];
  updatedApplications: number[];
}> {
  if (!accessToken) {
    throw new Error('Google OAuth access token is required to sync Gmail.');
  }

  const settings = await getAutomationSettings();
  if (settings.workspaceApprovals.disableAllAutomaticActions) {
    throw new Error('Workspace automatic actions are currently disabled by your approval policy.');
  }

  const query = encodeURIComponent('interview OR application OR recruiter OR offer OR "thank you for applying"');
  const listRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    const errBody = await listRes.text();
    await logError('GMAIL_SYNC', 'syncGmailMessages', `Gmail API returned ${listRes.status}`, { errBody });
    throw new Error(`Gmail API error (${listRes.status}): ${errBody}`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
  const messageRefs = listData.messages || [];
  const apps = await listApplications();
  const appsSummary = apps.map((a) => ({
    id: a.id,
    company: a.job?.company || '',
    title: a.job?.title || '',
    status: a.status,
  }));

  const savedEmails: EmailLog[] = [];
  const updatedApplications: number[] = [];

  const userId = getActiveUserId();
  for (const ref of messageRefs) {
    const existing = await dbGet('SELECT id FROM email_logs WHERE user_id = ? AND gmail_message_id = ?', [userId, ref.id]);
    if (existing) continue;

    const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!msgRes.ok) continue;
    const msg = (await msgRes.json()) as any;
    const headers = msg.payload?.headers;
    const subject = getHeader(headers, 'Subject') || '(No Subject)';
    const sender = getHeader(headers, 'From');
    const recipient = getHeader(headers, 'To');
    const dateStr = getHeader(headers, 'Date');
    const inReplyTo = getHeader(headers, 'In-Reply-To');
    const references = getHeader(headers, 'References');
    const { textBody, htmlBody } = extractMimeBodies(msg.payload);
    const bodyText = textBody || htmlBody || msg.snippet || '';

    const refIds = [
      ...(inReplyTo ? inReplyTo.split(/\s+/) : []),
      ...(references ? references.split(/\s+/) : []),
    ].filter(Boolean);
    const threadMatchedApp = await findApplicationByThreadOrMessage(msg.threadId || '', refIds);

    const inferDeterministicClassification = (): EmailLog['classification'] => {
      const combined = `${subject}\n${bodyText}`.toLowerCase();
      if (/\b(offer letter|pleased to extend|formal offer|compensation package)\b/i.test(combined)) {
        return 'OFFER';
      }
      if (/\b(schedule.*interview|technical interview|interview invite|availability for.*interview|panel interview)\b/i.test(combined)) {
        return 'INTERVIEW_INVITE';
      }
      if (/\b(unfortunately|regret to inform|not moving forward|other candidates|position has been filled)\b/i.test(combined)) {
        return 'REJECTION';
      }
      if (/\b(thank you for applying|application received|we received your application)\b/i.test(combined)) {
        return 'ACKNOWLEDGEMENT';
      }
      return threadMatchedApp ? 'RECRUITER_REPLY' : 'OTHER';
    };

    let analysis: any = {
      classification: inferDeterministicClassification(),
      matchedApplicationId: threadMatchedApp?.id ?? null,
      needsConfirmation: false,
      interviewConfirmed: false,
    };

    try {
      const aiResult = await analyzeRecruiterEmail({
        subject,
        sender,
        bodyText,
        applicationsSummary: appsSummary,
        model: settings.aiModels.recruiterEmailAnalysis,
      });
      analysis = aiResult;
      if (threadMatchedApp && (!analysis.classification || analysis.classification === 'OTHER')) {
        analysis.classification = inferDeterministicClassification();
      }
    } catch {
      // Logged inside analyzeRecruiterEmail; keep deterministic classification
    }

    if (threadMatchedApp) {
      analysis.matchedApplicationId = threadMatchedApp.id;
      analysis.needsConfirmation = false;
      analysis.threadMatched = true;
    } else if (analysis.classification === 'JOB_ALERT' && !/naukri|foundit|indeed|linkedin|seek|jobstreet|hiredly|mycareersfuture|instahyre/i.test(sender)) {
      // Guard against classifying casual newsletters mentioning "job" as confirmed recruiter or opportunity messages
      analysis.needsConfirmation = Boolean(analysis.matchedApplicationId);
    }

    const needsConfirmation = Boolean(analysis.needsConfirmation);
    const matchedAppId = needsConfirmation ? null : analysis.matchedApplicationId ?? null;

    const emailLog = await insertEmailLog({
      applicationId: matchedAppId,
      gmailMessageId: msg.id,
      threadId: msg.threadId || '',
      direction: 'INBOUND',
      sender,
      recipient,
      subject,
      snippet: msg.snippet || '',
      bodyText: bodyText.slice(0, 15000),
      classification: (analysis.classification || 'OTHER') as EmailLog['classification'],
      extractedData: analysis,
      deliveryStatus: needsConfirmation ? 'NEEDS_CONFIRMATION' : 'RECEIVED',
      needsConfirmation,
      sentAt: dateStr ? new Date(dateStr).toISOString() : new Date().toISOString(),
    });
    savedEmails.push(emailLog);

    if (matchedAppId && !needsConfirmation) {
      const appId = Number(matchedAppId);
      const statusMap: Record<string, ApplicationStatus> = {
        INTERVIEW_INVITE: 'INTERVIEW_SCHEDULED',
        OFFER: 'OFFER_RECEIVED',
        REJECTION: 'REJECTED',
        ACKNOWLEDGEMENT: 'AWAITING_RECRUITER_RESPONSE',
        RECRUITER_REPLY: 'RECRUITER_RESPONDED',
      };
      const nextStatus = statusMap[analysis.classification];
      if (nextStatus) {
        await updateApplicationStatus(appId, nextStatus, `Gmail message mapped (${analysis.classification}${threadMatchedApp ? ' via Thread ID' : ''}): ${subject}`, {
          gmailThreadId: msg.threadId || undefined,
          nextFollowUpDate: ['INTERVIEW_SCHEDULED', 'OFFER_RECEIVED', 'REJECTED', 'RECRUITER_RESPONDED'].includes(nextStatus)
            ? null
            : undefined,
          interviewDate: analysis.interviewConfirmed && analysis.interviewDateIso ? analysis.interviewDateIso : undefined,
          offerDate: nextStatus === 'OFFER_RECEIVED' ? new Date().toISOString().slice(0, 10) : undefined,
          actionSource: 'GMAIL_INBOX_SYNC',
          evidence: `Message ${msg.id} (Thread ${msg.threadId || 'n/a'}) from ${sender}`,
        });
        updatedApplications.push(appId);
      }
    }
  }

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'GMAIL',
    action: 'SYNC_RECRUITER_INBOX',
    targetId: String(savedEmails.length),
    targetLabel: `Scanned ${messageRefs.length} messages`,
    success: true,
    responseSummary: `Analyzed ${savedEmails.length} new messages`,
  });

  return {
    fetched: messageRefs.length,
    newlyAnalyzed: savedEmails.length,
    emails: savedEmails,
    updatedApplications,
  };
}

export async function resolveAmbiguousEmailLink(
  emailId: number,
  applicationId: number | null
): Promise<EmailLog> {
  const userId = getActiveUserId();
  const row = await dbGet('SELECT * FROM email_logs WHERE id = ? AND user_id = ?', [emailId, userId]);
  if (!row) throw new Error('Email log not found.');

  await dbRun(
    'UPDATE email_logs SET application_id = ?, needs_confirmation = ?, delivery_status = ? WHERE id = ? AND user_id = ?',
    [applicationId, DB_ENGINE === 'postgres' ? false : 0, applicationId ? 'LINKED_CONFIRMED' : 'DISMISSED', emailId, userId]
  );

  const updated = mapEmailLogRow((await dbGet('SELECT * FROM email_logs WHERE id = ? AND user_id = ?', [emailId, userId]))!);

  if (applicationId) {
    const statusMap: Record<string, ApplicationStatus> = {
      INTERVIEW_INVITE: 'INTERVIEW_SCHEDULED',
      OFFER: 'OFFER_RECEIVED',
      REJECTION: 'REJECTED',
      ACKNOWLEDGEMENT: 'AWAITING_RECRUITER_RESPONSE',
      RECRUITER_REPLY: 'RECRUITER_RESPONDED',
    };
    const nextStatus = statusMap[updated.classification];
    if (nextStatus) {
      await updateApplicationStatus(
        applicationId,
        nextStatus,
        `User linked recruiter email (${updated.classification}): ${updated.subject}`
      );
    }
    await recordWorkspaceAudit({
      userEmail: '',
      service: 'GMAIL',
      action: 'DISAMBIGUATE_EMAIL_LINK',
      targetId: String(emailId),
      targetLabel: `Linked to Application #${applicationId}`,
      success: true,
      responseSummary: `Applied status ${nextStatus || 'NONE'}`,
    });
  }

  return updated;
}

export async function listGmailLabels(accessToken: string): Promise<Array<{ id: string; name: string; type?: string }>> {
  if (!accessToken) throw new Error('Google OAuth access token required.');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch Gmail labels (${res.status}).`);
  const data = (await res.json()) as { labels?: Array<{ id: string; name: string; type?: string }> };
  return data.labels || [];
}

export async function modifyGmailMessage(params: {
  accessToken: string;
  messageId: string;
  operation: 'MARK_READ' | 'MARK_UNREAD' | 'ARCHIVE' | 'TRASH' | 'UNTRASH' | 'ADD_LABEL' | 'REMOVE_LABEL';
  labelId?: string;
}): Promise<{ ok: boolean; labelIds?: string[] }> {
  if (!params.accessToken) throw new Error('Google OAuth access token required.');
  if (!params.messageId) throw new Error('Gmail message ID is required.');

  let url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(params.messageId)}/modify`;
  let bodyObj: Record<string, unknown> = {};

  if (params.operation === 'TRASH') {
    url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(params.messageId)}/trash`;
  } else if (params.operation === 'UNTRASH') {
    url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(params.messageId)}/untrash`;
  } else if (params.operation === 'MARK_READ') {
    bodyObj = { removeLabelIds: ['UNREAD'] };
  } else if (params.operation === 'MARK_UNREAD') {
    bodyObj = { addLabelIds: ['UNREAD'] };
  } else if (params.operation === 'ARCHIVE') {
    bodyObj = { removeLabelIds: ['INBOX'] };
  } else if (params.operation === 'ADD_LABEL' && params.labelId) {
    bodyObj = { addLabelIds: [params.labelId] };
  } else if (params.operation === 'REMOVE_LABEL' && params.labelId) {
    bodyObj = { removeLabelIds: [params.labelId] };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    ...(url.endsWith('/modify') ? { body: JSON.stringify(bodyObj) } : {}),
  });

  if (!res.ok) {
    const errText = await res.text();
    await recordWorkspaceAudit({
      userEmail: '',
      service: 'GMAIL',
      action: params.operation,
      targetId: params.messageId,
      targetLabel: params.labelId || params.operation,
      success: false,
      responseSummary: errText.slice(0, 200),
    });
    throw new Error(`Gmail ${params.operation} failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { labelIds?: string[] };
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'GMAIL',
    action: params.operation,
    targetId: params.messageId,
    targetLabel: params.labelId || params.operation,
    success: true,
    responseSummary: 'OK',
  });

  return { ok: true, labelIds: data.labelIds || [] };
}

export async function sendGmailMessage(params: {
  accessToken: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  applicationId?: number | null;
  classification?: EmailLog['classification'];
  attachments?: EmailAttachmentPayload[];
  attachedDocs?: Array<{ doc: DocumentVersion; format: 'pdf' | 'docx' }>;
}): Promise<EmailLog> {
  if (!params.accessToken) {
    throw new Error('Google OAuth access token is required to send via Gmail.');
  }

  const allAttachments: EmailAttachmentPayload[] = [...(params.attachments || [])];
  if (Array.isArray(params.attachedDocs) && params.attachedDocs.length > 0) {
    for (const item of params.attachedDocs) {
      const safeTitle = (item.doc.title || item.doc.docType).replace(/[^a-zA-Z0-9 _-]+/g, '').trim() || 'Document';
      const filename = `${safeTitle}_v${item.doc.versionNumber}.${item.format}`;
      const content =
        item.format === 'docx'
          ? await exportDocumentToDocxBuffer(item.doc)
          : await exportDocumentToPdfBuffer(item.doc);
      const mimeType =
        item.format === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';
      allAttachments.push({ filename, mimeType, content });
    }
  }

  const encodedMessage = encodeRfc2822Email({
    to: params.to,
    cc: params.cc,
    bcc: params.bcc,
    subject: params.subject,
    body: params.body,
    inReplyTo: params.inReplyTo,
    references: params.references || params.inReplyTo,
    attachments: allAttachments,
  });

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodedMessage,
      ...(params.threadId ? { threadId: params.threadId } : {}),
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text();
    await logError('EMAIL_SEND', 'sendGmailMessage', `Gmail send failed (${res.status})`, { to: params.to, errText });
    await recordWorkspaceAudit({
      userEmail: '',
      service: 'GMAIL',
      action: 'SEND_EMAIL',
      targetId: params.to,
      targetLabel: params.subject,
      success: false,
      responseSummary: errText.slice(0, 200),
    });
    throw new Error(`Gmail send failed (${res.status}): ${errText}`);
  }

  const sent = (await res.json()) as { id?: string; threadId?: string; labelIds?: string[] };
  if (!sent || typeof sent.id !== 'string' || !sent.id.trim()) {
    throw new Error('Gmail API returned HTTP OK without a valid message ID. Delivery unconfirmed.');
  }

  const persistedThreadId = sent.threadId || params.threadId || '';
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'GMAIL',
    action: 'SEND_EMAIL',
    targetId: sent.id,
    targetLabel: `${params.to} — ${params.subject}`,
    success: true,
    responseSummary: `Accepted by Gmail API (Message ${sent.id}, Thread ${persistedThreadId || 'n/a'}, ${allAttachments.length} attachment(s))`,
  });

  const emailLog = await insertEmailLog({
    applicationId: params.applicationId ?? null,
    gmailMessageId: sent.id,
    threadId: persistedThreadId,
    direction: 'OUTBOUND',
    sender: 'me',
    recipient: params.to,
    subject: params.subject,
    snippet: params.body.slice(0, 140),
    bodyText: params.body,
    classification: params.classification || 'APPLICATION',
    extractedData: {
      labelIds: sent.labelIds || [],
      cc: params.cc || '',
      bcc: params.bcc || '',
      attachmentNames: allAttachments.map((a) => a.filename),
      deliveryNote: 'Accepted by Gmail API for outbound delivery (inbox delivery at recipient server is asynchronous).',
    },
    deliveryStatus: 'ACCEPTED_BY_GMAIL_API',
    sentAt: new Date().toISOString(),
  });

  const auditCat: EmailActivityCategory =
    params.classification === 'FOLLOW_UP'
      ? 'FOLLOW_UP_OUTREACH'
      : params.classification === 'INTERVIEW_INVITE'
      ? 'INTERVIEW_SCHEDULING'
      : params.classification === 'RECRUITER_REPLY'
      ? 'RECRUITER_CORRESPONDENCE'
      : params.classification === 'APPLICATION' || !params.classification
      ? 'APPLICATION_SUBMISSION'
      : 'OTHER';

  await recordEmailActivityAudit({
    applicationId: params.applicationId ?? null,
    category: auditCat,
    recipient: params.to,
    subject: params.subject,
    gmailMessageId: sent.id,
    gmailThreadId: persistedThreadId,
    deliveryStatus: 'ACCEPTED_BY_GMAIL_API',
    triggeredBy: 'USER',
    attachmentCount: allAttachments.length,
    sentAt: emailLog.sentAt,
  }).catch(() => undefined);

  return emailLog;
}

export async function createGmailDraft(params: {
  accessToken: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  threadId?: string;
  applicationId?: number | null;
}): Promise<EmailLog> {
  if (!params.accessToken) {
    throw new Error('Google OAuth access token is required to create a Gmail draft.');
  }

  const encodedMessage = encodeRfc2822Email(params);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        raw: encodedMessage,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    await logError('EMAIL_DRAFT', 'createGmailDraft', `Gmail draft failed (${res.status})`, { errText });
    throw new Error(`Gmail draft creation failed (${res.status}): ${errText}`);
  }

  const draft = (await res.json()) as { id: string; message?: { id: string; threadId: string } };
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'GMAIL',
    action: 'CREATE_DRAFT',
    targetId: draft.id,
    targetLabel: `${params.to} — ${params.subject}`,
    success: true,
    responseSummary: `Draft saved (${draft.id})`,
  });

  return insertEmailLog({
    applicationId: params.applicationId ?? null,
    gmailMessageId: draft.message?.id || draft.id,
    threadId: draft.message?.threadId || params.threadId || '',
    direction: 'DRAFT',
    sender: 'me',
    recipient: params.to,
    subject: params.subject,
    snippet: params.body.slice(0, 140),
    bodyText: params.body,
    classification: 'RECRUITER_REPLY',
    extractedData: { draftId: draft.id },
    deliveryStatus: 'DRAFT_SAVED',
    sentAt: new Date().toISOString(),
  });
}

export async function listGoogleCalendarEvents(accessToken: string): Promise<any[]> {
  if (!accessToken) {
    throw new Error('Google OAuth access token is required to read Google Calendar.');
  }
  const timeMin = encodeURIComponent(new Date(Date.now() - 7 * 86400_000).toISOString());
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${timeMin}&maxResults=40`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    const errText = await res.text();
    await logError('CALENDAR_SYNC', 'listGoogleCalendarEvents', `Calendar API error (${res.status})`, { errText });
    throw new Error(`Calendar API error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { items?: any[] };
  return data.items || [];
}

export async function checkCalendarConflicts(params: {
  accessToken: string;
  startIso: string;
  endIso: string;
}): Promise<Array<{ id: string; summary: string; start: string; end: string }>> {
  const remote = await listGoogleCalendarEvents(params.accessToken);
  const reqStart = new Date(params.startIso).getTime();
  const reqEnd = new Date(params.endIso).getTime();

  return remote
    .filter((ev: any) => {
      if (ev.status === 'cancelled') return false;
      const evStartStr = ev.start?.dateTime || ev.start?.date;
      const evEndStr = ev.end?.dateTime || ev.end?.date;
      if (!evStartStr || !evEndStr) return false;
      const evStart = new Date(evStartStr).getTime();
      const evEnd = new Date(evEndStr).getTime();
      return reqStart < evEnd && reqEnd > evStart;
    })
    .map((ev: any) => ({
      id: ev.id,
      summary: ev.summary || '(Busy event)',
      start: ev.start?.dateTime || ev.start?.date || '',
      end: ev.end?.dateTime || ev.end?.date || '',
    }));
}

export async function createConfirmedInterviewEvent(params: {
  accessToken: string;
  applicationId: number | null;
  company: string;
  jobTitle: string;
  interviewType: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  meetingLink?: string;
  recruiterEmail?: string;
  attendees?: string[];
  createPrepEvent?: boolean;
}): Promise<{ interviewEvent: CalendarEventRecord; prepEvent?: CalendarEventRecord; duplicateDetected: boolean }> {
  if (!params.accessToken) {
    throw new Error('Google OAuth access token is required to schedule on Google Calendar.');
  }
  if (!params.startIso || Number.isNaN(new Date(params.startIso).getTime())) {
    throw new Error('A valid confirmed interview start date/time is required.');
  }

  const existingLocal = (await listCalendarEvents()).find(
    (e) =>
      e.eventKind === 'INTERVIEW' &&
      e.company.toLowerCase() === params.company.toLowerCase() &&
      e.startIso.slice(0, 16) === params.startIso.slice(0, 16) &&
      e.status !== 'CANCELLED'
  );
  if (existingLocal) {
    return { interviewEvent: existingLocal, duplicateDetected: true };
  }

  const remoteEvents = await listGoogleCalendarEvents(params.accessToken);
  const remoteDup = remoteEvents.find((ev: any) => {
    const evStart = ev.start?.dateTime || ev.start?.date || '';
    return (
      evStart.slice(0, 16) === params.startIso.slice(0, 16) &&
      String(ev.summary || '').toLowerCase().includes(params.company.toLowerCase())
    );
  });

  if (remoteDup) {
    const saved = await insertCalendarEvent({
      applicationId: params.applicationId,
      googleEventId: remoteDup.id,
      eventKind: 'INTERVIEW',
      company: params.company,
      jobTitle: params.jobTitle,
      interviewType: params.interviewType,
      startIso: remoteDup.start?.dateTime || params.startIso,
      endIso: remoteDup.end?.dateTime || params.endIso,
      timeZone: params.timeZone,
      meetingLink: remoteDup.hangoutLink || params.meetingLink || '',
      recruiterEmail: params.recruiterEmail || '',
      attendees: params.attendees || (params.recruiterEmail ? [params.recruiterEmail] : []),
      status: 'CONFIRMED',
    });
    return { interviewEvent: saved, duplicateDetected: true };
  }

  const summary = `Interview: ${params.jobTitle} at ${params.company} (${params.interviewType})`;
  const description = [
    `Role: ${params.jobTitle}`,
    `Company: ${params.company}`,
    `Type: ${params.interviewType}`,
    params.meetingLink ? `Meeting Link: ${params.meetingLink}` : '',
    params.recruiterEmail ? `Recruiter: ${params.recruiterEmail}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const attendeeEmails = Array.from(
    new Set([...(params.attendees || []), ...(params.recruiterEmail ? [params.recruiterEmail] : [])].filter(Boolean))
  );

  const createRes = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary,
      location: params.meetingLink || params.interviewType,
      description,
      start: { dateTime: params.startIso, timeZone: params.timeZone },
      end: { dateTime: params.endIso, timeZone: params.timeZone },
      ...(attendeeEmails.length > 0 ? { attendees: attendeeEmails.map((email) => ({ email })) } : {}),
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'email', minutes: 60 },
          { method: 'popup', minutes: 15 },
        ],
      },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    await logError('CALENDAR_CREATE', 'createConfirmedInterviewEvent', `Calendar event creation failed (${createRes.status})`, {
      errText,
    });
    throw new Error(`Calendar creation failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { id: string; hangoutLink?: string };
  const interviewEvent = await insertCalendarEvent({
    applicationId: params.applicationId,
    googleEventId: created.id,
    eventKind: 'INTERVIEW',
    company: params.company,
    jobTitle: params.jobTitle,
    interviewType: params.interviewType,
    startIso: params.startIso,
    endIso: params.endIso,
    timeZone: params.timeZone,
    meetingLink: created.hangoutLink || params.meetingLink || '',
    recruiterEmail: params.recruiterEmail || '',
    attendees: attendeeEmails,
    status: 'CONFIRMED',
  });

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'CALENDAR',
    action: 'CREATE_EVENT',
    targetId: created.id,
    targetLabel: summary,
    success: true,
    responseSummary: `Scheduled in ${params.timeZone}`,
  });

  if (params.applicationId) {
    await updateApplicationStatus(
      params.applicationId,
      'INTERVIEW_SCHEDULED',
      `Confirmed interview scheduled on Google Calendar for ${params.startIso} (Event ID: ${created.id})`,
      {
        calendarEventId: interviewEvent.id,
        interviewDate: params.startIso,
        nextFollowUpDate: null,
        actionSource: 'GOOGLE_CALENDAR_API',
        evidence: `Google Calendar Event ID ${created.id}`,
      }
    );
  }

  let prepEvent: CalendarEventRecord | undefined;
  const settings = await getAutomationSettings();
  if (params.createPrepEvent ?? settings.autoCreatePrepEvents) {
    const prepLeadMs = (settings.prepLeadMinutes || 60) * 60_000;
    const prepStart = new Date(new Date(params.startIso).getTime() - prepLeadMs).toISOString();
    const prepEnd = new Date(new Date(params.startIso).getTime() - 15 * 60_000).toISOString();
    const prepRes = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: `Prep: ${params.company} (${params.jobTitle})`,
        description: `Review Career OS tailored resume, match gaps, and interview prep notes prior to ${params.interviewType}.`,
        start: { dateTime: prepStart, timeZone: params.timeZone },
        end: { dateTime: prepEnd, timeZone: params.timeZone },
      }),
    });
    if (prepRes.ok) {
      const prepCreated = (await prepRes.json()) as { id: string };
      prepEvent = await insertCalendarEvent({
        applicationId: params.applicationId,
        googleEventId: prepCreated.id,
        eventKind: 'PREP',
        company: params.company,
        jobTitle: params.jobTitle,
        interviewType: 'Interview Prep',
        startIso: prepStart,
        endIso: prepEnd,
        timeZone: params.timeZone,
        meetingLink: '',
        recruiterEmail: '',
        attendees: [],
        status: 'CONFIRMED',
      });
    }
  }

  return { interviewEvent, prepEvent, duplicateDetected: false };
}

export async function updateConfirmedCalendarEvent(params: {
  accessToken: string;
  eventId: number;
  startIso?: string;
  endIso?: string;
  timeZone?: string;
  meetingLink?: string;
  interviewType?: string;
  status?: CalendarEventRecord['status'];
}): Promise<CalendarEventRecord> {
  const userId = getActiveUserId();
  const existingRow = await dbGet('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?', [params.eventId, userId]);
  if (!existingRow) throw new Error('Calendar event not found.');
  const current = mapCalendarEventRow(existingRow);

  const nextStart = params.startIso || current.startIso;
  const nextEnd = params.endIso || current.endIso;
  const nextTz = params.timeZone || current.timeZone;
  const nextLink = params.meetingLink !== undefined ? params.meetingLink : current.meetingLink;
  const nextType = params.interviewType || current.interviewType;
  const nextStatus = params.status || (params.startIso ? 'RESCHEDULED' : current.status);

  if (current.googleEventId && params.accessToken) {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(current.googleEventId)}?sendUpdates=all`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          location: nextLink || nextType,
          start: { dateTime: nextStart, timeZone: nextTz },
          end: { dateTime: nextEnd, timeZone: nextTz },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google Calendar update failed (${res.status}): ${errText}`);
    }
  }

  await dbRun(
    `UPDATE calendar_events SET start_iso = ?, end_iso = ?, time_zone = ?, meeting_link = ?, interview_type = ?, status = ? WHERE id = ? AND user_id = ?`,
    [nextStart, nextEnd, nextTz, nextLink, nextType, nextStatus, params.eventId, userId]
  );

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'CALENDAR',
    action: 'UPDATE_EVENT',
    targetId: current.googleEventId || String(params.eventId),
    targetLabel: `${current.jobTitle} @ ${current.company}`,
    success: true,
    responseSummary: `Updated to ${nextStart} (${nextTz})`,
  });

  if (current.applicationId) {
    await dbRun(
      'UPDATE applications SET interview_date = ?, calendar_event_id = ?, last_updated_at = ? WHERE id = ? AND user_id = ?',
      [nextStart, params.eventId, new Date().toISOString(), current.applicationId, userId]
    );
    await recordApplicationEvent(
      current.applicationId,
      'CALENDAR_EVENT_UPDATED',
      null,
      null,
      `Interview event updated (${nextStatus}): ${nextStart} (${nextTz})`,
      { calendarEventId: params.eventId, googleEventId: current.googleEventId, actionSource: 'GOOGLE_CALENDAR_API' }
    );
  }

  const updatedRow = (await dbGet('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?', [params.eventId, userId]))!;
  return mapCalendarEventRow(updatedRow);
}

export async function cancelCalendarEvent(params: {
  accessToken: string;
  eventId: number;
  deleteRemote?: boolean;
}): Promise<CalendarEventRecord> {
  const userId = getActiveUserId();
  const existingRow = await dbGet('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?', [params.eventId, userId]);
  if (!existingRow) throw new Error('Calendar event not found.');
  const current = mapCalendarEventRow(existingRow);

  if (current.googleEventId && params.accessToken && params.deleteRemote !== false) {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(current.googleEventId)}?sendUpdates=all`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${params.accessToken}` },
      }
    );
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const errText = await res.text();
      throw new Error(`Google Calendar cancellation failed (${res.status}): ${errText}`);
    }
  }

  await dbRun('UPDATE calendar_events SET status = ? WHERE id = ? AND user_id = ?', ['CANCELLED', params.eventId, userId]);
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'CALENDAR',
    action: 'CANCEL_EVENT',
    targetId: current.googleEventId || String(params.eventId),
    targetLabel: `${current.jobTitle} @ ${current.company}`,
    success: true,
    responseSummary: 'Cancelled',
  });

  if (current.applicationId) {
    await dbRun(
      'UPDATE applications SET interview_date = NULL, last_updated_at = ? WHERE id = ? AND user_id = ?',
      [new Date().toISOString(), current.applicationId, userId]
    );
    await recordApplicationEvent(
      current.applicationId,
      'CALENDAR_EVENT_CANCELLED',
      null,
      null,
      `Interview calendar event #${params.eventId} cancelled.`,
      { calendarEventId: params.eventId, googleEventId: current.googleEventId, actionSource: 'GOOGLE_CALENDAR_API' }
    );
  }

  const updatedRow = (await dbGet('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?', [params.eventId, userId]))!;
  return mapCalendarEventRow(updatedRow);
}

// ==========================================
// Phase 32: Google Drive (drive.file) & Docs
// ==========================================

export async function listDriveFiles(accessToken: string, query?: string): Promise<DriveFileItem[]> {
  if (!accessToken) throw new Error('Google OAuth access token is required for Google Drive.');
  const qParts = ['trashed = false'];
  if (query && query.trim()) {
    const escaped = query.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }
  const url = `https://www.googleapis.com/drive/v3/files?pageSize=40&fields=files(id,name,mimeType,modifiedTime,size,webViewLink,parents,trashed)&orderBy=modifiedTime%20desc&q=${encodeURIComponent(
    qParts.join(' and ')
  )}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive list failed (${res.status}): ${errText}`);
  }
  const json = (await res.json()) as { files?: DriveFileItem[] };
  return json.files || [];
}

export async function createDriveFolder(accessToken: string, name: string, parentId?: string): Promise<DriveFileItem> {
  if (!accessToken) throw new Error('Google OAuth access token is required to create Drive folders.');
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: name.trim() || 'Career OS Documents',
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive folder creation failed (${res.status}): ${errText}`);
  }
  const folder = (await res.json()) as DriveFileItem;
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DRIVE',
    action: 'CREATE_FOLDER',
    targetId: folder.id,
    targetLabel: folder.name,
    success: true,
    responseSummary: 'Created Drive folder',
  });
  return folder;
}

export async function uploadDocumentToDrive(
  accessToken: string,
  docVersion: DocumentVersion,
  format: 'pdf' | 'docx',
  folderId?: string
): Promise<{ file: DriveFileItem; link: DriveDocumentLink }> {
  if (!accessToken) throw new Error('Google OAuth access token is required to upload to Google Drive.');

  const buf =
    format === 'docx' ? await exportDocumentToDocxBuffer(docVersion) : await exportDocumentToPdfBuffer(docVersion);
  const mimeType =
    format === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
  const safeBase = docVersion.title.replace(/[^a-zA-Z0-9 _-]+/g, '').trim() || `CareerOS_${docVersion.docType}`;
  const fileName = `${safeBase}_v${docVersion.versionNumber}.${format}`;

  const boundary = `careeros_${crypto.randomBytes(8).toString('hex')}`;
  const metadata = JSON.stringify({
    name: fileName,
    ...(folderId ? { parents: [folderId] } : {}),
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf-8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
  const body = Buffer.concat([head, buf, tail]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${errText}`);
  }

  const file = (await res.json()) as DriveFileItem;
  const link = await recordDriveDocumentLink({
    documentVersionId: docVersion.id,
    applicationId: docVersion.applicationId,
    driveFileId: file.id,
    googleDocId: '',
    fileName: file.name,
    mimeType: file.mimeType,
    folderId: folderId || '',
    webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
  });

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DRIVE',
    action: 'UPLOAD_FILE',
    targetId: file.id,
    targetLabel: file.name,
    success: true,
    responseSummary: `Uploaded ${format.toUpperCase()} (${buf.length} bytes)`,
  });

  return { file, link };
}

export async function downloadDriveFile(
  accessToken: string,
  fileId: string
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  if (!accessToken) throw new Error('Google OAuth access token is required.');
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) throw new Error(`Drive file metadata failed (${metaRes.status}).`);
  const meta = (await metaRes.json()) as { id: string; name: string; mimeType: string };

  if (meta.mimeType === 'application/vnd.google-apps.document') {
    const buf = await exportGoogleDoc(accessToken, meta.id, 'pdf');
    return { buffer: buf, mimeType: 'application/pdf', fileName: `${meta.name}.pdf` };
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Drive download failed (${res.status}).`);
  const arr = await res.arrayBuffer();
  return { buffer: Buffer.from(arr), mimeType: meta.mimeType, fileName: meta.name };
}

export async function renameDriveFile(accessToken: string, fileId: string, newName: string): Promise<DriveFileItem> {
  if (!accessToken) throw new Error('Google OAuth access token is required.');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,webViewLink,parents`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  if (!res.ok) throw new Error(`Drive rename failed (${res.status}): ${await res.text()}`);
  const file = (await res.json()) as DriveFileItem;
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DRIVE',
    action: 'RENAME_FILE',
    targetId: file.id,
    targetLabel: file.name,
    success: true,
    responseSummary: `Renamed to ${file.name}`,
  });
  return file;
}

export async function moveDriveFile(
  accessToken: string,
  fileId: string,
  newParentId: string,
  oldParentIds: string[] = []
): Promise<DriveFileItem> {
  if (!accessToken) throw new Error('Google OAuth access token is required.');
  const removeParents = oldParentIds.length > 0 ? `&removeParents=${encodeURIComponent(oldParentIds.join(','))}` : '';
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?addParents=${encodeURIComponent(
      newParentId
    )}${removeParents}&fields=id,name,mimeType,modifiedTime,webViewLink,parents`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) throw new Error(`Drive move failed (${res.status}): ${await res.text()}`);
  const file = (await res.json()) as DriveFileItem;
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DRIVE',
    action: 'MOVE_FILE',
    targetId: file.id,
    targetLabel: file.name,
    success: true,
    responseSummary: `Moved to folder ${newParentId}`,
  });
  return file;
}

export async function trashDriveFile(accessToken: string, fileId: string, trashed = true): Promise<DriveFileItem> {
  if (!accessToken) throw new Error('Google OAuth access token is required.');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,trashed,webViewLink`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed }),
    }
  );
  if (!res.ok) throw new Error(`Drive ${trashed ? 'trash' : 'restore'} failed (${res.status}): ${await res.text()}`);
  const file = (await res.json()) as DriveFileItem;
  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DRIVE',
    action: trashed ? 'TRASH_FILE' : 'UNTRASH_FILE',
    targetId: file.id,
    targetLabel: file.name,
    success: true,
    responseSummary: trashed ? 'Moved to Drive Trash' : 'Restored from Drive Trash',
  });
  return file;
}

export async function createGoogleDocFromVersion(
  accessToken: string,
  docVersion: DocumentVersion
): Promise<{ documentId: string; title: string; webViewLink: string; link: DriveDocumentLink }> {
  if (!accessToken) throw new Error('Google OAuth access token is required to create Google Docs.');
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: `${docVersion.title} (v${docVersion.versionNumber})`,
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Google Docs create failed (${createRes.status}): ${await createRes.text()}`);
  }
  const docMeta = (await createRes.json()) as { documentId: string; title: string };

  const cleanContent = docVersion.contentMarkdown
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*/g, '')
    .trim();

  if (cleanContent) {
    const batchRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docMeta.documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: cleanContent,
              },
            },
          ],
        }),
      }
    );
    if (!batchRes.ok) {
      throw new Error(`Google Docs content write failed (${batchRes.status}): ${await batchRes.text()}`);
    }
  }

  const webViewLink = `https://docs.google.com/document/d/${docMeta.documentId}/edit`;
  const link = await recordDriveDocumentLink({
    documentVersionId: docVersion.id,
    applicationId: docVersion.applicationId,
    driveFileId: docMeta.documentId,
    googleDocId: docMeta.documentId,
    fileName: docMeta.title,
    mimeType: 'application/vnd.google-apps.document',
    folderId: '',
    webViewLink,
  });

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DOCS',
    action: 'CREATE_GOOGLE_DOC',
    targetId: docMeta.documentId,
    targetLabel: docMeta.title,
    success: true,
    responseSummary: 'Created editable Google Doc',
  });

  return { documentId: docMeta.documentId, title: docMeta.title, webViewLink, link };
}

export async function readGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<{ documentId: string; title: string; plainText: string; endIndex: number }> {
  if (!accessToken) throw new Error('Google OAuth access token is required to read Google Docs.');
  const res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Google Docs read failed (${res.status}): ${await res.text()}`);
  const doc = (await res.json()) as any;
  const content: any[] = doc.body?.content || [];
  let plainText = '';
  let endIndex = 1;
  for (const el of content) {
    if (el.endIndex && el.endIndex > endIndex) endIndex = el.endIndex;
    for (const pEl of el.paragraph?.elements || []) {
      if (pEl.textRun?.content) plainText += pEl.textRun.content;
    }
  }
  return {
    documentId: doc.documentId,
    title: doc.title || 'Google Doc',
    plainText: plainText.trimEnd(),
    endIndex,
  };
}

export async function updateGoogleDocContent(
  accessToken: string,
  documentId: string,
  newText: string
): Promise<{ documentId: string; ok: boolean }> {
  if (!accessToken) throw new Error('Google OAuth access token is required to update Google Docs.');
  const current = await readGoogleDoc(accessToken, documentId);
  const requests: any[] = [];
  if (current.endIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: { startIndex: 1, endIndex: current.endIndex - 1 },
      },
    });
  }
  if (newText.trim()) {
    requests.push({
      insertText: {
        location: { index: 1 },
        text: newText,
      },
    });
  }
  if (requests.length > 0) {
    const res = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );
    if (!res.ok) throw new Error(`Google Docs update failed (${res.status}): ${await res.text()}`);
  }

  await recordWorkspaceAudit({
    userEmail: '',
    service: 'DOCS',
    action: 'UPDATE_GOOGLE_DOC',
    targetId: documentId,
    targetLabel: current.title,
    success: true,
    responseSummary: 'Updated Google Doc content',
  });
  return { documentId, ok: true };
}

export async function exportGoogleDoc(
  accessToken: string,
  documentId: string,
  format: 'pdf' | 'docx'
): Promise<Buffer> {
  if (!accessToken) throw new Error('Google OAuth access token is required to export Google Docs.');
  const mimeType =
    format === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}/export?mimeType=${encodeURIComponent(
      mimeType
    )}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error(`Google Doc export failed (${res.status}): ${await res.text()}`);
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}
