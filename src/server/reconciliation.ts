import type { ReconciliationIssue } from '../types/career.ts';
import {
  DB_ENGINE,
  dbAll,
  dbGet,
  dbRun,
  getApplicationById,
  resolveMergeCandidate,
  updateApplicationStatus,
} from './db.ts';
import { getActiveUserId } from './userContext.ts';

export async function runReconciliationAudit(): Promise<{
  auditedAt: string;
  healthy: boolean;
  issueCount: number;
  issues: ReconciliationIssue[];
}> {
  const userId = getActiveUserId();
  const issues: ReconciliationIssue[] = [];

  // 1. Unconfirmed submission attempts (e.g. timeouts where confirmation was not returned)
  const unconfirmedAttempts = await dbAll(
    `SELECT a.id AS attempt_id, a.application_id, a.submission_method, a.error_message, j.title, j.company
     FROM application_attempts a
     LEFT JOIN applications app ON app.id = a.application_id
     LEFT JOIN jobs j ON j.id = app.job_id
     WHERE a.user_id = ? AND a.submission_outcome = 'SUBMITTED_UNCONFIRMED'`,
    [userId]
  );
  for (const row of unconfirmedAttempts) {
    issues.push({
      id: `UNCONFIRMED_SUBMISSION:${row.attempt_id}`,
      severity: 'HIGH',
      category: 'UNCONFIRMED_SUBMISSION',
      entityType: 'APPLICATION',
      entityId: Number(row.application_id),
      title: `Unconfirmed submission for ${row.title || `Application #${row.application_id}`}`,
      description: `Attempt #${row.attempt_id} (${row.submission_method}) timed out or did not return confirmation (${row.error_message || 'awaiting verification'}). Auto-retry is blocked to prevent duplicate submissions.`,
      suggestedFix: 'Verify externally whether the employer received it, then confirm or mark failed.',
      fixActionKey: 'CONFIRM_OR_FAIL_ATTEMPT',
    });
  }

  // 2. Pending duplicate merge candidates (confidence 0.50 - 0.80)
  const pendingMerges = await dbAll(
    `SELECT c.id, c.confidence_score, j1.title AS primary_title, j1.company AS primary_company, j2.title AS dup_title
     FROM job_merge_candidates c
     LEFT JOIN jobs j1 ON j1.id = c.primary_job_id
     LEFT JOIN jobs j2 ON j2.id = c.duplicate_job_id
     WHERE c.user_id = ? AND c.status = 'PENDING_REVIEW'`,
    [userId]
  );
  for (const row of pendingMerges) {
    issues.push({
      id: `PENDING_MERGE_CANDIDATE:${row.id}`,
      severity: 'MEDIUM',
      category: 'PENDING_MERGE_CANDIDATE',
      entityType: 'MERGE_CANDIDATE',
      entityId: Number(row.id),
      title: `Possible duplicate job (${Math.round(Number(row.confidence_score) * 100)}% confidence)`,
      description: `"${row.primary_title}" at ${row.primary_company} resembles "${row.dup_title}".`,
      suggestedFix: 'Confirm merge to combine source observations or mark as separate jobs.',
      fixActionKey: 'MERGE_CANDIDATE',
    });
  }

  // 3. Orphan applications missing job reference
  const orphanApps = await dbAll(
    `SELECT a.id FROM applications a LEFT JOIN jobs j ON j.id = a.job_id WHERE a.user_id = ? AND j.id IS NULL`,
    [userId]
  );
  for (const row of orphanApps) {
    issues.push({
      id: `ORPHAN_APPLICATION:${row.id}`,
      severity: 'HIGH',
      category: 'ORPHAN_APPLICATION',
      entityType: 'APPLICATION',
      entityId: Number(row.id),
      title: `Orphan application #${row.id} missing job record`,
      description: 'Application exists without an associated job opportunity row.',
      suggestedFix: 'Inspect backup or archive orphan application manually.',
      fixActionKey: 'ARCHIVE_ORPHAN',
    });
  }

  // 4. Prepared/Applied applications missing tailored resume or cover letter link
  const missingDocs = await dbAll(
    `SELECT a.id, a.status, a.tailored_resume_id, a.cover_letter_id, j.title, j.company
     FROM applications a
     LEFT JOIN jobs j ON j.id = a.job_id
     WHERE a.user_id = ?
       AND a.status IN ('APPLICATION_PREPARED', 'READY_TO_APPLY', 'AUTO_SUBMITTED', 'APPLIED_CONFIRMED')
       AND (a.tailored_resume_id IS NULL OR a.cover_letter_id IS NULL)`,
    [userId]
  );
  for (const row of missingDocs) {
    issues.push({
      id: `MISSING_DOCUMENT_LINK:${row.id}`,
      severity: 'MEDIUM',
      category: 'MISSING_DOCUMENT_LINK',
      entityType: 'APPLICATION',
      entityId: Number(row.id),
      title: `Missing document link on ${row.title || `Application #${row.id}`}`,
      description: `Status is ${row.status} without both tailored resume and cover letter attached.`,
      suggestedFix: 'Auto-relink latest tailored documents or reset to Shortlisted.',
      fixActionKey: 'RELINK_DOCUMENTS',
    });
  }

  // 5. Ambiguous recruiter emails needing user disambiguation
  const ambiguousEmails = await dbAll(
    `SELECT id, sender, subject FROM email_logs WHERE user_id = ? AND needs_confirmation = ?`,
    [userId, DB_ENGINE === 'postgres' ? true : 1]
  );
  for (const row of ambiguousEmails) {
    issues.push({
      id: `AMBIGUOUS_EMAIL_LINK:${row.id}`,
      severity: 'MEDIUM',
      category: 'AMBIGUOUS_EMAIL_LINK',
      entityType: 'EMAIL',
      entityId: Number(row.id),
      title: `Ambiguous email match: ${row.subject}`,
      description: `Message from ${row.sender} could apply to multiple applications at the same company.`,
      suggestedFix: 'Link this email to the exact application in Calendar & Mail, or dismiss warning.',
      fixActionKey: 'DISMISS_EMAIL',
    });
  }

  // 6. Active pre-apply applications whose job is expired or closed
  const expiredActive = await dbAll(
    `SELECT a.id, a.status, j.title, j.company, j.freshness_status
     FROM applications a
     JOIN jobs j ON j.id = a.job_id
     WHERE a.user_id = ?
       AND (j.is_expired = ? OR j.freshness_status IN ('EXPIRED', 'CLOSED'))
       AND a.status IN ('NEW', 'MATCHED', 'SHORTLISTED', 'APPLICATION_PREPARED', 'READY_TO_APPLY')`,
    [userId, DB_ENGINE === 'postgres' ? true : 1]
  );
  for (const row of expiredActive) {
    issues.push({
      id: `EXPIRED_ACTIVE_APPLICATION:${row.id}`,
      severity: 'LOW',
      category: 'EXPIRED_ACTIVE_APPLICATION',
      entityType: 'APPLICATION',
      entityId: Number(row.id),
      title: `Active pipeline item on ${row.freshness_status} job: ${row.title}`,
      description: `${row.company} role is marked ${row.freshness_status} while application #${row.id} is still ${row.status}.`,
      suggestedFix: 'Move application to Manual Action Required / Archived so it cannot auto-submit.',
      fixActionKey: 'FLAG_EXPIRED_APP',
    });
  }

  // 7. Invalid status transitions (e.g. APPLIED_CONFIRMED without confirmation code)
  const invalidConfirmed = await dbAll(
    `SELECT a.id, j.title, j.company
     FROM applications a
     LEFT JOIN jobs j ON j.id = a.job_id
     WHERE a.user_id = ?
       AND a.status = 'APPLIED_CONFIRMED'
       AND (a.submission_confirmation IS NULL OR a.submission_confirmation = '')`,
    [userId]
  );
  for (const row of invalidConfirmed) {
    issues.push({
      id: `INVALID_STATUS_TRANSITION:${row.id}`,
      severity: 'HIGH',
      category: 'INVALID_STATUS_TRANSITION',
      entityType: 'APPLICATION',
      entityId: Number(row.id),
      title: `Confirmed status without receipt on ${row.title || `Application #${row.id}`}`,
      description: 'Application is marked APPLIED_CONFIRMED without a stored confirmation receipt.',
      suggestedFix: 'Downgrade to Manual Action Required until confirmation reference is verified.',
      fixActionKey: 'DOWNGRADE_UNCONFIRMED',
    });
  }

  return {
    auditedAt: new Date().toISOString(),
    healthy: issues.length === 0,
    issueCount: issues.length,
    issues,
  };
}

export async function applyReconciliationFix(
  issueId: string,
  action?: string
): Promise<{ fixed: boolean; message: string }> {
  const userId = getActiveUserId();
  const [category, rawId] = issueId.split(':');
  const entityId = Number(rawId);
  if (!category || !entityId) {
    throw new Error('Invalid reconciliation issue identifier.');
  }

  if (category === 'PENDING_MERGE_CANDIDATE') {
    const decision = action === 'KEEP_SEPARATE' ? 'KEPT_SEPARATE' : 'MERGED';
    await resolveMergeCandidate(entityId, decision);
    return { fixed: true, message: `Merge candidate #${entityId} marked ${decision}.` };
  }

  if (category === 'MISSING_DOCUMENT_LINK') {
    const app = await getApplicationById(entityId);
    if (!app) throw new Error('Application not found.');
    const resume = await dbGet<{ id: number }>(
      "SELECT id FROM document_versions WHERE user_id = ? AND doc_type = 'TAILORED_RESUME' AND (application_id = ? OR job_id = ?) ORDER BY version_number DESC LIMIT 1",
      [userId, app.id, app.jobId]
    );
    const cover = await dbGet<{ id: number }>(
      "SELECT id FROM document_versions WHERE user_id = ? AND doc_type = 'COVER_LETTER' AND (application_id = ? OR job_id = ?) ORDER BY version_number DESC LIMIT 1",
      [userId, app.id, app.jobId]
    );
    if (resume && cover) {
      await dbRun(
        'UPDATE applications SET tailored_resume_id = ?, cover_letter_id = ?, last_updated_at = ? WHERE id = ? AND user_id = ?',
        [resume.id, cover.id, new Date().toISOString(), app.id, userId]
      );
      return { fixed: true, message: `Relinked resume #${resume.id} and cover letter #${cover.id} to application #${app.id}.` };
    }
    await updateApplicationStatus(app.id, 'SHORTLISTED', 'Reconciliation reset status to SHORTLISTED until tailored documents are generated.');
    return { fixed: true, message: `Reset application #${app.id} to SHORTLISTED for document generation.` };
  }

  if (category === 'EXPIRED_ACTIVE_APPLICATION') {
    await updateApplicationStatus(entityId, 'MANUAL_ACTION_REQUIRED', 'Reconciliation flagged expired/closed job listing.', {
      manualActionReason: 'Associated job listing expired or closed.',
    });
    return { fixed: true, message: `Moved application #${entityId} to Manual Action Required.` };
  }

  if (category === 'UNCONFIRMED_SUBMISSION') {
    const attemptRow = await dbGet<{ application_id: number }>(
      'SELECT application_id FROM application_attempts WHERE id = ? AND user_id = ?',
      [entityId, userId]
    );
    const targetAppId = attemptRow ? Number(attemptRow.application_id) : entityId;
    const app = await getApplicationById(targetAppId);
    if (!app) throw new Error('Application not found.');
    const now = new Date().toISOString();
    if (action === 'MARK_FAILED' || action === 'MARK_FAILED_ALLOW_RETRY') {
      await dbRun(
        "UPDATE application_attempts SET submission_outcome = 'SUBMISSION_FAILED', finished_at = ? WHERE user_id = ? AND application_id = ? AND submission_outcome = 'SUBMITTED_UNCONFIRMED'",
        [now, userId, targetAppId]
      );
      await updateApplicationStatus(targetAppId, 'APPLICATION_FAILED', 'User marked unconfirmed submission attempt as failed.', {
        submissionOutcome: 'SUBMISSION_FAILED',
        manualActionReason: 'Submission could not be confirmed externally; review before re-attempting.',
      });
      return { fixed: true, message: `Marked unconfirmed attempt for application #${targetAppId} as failed.` };
    }
    const manualRef = `MANUAL-VERIFIED-${Date.now()}`;
    await dbRun(
      "UPDATE application_attempts SET submission_outcome = 'SUBMITTED_CONFIRMED', external_reference = ?, finished_at = ? WHERE user_id = ? AND application_id = ? AND submission_outcome = 'SUBMITTED_UNCONFIRMED'",
      [manualRef, now, userId, targetAppId]
    );
    await updateApplicationStatus(targetAppId, 'APPLIED_CONFIRMED', 'User verified submission receipt externally.', {
      submissionConfirmation: manualRef,
      submissionOutcome: 'SUBMITTED_CONFIRMED',
    });
    return { fixed: true, message: `Confirmed application #${targetAppId} with reference ${manualRef}.` };
  }

  if (category === 'AMBIGUOUS_EMAIL_LINK') {
    await dbRun('UPDATE email_logs SET needs_confirmation = ? WHERE id = ? AND user_id = ?', [
      DB_ENGINE === 'postgres' ? false : 0,
      entityId,
      userId,
    ]);
    return { fixed: true, message: `Cleared ambiguity flag on email #${entityId}.` };
  }

  if (category === 'INVALID_STATUS_TRANSITION') {
    await updateApplicationStatus(entityId, 'MANUAL_ACTION_REQUIRED', 'Reconciliation downgraded unverified confirmation state.', {
      submissionOutcome: 'SUBMITTED_UNCONFIRMED',
      manualActionReason: 'Missing confirmation code; verify submission receipt.',
    });
    return { fixed: true, message: `Moved application #${entityId} to Manual Action Required.` };
  }

  if (category === 'ORPHAN_APPLICATION') {
    await dbRun(
      "UPDATE applications SET status = 'WITHDRAWN', manual_action_reason = ?, last_updated_at = ? WHERE id = ? AND user_id = ?",
      ['Orphaned application archived by reconciliation audit (non-destructive).', new Date().toISOString(), entityId, userId]
    );
    return { fixed: true, message: `Archived orphan application #${entityId} as WITHDRAWN without deletion.` };
  }

  return { fixed: false, message: `No automated fix registered for ${category}.` };
}
