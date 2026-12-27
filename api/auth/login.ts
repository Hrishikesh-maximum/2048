import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildSessionCookie,
  computeCredentialVersion,
  getSessionFromRequest,
  hashPassword,
  normalizeAndValidateEmail,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
  validatePasswordInput,
  verifyPassword,
  verifySessionCredentials,
} from '../_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from '../_lib/db.js';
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
  google_sub?: string | null;
  password_hash?: string | null;
  display_name: string;
}

function isMysqlDupEntryError(err: unknown): boolean {
  return (
    Boolean(err) &&
    typeof err === 'object' &&
    ((err as { code?: string }).code === 'ER_DUP_ENTRY' ||
      (err as { errno?: number }).errno === 1062)
  );
}

async function sendSignedInUser(
  req: IncomingMessage,
  res: ServerResponse,
  user: {
    id: number;
    email: string;
    display_name: string;
    password_hash?: string | null;
    google_sub?: string | null;
  },
  options?: { verifyUnlinkedBeforeIssue?: boolean }
): Promise<void> {
  const bestScores = await fetchUserBestScores(user.id);
  let targetUser = user;

  if (options?.verifyUnlinkedBeforeIssue) {
    const pool = await getPool();
    const [freshRows] = await pool.execute<UserRow[]>(
      'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE id = ? AND email = ? LIMIT 1',
      [user.id, user.email]
    );
    const fresh = freshRows[0];
    if (!fresh || fresh.password_hash || fresh.google_sub) {
      sendJson(res, 401, {
        ok: false,
        error: fresh?.google_sub
          ? 'Please log in with your email and password or Continue with Google.'
          : 'Password is required for this account.',
      });
      return;
    }
    targetUser = fresh;
  }

  const credVersion = computeCredentialVersion(targetUser.password_hash, targetUser.google_sub);
  const sessionCookie = buildSessionCookie(req, targetUser.id, targetUser.email, credVersion);

  sendJson(
    res,
    200,
    {
      ok: true,
      user: {
        id: targetUser.id,
        email: targetUser.email,
        displayName: targetUser.display_name,
        hasPassword: Boolean(targetUser.password_hash),
        hasGoogleLinked: Boolean(targetUser.google_sub),
      },
      bestScores,
    },
    { 'Set-Cookie': sessionCookie }
  );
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

  let body: { email?: unknown; displayName?: unknown; password?: unknown; mode?: unknown };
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

  // 1. Standard Email + Password Sign Up / Log In
  const authMode =
    body.mode === 'signup'
      ? 'signup'
      : body.mode === 'login' || body.password !== undefined
      ? 'login'
      : null;

  if (authMode) {
    const email = normalizeAndValidateEmail(body.email);
    if (!email) {
      sendJson(res, 400, {
        ok: false,
        error: 'Enter a valid email address.',
      });
      return;
    }

    if (!(await enforceDistributedRateLimitKey(res, `login-email:${email}`, 12, 60_000))) return;

    const passwordErr = validatePasswordInput(body.password, authMode === 'signup');
    if (passwordErr) {
      sendJson(res, 400, { ok: false, error: passwordErr });
      return;
    }
    const rawPassword = body.password as string;

    try {
      const pool = await getPool();

      if (authMode === 'signup') {
        const displayName = sanitizeDisplayName(requestedDisplayName, email);
        if (!displayName) {
          sendJson(res, 400, {
            ok: false,
            error: 'Display name must be between 2 and 40 characters.',
          });
          return;
        }

        const [existingRows] = await pool.execute<UserRow[]>(
          'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE email = ? LIMIT 1',
          [email]
        );
        const existing = existingRows[0];
        if (existing) {
          // Only allow attaching an initial password if the caller already holds the active session for that passwordless account
          const session = getSessionFromRequest(req);
          if (
            existing.password_hash ||
            !session ||
            session.userId !== existing.id ||
            session.email !== existing.email ||
            !(await verifySessionCredentials(pool, session))
          ) {
            sendJson(res, 409, {
              ok: false,
              error: 'An account with this email already exists. Please log in or use Google Sign-In.',
            });
            return;
          }

          const passwordHash = await hashPassword(rawPassword);
          const nextName = requestedDisplayName ? displayName : existing.display_name;
          const googleMatchClause = existing.google_sub
            ? 'google_sub = ?'
            : 'google_sub IS NULL';
          const updateParams = existing.google_sub
            ? [passwordHash, nextName, existing.id, existing.email, existing.google_sub]
            : [passwordHash, nextName, existing.id, existing.email];
          const [updateRes] = await pool.execute<ResultSetHeader>(
            `UPDATE users
             SET password_hash = ?, display_name = ?, last_login_at = CURRENT_TIMESTAMP
             WHERE id = ? AND email = ? AND password_hash IS NULL AND ${googleMatchClause}`,
            updateParams
          );
          if (updateRes.affectedRows === 0) {
            sendJson(res, 409, {
              ok: false,
              error: 'An account with this email already exists. Please log in.',
            });
            return;
          }
          await sendSignedInUser(req, res, {
            id: existing.id,
            email: existing.email,
            display_name: nextName,
            password_hash: passwordHash,
            google_sub: existing.google_sub ?? null,
          });
          return;
        }

        const passwordHash = await hashPassword(rawPassword);
        try {
          const [insertRes] = await pool.execute<ResultSetHeader>(
            `INSERT INTO users (email, password_hash, display_name, last_login_at)
             VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
            [email, passwordHash, displayName]
          );
          await sendSignedInUser(req, res, {
            id: insertRes.insertId,
            email,
            display_name: displayName,
            password_hash: passwordHash,
            google_sub: null,
          });
          return;
        } catch (err) {
          if (isMysqlDupEntryError(err)) {
            sendJson(res, 409, {
              ok: false,
              error: 'An account with this email already exists. Please log in.',
            });
            return;
          }
          throw err;
        }
      }

      // authMode === 'login'
      const [rows] = await pool.execute<UserRow[]>(
        'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      const user = rows[0];
      const passwordMatches = await verifyPassword(rawPassword, user?.password_hash);
      if (!user || !passwordMatches) {
        sendJson(res, 401, {
          ok: false,
          error: 'Invalid email or password.',
        });
        return;
      }

      await pool.execute<ResultSetHeader>(
        'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?',
        [user.id]
      );
      await sendSignedInUser(req, res, user);
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, {
          ok: false,
          offline: true,
          error: 'Database is not configured on this environment.',
        });
        return;
      }
      console.error('Password auth error:', err);
      sendJson(res, 500, {
        ok: false,
        error: 'Unable to sign in right now. Please try again.',
      });
    }
    return;
  }

  // 2. Legacy passwordless handle fallback (blocked whenever OAuth is configured or target row has credentials)
  if (googleClientId) {
    sendJson(res, 401, {
      ok: false,
      error: 'Please log in with your email and password or Continue with Google.',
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
    const [existingRows] = await pool.execute<UserRow[]>(
      'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    if (existingRows[0]?.password_hash || existingRows[0]?.google_sub) {
      sendJson(res, 401, {
        ok: false,
        error: existingRows[0]?.google_sub
          ? 'Please log in with your email and password or Continue with Google.'
          : 'Password is required for this account.',
      });
      return;
    }

    await pool.execute<ResultSetHeader>(
      `INSERT INTO users (email, display_name, last_login_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON DUPLICATE KEY UPDATE
         last_login_at = CURRENT_TIMESTAMP`,
      [email, displayName]
    );

    const [rows] = await pool.execute<UserRow[]>(
      'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    const user = rows[0];
    if (!user) {
      sendJson(res, 500, { ok: false, error: 'Failed to load player profile.' });
      return;
    }

    if (user.password_hash || user.google_sub) {
      sendJson(res, 401, {
        ok: false,
        error: user.google_sub
          ? 'Please log in with your email and password or Continue with Google.'
          : 'Password is required for this account.',
      });
      return;
    }

    await sendSignedInUser(req, res, user, { verifyUnlinkedBeforeIssue: true });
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
