import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Info,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { getFriendlyGoogleOAuthError } from '../lib/googleOAuthErrors.ts';
import type {
  GoogleFeatureKey,
  GoogleOAuthClientType,
  GoogleOAuthErrorCode,
  GoogleOAuthStatus,
  GoogleWizardStatus,
} from '../types/career.ts';

export interface ActiveOAuthErrorState {
  code?: GoogleOAuthErrorCode | string;
  message: string;
  missingScopes?: string[];
}

interface GoogleConnectionWizardProps {
  status: GoogleOAuthStatus | null;
  activeUserId: string;
  oauthWaiting: boolean;
  oauthError: ActiveOAuthErrorState | null;
  onDismissOAuthError: () => void;
  onConfigureOAuth: (payload: {
    clientType: GoogleOAuthClientType;
    clientId: string;
    clientSecret?: string;
  }) => Promise<void>;
  onGoogleSignIn: (features?: GoogleFeatureKey[], forceConsent?: boolean) => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onOpenSettings?: () => void;
}

const WIZARD_STATUS_STYLES: Record<GoogleWizardStatus, string> = {
  'Configuration required': 'bg-amber-50 text-amber-900 border-amber-200',
  'Ready to connect': 'bg-sky-50 text-sky-900 border-sky-200',
  'Waiting for authorization': 'bg-indigo-50 text-indigo-900 border-indigo-200',
  Connected: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  'Permission partially granted': 'bg-teal-50 text-teal-900 border-teal-200',
  'Permission revoked': 'bg-rose-50 text-rose-900 border-rose-200',
  'Reconnection required': 'bg-rose-50 text-rose-900 border-rose-200',
  'Connection failed': 'bg-rose-50 text-rose-900 border-rose-200',
};

const WIZARD_STEPS = [
  { num: 1, title: 'Google Connection Configuration', shortLabel: '1. Setup Client' },
  { num: 2, title: 'Google Account Authorization', shortLabel: '2. Authorize Account' },
  { num: 3, title: 'Gmail Job-Alert Access', shortLabel: '3. Gmail Alerts' },
  { num: 4, title: 'Gmail Sending & Mailbox Triage', shortLabel: '4. Gmail Send' },
  { num: 5, title: 'Google Calendar Access', shortLabel: '5. Calendar' },
  { num: 6, title: 'Google Drive & Docs Access', shortLabel: '6. Drive & Docs' },
] as const;

export const GoogleConnectionWizard: React.FC<GoogleConnectionWizardProps> = ({
  status,
  activeUserId,
  oauthWaiting,
  oauthError,
  onDismissOAuthError,
  onConfigureOAuth,
  onGoogleSignIn,
  onGoogleSignOut,
  onOpenSettings,
}) => {
  const [activeStep, setActiveStep] = useState<number>(1);
  const [clientType, setClientType] = useState<GoogleOAuthClientType>(status?.clientType || 'DESKTOP');
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [clientSecretDraft, setClientSecretDraft] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  useEffect(() => {
    if (status?.clientType) {
      setClientType(status.clientType);
    }
    if (status?.serverOAuthConfigured && !status.connected && activeStep === 1) {
      setActiveStep(2);
    }
  }, [status?.clientType, status?.serverOAuthConfigured, status?.connected]);

  const effectiveWizardStatus: GoogleWizardStatus = oauthWaiting
    ? 'Waiting for authorization'
    : oauthError
    ? 'Connection failed'
    : status?.wizardStatus || 'Configuration required';

  const envMode = status?.environmentMode || 'DESKTOP_LOOPBACK';
  const redirectUri = status?.recommendedRedirectUri || 'http://127.0.0.1:3017/api/oauth/google/callback';
  const canStart = Boolean(status?.canStartOAuth);

  const friendlyError = oauthError
    ? getFriendlyGoogleOAuthError(oauthError.code || status?.lastErrorCode, oauthError.message, {
        environmentMode: envMode,
        redirectUri,
        missingScopes: oauthError.missingScopes,
      })
    : null;

  const featureMap = new Map((status?.featureStates || []).map((f) => [f.key, f]));
  const isConnected = Boolean(status?.connected && !status?.needsReauth);

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSaveClientConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await onConfigureOAuth({
        clientType,
        clientId: clientIdDraft.trim(),
        clientSecret: clientSecretDraft.trim() || undefined,
      });
      setClientIdDraft('');
      setClientSecretDraft('');
      setActiveStep(2);
    } finally {
      setSavingConfig(false);
    }
  };

  const renderDisabledExplanation = (actionLabel: string) => {
    if (canStart) return null;
    return (
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 space-y-1.5">
        <div className="font-semibold flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
          Why &ldquo;{actionLabel}&rdquo; is disabled
        </div>
        <p>{status?.disabledReason || 'Google OAuth configuration is incomplete for this environment.'}</p>
        <p className="text-amber-900">
          <strong>How to fix:</strong>{' '}
          {status?.disabledResolution ||
            'Complete Step 1 (Google Connection Configuration) by entering your Google OAuth Client ID.'}
        </p>
        {activeStep !== 1 && (
          <button
            type="button"
            onClick={() => setActiveStep(1)}
            className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 bg-amber-900 text-white rounded-lg text-[11px] font-semibold"
          >
            Go to Step 1 Setup
          </button>
        )}
      </div>
    );
  };

  const renderFeaturePermissionCard = (
    featureKey: GoogleFeatureKey,
    icon: React.ReactNode,
    scopeLines: string[],
    safetyNote: string
  ) => {
    const feat = featureMap.get(featureKey);
    const granted = feat?.status === 'CONNECTED' && !status?.needsReauth;
    const revoked = feat?.status === 'REVOKED' || Boolean(status?.needsReauth && feat?.status === 'CONNECTED');

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#FF7A45] shrink-0">
              {icon}
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">{feat?.label || featureKey}</div>
              <p className="text-xs text-slate-600 mt-0.5">{feat?.description}</p>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
              revoked
                ? 'bg-rose-100 text-rose-800'
                : granted
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {revoked ? 'Permission Revoked' : granted ? 'Granted' : 'Not Granted'}
          </span>
        </div>

        <div className="text-[11px] text-slate-600 space-y-1 bg-white rounded-lg border border-slate-200/80 p-3">
          <div>
            <strong>Google Scopes:</strong> <span className="font-mono">{scopeLines.join(', ')}</span>
          </div>
          <div>
            <strong>Privacy &amp; Safety Guard:</strong> {safetyNote}
          </div>
        </div>

        {renderDisabledExplanation(granted ? 'Permission Granted' : 'Grant Permission')}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {!granted || revoked ? (
            <button
              type="button"
              disabled={!canStart || oauthWaiting}
              onClick={() => void onGoogleSignIn([featureKey], Boolean(status?.needsReauth || revoked))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {oauthWaiting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Waiting for authorization...
                </>
              ) : revoked ? (
                'Re-authorize Permission'
              ) : (
                'Grant Permission'
              )}
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Authorized for active workspace ({activeUserId})
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      {/* Header & Overall 8-State Connection Badge */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">Google Connection Wizard</h2>
            <span
              data-testid="google-wizard-status"
              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                WIZARD_STATUS_STYLES[effectiveWizardStatus]
              }`}
            >
              {effectiveWizardStatus}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            6-step incremental setup for Gmail, Google Calendar, and Google Drive/Docs. Credentials and tokens are strictly isolated to workspace{' '}
            <code className="font-mono text-slate-700">{activeUserId}</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {isConnected ? (
            <div className="flex items-center gap-2.5 bg-emerald-50/60 border border-emerald-200 rounded-xl px-3 py-1.5">
              <div>
                <div className="font-semibold text-emerald-950">{status?.googleEmail || 'Connected Google Account'}</div>
                <div className="text-[11px] text-emerald-700">
                  {status?.grantedScopes.length || 0} scope(s) granted
                </div>
              </div>
              {confirmDisconnectOpen ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onGoogleSignOut();
                      setConfirmDisconnectOpen(false);
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded-lg"
                  >
                    Confirm Disconnect
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnectOpen(false)}
                    className="px-2 py-1 text-[11px] text-slate-600"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDisconnectOpen(true)}
                  className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-white"
                  title="Disconnect Google Account & Revoke Tokens"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={!canStart || oauthWaiting}
              onClick={() => void onGoogleSignIn(['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR'], Boolean(status?.needsReauth))}
              className="inline-flex items-center gap-2.5 px-4 py-2 bg-white border border-slate-300 rounded-xl shadow-2xs hover:bg-slate-50 text-xs font-semibold text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {oauthWaiting
                ? 'Waiting for authorization...'
                : status?.needsReauth
                ? 'Reconnect Google Account'
                : 'Connect Google Account'}
            </button>
          )}
        </div>
      </div>

      {/* Environment Detection Banner */}
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-start justify-between gap-2 ${
          envMode === 'AI_STUDIO_PREVIEW'
            ? 'bg-amber-50/70 border-amber-200 text-amber-950'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <div className="space-y-0.5">
          <div className="font-semibold flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-[#FF7A45] shrink-0" />
            {envMode === 'AI_STUDIO_PREVIEW'
              ? 'Environment: AI Studio Cloud Preview'
              : envMode === 'DESKTOP_LOOPBACK'
              ? 'Environment: Local Windows / Docker Desktop Loopback'
              : 'Environment: Hosted Web Server (HTTPS)'}
          </div>
          <p className="text-[11px] leading-relaxed">
            {envMode === 'AI_STUDIO_PREVIEW'
              ? 'Career OS will never invoke internal preview Firebase apps (gen-lang-client-*). To test live Gmail/Calendar/Drive here, configure a Web Application OAuth client with this exact HTTPS callback, or download and run locally on Windows 11.'
              : envMode === 'DESKTOP_LOOPBACK'
              ? 'Recommended for localhost/Docker: create a Google Cloud "Desktop app" OAuth client (PKCE S256, Client Secret optional) or a Web client with your exact localhost callback URL.'
              : 'Hosted HTTPS deployments require a Web Application OAuth client with a confidential server-side Client Secret and an exact HTTPS Authorized Redirect URI.'}
          </p>
        </div>
      </div>

      {/* Friendly OAuth Recovery Banner */}
      {friendlyError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-950 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
              {friendlyError.title}
            </div>
            <button
              type="button"
              onClick={onDismissOAuthError}
              className="p-1 text-rose-500 hover:text-rose-800 rounded"
              aria-label="Dismiss Google OAuth error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="leading-relaxed">{friendlyError.userMessage}</p>
          <ul className="list-disc pl-5 space-y-1 text-rose-900">
            {friendlyError.resolutionSteps.map((stepText, idx) => (
              <li key={idx}>{stepText}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {friendlyError.canRetry && canStart && (
              <button
                type="button"
                disabled={oauthWaiting}
                onClick={() => void onGoogleSignIn(['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR'], true)}
                className="px-3.5 py-1.5 bg-rose-600 text-white font-semibold rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                Retry Connection
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className="px-3 py-1.5 bg-white border border-rose-200 text-rose-900 font-semibold rounded-lg hover:bg-rose-100/50"
            >
              Review Step 1 Client Setup
            </button>
          </div>
        </div>
      )}

      {/* 6-Step Guided Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {WIZARD_STEPS.map((st) => {
          const isActive = activeStep === st.num;
          const stepDone =
            (st.num === 1 && Boolean(status?.serverOAuthConfigured)) ||
            (st.num === 2 && isConnected) ||
            (st.num === 3 && featureMap.get('GMAIL_READ')?.status === 'CONNECTED' && !status?.needsReauth) ||
            (st.num === 4 && featureMap.get('GMAIL_COMPOSE_SEND')?.status === 'CONNECTED' && !status?.needsReauth) ||
            (st.num === 5 && featureMap.get('CALENDAR')?.status === 'CONNECTED' && !status?.needsReauth) ||
            (st.num === 6 && featureMap.get('DRIVE_DOCS')?.status === 'CONNECTED' && !status?.needsReauth);
          return (
            <button
              key={st.num}
              type="button"
              onClick={() => setActiveStep(st.num)}
              className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-semibold transition-colors flex items-center justify-between gap-1 ${
                isActive
                  ? 'border-[#FF7A45] bg-[#FFF8F5] text-slate-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="truncate">{st.shortLabel}</span>
              {stepDone && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Step Content */}
      {activeStep === 1 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <KeyRound className="h-4 w-4 text-[#FF7A45] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Step 1: Google Connection Configuration (Once Per Installation)
                </h3>
                <p className="text-slate-600 mt-0.5">
                  Configured once by the installation administrator and stored encrypted on the server. Individual users never need to enter a Client Secret.
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                status?.serverOAuthConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {status?.serverOAuthConfigured
                ? `Configured (${status.clientType} · ${status.installationClientSource})`
                : 'Not Configured Yet'}
            </span>
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
            <div className="font-semibold text-slate-800">Authorized Callback / Redirect URI for this installation</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                {redirectUri}
              </code>
              <button
                type="button"
                onClick={handleCopyRedirectUri}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold shrink-0"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                {copiedUri ? 'Copied' : 'Copy URI'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveClientConfig} className="space-y-3 bg-white rounded-lg border border-slate-200 p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Google OAuth Client Type</label>
                <select
                  value={clientType}
                  onChange={(e) => setClientType(e.target.value as GoogleOAuthClientType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-medium"
                >
                  <option value="DESKTOP">Desktop App (Recommended for Windows / Docker Localhost)</option>
                  <option value="WEB">Web Application (Hosted HTTPS / Preview)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Google OAuth Client ID *</label>
                <input
                  type="text"
                  required
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  placeholder="1234567890-abc.apps.googleusercontent.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Google OAuth Client Secret {clientType === 'DESKTOP' ? '(Optional for Desktop PKCE)' : '(Required for Web App)'}
              </label>
              <input
                type="password"
                required={clientType === 'WEB'}
                value={clientSecretDraft}
                onChange={(e) => setClientSecretDraft(e.target.value)}
                placeholder={
                  clientType === 'DESKTOP'
                    ? 'Leave blank for Desktop PKCE, or paste secret if issued'
                    : 'GOCSPX-...'
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500">
                Reminder: In Google Cloud Console → Google Auth Platform → <strong>Audience → Test Users</strong>, add your Gmail address while in Testing mode.
              </span>
              <div className="flex items-center gap-2">
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="px-3 py-2 font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                  >
                    Open Vault Settings
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!clientIdDraft.trim() || (clientType === 'WEB' && !clientSecretDraft.trim()) || savingConfig}
                  className="px-4 py-2 font-semibold text-white bg-[#FF7A45] rounded-xl hover:bg-[#F0652F] disabled:opacity-40"
                >
                  {savingConfig ? 'Saving Encrypted Client...' : 'Save Installation OAuth Client'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {activeStep === 2 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
          <div className="flex items-start gap-2.5">
            <UserCheck className="h-4 w-4 text-[#FF7A45] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Step 2: Google Account Authorization</h3>
              <p className="text-slate-600 mt-0.5">
                Connect your personal Google account. OAuth access and refresh tokens are encrypted with AES-256-GCM and scoped strictly to workspace{' '}
                <code>{activeUserId}</code>.
              </p>
            </div>
          </div>

          {renderDisabledExplanation('Connect Google Account')}

          {isConnected ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold">Connected as {status?.googleEmail}</div>
                <div className="text-[11px] text-emerald-800">
                  Granted permissions: {status?.grantedScopes.map((s) => s.split('/').pop()).join(', ') || 'Identity only'}
                </div>
              </div>
              <button
                type="button"
                disabled={!canStart || oauthWaiting}
                onClick={() => void onGoogleSignIn(['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR', 'DRIVE_DOCS'], true)}
                className="px-3 py-1.5 bg-white border border-emerald-300 text-emerald-900 font-semibold rounded-lg hover:bg-emerald-100/50"
              >
                Update / Review Permissions
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canStart || oauthWaiting}
                onClick={() => void onGoogleSignIn(['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR'], Boolean(status?.needsReauth))}
                className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {oauthWaiting
                  ? 'Waiting for Google authorization...'
                  : status?.needsReauth
                  ? 'Reconnect Google Account'
                  : 'Connect Google Account'}
              </button>
              <button
                type="button"
                onClick={() => setActiveStep(3)}
                className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                Inspect Individual Scope Steps →
              </button>
            </div>
          )}
        </div>
      )}

      {activeStep === 3 &&
        renderFeaturePermissionCard(
          'GMAIL_READ',
          <Mail className="h-4 w-4" />,
          ['gmail.readonly'],
          'Strictly read-only ingestion for multi-job alerts and recruiter reply syncing. Never marks messages read, modifies labels, or deletes email.'
        )}

      {activeStep === 4 && (
        <div className="space-y-3">
          {renderFeaturePermissionCard(
            'GMAIL_COMPOSE_SEND',
            <Send className="h-4 w-4" />,
            ['gmail.send', 'gmail.compose'],
            'Career OS shows a full email & attachment preview before dispatch and records Gmail acceptance status cleanly. Automatic external sending stays disabled unless explicitly opted in.'
          )}
          {renderFeaturePermissionCard(
            'GMAIL_MODIFY',
            <ShieldCheck className="h-4 w-4" />,
            ['gmail.modify'],
            'Optional permission for archive, mark read/unread, or Move to Trash (with confirmation). Permanent deletion (`messages.delete`) is disabled by default.'
          )}
        </div>
      )}

      {activeStep === 5 &&
        renderFeaturePermissionCard(
          'CALENDAR',
          <CalendarIcon className="h-4 w-4" />,
          ['calendar.events'],
          'Checks for scheduling conflicts and creates, reschedules, or cancels confirmed interview & prep events on your primary Google Calendar synchronized with the 18-column Application Tracker.'
        )}

      {activeStep === 6 &&
        renderFeaturePermissionCard(
          'DRIVE_DOCS',
          <FileText className="h-4 w-4" />,
          ['drive.file', 'documents'],
          'Accesses only Career OS-created Drive folders, exported PDFs/DOCX files, and Google Docs (`drive.file`). Never reads unrelated Drive files and always preserves your original uploaded resume intact.'
        )}
    </div>
  );
};
