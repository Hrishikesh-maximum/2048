import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RowDataPacket } from 'mysql2/promise';
import {
  buildClearSessionCookie,
  computeCredentialVersion,
  getSessionFromRequest,
} from '../_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from '../_lib/db.js';
import { methodNotAllowed, sendJson } from '../_lib/http.js';
import { enforceDistributedRateLimit } from '../_lib/rateLimit.js';
import { fetchUserBestScores } from '../_lib/scoresService.js';

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  google_sub?: string | null;
  password_hash?: string | null;
  display_name: string;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  if (!(await enforceDistributedRateLimit(req, res, 'auth-me', 60, 60_000))) return;

  const googleOAuthEnabled = Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
  const session = getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 200, {
      ok: true,
      user: null,
      oauthProviders: { google: googleOAuthEnabled },
    });
    return;
  }

  try {
    const pool = await getPool();
    const [rows] = await pool.execute<UserRow[]>(
      'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE id = ? AND email = ? LIMIT 1',
      [session.userId, session.email]
    );

    const user = rows[0];
    const credentialValid =
      user &&
      (session.cv === undefined ||
        computeCredentialVersion(user.password_hash, user.google_sub) === session.cv);
    if (!user || !credentialValid) {
      sendJson(
        res,
        200,
        {
          ok: true,
          user: null,
          oauthProviders: { google: googleOAuthEnabled },
        },
        { 'Set-Cookie': buildClearSessionCookie(req) }
      );
      return;
    }

    const bestScores = await fetchUserBestScores(user.id);
    sendJson(res, 200, {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        hasPassword: Boolean(user.password_hash),
        hasGoogleLinked: Boolean(user.google_sub),
      },
      bestScores,
      oauthProviders: { google: googleOAuthEnabled },
    });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      sendJson(res, 503, {
        ok: false,
        offline: true,
        user: null,
        oauthProviders: { google: googleOAuthEnabled },
      });
      return;
    }
    console.error('Session lookup error:', err);
    sendJson(res, 500, {
      ok: false,
      user: null,
      oauthProviders: { google: googleOAuthEnabled },
    });
  }
}
