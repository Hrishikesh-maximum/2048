import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildClearOAuthStateCookie,
  buildSessionCookie,
  computeCredentialVersion,
  getOAuthStateFromRequest,
  getSessionFromRequest,
  verifySessionCredentials,
} from '../../_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from '../../_lib/db.js';
import {
  exchangeGoogleAuthorizationCode,
  resolveGoogleRedirectInfo,
  upsertVerifiedGoogleUser,
} from '../../_lib/googleOAuth.js';
import {
  getQueryParam,
  getTrustedRequestOrigin,
  methodNotAllowed,
  sendRedirect,
} from '../../_lib/http.js';
import {
  enforceDistributedRateLimit,
  enforceDistributedRateLimitKey,
} from '../../_lib/rateLimit.js';

function redirectWithAuthError(
  req: IncomingMessage,
  res: ServerResponse,
  code: string,
  clearStateCookie: boolean
): void {
  sendRedirect(
    res,
    `/?authError=${encodeURIComponent(code)}`,
    clearStateCookie ? { 'Set-Cookie': buildClearOAuthStateCookie(req) } : {}
  );
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  if (!(await enforceDistributedRateLimit(req, res, 'oauth-callback', 30, 60_000))) return;

  const state = getQueryParam(req, 'state')?.trim() || '';
  const storedState = getOAuthStateFromRequest(req);
  const stateMatched = Boolean(
    state && storedState && timingSafeEqualString(state, storedState.state)
  );

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!googleClientId) {
    redirectWithAuthError(req, res, 'oauth_not_configured', stateMatched);
    return;
  }

  const oauthError = getQueryParam(req, 'error');
  if (oauthError) {
    if (!stateMatched) {
      redirectWithAuthError(req, res, 'invalid_oauth_state', false);
      return;
    }
    redirectWithAuthError(
      req,
      res,
      oauthError === 'access_denied' ? 'access_denied' : 'oauth_failed',
      true
    );
    return;
  }

  const code = getQueryParam(req, 'code')?.trim() || '';
  if (!stateMatched || !storedState || !code || code.length > 2048) {
    redirectWithAuthError(req, res, 'invalid_oauth_state', stateMatched);
    return;
  }

  const requestOrigin = getTrustedRequestOrigin(req);
  const redirectInfo = resolveGoogleRedirectInfo(req, requestOrigin);
  if (
    !redirectInfo ||
    !requestOrigin ||
    (redirectInfo.configuredOrigin && redirectInfo.configuredOrigin !== requestOrigin)
  ) {
    redirectWithAuthError(req, res, 'oauth_failed', true);
    return;
  }

  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined;
  const exchanged = await exchangeGoogleAuthorizationCode({
    code,
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    redirectUri: redirectInfo.redirectUri,
    codeVerifier: storedState.codeVerifier,
    expectedNonce: storedState.nonce,
  });

  if (!exchanged.ok) {
    redirectWithAuthError(req, res, exchanged.code, true);
    return;
  }

  if (
    !(await enforceDistributedRateLimitKey(
      res,
      `login-email:${exchanged.identity.email}`,
      12,
      60_000
    ))
  ) {
    return;
  }

  try {
    const pool = await getPool();
    const rawSession = getSessionFromRequest(req);
    const existingSession =
      rawSession && (await verifySessionCredentials(pool, rawSession)) ? rawSession : null;
    const resolved = await upsertVerifiedGoogleUser(exchanged.identity, {
      authenticatedUserId: existingSession?.userId,
      authenticatedEmail: existingSession?.email,
    });
    if (!resolved.ok) {
      redirectWithAuthError(req, res, resolved.code, true);
      return;
    }

    const sessionCookie = buildSessionCookie(
      req,
      resolved.user.id,
      resolved.user.email,
      computeCredentialVersion(resolved.user.password_hash, resolved.user.google_sub)
    );
    const clearStateCookie = buildClearOAuthStateCookie(req);
    sendRedirect(res, '/', {
      'Set-Cookie': [sessionCookie, clearStateCookie],
    });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      redirectWithAuthError(req, res, 'database_offline', true);
      return;
    }
    console.error('Google OAuth callback error:', err);
    redirectWithAuthError(req, res, 'oauth_failed', true);
  }
}
