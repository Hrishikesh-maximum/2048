import type { Pool, RowDataPacket } from 'mysql2/promise';

export interface ProfileRow extends RowDataPacket {
  profile_json: string;
}

export interface SanitizedStatsEntry {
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
  'daily-streak-3',
  'daily-streak-7',
  'daily-streak-30',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const EXTRA_BEST_KEY_REGEX =
  /^(2048_best_score_(?:4|5|6)(?:_classic)?|2048_(?:fib|arcade|blitz|maze)_best_(?:4|5|6)|2048_daily_best_\d{4}-\d{2}-\d{2})$/;
const MODE_STAT_KEY_REGEX =
  /^(4|5|6):(progressive|classic|fibonacci|arcade|blitz|maze)$/;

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
  'companionEnabled',
]);

const SETTINGS_STRING_ENUMS: Record<string, Set<string>> = {
  animationSpeed: new Set(['fast', 'normal', 'smooth']),
  autoPlaySpeed: new Set(['normal', 'fast', 'turbo']),
  swipeSensitivity: new Set(['low', 'medium', 'high']),
  tileShape: new Set(['sharp', 'rounded', 'pill']),
  tileFont: new Set(['sans', 'mono', 'serif']),
  tileSkin: new Set(['numbers', 'exponents', 'elements', 'cosmic']),
  companionCharacter: new Set([
    'barnaby',
    'mochi',
    'pebble',
    'biscuit',
    'olive',
    'pippin',
    'koa',
    'nori',
    'sunny',
    'clover',
    'hazel',
    'maple',
    'miso',
    'bramble',
  ]),
};

const MAX_EXTRA_BEST_KEYS = 40;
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

export function sanitizeProfilePayload(raw: unknown): SanitizedCloudProfile {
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

export function safeParseStoredProfile(rawJson: string | undefined | null): SanitizedCloudProfile | null {
  if (!rawJson || typeof rawJson !== 'string' || rawJson.length > 64 * 1024) {
    return null;
  }
  try {
    return sanitizeProfilePayload(JSON.parse(rawJson));
  } catch {
    return null;
  }
}

export function mergeProfiles(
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

  const mergedSettings =
    existing.settings || incoming.settings
      ? { ...(existing.settings ?? {}), ...(incoming.settings ?? {}) }
      : undefined;

  return {
    ...(mergedSettings ? { settings: mergedSettings } : {}),
    achievements: mergedAchievements,
    extraBests: boundedExtraBests,
    ...(mergedStats5 ? { stats5: mergedStats5 } : {}),
    ...(Object.keys(mergedModeStats).length > 0 ? { modeStats: mergedModeStats } : {}),
  };
}

export async function mergeAndPersistUserProfile(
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
