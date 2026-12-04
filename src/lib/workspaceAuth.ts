/**
 * Career OS — Workspace Session & Google OAuth Client Helpers
 * Uses backend-driven PKCE OAuth 2.0 (/api/oauth/google/*) and HttpOnly + memory session tokens.
 * Never invokes Firebase Auth or browser-side Implicit/GIS popups, and never stores tokens in localStorage.
 */
import type {
  GoogleFeatureKey,
  GoogleOAuthClientType,
  GoogleOAuthErrorCode,
  GoogleOAuthStatus,
} from '../types/career';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents',
];

export interface GoogleWorkspaceAccount {
  email: string;
  displayName?: string;
}

// Strict in-memory session storage (never localStorage / sessionStorage)
let cachedLocalSessionToken: string | null = null;
let cachedActiveUserId: string = (() => {
  try {
    return localStorage.getItem('career_os_active_user') || 'user-1';
  } catch {
    return 'user-1';
  }
})();

export function setLocalSessionToken(token: string | null) {
  cachedLocalSessionToken = token;
}

export function getLocalSessionToken(): string | null {
  return cachedLocalSessionToken;
}

export function getActiveWorkspaceUserId(): string {
  return cachedActiveUserId;
}

export function setActiveWorkspaceUserId(userId: string) {
  cachedActiveUserId = userId || 'user-1';
  try {
    localStorage.setItem('career_os_active_user', cachedActiveUserId);
  } catch {
    // ignore storage quota
  }
}

export async function fetchGoogleOAuthStatus(): Promise<GoogleOAuthStatus> {
  return apiFetch<GoogleOAuthStatus>('/api/oauth/google/status');
}

export async function configureGoogleOAuthClient(payload: {
  clientType: GoogleOAuthClientType;
  clientId: string;
  clientSecret?: string;
}): Promise<GoogleOAuthStatus> {
  return apiFetch<GoogleOAuthStatus>('/api/oauth/google/configure', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function disconnectBackendGoogleOAuth(): Promise<GoogleOAuthStatus> {
  return apiFetch<GoogleOAuthStatus>('/api/oauth/google/disconnect', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface OAuthClientPopupError extends Error {
  oauthErrorCode?: GoogleOAuthErrorCode;
  code?: string;
  missingScopes?: string[];
}

export async function startBackendGoogleOAuthPopup(
  features: GoogleFeatureKey[] = ['GMAIL_READ', 'GMAIL_COMPOSE_SEND', 'CALENDAR'],
  forceConsent = false
): Promise<GoogleOAuthStatus> {
  const prevStatus = await fetchGoogleOAuthStatus().catch(() => null);

  const { authUrl } = await apiFetch<{ authUrl: string; scopes: string[] }>('/api/oauth/google/start', {
    method: 'POST',
    body: JSON.stringify({ features, forceConsent }),
  });

  const width = 560;
  const height = 700;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const popup = window.open(
    authUrl,
    'career_os_google_oauth',
    `width=${width},height=${height},left=${left},top=${top}`
  );

  if (!popup) {
    const blockedErr: OAuthClientPopupError = new Error(
      'Pop-up blocked by browser. Allow pop-ups for this site and click Connect Google Account again.'
    );
    blockedErr.oauthErrorCode = 'access_denied';
    throw blockedErr;
  }

  return await new Promise<GoogleOAuthStatus>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const failWithCode = (message: string, oauthErrorCode: GoogleOAuthErrorCode = 'access_denied') => {
      if (settled) return;
      settled = true;
      cleanup();
      const err: OAuthClientPopupError = new Error(message);
      err.oauthErrorCode = oauthErrorCode;
      reject(err);
    };

    const completeFromServer = async (closedWithoutMessage = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        const status = await fetchGoogleOAuthStatus();
        if (closedWithoutMessage) {
          const prevScopeSet = new Set(prevStatus?.grantedScopes || []);
          const hasNewGrant = status.grantedScopes.some((s) => !prevScopeSet.has(s));
          const becameConnected = Boolean(status.connected && !status.needsReauth && (!prevStatus?.connected || hasNewGrant));
          if (!becameConnected) {
            const err: OAuthClientPopupError = new Error(
              'The Google authorization window was closed before signing in finished.'
            );
            err.oauthErrorCode = status.lastErrorCode || 'access_denied';
            reject(err);
            return;
          }
        }
        resolve(status);
      } catch (e: any) {
        reject(e);
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data && event.data.type === 'career-os-google-oauth') {
        if (event.data.success) {
          void completeFromServer(false);
        } else {
          void failWithCode(
            event.data.error || 'Google authorization was cancelled or declined.',
            event.data.errorCode || 'access_denied'
          );
        }
      }
    };

    window.addEventListener('message', onMessage);

    const pollTimer = window.setInterval(() => {
      if (popup.closed && !settled) {
        void completeFromServer(true);
      }
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      if (!settled) {
        try {
          if (!popup.closed) popup.close();
        } catch {
          // ignore
        }
        void failWithCode('Google authorization timed out. Please try connecting again.', 'invalid_grant');
      }
    }, 180_000);
  });
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (cachedLocalSessionToken) {
    headers.set('x-career-session', cachedLocalSessionToken);
  }
  if (cachedActiveUserId && !headers.has('x-career-user')) {
    headers.set('x-career-user', cachedActiveUserId);
  }

  const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
    const err: any = new Error(message);
    if (typeof data === 'object' && data) {
      err.code = data.code;
      err.oauthErrorCode = data.oauthErrorCode;
      err.missingScopes = data.missingScopes;
      err.needsReauth = data.needsReauth;
      err.status = res.status;
    }
    throw err;
  }
  return data as T;
}

export async function apiDownloadBlob(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  if (cachedLocalSessionToken) {
    headers.set('x-career-session', cachedLocalSessionToken);
  }
  if (cachedActiveUserId) {
    headers.set('x-career-user', cachedActiveUserId);
  }

  const res = await fetch(url, { method: 'GET', headers, credentials: 'same-origin' });
  if (!res.ok) {
    const ct = res.headers.get('content-type') || '';
    let message = `Download failed (${res.status})`;
    try {
      if (ct.includes('application/json')) {
        const j = await res.json();
        if (j?.error) message = j.error;
      } else {
        const txt = await res.text();
        if (txt) message = txt.slice(0, 200);
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

export function apiUploadWithProgress<T = any>(
  url: string,
  formData: FormData,
  onProgress: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    if (cachedLocalSessionToken) {
      xhr.setRequestHeader('x-career-session', cachedLocalSessionToken);
    }
    if (cachedActiveUserId) {
      xhr.setRequestHeader('x-career-user', cachedActiveUserId);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(95, Math.round((evt.loaded / evt.total) * 90)));
      }
    };

    xhr.onload = () => {
      onProgress(100);
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as T);
        } else {
          reject(new Error(data?.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading resume file.'));
    xhr.send(formData);
  });
}
