import type {
  BestReplayRecord,
  ModeStats,
  PlayerStatsMap,
  UnlockedAchievementsMap,
} from '../types/game';
import type { AppSettings } from '../types/settings';
import { ACHIEVEMENTS } from './achievements';
import {
  EXTRA_BEST_KEY_PATTERN,
  fitReplayEventsToSerializedLimit,
  MAX_BACKUP_SERIALIZED_CHARS,
  sanitizeReplayRecord,
  stripDangerousKeys,
} from './backup';

const MAX_EXTRA_BEST_BACKUP_KEYS = 40;
const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

function sanitizeStatsEntry(raw: unknown): ModeStats | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const clampInt = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0;

  return {
    gamesPlayed: clampInt(obj.gamesPlayed, 1_000_000),
    wins2048: clampInt(obj.wins2048, 1_000_000),
    fastestWinSeconds:
      typeof obj.fastestWinSeconds === 'number' &&
      Number.isFinite(obj.fastestWinSeconds) &&
      obj.fastestWinSeconds >= 0
        ? Math.min(1_000_000, Math.floor(obj.fastestWinSeconds))
        : null,
    totalScore: clampInt(obj.totalScore, 10_000_000_000),
    totalMoves: clampInt(obj.totalMoves, 100_000_000),
    bestScore: clampInt(obj.bestScore, 100_000_000),
    biggestTile: Math.max(2, clampInt(obj.biggestTile, 134_217_728)),
  };
}

export interface ParsedBackupImport {
  settings?: unknown;
  stats?: Partial<PlayerStatsMap>;
  modeStats?: Record<string, ModeStats>;
  achievements?: UnlockedAchievementsMap;
  bestReplay?: BestReplayRecord | null;
  extraBests?: Record<string, number>;
}

export function parseValidatedBackupJson(
  rawText: string
): { ok: true; data: ParsedBackupImport } | { ok: false; error: string } {
  if (!rawText || rawText.length > MAX_BACKUP_SERIALIZED_CHARS) {
    return { ok: false, error: 'Backup file is empty or exceeds 512 KB limit.' };
  }

  let parsed: unknown;
  let sanitized: unknown;
  try {
    parsed = JSON.parse(rawText);
    sanitized = stripDangerousKeys(parsed);
  } catch (err) {
    const isDepth = err instanceof Error && err.message === 'DEPTH_LIMIT';
    return {
      ok: false,
      error: isDepth ? 'Backup JSON nesting exceeds depth limit.' : 'Invalid JSON file format.',
    };
  }

  if (!sanitized || typeof sanitized !== 'object' || Array.isArray(sanitized)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  const root = sanitized as Record<string, unknown>;
  const data: ParsedBackupImport = {};

  if (
    root.settings &&
    typeof root.settings === 'object' &&
    !Array.isArray(root.settings) &&
    Object.keys(root.settings).length > 0
  ) {
    data.settings = root.settings;
  }

  if (root.achievements && typeof root.achievements === 'object' && !Array.isArray(root.achievements)) {
    const cleanAch: UnlockedAchievementsMap = {};
    for (const [k, v] of Object.entries(root.achievements as Record<string, unknown>)) {
      if (
        VALID_ACHIEVEMENT_IDS.has(k) &&
        typeof v === 'string' &&
        v.length <= 40 &&
        /^\d{4}-\d{2}-\d{2}T/.test(v) &&
        !Number.isNaN(Date.parse(v))
      ) {
        cleanAch[k] = v;
      }
    }
    if (Object.keys(cleanAch).length > 0) {
      data.achievements = cleanAch;
    }
  }

  if (root.stats && typeof root.stats === 'object' && !Array.isArray(root.stats)) {
    const rawStats = root.stats as Record<string, unknown>;
    const cleanStats: Partial<PlayerStatsMap> = {};
    const s4 = sanitizeStatsEntry(rawStats['4']);
    const s5 = sanitizeStatsEntry(rawStats['5']);
    const s6 = sanitizeStatsEntry(rawStats['6']);
    if (s4) cleanStats[4] = s4;
    if (s5) cleanStats[5] = s5;
    if (s6) cleanStats[6] = s6;
    if (Object.keys(cleanStats).length > 0) {
      data.stats = cleanStats;
    }
  }

  if (root.modeStats && typeof root.modeStats === 'object' && !Array.isArray(root.modeStats)) {
    const cleanModeStats: Record<string, ModeStats> = {};
    for (const [k, v] of Object.entries(root.modeStats as Record<string, unknown>)) {
      if (!/^(?:4|5|6):(?:progressive|classic|fibonacci|arcade|blitz|maze)$/.test(k)) continue;
      const entry = sanitizeStatsEntry(v);
      if (entry) cleanModeStats[k] = entry;
    }
    if (Object.keys(cleanModeStats).length > 0) {
      data.modeStats = cleanModeStats;
    }
  }

  if (root.localData && typeof root.localData === 'object' && !Array.isArray(root.localData)) {
    const bests: Record<string, number> = {};
    for (const [k, v] of Object.entries(root.localData as Record<string, unknown>)) {
      if (EXTRA_BEST_KEY_PATTERN.test(k) && typeof v === 'string') {
        const num = Number.parseInt(v, 10);
        if (Number.isFinite(num) && num >= 0 && num <= 100_000_000) {
          bests[k] = num;
        }
      }
    }
    if (Object.keys(bests).length > 0) {
      data.extraBests = bests;
    }
  }

  if (root.bestReplay) {
    const safeReplay = sanitizeReplayRecord(root.bestReplay);
    if (safeReplay) {
      data.bestReplay = safeReplay;
    }
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'Backup file does not contain recognizable 2048 data.' };
  }

  return { ok: true, data };
}

export interface BackupPayload {
  exportedAt: string;
  settings: AppSettings;
  stats: PlayerStatsMap;
  modeStats?: Record<string, ModeStats>;
  achievements: UnlockedAchievementsMap;
  bestReplay: BestReplayRecord | null;
  localData: Record<string, string>;
}

function collectBoundedLocalBackupData(): Record<string, string> {
  const storageDump: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && EXTRA_BEST_KEY_PATTERN.test(key)) {
        const val = localStorage.getItem(key);
        if (val !== null && val.length <= 32) {
          storageDump[key] = val;
        }
      }
    }
  } catch {
    // ignore
  }

  const keys = Object.keys(storageDump);
  if (keys.length > MAX_EXTRA_BEST_BACKUP_KEYS) {
    const dailyKeys = keys.filter((k) => k.startsWith('2048_daily_best_')).sort();
    let remaining = keys.length;
    for (const dk of dailyKeys) {
      if (remaining <= MAX_EXTRA_BEST_BACKUP_KEYS) break;
      delete storageDump[dk];
      remaining -= 1;
    }
  }
  return storageDump;
}

function fitBackupPayloadToMaxChars(
  payload: BackupPayload,
  maxChars: number = MAX_BACKUP_SERIALIZED_CHARS
): BackupPayload {
  const localData: Record<string, string> = { ...payload.localData };
  let candidate: BackupPayload = {
    ...payload,
    localData,
  };

  if (JSON.stringify(candidate).length <= maxChars) {
    return candidate;
  }

  if (candidate.bestReplay) {
    const replay = candidate.bestReplay;
    const baseWithoutReplay: BackupPayload = {
      ...candidate,
      bestReplay: null,
    };
    const boundedEvents = fitReplayEventsToSerializedLimit(
      replay.replayEvents,
      (events) =>
        JSON.stringify({
          ...baseWithoutReplay,
          bestReplay: { ...replay, replayEvents: events },
        }),
      maxChars
    );
    candidate = {
      ...baseWithoutReplay,
      bestReplay: boundedEvents.length > 0 ? { ...replay, replayEvents: boundedEvents } : null,
    };
    if (JSON.stringify(candidate).length <= maxChars) {
      return candidate;
    }
  }

  const dropOrder = Object.keys(localData).sort((a, b) => {
    const aDaily = a.startsWith('2048_daily_best_') ? 0 : 1;
    const bDaily = b.startsWith('2048_daily_best_') ? 0 : 1;
    return aDaily - bDaily || a.localeCompare(b);
  });
  for (const key of dropOrder) {
    if (JSON.stringify(candidate).length <= maxChars) break;
    delete localData[key];
  }

  if (JSON.stringify(candidate).length > maxChars && candidate.bestReplay !== null) {
    candidate = { ...candidate, bestReplay: null };
  }

  return candidate;
}

export function buildBackupPayload(
  settings: AppSettings,
  stats: PlayerStatsMap,
  achievements: UnlockedAchievementsMap,
  bestReplay: BestReplayRecord | null,
  modeStats?: Record<string, ModeStats>
): BackupPayload {
  const rawPayload: BackupPayload = {
    exportedAt: new Date().toISOString(),
    settings,
    stats,
    ...(modeStats && Object.keys(modeStats).length > 0 ? { modeStats } : {}),
    achievements,
    bestReplay,
    localData: collectBoundedLocalBackupData(),
  };

  return fitBackupPayloadToMaxChars(rawPayload, MAX_BACKUP_SERIALIZED_CHARS);
}

export function serializeBackupPayload(payload: BackupPayload): string {
  const pretty = JSON.stringify(payload, null, 2);
  if (pretty.length <= MAX_BACKUP_SERIALIZED_CHARS) {
    return pretty;
  }

  const compact = JSON.stringify(payload);
  if (compact.length <= MAX_BACKUP_SERIALIZED_CHARS) {
    return compact;
  }

  return JSON.stringify(fitBackupPayloadToMaxChars(payload, MAX_BACKUP_SERIALIZED_CHARS));
}
