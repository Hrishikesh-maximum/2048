import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, Pool, RowDataPacket } from 'mysql2/promise';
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
import { enforceDistributedRateLimit } from './_lib/rateLimit.js';

const userProfileLocks = new Map<number, Promise<void>>();

async function withUserProfileLock<T>(userId: number, fn: () => Promise<T>): Promise<T> {
  const prev = userProfileLocks.get(userId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  userProfileLocks.set(userId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userProfileLocks.get(userId) === chained) {
      userProfileLocks.delete(userId);
    }
  }
}

function isRetryableTxError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  const errno = (err as { errno?: number }).errno;
  return (
    code === 'ER_LOCK_DEADLOCK' ||
    code === 'ER_LOCK_WAIT_TIMEOUT' ||
    errno === 1213 ||
    errno === 1205 ||
    errno === 9007
  );
}

function safeParseStoredProfile(rawJson: string | undefined | null): SanitizedCloudProfile | null {
  if (!rawJson || typeof rawJson !== 'string' || rawJson.length > 64 * 1024) {
    return null;
  }
  try {
    return sanitizeProfilePayload(JSON.parse(rawJson));
  } catch {
    return null;
  }
}

async function mergeAndPersistUserProfile(
  pool: Pool,
  userId: number,
  incoming: SanitizedCloudProfile
): Promise<SanitizedCloudProfile> {
  return withUserProfileLock(userId, async () => {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT IGNORE INTO user_profiles (user_id, profile_json)
           VALUES (?, '{}')`,
          [userId]
        );
        const [rows] = await conn.execute<ProfileRow[]>(
          'SELECT profile_json FROM user_profiles WHERE user_id = ? LIMIT 1 FOR UPDATE',
          [userId]
        );
        const existing = safeParseStoredProfile(rows[0]?.profile_json);
        const merged = mergeProfiles(existing, incoming);
        const serialized = JSON.stringify(merged);
        if (Buffer.byteLength(serialized, 'utf8') > 32 * 1024) {
          throw new Error('PROFILE_TOO_LARGE');
        }
        await conn.execute(
          'UPDATE user_profiles SET profile_json = ? WHERE user_id = ?',
          [serialized, userId]
        );
        await conn.commit();
        return merged;
      } catch (err) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback errors
        }
        if (attempt < maxAttempts && isRetryableTxError(err)) {
          continue;
        }
        throw err;
      } finally {
        conn.release();
      }
    }
    throw new Error('Failed to merge user profile after retries.');
  });
}

interface ProfileRow extends RowDataPacket {
  profile_json: string;
}

interface AccountUserRow extends RowDataPacket {
  id: number;
  email: string;
  google_sub: string | null;
  password_hash: string | null;
  display_name: string;
}

interface SanitizedStatsEntry {
  gamesPlayed: number;
  wins2048: number;
  fastestWinSeconds: number | null;
  totalScore: number;
  totalMoves: number;
  bestScore: number;
  biggestTile: number;
}

export interface SanitizedCloudProfile {
  settings?: Record<string, unknown>;
  achievements: Record<string, string>;
  extraBests: Record<string, number>;
  stats5?: SanitizedStatsEntry;
  modeStats?: Record<string, SanitizedStatsEntry>;
}

const VALID_ACHIEVEMENT_KEYS = new Set([
  'hello-16',
  'tile-128',
  'tile-1024',
  'win-2048',
  'tile-4096',
  'tile-16384',
  'purist-2048',
  'speed-2048',
  'titan-6x6',
  'fib-2584',
  'arcade-tactician',
  'daily-competitor',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const EXTRA_BEST_KEY_REGEX =
  /^(2048_best_score_(?:4|5|6)(?:_classic)?|2048_(?:fib|arcade|blitz|maze)_best_(?:4|5|6)|2048_daily_best_\d{4}-\d{2}-\d{2})$/;

const SETTINGS_BOOLEAN_KEYS = new Set([
  'soundEnabled',
  'hapticsEnabled',
  'animationsEnabled',
  'confettiEnabled',
  'ambientGlowEnabled',
  'confirmRestart',
  'autoContinue2048',
  'hintsEnabled',
  'wasdEnabled',
  'showTimer',
  'showScorePopups',
  'showBiggestBlockCard',
  'showHighscoresCard',
  'showKeyboardHint',
  'showDPad',
  'highContrastTiles',
]);

const SETTINGS_STRING_ENUMS: Record<string, Set<string>> = {
  animationSpeed: new Set(['fast', 'normal', 'smooth']),
  autoPlaySpeed: new Set(['normal', 'fast', 'turbo']),
  swipeSensitivity: new Set(['low', 'medium', 'high']),
  tileShape: new Set(['sharp', 'rounded', 'pill']),
  tileFont: new Set(['sans', 'mono', 'serif']),
  tileSkin: new Set(['numbers', 'exponents', 'elements', 'cosmic']),
};

function sanitizeAchievements(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (
      VALID_ACHIEVEMENT_KEYS.has(key) &&
      typeof val === 'string' &&
      val.length <= 40 &&
      /^\d{4}-\d{2}-\d{2}T/.test(val) &&
      !Number.isNaN(Date.parse(val))
    ) {
      out[key] = val;
    }
  }
  return out;
}

const MAX_EXTRA_BEST_KEYS = 40;

function pruneExtraBests(entries: Record<string, number>): Record<string, number> {
  const keys = Object.keys(entries);
  if (keys.length <= MAX_EXTRA_BEST_KEYS) return entries;

  const pruned: Record<string, number> = { ...entries };
  // YYYY-MM-DD suffix sorts chronologically so the oldest daily entries are dropped first
  const dailyKeys = keys.filter((k) => k.startsWith('2048_daily_best_')).sort();
  let remaining = keys.length;
  for (const dk of dailyKeys) {
    if (remaining <= MAX_EXTRA_BEST_KEYS) break;
    delete pruned[dk];
    remaining -= 1;
  }

  if (remaining > MAX_EXTRA_BEST_KEYS) {
    for (const key of Object.keys(pruned)) {
      if (remaining <= MAX_EXTRA_BEST_KEYS) break;
      delete pruned[key];
      remaining -= 1;
    }
  }
  return pruned;
}

function sanitizeExtraBests(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (
      EXTRA_BEST_KEY_REGEX.test(key) &&
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val >= 0 &&
      val <= 100_000_000
    ) {
      out[key] = Math.floor(val);
    }
  }
  return pruneExtraBests(out);
}

function sanitizeSettingsSnapshot(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(src)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (SETTINGS_BOOLEAN_KEYS.has(key) && typeof val === 'boolean') {
      out[key] = val;
    } else if (
      key === 'soundVolume' &&
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val >= 10 &&
      val <= 100
    ) {
      out[key] = Math.round(val);
    } else if (
      key === 'themeId' &&
      typeof val === 'string' &&
      /^[a-z0-9-]{2,32}$/.test(val)
    ) {
      out[key] = val;
    } else if (
      Object.hasOwn(SETTINGS_STRING_ENUMS, key) &&
      typeof val === 'string' &&
      SETTINGS_STRING_ENUMS[key].has(val)
    ) {
      out[key] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const MODE_STAT_KEY_REGEX =
  /^(4|5|6):(progressive|classic|fibonacci|arcade|blitz|maze)$/;

function sanitizeStatsEntry(raw: unknown): SanitizedStatsEntry | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const clampInt = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0;

  return {
    gamesPlayed: clampInt(obj.gamesPlayed, 1_000_000),
    wins2048: clampInt(obj.wins2048, 1_000_000),
    fastestWinSeconds:
      typeof obj.fastestWinSeconds === 'number' &&
      Number.isFinite(obj.fastestWinSeconds) &&
      obj.fastestWinSeconds >= 0 &&
      obj.fastestWinSeconds <= 1_000_000
        ? Math.floor(obj.fastestWinSeconds)
        : null,
    totalScore: clampInt(obj.totalScore, 10_000_000_000),
    totalMoves: clampInt(obj.totalMoves, 100_000_000),
    bestScore: clampInt(obj.bestScore, 100_000_000),
    biggestTile: Math.max(2, clampInt(obj.biggestTile, 134_217_728)),
  };
}

function sanitizeModeStatsMap(raw: unknown): Record<string, SanitizedStatsEntry> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, SanitizedStatsEntry> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key) || !MODE_STAT_KEY_REGEX.test(key)) continue;
    const entry = sanitizeStatsEntry(val);
    if (entry) {
      out[key] = entry;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mergeSingleStatEntry(
  a: SanitizedStatsEntry | undefined,
  b: SanitizedStatsEntry | undefined
): SanitizedStatsEntry | undefined {
  if (!a) return b;
  if (!b) return a;
  return {
    gamesPlayed: Math.max(a.gamesPlayed, b.gamesPlayed),
    wins2048: Math.max(a.wins2048, b.wins2048),
    fastestWinSeconds:
      a.fastestWinSeconds === null
        ? b.fastestWinSeconds
        : b.fastestWinSeconds === null
        ? a.fastestWinSeconds
        : Math.min(a.fastestWinSeconds, b.fastestWinSeconds),
    totalScore: Math.max(a.totalScore, b.totalScore),
    totalMoves: Math.max(a.totalMoves, b.totalMoves),
    bestScore: Math.max(a.bestScore, b.bestScore),
    biggestTile: Math.max(a.biggestTile, b.biggestTile),
  };
}

function sanitizeProfilePayload(raw: unknown): SanitizedCloudProfile {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const settings = sanitizeSettingsSnapshot(obj.settings);
  const stats5 = sanitizeStatsEntry(obj.stats5);
  const modeStats = sanitizeModeStatsMap(obj.modeStats);
  return {
    ...(settings ? { settings } : {}),
    achievements: sanitizeAchievements(obj.achievements),
    extraBests: sanitizeExtraBests(obj.extraBests),
    ...(stats5 ? { stats5 } : {}),
    ...(modeStats ? { modeStats } : {}),
  };
}

function mergeProfiles(
  existing: SanitizedCloudProfile | null,
  incoming: SanitizedCloudProfile
): SanitizedCloudProfile {
  if (!existing) return incoming;

  const mergedAchievements: Record<string, string> = { ...existing.achievements };
  for (const [k, v] of Object.entries(incoming.achievements)) {
    if (!mergedAchievements[k] || v < mergedAchievements[k]) {
      mergedAchievements[k] = v;
    }
  }

  const mergedExtraBests: Record<string, number> = {};
  for (const [k, v] of Object.entries(existing.extraBests)) {
    if (!DANGEROUS_KEYS.has(k)) mergedExtraBests[k] = v;
  }
  for (const [k, v] of Object.entries(incoming.extraBests)) {
    if (!DANGEROUS_KEYS.has(k)) {
      mergedExtraBests[k] = Math.max(mergedExtraBests[k] ?? 0, v);
    }
  }
  const boundedExtraBests = pruneExtraBests(mergedExtraBests);

  const mergedStats5 = mergeSingleStatEntry(existing.stats5, incoming.stats5);

  const mergedModeStats: Record<string, SanitizedStatsEntry> = {};
  const allModeKeys = new Set([
    ...Object.keys(existing.modeStats ?? {}),
    ...Object.keys(incoming.modeStats ?? {}),
  ]);
  for (const key of allModeKeys) {
    if (DANGEROUS_KEYS.has(key) || !MODE_STAT_KEY_REGEX.test(key)) continue;
    const mergedEntry = mergeSingleStatEntry(existing.modeStats?.[key], incoming.modeStats?.[key]);
    if (mergedEntry) mergedModeStats[key] = mergedEntry;
  }

  return {
    settings: incoming.settings ?? existing.settings,
    achievements: mergedAchievements,
    extraBests: boundedExtraBests,
    ...(mergedStats5 ? { stats5: mergedStats5 } : {}),
    ...(Object.keys(mergedModeStats).length > 0 ? { modeStats: mergedModeStats } : {}),
  };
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
