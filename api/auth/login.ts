import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildSessionCookie,
  getSessionFromRequest,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
} from '../_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from '../_lib/db.js';
import {
  buildVerifiedGoogleIdentity,
  upsertVerifiedGoogleUser,
  type VerifiedGoogleIdentity,
} from '../_lib/googleOAuth.js';
import {
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from '../_lib/http.js';
import {
  enforceDistributedRateLimit,
  enforceDistributedRateLimitKey,
} from '../_lib/rateLimit.js';
import { fetchUserBestScores } from '../_lib/scoresService.js';

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  display_name: string;
}

interface GoogleTokenInfoResponse {
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  hd?: string;
}

async function verifyGoogleIdToken(
  idToken: string,
  expectedAudience: string
): Promise<VerifiedGoogleIdentity | null> {
  if (!idToken || idToken.length > 4096 || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { method: 'GET', signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GoogleTokenInfoResponse;
    if (data.aud !== expectedAudience) return null;
    return buildVerifiedGoogleIdentity(data);
  } catch {
    return null;
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  if (!verifySameOrigin(req, res)) return;
  if (!requireJsonContentType(req, res)) return;
  if (!(await enforceDistributedRateLimit(req, res, 'login', 20, 60_000))) return;

  let body: { email?: unknown; displayName?: unknown; idToken?: unknown };
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
    sendJson(res, isTooLarge ? 413 : 400, {
      ok: false,
      error: isTooLarge ? 'Request payload too large.' : 'Invalid JSON request body.',
    });
    return;
  }

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const requestedDisplayName =
    typeof body.displayName === 'string' && body.displayName.trim().length > 0
      ? body.displayName
      : undefined;

  if (googleClientId) {
    if (typeof body.idToken !== 'string' || !body.idToken.trim()) {
      sendJson(res, 401, {
        ok: false,
        error: 'Verified Google Sign-In token is required.',
      });
      return;
    }
    const verified = await verifyGoogleIdToken(body.idToken.trim(), googleClientId);
    if (!verified) {
      sendJson(res, 401, {
        ok: false,
        error: 'Google Sign-In token could not be verified.',
      });
      return;
    }

    if (!(await enforceDistributedRateLimitKey(res, `login-email:${verified.email}`, 12, 60_000))) {
      return;
    }

    if (requestedDisplayName !== undefined && !sanitizeDisplayName(requestedDisplayName)) {
      sendJson(res, 400, {
        ok: false,
        error: 'Display name must be between 2 and 40 characters.',
      });
      return;
    }

    try {
      const existingSession = getSessionFromRequest(req);
      const resolved = await upsertVerifiedGoogleUser(verified, {
        explicitDisplayName: requestedDisplayName,
        authenticatedUserId: existingSession?.userId,
      });
      if (!resolved.ok) {
        const status =
          resolved.code === 'ownership_proof_required'
            ? 403
            : resolved.code === 'oauth_account_conflict'
            ? 409
            : 500;
        const message =
          resolved.code === 'ownership_proof_required'
            ? 'Existing account requires verified domain authority or active-session ownership proof.'
            : resolved.code === 'oauth_account_conflict'
            ? 'This Google account conflicts with an existing player record.'
            : 'Failed to load player profile.';
        sendJson(res, status, { ok: false, error: message });
        return;
      }

      const bestScores = await fetchUserBestScores(resolved.user.id);
      const sessionCookie = buildSessionCookie(req, resolved.user.id, resolved.user.email);
      sendJson(
        res,
        200,
        {
          ok: true,
          user: {
            id: resolved.user.id,
            email: resolved.user.email,
            displayName: resolved.user.display_name,
          },
          bestScores,
        },
        { 'Set-Cookie': sessionCookie }
      );
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, {
          ok: false,
          offline: true,
          error: 'Database is not configured on this environment.',
        });
        return;
      }
      console.error('Login error:', err);
      sendJson(res, 500, {
        ok: false,
        error: 'Could not reach the leaderboard database.',
      });
    }
    return;
  }

  const email = normalizeAndValidateGmail(body.email);
  if (!email) {
    sendJson(res, 400, {
      ok: false,
      error: 'Please enter a valid Gmail address (e.g., player@gmail.com).',
    });
    return;
  }

  if (!(await enforceDistributedRateLimitKey(res, `login-email:${email}`, 12, 60_000))) return;

  const displayName = sanitizeDisplayName(requestedDisplayName, email);
  if (!displayName) {
    sendJson(res, 400, {
      ok: false,
      error: 'Display name must be between 2 and 40 characters.',
    });
    return;
  }

  try {
    const pool = await getPool();
    await pool.execute<ResultSetHeader>(
      `INSERT INTO users (email, display_name, last_login_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON DUPLICATE KEY UPDATE
         last_login_at = CURRENT_TIMESTAMP`,
      [email, displayName]
    );

    const [rows] = await pool.execute<UserRow[]>(
      'SELECT id, email, display_name FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    const user = rows[0];
    if (!user) {
      sendJson(res, 500, { ok: false, error: 'Failed to load player profile.' });
      return;
    }

    const bestScores = await fetchUserBestScores(user.id);
    const sessionCookie = buildSessionCookie(req, user.id, user.email);

    sendJson(
      res,
      200,
      {
        ok: true,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.display_name,
        },
        bestScores,
      },
      { 'Set-Cookie': sessionCookie }
    );
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      sendJson(res, 503, {
        ok: false,
        offline: true,
        error: 'Database is not configured on this environment.',
      });
      return;
    }
    console.error('Login error:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'Unable to sign in right now. Please try again.',
    });
  }
}
