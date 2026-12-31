import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  computeCredentialVersion,
  getSessionFromRequest,
  hashPassword,
  sanitizeDisplayName,
  validatePasswordInput,
  verifyPassword,
  verifySessionCredentials,
} from './_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from './_lib/db.js';
import {
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from './_lib/http.js';
import {
  mergeAndPersistUserProfile,
  safeParseStoredProfile,
  sanitizeProfilePayload,
  type ProfileRow,
} from './_lib/profileService.js';
import { enforceDistributedRateLimit } from './_lib/rateLimit.js';

interface AccountUserRow extends RowDataPacket {
  id: number;
  email: string;
  google_sub: string | null;
  password_hash: string | null;
  display_name: string;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const session = getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sign in with Gmail to sync your profile.' });
    return;
  }

  if (req.method === 'GET') {
    if (!(await enforceDistributedRateLimit(req, res, 'profile-get', 60, 60_000))) return;
    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }
      const [rows] = await pool.execute<ProfileRow[]>(
        'SELECT profile_json FROM user_profiles WHERE user_id = ? LIMIT 1',
        [session.userId]
      );
      const profile = safeParseStoredProfile(rows[0]?.profile_json);
      sendJson(res, 200, { ok: true, profile });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Profile GET error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to load profile.' });
    }
    return;
  }

  if (req.method === 'POST') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'profile-post', 40, 60_000))) return;

    let body: unknown;
    try {
      body = await readJsonBody(req, 32 * 1024);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        error: isTooLarge ? 'Payload too large.' : 'Invalid JSON body.',
      });
      return;
    }

    const incoming = sanitizeProfilePayload(body);

    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }
      const merged = await mergeAndPersistUserProfile(pool, session.userId, incoming);
      sendJson(res, 200, { ok: true, profile: merged });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      if (err instanceof Error && err.message === 'PROFILE_TOO_LARGE') {
        sendJson(res, 413, { ok: false, error: 'Merged profile size exceeds limit.' });
        return;
      }
      console.error('Profile POST error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to sync profile.' });
    }
    return;
  }

  if (req.method === 'PATCH') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'profile-patch', 10, 60_000))) return;

    let body: {
      displayName?: unknown;
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    try {
      body = await readJsonBody(req, 8 * 1024);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        error: isTooLarge ? 'Payload too large.' : 'Invalid JSON body.',
      });
      return;
    }

    const wantsName = body.displayName !== undefined;
    const wantsPassword = body.newPassword !== undefined;
    if (!wantsName && !wantsPassword) {
      sendJson(res, 400, { ok: false, error: 'Specify displayName or newPassword to update.' });
      return;
    }

    let nextDisplayName: string | null = null;
    if (wantsName) {
      nextDisplayName = sanitizeDisplayName(body.displayName);
      if (!nextDisplayName) {
        sendJson(res, 400, {
          ok: false,
          error: 'Display name must be between 2 and 40 characters.',
        });
        return;
      }
    }

    if (wantsPassword) {
      const pwErr = validatePasswordInput(body.newPassword, true);
      if (pwErr) {
        sendJson(res, 400, { ok: false, error: pwErr });
        return;
      }
    }

    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }

      const [rows] = await pool.execute<AccountUserRow[]>(
        'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE id = ? AND email = ? LIMIT 1',
        [session.userId, session.email]
      );
      const user = rows[0];
      if (!user) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Account not found.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }

      let nextPasswordHash = user.password_hash;
      if (wantsPassword) {
        if (user.password_hash) {
          if (typeof body.currentPassword !== 'string' || !body.currentPassword) {
            sendJson(res, 401, { ok: false, error: 'Current password is required.' });
            return;
          }
          const matches = await verifyPassword(body.currentPassword, user.password_hash);
          if (!matches) {
            sendJson(res, 401, { ok: false, error: 'Current password is incorrect.' });
            return;
          }
        }
        nextPasswordHash = await hashPassword(body.newPassword as string);
      }

      const finalName = nextDisplayName ?? user.display_name;
      const prevPwClause = user.password_hash ? 'password_hash = ?' : 'password_hash IS NULL';
      const updateParams = user.password_hash
        ? [finalName, nextPasswordHash, user.id, user.email, user.password_hash]
        : [finalName, nextPasswordHash, user.id, user.email];

      const [upd] = await pool.execute<ResultSetHeader>(
        `UPDATE users SET display_name = ?, password_hash = ? WHERE id = ? AND email = ? AND ${prevPwClause}`,
        updateParams
      );
      if (upd.affectedRows === 0) {
        sendJson(res, 409, { ok: false, error: 'Account changed concurrently. Please try again.' });
        return;
      }

      const nextCv = computeCredentialVersion(nextPasswordHash, user.google_sub);
      const sessionCookie = buildSessionCookie(req, user.id, user.email, nextCv);
      sendJson(
        res,
        200,
        {
          ok: true,
          user: {
            id: user.id,
            email: user.email,
            displayName: finalName,
            hasPassword: Boolean(nextPasswordHash),
            hasGoogleLinked: Boolean(user.google_sub),
          },
        },
        { 'Set-Cookie': sessionCookie }
      );
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Profile PATCH error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to update account settings.' });
    }
    return;
  }

  if (req.method === 'DELETE') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'profile-delete', 5, 60_000))) return;

    let body: { currentPassword?: unknown; confirmDelete?: unknown };
    try {
      body = await readJsonBody(req, 4 * 1024);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        error: isTooLarge ? 'Payload too large.' : 'Invalid JSON body.',
      });
      return;
    }

    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }

      const [rows] = await pool.execute<AccountUserRow[]>(
        'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE id = ? AND email = ? LIMIT 1',
        [session.userId, session.email]
      );
      const user = rows[0];
      if (!user) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Account not found.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }

      if (user.password_hash) {
        if (typeof body.currentPassword !== 'string' || !body.currentPassword) {
          sendJson(res, 401, {
            ok: false,
            error: 'Enter your current password to delete this account.',
          });
          return;
        }
        const matches = await verifyPassword(body.currentPassword, user.password_hash);
        if (!matches) {
          sendJson(res, 401, { ok: false, error: 'Current password is incorrect.' });
          return;
        }
      } else if (body.confirmDelete !== true) {
        sendJson(res, 400, { ok: false, error: 'Explicit account deletion confirmation required.' });
        return;
      }

      const [del] = await pool.execute<ResultSetHeader>(
        'DELETE FROM users WHERE id = ? AND email = ?',
        [user.id, user.email]
      );
      if (del.affectedRows === 0) {
        sendJson(res, 404, { ok: false, error: 'Account already removed.' });
        return;
      }

      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildClearSessionCookie(req) }
      );
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Profile DELETE error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to delete account.' });
    }
    return;
  }

  methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
}
