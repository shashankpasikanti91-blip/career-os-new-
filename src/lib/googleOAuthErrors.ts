/**
 * Career OS — Friendly Google OAuth Error Mapping & Recovery Guidance
 * Copyright (c) 2026 Shashank Pasikanti (https://github.com/shashankpasikanti/Career-OS)
 * Licensed under GNU AGPL-3.0 (see LICENSE and NOTICE.md)
 */
import type { GoogleOAuthErrorCode, GoogleOAuthEnvironmentMode } from '../types/career.ts';

export interface FriendlyGoogleOAuthGuidance {
  code: GoogleOAuthErrorCode;
  title: string;
  userMessage: string;
  resolutionSteps: string[];
  canRetry: boolean;
  actionHint: string;
}

export function normalizeGoogleOAuthErrorCode(
  rawCode?: string | null,
  rawMessage?: string | null
): GoogleOAuthErrorCode {
  const code = String(rawCode || '').trim().toLowerCase();
  const msg = String(rawMessage || '').trim().toLowerCase();
  const combined = `${code} ${msg}`;

  if (
    code === 'missing_credentials' ||
    code === 'not_configured' ||
    combined.includes('not configured') ||
    combined.includes('missing client') ||
    combined.includes('client configuration missing')
  ) {
    return 'missing_credentials';
  }
  if (
    code === 'test_user_not_authorized' ||
    combined.includes('developer-approved testers') ||
    combined.includes('approved tester') ||
    combined.includes('test users') ||
    combined.includes('org_internal')
  ) {
    return 'test_user_not_authorized';
  }
  if (
    code === 'app_not_verified' ||
    combined.includes('has not completed the google verification') ||
    combined.includes('unverified') ||
    combined.includes('gen-lang-client-')
  ) {
    return 'app_not_verified';
  }
  if (
    code === 'redirect_uri_mismatch' ||
    combined.includes('redirect_uri_mismatch') ||
    combined.includes('redirect uri') ||
    combined.includes('origin_mismatch')
  ) {
    return 'redirect_uri_mismatch';
  }
  if (
    code === 'invalid_client' ||
    combined.includes('invalid_client') ||
    combined.includes('deleted_client') ||
    combined.includes('unauthorized_client')
  ) {
    return 'invalid_client';
  }
  if (
    code === 'revoked_access' ||
    code === 'token_revoked' ||
    combined.includes('token has been expired or revoked') ||
    combined.includes('revoked')
  ) {
    return 'revoked_access';
  }
  if (code === 'invalid_grant' || combined.includes('invalid_grant') || combined.includes('malformed auth code')) {
    return 'invalid_grant';
  }
  if (
    code === 'insufficient_scope' ||
    combined.includes('insufficient_scope') ||
    combined.includes('insufficient permissions') ||
    combined.includes('missing required google permission')
  ) {
    return 'insufficient_scope';
  }
  if (
    code === 'access_not_configured' ||
    combined.includes('access_not_configured') ||
    combined.includes('has not been used in project') ||
    combined.includes('api has not been used') ||
    combined.includes('it is disabled')
  ) {
    return 'access_not_configured';
  }
  if (code === 'access_denied' || combined.includes('access_denied') || combined.includes('denied authorization')) {
    return 'access_denied';
  }
  if (combined.includes('not connected')) {
    return 'revoked_access';
  }
  return 'access_denied';
}

export function getFriendlyGoogleOAuthError(
  rawCode?: string | null,
  rawMessage?: string | null,
  context?: {
    environmentMode?: GoogleOAuthEnvironmentMode;
    redirectUri?: string;
    missingScopes?: string[];
  }
): FriendlyGoogleOAuthGuidance {
  const code = normalizeGoogleOAuthErrorCode(rawCode, rawMessage);
  const callbackHint = context?.redirectUri || 'http://127.0.0.1:3017/api/oauth/google/callback';
  const envMode = context?.environmentMode || 'DESKTOP_LOOPBACK';

  switch (code) {
    case 'missing_credentials':
      return {
        code,
        title: 'Google connection setup is needed',
        userMessage:
          envMode === 'AI_STUDIO_PREVIEW'
            ? 'Live Google Workspace connection is not configured for this preview environment. Career OS intentionally blocks fallback to temporary preview OAuth projects to protect your account.'
            : 'Career OS needs an installation Google OAuth Client ID before connecting your Gmail, Calendar, Drive, or Docs.',
        resolutionSteps:
          envMode === 'AI_STUDIO_PREVIEW'
            ? [
                'Export and run Career OS locally via Docker Desktop or Windows local mode for personal Gmail/Calendar/Drive authorization.',
                'Or configure a dedicated HTTPS Web OAuth Client (with an authorized HTTPS redirect URI) in Step 1 below.',
              ]
            : [
                'In Google Cloud Console -> Google Auth Platform -> Clients, create a Desktop app client (recommended for localhost) or Web application client.',
                'Paste the Client ID in Step 1 of the Google Connection Wizard (only the installation administrator needs to do this once).',
              ],
        canRetry: false,
        actionHint: 'Complete Step 1 (Google Connection Configuration)',
      };

    case 'app_not_verified':
      return {
        code,
        title: 'Google verification or tester approval required',
        userMessage:
          'Google has not yet authorized this version of Career OS. The administrator must complete the Google connection setup or add your account as an approved tester. Your Gmail account has not been accessed.',
        resolutionSteps: [
          'Open Google Cloud Console -> Google Auth Platform -> Audience.',
          'Keep Publishing Status in Testing for personal/small-team use and add your Gmail address under Test Users.',
          'For public multi-user rollout without Test User limits, submit the project for Google OAuth app verification.',
        ],
        canRetry: false,
        actionHint: 'Add your Gmail address to Google Cloud Test Users',
      };

    case 'test_user_not_authorized':
      return {
        code,
        title: 'Your Google account is not listed as an approved tester',
        userMessage:
          'Google has not yet authorized this version of Career OS. The administrator must complete the Google connection setup or add your account as an approved tester. Your Gmail account has not been accessed.',
        resolutionSteps: [
          'Ask your installation administrator (or open your own Google Cloud Console project) to go to Google Auth Platform -> Audience -> Test Users.',
          'Click Add Users, enter the exact Gmail address you are signing in with, and save.',
          'Once added, click Connect Google Account again.',
        ],
        canRetry: true,
        actionHint: 'Retry after adding your email under Test Users',
      };

    case 'access_denied':
      return {
        code,
        title: 'Google authorization was cancelled or declined',
        userMessage:
          'Google has not yet authorized this version of Career OS. The administrator must complete the Google connection setup or add your account as an approved tester. Your Gmail account has not been accessed.',
        resolutionSteps: [
          'If you cancelled the consent popup intentionally, no changes were made to your account.',
          'If Google blocked sign-in automatically, confirm your Gmail address is listed under Google Auth Platform -> Audience -> Test Users.',
          'When signing in, make sure to tick the permission checkboxes so Career OS can complete setup.',
        ],
        canRetry: true,
        actionHint: 'Verify Test User status or try connecting again',
      };

    case 'redirect_uri_mismatch':
      return {
        code,
        title: 'Callback web address does not match Google Cloud settings',
        userMessage:
          'Google rejected the return address used by Career OS. Your Google account was not connected and no data was accessed.',
        resolutionSteps: [
          `Copy this exact Career OS callback URL: ${callbackHint}`,
          envMode === 'HOSTED_WEB'
            ? 'In Google Cloud Console -> Clients -> Authorized redirect URIs, add the exact HTTPS callback URL above.'
            : 'For Windows localhost / Docker Desktop, prefer a Desktop app OAuth Client (recommended), or add the exact http://127.0.0.1:3017/api/oauth/google/callback URI if using a Web client.',
          'Save changes in Google Cloud Console and wait 1-2 minutes before reconnecting.',
        ],
        canRetry: false,
        actionHint: 'Update Authorized Redirect URI in Google Cloud Console',
      };

    case 'invalid_client':
      return {
        code,
        title: 'Google OAuth Client ID or Secret is invalid',
        userMessage:
          'Google did not recognize the OAuth Client credentials saved on this Career OS installation. Your Google account has not been accessed.',
        resolutionSteps: [
          'Open Step 1 (Google Connection Configuration) or Settings -> GOOGLE_CLIENT.',
          'Confirm the Client ID ends with .apps.googleusercontent.com and matches an active client in Google Cloud Console.',
          'If using a Web Application OAuth client (or Desktop client with a secret), re-enter the exact Client Secret without extra spaces.',
        ],
        canRetry: false,
        actionHint: 'Verify Client ID & Secret in Step 1',
      };

    case 'invalid_grant':
      return {
        code,
        title: 'Google authorization code or session expired',
        userMessage:
          'Your previous Google sign-in token expired or was invalidated before completion. Your saved emails and tracker records remain safe.',
        resolutionSteps: [
          'Click Reconnect Google Account to complete a fresh sign-in.',
          'Make sure you complete the consent screen within a few minutes of starting authorization.',
        ],
        canRetry: true,
        actionHint: 'Reconnect your Google account',
      };

    case 'revoked_access':
      return {
        code,
        title: 'Google connection was disconnected or revoked',
        userMessage:
          'Google access for this Career OS workspace is no longer active because permissions were revoked or expired. Reconnect when ready to resume sync.',
        resolutionSteps: [
          'Click Reconnect Google Account to restore access cleanly for this workspace only.',
          'Choose only the Gmail, Calendar, or Drive permissions you wish to re-enable.',
        ],
        canRetry: true,
        actionHint: 'Reconnect Google Account',
      };

    case 'insufficient_scope': {
      const needed = (context?.missingScopes || []).length > 0 ? context!.missingScopes!.join(', ') : 'this feature';
      return {
        code,
        title: 'Additional Google permission needed',
        userMessage: `Your Google account is connected, but you have not yet granted Career OS permission for ${needed}.`,
        resolutionSteps: [
          'Click Grant Permission on the corresponding card in the Google Connection Wizard.',
          'Tick the permission box on the Google consent screen when prompted.',
        ],
        canRetry: true,
        actionHint: 'Grant the requested incremental permission',
      };
    }

    case 'access_not_configured':
      return {
        code,
        title: 'Google API is not enabled in Google Cloud Console',
        userMessage:
          'Your OAuth sign-in succeeded, but the Gmail, Google Calendar, Google Drive, or Google Docs API is turned off inside your Google Cloud project.',
        resolutionSteps: [
          'Open Google Cloud Console -> APIs & Services -> Library for the same project.',
          'Enable Gmail API, Google Calendar API, Google Drive API, and Google Docs API.',
          'Wait 1-2 minutes for propagation, then retry the action.',
        ],
        canRetry: false,
        actionHint: 'Enable Workspace APIs in Google Cloud Console',
      };
  }
}
