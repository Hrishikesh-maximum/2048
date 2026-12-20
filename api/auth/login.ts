import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildSessionCookie,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
} from '../_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from '../_lib/db.js';
import {
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from '../_lib/http.js';
import { enforceRateLimit, enforceRateLimitKey } from '../_lib/rateLimit.js';
import { fetchUserBestScores } from '../_lib/scoresService.js';

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  display_name: string;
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
  if (!enforceRateLimit(req, res, 'login', 20, 60_000)) return;

  let body: { email?: unknown; displayName?: unknown };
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

  const email = normalizeAndValidateGmail(body.email);
  if (!email) {
    sendJson(res, 400, {
      ok: false,
      error: 'Please enter a valid Gmail address (e.g., player@gmail.com).',
    });
    return;
  }

  if (!enforceRateLimitKey(res, `login-email:${email}`, 12, 60_000)) return;

  const displayName = sanitizeDisplayName(body.displayName, email);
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
         display_name = VALUES(display_name),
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
