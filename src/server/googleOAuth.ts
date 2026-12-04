/**
 * Career OS — Installation-Once Google OAuth 2.0 (PKCE S256) & Encrypted Token Manager
 * Supports:
 *   - AI Studio Preview detection (blocks Firebase gen-lang-client fallback)
 *   - Self-Hosted Windows/Docker Desktop Loopback PKCE (clientSecret optional)
 *   - Hosted HTTPS Web OAuth Client (confidential server-side clientSecret + HTTPS redirect URI required)
 *
 * Copyright (c) 2026 Shashank Pasikanti (https://github.com/shashankpasikanti/Career-OS)
 * Licensed under GNU AGPL-3.0 (see LICENSE and NOTICE.md)
 */
import crypto from 'node:crypto';
import { getFriendlyGoogleOAuthError, normalizeGoogleOAuthErrorCode } from '../lib/googleOAuthErrors.ts';
import type {
  GoogleFeatureKey,
  GoogleOAuthClientType,
  GoogleOAuthEnvironmentMode,
  GoogleOAuthErrorCode,
  GoogleOAuthStatus,
  GoogleWizardStatus,
} from '../types/career.ts';
import { decryptSecret, encryptSecret } from './crypto.ts';
import { DB_ENGINE, dbGet, dbRun, recordWorkspaceAudit } from './db.ts';
import { getActiveUserId, runWithUserContext } from './userContext.ts';

export interface GoogleFeatureSpec {
  key: GoogleFeatureKey;
  label: string;
  description: string;
  scopes: string[];
  accessLevel: 'RESTRICTED' | 'SENSITIVE';
  verificationNote: string;
}

export const GOOGLE_FEATURE_CATALOG: GoogleFeatureSpec[] = [
  {
    key: 'GMAIL_READ',
    label: 'Gmail Job Alerts & Reply Sync',
    description:
      'Read-only access to detect job alerts (Naukri, Foundit, SEEK, JobStreet, LinkedIn, Indeed) and track recruiter replies.',
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    accessLevel: 'RESTRICTED',
    verificationNote:
      'Gmail read scopes are classified as Restricted by Google and require Google OAuth verification (or Test User allowlisting in Testing mode).',
  },
  {
    key: 'GMAIL_COMPOSE_SEND',
    label: 'Gmail Application Sending & Drafts',
    description:
      'Create user-reviewed drafts and send tailored application emails with Resume/Cover Letter attachments only after explicit confirmation.',
    scopes: [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.compose',
    ],
    accessLevel: 'RESTRICTED',
    verificationNote:
      'Requires explicit user confirmation before every email dispatch; Google restricts public multi-user distribution until verified.',
  },
  {
    key: 'GMAIL_MODIFY',
    label: 'Mailbox Label & Read Organization',
    description:
      'Optional permission to archive, mark read/unread, or label recruiter threads. Permanent deletion stays disabled by default.',
    scopes: ['https://www.googleapis.com/auth/gmail.modify'],
    accessLevel: 'RESTRICTED',
    verificationNote:
      'Optional scope only requested if you organize recruiter messages directly from Career OS.',
  },
  {
    key: 'CALENDAR',
    label: 'Google Calendar Interview Scheduling',
    description:
      'Read availability, check interview conflicts, and create, reschedule, or cancel confirmed interview & prep events.',
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
    accessLevel: 'SENSITIVE',
    verificationNote:
      'Classified as a Sensitive scope by Google; every calendar create, reschedule, or cancel action requires explicit confirmation.',
  },
  {
    key: 'DRIVE_DOCS',
    label: 'Google Drive & Docs App-Created Files',
    description:
      'Create, read, update, and export only files and Google Docs created by Career OS (`drive.file`), preserving original resumes without reading unrelated Drive files.',
    scopes: [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/documents',
    ],
    accessLevel: 'SENSITIVE',
    verificationNote:
      'Uses narrow `drive.file` + `documents` scopes. `documents` requires Sensitive-scope Google verification for public apps.',
  },
];

export const GOOGLE_BASE_IDENTITY_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
];

export class GoogleOAuthError extends Error {
  code: 'NOT_CONFIGURED' | 'NOT_CONNECTED' | 'TOKEN_REVOKED' | 'INSUFFICIENT_SCOPE' | 'INVALID_STATE' | 'OAUTH_EXCHANGE_FAILED';
  oauthErrorCode: GoogleOAuthErrorCode;
  statusCode: number;
  missingScopes?: string[];

  constructor(
    code: GoogleOAuthError['code'],
    statusCode: number,
    message: string,
    missingScopes?: string[],
    oauthErrorCode?: GoogleOAuthErrorCode
  ) {
    super(message);
    this.name = 'GoogleOAuthError';
    this.code = code;
    this.statusCode = statusCode;
    this.missingScopes = missingScopes;
    this.oauthErrorCode = oauthErrorCode || normalizeGoogleOAuthErrorCode(code, message);
  }
}

interface PendingOAuthState {
  state: string;
  userId: string;
  codeVerifier: string;
  redirectUri: string;
  requestedScopes: string[];
  clientType: GoogleOAuthClientType;
  createdAtMs: number;
}

const pendingStates = new Map<string, PendingOAuthState>();
const STATE_TTL_MS = 10 * 60_000;

function cleanupExpiredStates(): void {
  const cutoff = Date.now() - STATE_TTL_MS;
  for (const [k, v] of pendingStates.entries()) {
    if (v.createdAtMs < cutoff) {
      pendingStates.delete(k);
    }
  }
}

export interface InstallationOAuthClient {
  clientId: string;
  clientSecret: string;
  clientType: GoogleOAuthClientType;
  source: 'ENV' | 'ADMIN_VAULT' | 'USER_VAULT' | 'NONE';
}

function normalizeClientType(raw: string | undefined, hasSecret: boolean): GoogleOAuthClientType {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'WEB') return 'WEB';
  if (upper === 'DESKTOP') return 'DESKTOP';
  // If secret was omitted, assume Desktop PKCE; otherwise infer WEB only on non-loopback or explicit config, default DESKTOP
  return hasSecret ? 'DESKTOP' : 'DESKTOP';
}

export async function resolveInstallationOAuthClient(): Promise<InstallationOAuthClient> {
  const envId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const envSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  const envTypeRaw = (process.env.GOOGLE_OAUTH_CLIENT_TYPE || '').trim();
  if (envId) {
    const clientType = normalizeClientType(envTypeRaw || (envSecret ? 'DESKTOP' : 'DESKTOP'), Boolean(envSecret));
    if (clientType === 'DESKTOP' || envSecret) {
      return {
        clientId: envId,
        clientSecret: envSecret,
        clientType,
        source: 'ENV',
      };
    }
  }

  const activeUserId = getActiveUserId();
  const candidates = Array.from(new Set([activeUserId, 'user-1']));
  for (const candidateUser of candidates) {
    const row = await dbGet<{ encrypted_blob: string; enabled?: unknown }>(
      'SELECT encrypted_blob, enabled FROM encrypted_credentials WHERE user_id = ? AND provider = ?',
      [candidateUser, 'GOOGLE_CLIENT']
    );
    if (!row || !row.encrypted_blob) continue;
    const isEnabled = row.enabled === undefined || row.enabled === null ? true : Boolean(row.enabled);
    if (!isEnabled) continue;
    try {
      const parsed = JSON.parse(decryptSecret(row.encrypted_blob)) as Record<string, string>;
      const cid = String(parsed.clientId || '').trim();
      const csec = String(parsed.clientSecret || '').trim();
      const ctype = normalizeClientType(parsed.clientType, Boolean(csec));
      if (cid && (ctype === 'DESKTOP' || csec)) {
        return {
          clientId: cid,
          clientSecret: csec,
          clientType: ctype,
          source: candidateUser === 'user-1' ? 'ADMIN_VAULT' : 'USER_VAULT',
        };
      }
    } catch {
      // Ignore corrupt vault record
    }
  }

  return { clientId: '', clientSecret: '', clientType: 'DESKTOP', source: 'NONE' };
}

export interface RequestEnvironmentContext {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
}

export function detectGoogleOAuthEnvironment(req?: RequestEnvironmentContext): {
  environmentMode: GoogleOAuthEnvironmentMode;
  origin: string;
  isLoopback: boolean;
} {
  const headers = req?.headers || {};
  const rawHost = String(
    headers['x-forwarded-host'] ||
      headers.host ||
      (() => {
        try {
          return process.env.APP_URL ? new URL(process.env.APP_URL).host : '127.0.0.1:3017';
        } catch {
          return '127.0.0.1:3017';
        }
      })()
  )
    .split(',')[0]
    .trim();
  const hostNoPort = rawHost.split(':')[0].toLowerCase();
  const isLoopback = hostNoPort === '127.0.0.1' || hostNoPort === 'localhost' || hostNoPort === '[::1]';
  const rawProto = String(headers['x-forwarded-proto'] || req?.protocol || (isLoopback ? 'http' : 'https'))
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = isLoopback ? 'http' : rawProto === 'https' ? 'https' : 'https';
  const origin = `${proto}://${rawHost}`;

  const explicitHostProvided = Boolean(headers['x-forwarded-host'] || headers.host);
  const originOrReferer = `${String(headers.origin || '')} ${String(headers.referer || '')}`.toLowerCase();
  const appUrlLower = String(process.env.APP_URL || '').toLowerCase();
  if (
    hostNoPort.endsWith('.run.app') ||
    hostNoPort.endsWith('.aistudio.google.com') ||
    hostNoPort.endsWith('.scf.usercontent.goog') ||
    originOrReferer.includes('.run.app') ||
    originOrReferer.includes('.aistudio.google.com') ||
    originOrReferer.includes('.scf.usercontent.goog') ||
    (!explicitHostProvided && !isLoopback && appUrlLower.includes('.run.app'))
  ) {
    return { environmentMode: 'AI_STUDIO_PREVIEW', origin, isLoopback: false };
  }

  if (isLoopback) {
    return { environmentMode: 'DESKTOP_LOOPBACK', origin, isLoopback: true };
  }

  return { environmentMode: 'HOSTED_WEB', origin, isLoopback: false };
}

export function isLoopbackCallbackUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    const h = parsed.hostname.toLowerCase();
    return parsed.protocol === 'http:' && (h === '127.0.0.1' || h === 'localhost' || h === '[::1]');
  } catch {
    return false;
  }
}

export function buildAuthorizedRedirectUri(
  req?: RequestEnvironmentContext,
  client?: Pick<InstallationOAuthClient, 'clientType'>
): string {
  const env = detectGoogleOAuthEnvironment(req);
  const explicit = (process.env.GOOGLE_OAUTH_REDIRECT_URI || '').trim();
  if (explicit) {
    const parsed = new URL(explicit);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        400,
        'GOOGLE_OAUTH_REDIRECT_URI must use http (localhost) or https.',
        undefined,
        'redirect_uri_mismatch'
      );
    }
    if (env.environmentMode === 'HOSTED_WEB' && parsed.protocol !== 'https:') {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        400,
        'Hosted web deployments require an HTTPS authorized redirect URI.',
        undefined,
        'redirect_uri_mismatch'
      );
    }
    // Note: in hosted deployment, prefer explicit redirect URI only if host matches or user intentionally pinned it
    if (env.environmentMode === 'DESKTOP_LOOPBACK' && isLoopbackCallbackUrl(explicit)) {
      return parsed.toString();
    }
    if (env.environmentMode !== 'DESKTOP_LOOPBACK') {
      return parsed.toString();
    }
  }

  if (env.environmentMode === 'HOSTED_WEB' && client?.clientType === 'DESKTOP') {
    throw new GoogleOAuthError(
      'NOT_CONFIGURED',
      400,
      'Hosted web domains require a Web Application Google OAuth client with HTTPS callback and server-side Client Secret.',
      undefined,
      'invalid_client'
    );
  }

  return `${env.origin}/api/oauth/google/callback`;
}

export function getScopesForFeatures(featureKeys: GoogleFeatureKey[]): string[] {
  const set = new Set<string>(GOOGLE_BASE_IDENTITY_SCOPES);
  for (const key of featureKeys) {
    const spec = GOOGLE_FEATURE_CATALOG.find((f) => f.key === key);
    if (spec) {
      for (const s of spec.scopes) set.add(s);
    }
  }
  return Array.from(set);
}

export async function createGoogleAuthorizationUrl(params: {
  featureKeys: GoogleFeatureKey[];
  redirectUri: string;
  forceConsent?: boolean;
  reqContext?: RequestEnvironmentContext;
}): Promise<{ authUrl: string; state: string; requestedScopes: string[] }> {
  cleanupExpiredStates();
  const effectiveReqContext: RequestEnvironmentContext | undefined =
    params.reqContext ||
    (isLoopbackCallbackUrl(params.redirectUri)
      ? { headers: { host: new URL(params.redirectUri).host }, protocol: 'http' }
      : undefined);
  const env = detectGoogleOAuthEnvironment(effectiveReqContext);
  const client = await resolveInstallationOAuthClient();
  if (!client.clientId) {
    throw new GoogleOAuthError(
      'NOT_CONFIGURED',
      400,
      env.environmentMode === 'AI_STUDIO_PREVIEW'
        ? 'Google Workspace OAuth requires either running your exported localhost Windows/Docker build or configuring a dedicated Hosted Web OAuth client.'
        : 'Installation Google OAuth Client ID is not configured yet. Complete Step 1 of the Google Connection Wizard first.',
      undefined,
      'missing_credentials'
    );
  }

  if (env.environmentMode === 'HOSTED_WEB') {
    if (client.clientType !== 'WEB' || !client.clientSecret) {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        400,
        'Hosted web deployments require a Web Application Google OAuth Client ID and confidential server-side Client Secret.',
        undefined,
        'invalid_client'
      );
    }
    if (!params.redirectUri.startsWith('https://')) {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        400,
        'Hosted web deployments require an HTTPS authorized redirect URI.',
        undefined,
        'redirect_uri_mismatch'
      );
    }
  }

  if (env.environmentMode === 'AI_STUDIO_PREVIEW' && (!client.clientSecret || client.clientType !== 'WEB')) {
    throw new GoogleOAuthError(
      'NOT_CONFIGURED',
      400,
      'Live Google Workspace OAuth cannot use a Desktop client inside the AI Studio preview iframe. Run your exported localhost installation for Desktop PKCE OAuth, or configure a Hosted Web Client with HTTPS callback.',
      undefined,
      'missing_credentials'
    );
  }

  const userId = getActiveUserId();
  const requestedScopes = getScopesForFeatures(params.featureKeys);
  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  pendingStates.set(state, {
    state,
    userId,
    codeVerifier,
    redirectUri: params.redirectUri,
    requestedScopes,
    clientType: client.clientType,
    createdAtMs: Date.now(),
  });

  const existingRow = await dbGet<{ encrypted_tokens_blob?: string; google_email?: string }>(
    'SELECT encrypted_tokens_blob, google_email FROM google_oauth_tokens WHERE user_id = ?',
    [userId]
  );

  const authParams = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: requestedScopes.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  if (params.forceConsent || !existingRow?.encrypted_tokens_blob) {
    authParams.set('prompt', 'consent select_account');
  } else if (existingRow?.google_email) {
    authParams.set('login_hint', existingRow.google_email);
  }

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`,
    state,
    requestedScopes,
  };
}

interface StoredTokenPayload {
  accessToken: string;
  refreshToken: string;
}

async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return '';
    const data = (await res.json()) as { email?: string; verified_email?: boolean };
    return String(data.email || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export async function handleGoogleOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{ userId: string; googleEmail: string; grantedScopes: string[] }> {
  cleanupExpiredStates();
  const pending = pendingStates.get(params.state);
  if (!pending) {
    throw new GoogleOAuthError(
      'INVALID_STATE',
      400,
      'Invalid or expired OAuth authorization session. Start connecting again from Career OS.',
      undefined,
      'invalid_grant'
    );
  }
  pendingStates.delete(params.state);

  return runWithUserContext(pending.userId, async () => {
    const client = await resolveInstallationOAuthClient();
    if (!client.clientId || (client.clientType === 'WEB' && !client.clientSecret)) {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        500,
        'Google OAuth client configuration is missing or incomplete.',
        undefined,
        'missing_credentials'
      );
    }

    const tokenBodyParams: Record<string, string> = {
      code: params.code,
      client_id: client.clientId,
      redirect_uri: pending.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: pending.codeVerifier,
    };
    if (client.clientSecret) {
      tokenBodyParams.client_secret = client.clientSecret;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(tokenBodyParams).toString(),
      signal: AbortSignal.timeout(15000),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      const mappedCode = normalizeGoogleOAuthErrorCode(tokenJson.error, tokenJson.error_description);
      const friendly = getFriendlyGoogleOAuthError(mappedCode, tokenJson.error_description, {
        redirectUri: pending.redirectUri,
      });
      throw new GoogleOAuthError(
        'OAUTH_EXCHANGE_FAILED',
        400,
        friendly.userMessage,
        undefined,
        mappedCode
      );
    }

    const existing = await dbGet<{ encrypted_tokens_blob: string; granted_scopes_json: string; google_email: string }>(
      'SELECT encrypted_tokens_blob, granted_scopes_json, google_email FROM google_oauth_tokens WHERE user_id = ?',
      [pending.userId]
    );

    let prevRefresh = '';
    if (existing?.encrypted_tokens_blob) {
      try {
        const parsed = JSON.parse(decryptSecret(existing.encrypted_tokens_blob)) as Partial<StoredTokenPayload>;
        prevRefresh = String(parsed.refreshToken || '');
      } catch {
        prevRefresh = '';
      }
    }

    const prevScopes: string[] = existing?.granted_scopes_json ? JSON.parse(existing.granted_scopes_json) : [];
    const returnedScopes = tokenJson.scope ? tokenJson.scope.split(/\s+/).filter(Boolean) : pending.requestedScopes;
    const mergedScopes = Array.from(new Set([...prevScopes, ...returnedScopes]));

    const payload: StoredTokenPayload = {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token || prevRefresh,
    };

    const expiresAt = new Date(Date.now() + Number(tokenJson.expires_in || 3600) * 1000).toISOString();
    const fetchedEmail = await fetchGoogleUserEmail(payload.accessToken);
    const googleEmail = fetchedEmail || existing?.google_email || '';
    const encryptedBlob = encryptSecret(JSON.stringify(payload));
    const now = new Date().toISOString();

    await dbRun(
      `INSERT INTO google_oauth_tokens (user_id, google_email, encrypted_tokens_blob, granted_scopes_json, expires_at, needs_reauth, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         google_email = excluded.google_email,
         encrypted_tokens_blob = excluded.encrypted_tokens_blob,
         granted_scopes_json = excluded.granted_scopes_json,
         expires_at = excluded.expires_at,
         needs_reauth = excluded.needs_reauth,
         updated_at = excluded.updated_at`,
      [
        pending.userId,
        googleEmail,
        encryptedBlob,
        JSON.stringify(mergedScopes),
        expiresAt,
        DB_ENGINE === 'postgres' ? false : 0,
        now,
      ]
    );

    await recordWorkspaceAudit({
      userEmail: googleEmail,
      service: 'GMAIL',
      action: 'OAUTH_CONNECTED',
      targetId: pending.userId,
      targetLabel: googleEmail || 'Google Account',
      success: true,
      responseSummary: `Granted ${mergedScopes.length} scope(s) via ${pending.clientType}`,
    });

    return { userId: pending.userId, googleEmail, grantedScopes: mergedScopes };
  });
}

export async function getValidServerGoogleAccessToken(requiredScopes: string[] = []): Promise<string> {
  const userId = getActiveUserId();
  const row = await dbGet<{
    google_email: string;
    encrypted_tokens_blob: string;
    granted_scopes_json: string;
    expires_at: string;
    needs_reauth: number | boolean;
  }>('SELECT * FROM google_oauth_tokens WHERE user_id = ?', [userId]);

  if (!row || !row.encrypted_tokens_blob) {
    throw new GoogleOAuthError(
      'NOT_CONNECTED',
      401,
      'Google account is not connected for this workspace.',
      undefined,
      'revoked_access'
    );
  }

  if (Boolean(row.needs_reauth)) {
    throw new GoogleOAuthError(
      'TOKEN_REVOKED',
      401,
      'Google authorization expired or was revoked. Please reconnect your Google account.',
      undefined,
      'revoked_access'
    );
  }

  const grantedScopes: string[] = (() => {
    try {
      return JSON.parse(row.granted_scopes_json || '[]');
    } catch {
      return [];
    }
  })();

  const missingScopes = requiredScopes.filter((reqScope) => !grantedScopes.includes(reqScope));
  if (missingScopes.length > 0) {
    throw new GoogleOAuthError(
      'INSUFFICIENT_SCOPE',
      403,
      `Additional Google permission required (${missingScopes.join(', ')}). Grant this permission in the Google Connection Wizard.`,
      missingScopes,
      'insufficient_scope'
    );
  }

  let parsed: StoredTokenPayload;
  try {
    parsed = JSON.parse(decryptSecret(row.encrypted_tokens_blob)) as StoredTokenPayload;
  } catch {
    await dbRun('UPDATE google_oauth_tokens SET needs_reauth = ?, updated_at = ? WHERE user_id = ?', [
      DB_ENGINE === 'postgres' ? true : 1,
      new Date().toISOString(),
      userId,
    ]);
    throw new GoogleOAuthError(
      'TOKEN_REVOKED',
      401,
      'Stored Google token could not be decrypted; please reconnect your Google account.',
      undefined,
      'revoked_access'
    );
  }

  const expiresMs = row.expires_at ? new Date(row.expires_at).getTime() : 0;
  if (parsed.accessToken && expiresMs > Date.now() + 60_000) {
    return parsed.accessToken;
  }

  if (!parsed.refreshToken) {
    await dbRun('UPDATE google_oauth_tokens SET needs_reauth = ?, updated_at = ? WHERE user_id = ?', [
      DB_ENGINE === 'postgres' ? true : 1,
      new Date().toISOString(),
      userId,
    ]);
    throw new GoogleOAuthError(
      'TOKEN_REVOKED',
      401,
      'Google access token expired and no refresh token is available. Please reconnect.',
      undefined,
      'invalid_grant'
    );
  }

  const client = await resolveInstallationOAuthClient();
  if (!client.clientId || (client.clientType === 'WEB' && !client.clientSecret)) {
    throw new GoogleOAuthError(
      'NOT_CONFIGURED',
      500,
      'Google OAuth client credentials missing during token refresh.',
      undefined,
      'missing_credentials'
    );
  }

  const refreshBodyParams: Record<string, string> = {
    client_id: client.clientId,
    refresh_token: parsed.refreshToken,
    grant_type: 'refresh_token',
  };
  if (client.clientSecret) {
    refreshBodyParams.client_secret = client.clientSecret;
  }

  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(refreshBodyParams).toString(),
    signal: AbortSignal.timeout(15000),
  });

  const refreshJson = (await refreshRes.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!refreshRes.ok || !refreshJson.access_token) {
    const isInvalidClient = refreshJson.error === 'invalid_client' || refreshJson.error === 'unauthorized_client';
    if (isInvalidClient) {
      throw new GoogleOAuthError(
        'NOT_CONFIGURED',
        401,
        'Google OAuth Client credentials appear invalid or mismatched.',
        undefined,
        'invalid_client'
      );
    }
    const isRevoked = refreshJson.error === 'invalid_grant' || refreshRes.status === 400 || refreshRes.status === 401;
    if (isRevoked) {
      await dbRun('UPDATE google_oauth_tokens SET needs_reauth = ?, updated_at = ? WHERE user_id = ?', [
        DB_ENGINE === 'postgres' ? true : 1,
        new Date().toISOString(),
        userId,
      ]);
      throw new GoogleOAuthError(
        'TOKEN_REVOKED',
        401,
        'Google refresh token expired or was revoked. Please reconnect your Google account.',
        undefined,
        'revoked_access'
      );
    }
    throw new GoogleOAuthError(
      'OAUTH_EXCHANGE_FAILED',
      502,
      refreshJson.error_description || refreshJson.error || `Token refresh failed (${refreshRes.status}).`,
      undefined,
      normalizeGoogleOAuthErrorCode(refreshJson.error, refreshJson.error_description)
    );
  }

  const updatedPayload: StoredTokenPayload = {
    accessToken: refreshJson.access_token,
    refreshToken: parsed.refreshToken,
  };
  const nextExpires = new Date(Date.now() + Number(refreshJson.expires_in || 3600) * 1000).toISOString();
  const nextScopes = refreshJson.scope
    ? Array.from(new Set([...grantedScopes, ...refreshJson.scope.split(/\s+/).filter(Boolean)]))
    : grantedScopes;

  await dbRun(
    `UPDATE google_oauth_tokens
     SET encrypted_tokens_blob = ?, granted_scopes_json = ?, expires_at = ?, needs_reauth = ?, updated_at = ?
     WHERE user_id = ?`,
    [
      encryptSecret(JSON.stringify(updatedPayload)),
      JSON.stringify(nextScopes),
      nextExpires,
      DB_ENGINE === 'postgres' ? false : 0,
      new Date().toISOString(),
      userId,
    ]
  );

  return updatedPayload.accessToken;
}

export async function disconnectGoogleAccount(): Promise<{ disconnected: boolean; revokedAtGoogle: boolean }> {
  const userId = getActiveUserId();
  const row = await dbGet<{ google_email: string; encrypted_tokens_blob: string }>(
    'SELECT google_email, encrypted_tokens_blob FROM google_oauth_tokens WHERE user_id = ?',
    [userId]
  );

  let revokedAtGoogle = false;
  if (row?.encrypted_tokens_blob) {
    try {
      const parsed = JSON.parse(decryptSecret(row.encrypted_tokens_blob)) as Partial<StoredTokenPayload>;
      const revokeTarget = parsed.refreshToken || parsed.accessToken || '';
      if (revokeTarget) {
        const res = await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: revokeTarget }).toString(),
          signal: AbortSignal.timeout(8000),
        });
        revokedAtGoogle = res.ok;
      }
    } catch {
      revokedAtGoogle = false;
    }
  }

  await dbRun('DELETE FROM google_oauth_tokens WHERE user_id = ?', [userId]);

  await recordWorkspaceAudit({
    userEmail: row?.google_email || '',
    service: 'GMAIL',
    action: 'OAUTH_DISCONNECTED',
    targetId: userId,
    targetLabel: row?.google_email || 'Google Account',
    success: true,
    responseSummary: revokedAtGoogle ? 'Token revoked at Google & removed locally' : 'Removed local stored tokens',
  });

  return { disconnected: true, revokedAtGoogle };
}

export async function getGoogleOAuthStatus(reqContext?: RequestEnvironmentContext): Promise<GoogleOAuthStatus> {
  const userId = getActiveUserId();
  const env = detectGoogleOAuthEnvironment(reqContext);
  const client = await resolveInstallationOAuthClient();
  const serverOAuthConfigured = Boolean(client.clientId && (client.clientType === 'DESKTOP' || client.clientSecret));

  const recommendedRedirectUri = (() => {
    try {
      return buildAuthorizedRedirectUri(reqContext || { headers: {} }, client);
    } catch {
      return `${env.origin}/api/oauth/google/callback`;
    }
  })();

  let canStartOAuth = serverOAuthConfigured;
  let disabledReason = '';
  let disabledResolution = '';

  if (!serverOAuthConfigured) {
    canStartOAuth = false;
    if (env.environmentMode === 'AI_STUDIO_PREVIEW') {
      disabledReason =
        'Google Workspace OAuth is not configured for this development preview. Career OS intentionally blocks fallback to temporary Firebase preview OAuth.';
      disabledResolution =
        'Export and run Career OS locally on Windows (Docker Desktop or local SQLite on localhost) to use Desktop OAuth PKCE, or configure a Hosted HTTPS Web OAuth Client.';
    } else {
      disabledReason = 'Google OAuth Client ID has not been configured yet for this installation.';
      disabledResolution =
        'Ask your installation administrator (or open Step 1 below) to paste a Google Cloud Desktop app Client ID once.';
    }
  } else if (env.environmentMode === 'AI_STUDIO_PREVIEW' && (client.clientType !== 'WEB' || !client.clientSecret)) {
    canStartOAuth = false;
    disabledReason =
      'Only a Hosted HTTPS Web OAuth Client (with Client Secret and matching authorized redirect URI) can run from a cloud preview origin.';
    disabledResolution =
      'Run Career OS locally via Docker Desktop / Windows local mode for Desktop Loopback PKCE, or switch Step 1 to a Hosted Web OAuth Client.';
  } else if (env.environmentMode === 'HOSTED_WEB' && (client.clientType !== 'WEB' || !client.clientSecret)) {
    canStartOAuth = false;
    disabledReason = 'Hosted web deployments require a Web Application OAuth client with a confidential server-side secret.';
    disabledResolution = 'Configure a Google Web Application OAuth Client ID & Secret with an HTTPS redirect URI.';
  }

  const row = await dbGet<{
    google_email: string;
    granted_scopes_json: string;
    expires_at: string;
    needs_reauth: number | boolean;
    updated_at: string;
  }>('SELECT google_email, granted_scopes_json, expires_at, needs_reauth, updated_at FROM google_oauth_tokens WHERE user_id = ?', [
    userId,
  ]);

  const grantedScopes: string[] = (() => {
    try {
      return row?.granted_scopes_json ? JSON.parse(row.granted_scopes_json) : [];
    } catch {
      return [];
    }
  })();

  const needsReauth = Boolean(row?.needs_reauth);
  const connected = Boolean(row && !needsReauth && grantedScopes.length > 0);

  const featureStates = GOOGLE_FEATURE_CATALOG.map((spec) => {
    const granted = spec.scopes.every((s) => grantedScopes.includes(s));
    return {
      key: spec.key,
      label: spec.label,
      description: spec.description,
      scopes: spec.scopes,
      accessLevel: spec.accessLevel,
      verificationNote: spec.verificationNote,
      status: needsReauth && granted ? ('REVOKED' as const) : granted ? ('CONNECTED' as const) : ('NOT_GRANTED' as const),
    };
  });

  const grantedFeatureCount = featureStates.filter((f) => f.status === 'CONNECTED').length;
  let wizardStatus: GoogleWizardStatus = 'Ready to connect';
  if (!serverOAuthConfigured || !canStartOAuth) {
    wizardStatus = 'Configuration required';
  } else if (needsReauth) {
    wizardStatus = row?.google_email ? 'Reconnection required' : 'Permission revoked';
  } else if (connected && grantedFeatureCount === featureStates.length) {
    wizardStatus = 'Connected';
  } else if (connected && grantedFeatureCount > 0) {
    wizardStatus = 'Permission partially granted';
  } else if (connected) {
    wizardStatus = 'Connected';
  }

  return {
    serverOAuthConfigured,
    installationClientSource: client.source,
    clientType: client.clientType,
    clientSecretConfigured: Boolean(client.clientSecret),
    environmentMode: env.environmentMode,
    canStartOAuth,
    disabledReason,
    disabledResolution,
    recommendedRedirectUri,
    wizardStatus,
    connected,
    needsReauth,
    googleEmail: row?.google_email || '',
    grantedScopes,
    expiresAt: row?.expires_at || null,
    updatedAt: row?.updated_at || null,
    featureStates,
    verificationSummary:
      'Desktop OAuth with PKCE (S256) is preferred on localhost; Hosted Web OAuth requires HTTPS and server-side Client Secret. In Google Cloud Testing Mode, add your Gmail address under Audience -> Test Users.',
  };
}

export async function seedTestOAuthTokenStateForUser(params: {
  userId: string;
  googleEmail: string;
  accessToken: string;
  refreshToken: string;
  grantedScopes: string[];
  expiresAt: string;
  needsReauth?: boolean;
}): Promise<void> {
  await dbRun(
    `INSERT INTO google_oauth_tokens (user_id, google_email, encrypted_tokens_blob, granted_scopes_json, expires_at, needs_reauth, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       google_email = excluded.google_email,
       encrypted_tokens_blob = excluded.encrypted_tokens_blob,
       granted_scopes_json = excluded.granted_scopes_json,
       expires_at = excluded.expires_at,
       needs_reauth = excluded.needs_reauth,
       updated_at = excluded.updated_at`,
    [
      params.userId,
      params.googleEmail,
      encryptSecret(JSON.stringify({ accessToken: params.accessToken, refreshToken: params.refreshToken })),
      JSON.stringify(params.grantedScopes),
      params.expiresAt,
      DB_ENGINE === 'postgres' ? Boolean(params.needsReauth) : params.needsReauth ? 1 : 0,
      new Date().toISOString(),
    ]
  );
}
