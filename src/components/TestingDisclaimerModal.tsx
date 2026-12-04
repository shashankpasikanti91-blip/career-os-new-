import React from 'react';
import { AlertTriangle, ShieldCheck, CheckCircle2, X } from 'lucide-react';

interface TestingDisclaimerModalProps {
  open: boolean;
  onAcknowledge: () => void;
  onClose?: () => void;
  requireAcknowledgement?: boolean;
}

export const DISCLAIMER_STORAGE_KEY = 'career_os_disclaimer_ack_v1';

export const TestingDisclaimerModal: React.FC<TestingDisclaimerModalProps> = ({
  open,
  onAcknowledge,
  onClose,
  requireAcknowledgement = true,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="career-os-disclaimer-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="career-os-disclaimer-title" className="text-base font-bold text-slate-900">
                Experimental Self-Hosted Testing Release Notice
              </h2>
              <p className="text-xs text-amber-800">
                Career OS — A product by SRP AI LABS · Copyright (c) 2026 Shashank Pasikanti · AGPL-3.0 (derived from AienTech/Dossier)
              </p>
            </div>
          </div>
          {!requireAcknowledgement && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-100"
              aria-label="Close disclaimer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-700 leading-relaxed">
          <p>
            Career OS is an independently developed, experimental career-management platform supplied on an <strong>AS-IS</strong> basis without guarantees of accuracy, uninterrupted availability, job placement, or employment outcomes. Review these operational safeguards before connecting external accounts or submitting applications:
          </p>

          <ul className="space-y-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FF6B4A] shrink-0 mt-0.5" />
              <span>
                <strong>Review Before Sending:</strong> AI-generated resumes, cover letters, and recruiter emails may contain errors or inaccuracies. Always preview recipient addresses, attachments, and body text before confirming any send action.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FF6B4A] shrink-0 mt-0.5" />
              <span>
                <strong>Gmail API Acceptance vs Inbox Delivery:</strong> Confirming send transmits via Gmail API and records Gmail&apos;s <code className="px-1 py-0.5 bg-slate-200/70 rounded">ACCEPTED_BY_GMAIL_API</code> response and <code className="px-1 py-0.5 bg-slate-200/70 rounded">messageId</code>. Downstream spam filtering or recipient server bounces occur outside Career OS.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FF6B4A] shrink-0 mt-0.5" />
              <span>
                <strong>Google OAuth Testing Mode:</strong> Self-hosted Google Cloud OAuth apps default to &ldquo;Testing&rdquo; status (~100 Google-listed test users and 7-day refresh token expiration until verified by Google).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FF6B4A] shrink-0 mt-0.5" />
              <span>
                <strong>Employer Terms &amp; No Warranty:</strong> Career OS never bypasses employer logins, CAPTCHAs, or anti-bot protections. Provided AS IS without warranty under AGPL-3.0; you remain solely responsible for compliance with employer portal and job-board terms.
              </span>
            </li>
          </ul>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
          {!requireAcknowledgement && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          )}
          <button
            type="button"
            onClick={onAcknowledge}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FF6B4A] text-white text-xs font-semibold hover:bg-[#e55a3b] transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            I Understand &amp; Accept Testing Terms
          </button>
        </div>
      </div>
    </div>
  );
};
