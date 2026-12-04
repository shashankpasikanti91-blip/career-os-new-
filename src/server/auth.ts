import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { dbAll, dbGet, dbRun, getAutomationSettings, saveAutomationSettings } from './db.ts';
import { getActiveUserId } from './userContext.ts';

const SESSION_SIGNING_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60_000;
const revokedSessionTokens = new Set<string>();
const SESSION_COOKIE_NAME = 'career_os_session';

function hashPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function extractRequestSessionToken(req: { headers: Request['headers'] | Record<string, string | string[] | undefined> }): { token: string; fromCookie: boolean } {
  const headerToken = typeof req.headers['x-career-session'] === 'string' ? req.headers['x-career-session'].trim() : '';
  if (headerToken) {
    return { token: headerToken, fromCookie: false };
  }
  const cookieHeader = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
  const cookies = parseCookies(cookieHeader);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
  return { token: cookieToken, fromCookie: Boolean(cookieToken) };
}

function isSecureRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
}

export function setWorkspaceSessionCookie(res: Response, req: Request, token: string): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearWorkspaceSessionCookie(res: Response, req: Request): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifyCookieOriginMatchesHost(req: { headers: Request['headers'] | Record<string, string | string[] | undefined> }): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) {
    // Allow custom API clients carrying explicit x-career-user header when Origin absent
    return Boolean(req.headers['x-career-user'] || req.headers['x-requested-with']);
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export function issueSignedSessionTokenForUser(userId: string): string {
  const payloadObj = {
    uid: userId,
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionTokenForUser(token: string, expectedUserId: string): boolean {
  if (!token || typeof token !== 'string') return false;
  if (revokedSessionTokens.has(token)) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      uid?: string;
      exp?: number;
    };
    if (parsed.uid !== expectedUserId) return false;
    if (!parsed.exp || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  if (revokedSessionTokens.size > 2000) revokedSessionTokens.clear();
  revokedSessionTokens.add(token);
}

export async function getPasscodeUserIds(): Promise<Set<string>> {
  const rows = await dbAll<{ user_id: string }>('SELECT user_id FROM auth_config WHERE passcode_hash <> ?', ['']);
  return new Set(rows.map((r) => String(r.user_id)));
}

export async function getAuthStatus() {
  const userId = getActiveUserId();
  const envPasscode = (process.env.CAREER_OS_PASSCODE || '').trim();
  const row = await dbGet<{ passcode_hash: string }>('SELECT passcode_hash FROM auth_config WHERE user_id = ?', [userId]);
  const hasStoredPasscode = Boolean(row && row.passcode_hash);
  const settings = await getAutomationSettings();
  const locked = Boolean(envPasscode) || (Boolean(settings.passcodeEnabled) && hasStoredPasscode);
  const needsInitialSetup = !envPasscode && !hasStoredPasscode;
  return {
    userId,
    activeUserId: userId,
    passcodeProtectionActive: locked,
    envPasscodeConfigured: Boolean(envPasscode),
    storedPasscodeConfigured: hasStoredPasscode,
    hasEnvPasscode: Boolean(envPasscode),
    hasClaimedPasscode: hasStoredPasscode,
    needsInitialSetup,
  };
}

export async function setOrClaimPasscode(passcode: string): Promise<{ token: string; userId: string }> {
  const userId = getActiveUserId();
  const clean = passcode.trim();
  if (clean.length < 4) {
    throw new Error('Passcode must be at least 4 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(clean, salt);
  await dbRun(
    `INSERT INTO auth_config (user_id, passcode_hash, passcode_salt, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       passcode_hash = excluded.passcode_hash,
       passcode_salt = excluded.passcode_salt,
       updated_at = excluded.updated_at`,
    [userId, hash, salt, new Date().toISOString()]
  );
  await saveAutomationSettings({ passcodeEnabled: true });
  return { token: issueSignedSessionTokenForUser(userId), userId };
}

export async function claimInitialPasscode(passcode: string): Promise<{ token: string; userId: string }> {
  const userId = getActiveUserId();
  const status = await getAuthStatus();
  if (status.envPasscodeConfigured || status.storedPasscodeConfigured) {
    throw new Error('Workspace passcode is already claimed. Use unlock or change passcode from Settings.');
  }
  const clean = passcode.trim();
  if (clean.length < 6) {
    throw new Error('Initial workspace passcode must be at least 6 characters.');
  }
  return setOrClaimPasscode(clean);
}

export async function disableStoredPasscode(): Promise<void> {
  const userId = getActiveUserId();
  await dbRun('DELETE FROM auth_config WHERE user_id = ?', [userId]);
  await saveAutomationSettings({ passcodeEnabled: false });
}

export async function verifyPasscodeAndIssueToken(passcode: string): Promise<string | null> {
  const userId = getActiveUserId();
  const envPasscode = (process.env.CAREER_OS_PASSCODE || '').trim();
  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
  } else {
    const row = await dbGet<{ passcode_hash: string; passcode_salt: string }>(
      'SELECT passcode_hash, passcode_salt FROM auth_config WHERE user_id = ?',
      [userId]
    );
    if (!row || !row.passcode_hash || !row.passcode_salt) return null;
    const derived = Buffer.from(hashPasscode(passcode, row.passcode_salt), 'hex');
    const stored = Buffer.from(row.passcode_hash, 'hex');
    if (derived.length !== stored.length || !crypto.timingSafeEqual(derived, stored)) {
      return null;
    }
  }

  return issueSignedSessionTokenForUser(userId);
}

export async function requireLocalSessionIfEnabled(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = getActiveUserId();
    const status = await getAuthStatus();
    if (!status.passcodeProtectionActive) {
      return next();
    }
    const { token, fromCookie } = extractRequestSessionToken(req);
    if (!verifySessionTokenForUser(token, userId)) {
      return res.status(401).json({ error: 'Workspace is locked. Please unlock with your passcode.' });
    }
    if (fromCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      if (!verifyCookieOriginMatchesHost(req)) {
        return res.status(403).json({ error: 'Cross-site request origin check failed.' });
      }
    }
    return next();
  } catch (err) {
    return next(err);
  }
}
