import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildOAuthStateCookie } from '../_lib/auth.js';
import { resolveGoogleRedirectInfo } from '../_lib/googleOAuth.js';
import {
  getTrustedRequestOrigin,
  methodNotAllowed,
  sendJson,
  sendRedirect,
} from '../_lib/http.js';
import { enforceDistributedRateLimit } from '../_lib/rateLimit.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  if (!(await enforceDistributedRateLimit(req, res, 'oauth-start', 30, 60_000))) return;

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!googleClientId) {
    sendRedirect(res, '/?authError=oauth_not_configured');
    return;
  }

  const requestOrigin = getTrustedRequestOrigin(req);
  if (!requestOrigin) {
    sendJson(res, 400, { ok: false, error: 'Invalid request origin for OAuth redirect.' });
    return;
  }

  const redirectInfo = resolveGoogleRedirectInfo(req, requestOrigin);
  if (!redirectInfo) {
    sendJson(res, 400, { ok: false, error: 'Invalid OAuth redirect configuration.' });
    return;
  }

  // Canonicalize to the configured callback origin before setting the host-only state cookie
  // so the browser delivers the state cookie back to /api/auth/google/callback.
  if (redirectInfo.configuredOrigin && redirectInfo.configuredOrigin !== requestOrigin) {
    sendRedirect(res, `${redirectInfo.configuredOrigin}/api/auth/google`);
    return;
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(16).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  const authParams = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: redirectInfo.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  sendRedirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`, {
    'Set-Cookie': buildOAuthStateCookie(req, state, codeVerifier, nonce),
  });
}
