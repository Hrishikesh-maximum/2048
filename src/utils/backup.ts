import type {
  BestReplayRecord,
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  ReplayEvent,
  SpawnMode,
} from '../types/game';
import { advanceReplayCheckpoint } from './replayFrames';

export const STORAGE_KEY_BEST_REPLAY = '2048_best_replay';
export const MAX_BACKUP_SERIALIZED_CHARS = 512 * 1024;
const MAX_REPLAY_EVENT_COUNT = 1500;

export function fitReplayEventsToSerializedLimit<T>(
  events: T[],
  buildSerialized: (slicedEvents: T[]) => string,
  maxChars: number = MAX_BACKUP_SERIALIZED_CHARS
): T[] {
  const capped = events.slice(-MAX_REPLAY_EVENT_COUNT);
  if (capped.length === 0) return [];
  if (buildSerialized(capped).length <= maxChars) {
    return capped;
  }
  if (buildSerialized([]).length > maxChars) {
    return [];
  }

  let lo = 0;
  let hi = capped.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = capped.slice(capped.length - mid);
    if (buildSerialized(candidate).length <= maxChars) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? capped.slice(capped.length - lo) : [];
}

const VALID_GRID_SIZES = new Set<number>([4, 5, 6]);
const VALID_SPAWN_MODES = new Set<string>([
  'progressive',
  'classic',
  'fibonacci',
  'arcade',
  'blitz',
  'maze',
]);
const VALID_DIRS = new Set<Direction>(['UP', 'DOWN', 'LEFT', 'RIGHT']);
const VALID_POWERUPS = new Set(['hammer', 'swap', 'freeze']);

export const EXTRA_BEST_KEY_PATTERN =
  /^(2048_best_score_(?:4|5|6)(?:_classic)?|2048_(?:fib|arcade|blitz|maze)_best_(?:4|5|6)|2048_daily_best_\d{4}-\d{2}-\d{2})$/;

function sanitizeTileSnapshot(raw: unknown, gridSize: GridSize): CompactTileSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.v !== 'number' ||
    !Number.isFinite(obj.v) ||
    obj.v < 1 ||
    obj.v > 134_217_728 ||
    typeof obj.r !== 'number' ||
    !Number.isInteger(obj.r) ||
    obj.r < 0 ||
    obj.r >= gridSize ||
    typeof obj.c !== 'number' ||
    !Number.isInteger(obj.c) ||
    obj.c < 0 ||
    obj.c >= gridSize
  ) {
    return null;
  }
  return {
    v: Math.floor(obj.v),
    r: obj.r,
    c: obj.c,
    ...(obj.f === 1 ? { f: 1 as const } : {}),
    ...(obj.m === 2 ? { m: 2 as const } : {}),
  };
}

function sanitizeBlockedCells(raw: unknown, gridSize: GridSize): GridCell[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cells: GridCell[] = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.row === 'number' &&
      Number.isInteger(obj.row) &&
      obj.row >= 0 &&
      obj.row < gridSize &&
      typeof obj.col === 'number' &&
      Number.isInteger(obj.col) &&
      obj.col >= 0 &&
      obj.col < gridSize
    ) {
      cells.push({ row: obj.row, col: obj.col });
    }
  }
  return cells.length > 0 ? cells : undefined;
}

function sanitizeReplayEvents(raw: unknown, gridSize: GridSize): ReplayEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: ReplayEvent[] = [];
  for (const item of raw.slice(-1500)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const scoreAfter =
      typeof obj.scoreAfter === 'number' && Number.isFinite(obj.scoreAfter) && obj.scoreAfter >= 0
        ? Math.min(100_000_000, Math.floor(obj.scoreAfter))
        : 0;

    if (obj.kind === 'move' && typeof obj.dir === 'string' && VALID_DIRS.has(obj.dir as Direction)) {
      const spawn = obj.spawn ? sanitizeTileSnapshot(obj.spawn, gridSize) : null;
      events.push({
        kind: 'move',
        dir: obj.dir as Direction,
        ...(spawn ? { spawn } : {}),
        scoreAfter,
      });
    } else if (
      obj.kind === 'powerup' &&
      typeof obj.type === 'string' &&
      VALID_POWERUPS.has(obj.type) &&
      Array.isArray(obj.tilesAfter)
    ) {
      const tilesAfter = obj.tilesAfter
        .slice(0, 36)
        .map((t) => sanitizeTileSnapshot(t, gridSize))
        .filter((t): t is CompactTileSnapshot => Boolean(t));
      events.push({
        kind: 'powerup',
        type: obj.type as 'hammer' | 'swap' | 'freeze',
        tilesAfter,
        scoreAfter,
      });
    }
  }
  return events;
}

export function stripDangerousKeys(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    throw new Error('DEPTH_LIMIT');
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean;
}

export function sanitizeReplayRecord(raw: unknown): BestReplayRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rep = raw as Partial<BestReplayRecord>;
  if (
    !VALID_GRID_SIZES.has(Number(rep.gridSize)) ||
    !VALID_SPAWN_MODES.has(String(rep.spawnMode)) ||
    !Array.isArray(rep.initialTiles) ||
    !Array.isArray(rep.replayEvents) ||
    typeof rep.score !== 'number' ||
    !Number.isFinite(rep.score) ||
    rep.score < 0
  ) {
    return null;
  }

  const gridSize = Number(rep.gridSize) as GridSize;
  const initialTiles = rep.initialTiles
    .slice(0, 36)
    .map((t) => sanitizeTileSnapshot(t, gridSize))
    .filter((t): t is CompactTileSnapshot => Boolean(t));
  if (initialTiles.length === 0) return null;

  const replayEvents = sanitizeReplayEvents(rep.replayEvents, gridSize);

  return {
    score: Math.min(100_000_000, Math.floor(Math.max(0, rep.score))),
    biggestTile:
      typeof rep.biggestTile === 'number' && Number.isFinite(rep.biggestTile)
        ? Math.min(134_217_728, Math.max(1, Math.floor(rep.biggestTile)))
        : 2,
    moves:
      typeof rep.moves === 'number' && Number.isFinite(rep.moves) && rep.moves >= 0
        ? Math.min(1_000_000, Math.floor(rep.moves))
        : 0,
    timerSeconds:
      typeof rep.timerSeconds === 'number' &&
      Number.isFinite(rep.timerSeconds) &&
      rep.timerSeconds >= 0
        ? Math.min(1_000_000, Math.floor(rep.timerSeconds))
        : 0,
    gridSize,
    spawnMode: rep.spawnMode as SpawnMode,
    blockedCells: sanitizeBlockedCells(rep.blockedCells, gridSize),
    initialTiles,
    ...(typeof rep.initialScore === 'number' &&
    Number.isFinite(rep.initialScore) &&
    rep.initialScore >= 0
      ? { initialScore: Math.min(100_000_000, Math.floor(rep.initialScore)) }
      : {}),
    ...(typeof rep.truncatedMoves === 'number' &&
    Number.isInteger(rep.truncatedMoves) &&
    rep.truncatedMoves > 0
      ? { truncatedMoves: Math.min(1_000_000, rep.truncatedMoves) }
      : {}),
    replayEvents,
    recordedAt:
      typeof rep.recordedAt === 'string' && rep.recordedAt.length <= 40
        ? rep.recordedAt
        : new Date().toISOString(),
    ...(typeof rep.ownerUserId === 'number' && Number.isInteger(rep.ownerUserId) && rep.ownerUserId > 0
      ? { ownerUserId: rep.ownerUserId }
      : {}),
  };
}

export function collectExtraModeBests(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !EXTRA_BEST_KEY_PATTERN.test(key)) continue;
      const val = Number.parseInt(localStorage.getItem(key) || '0', 10);
      if (Number.isFinite(val) && val > 0) {
        out[key] = Math.min(val, 100_000_000);
      }
    }
  } catch {
    // ignore storage errors
  }
  return out;
}

export function applyMergedExtraBests(extraBests: Record<string, number>): void {
  try {
    for (const [key, val] of Object.entries(extraBests)) {
      if (!EXTRA_BEST_KEY_PATTERN.test(key)) continue;
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
      const current = Number.parseInt(localStorage.getItem(key) || '0', 10) || 0;
      if (val > current) {
        localStorage.setItem(key, String(Math.floor(Math.min(val, 100_000_000))));
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getBestReplayKey(gridSize: GridSize, spawnMode: SpawnMode): string {
  return `${STORAGE_KEY_BEST_REPLAY}_${gridSize}_${spawnMode}`;
}

function readReplayFromKey(storageKey: string): BestReplayRecord | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw || raw.length > MAX_BACKUP_SERIALIZED_CHARS) return null;
    const sanitized = stripDangerousKeys(JSON.parse(raw));
    return sanitizeReplayRecord(sanitized);
  } catch {
    return null;
  }
}

function pickHigherScoreReplay(
  a: BestReplayRecord | null,
  b: BestReplayRecord | null
): BestReplayRecord | null {
  if (!a) return b;
  if (!b) return a;
  return a.score >= b.score ? a : b;
}

export function loadBestReplay(
  gridSize?: GridSize,
  spawnMode?: SpawnMode
): BestReplayRecord | null {
  if (gridSize && spawnMode) {
    const modeReplay = readReplayFromKey(getBestReplayKey(gridSize, spawnMode));
    const globalReplay = readReplayFromKey(STORAGE_KEY_BEST_REPLAY);
    const matchingGlobal =
      globalReplay &&
      globalReplay.gridSize === gridSize &&
      globalReplay.spawnMode === spawnMode
        ? globalReplay
        : null;
    return pickHigherScoreReplay(modeReplay, matchingGlobal);
  }
  return readReplayFromKey(STORAGE_KEY_BEST_REPLAY);
}

export function maybeSaveBestReplay(candidate: BestReplayRecord): BestReplayRecord | null {
  if (candidate.score <= 0 || candidate.replayEvents.length === 0) return loadBestReplay();
  const existingGlobal = readReplayFromKey(STORAGE_KEY_BEST_REPLAY);
  const modeKey = getBestReplayKey(candidate.gridSize, candidate.spawnMode);
  const existingMode = readReplayFromKey(modeKey);

  const matchingGlobal =
    existingGlobal &&
    existingGlobal.gridSize === candidate.gridSize &&
    existingGlobal.spawnMode === candidate.spawnMode
      ? existingGlobal
      : null;
  const baselineMode = pickHigherScoreReplay(existingMode, matchingGlobal);
  const beatsMode = !baselineMode || candidate.score > baselineMode.score;
  const beatsGlobal = !existingGlobal || candidate.score > existingGlobal.score;

  if (!beatsMode && !beatsGlobal) {
    if (matchingGlobal && (!existingMode || matchingGlobal.score > existingMode.score)) {
      try {
        localStorage.setItem(modeKey, JSON.stringify(matchingGlobal));
      } catch {
        // ignore quota errors
      }
    }
    return existingGlobal;
  }

  let baseRecord: BestReplayRecord = candidate;
  if (candidate.replayEvents.length > MAX_REPLAY_EVENT_COUNT) {
    const excess = candidate.replayEvents.length - MAX_REPLAY_EVENT_COUNT;
    const ck = advanceReplayCheckpoint(
      candidate.initialTiles,
      candidate.replayEvents,
      excess,
      candidate.gridSize,
      candidate.spawnMode,
      candidate.blockedCells ?? [],
      candidate.initialScore ?? 0,
      candidate.truncatedMoves ?? 0
    );
    baseRecord = {
      ...candidate,
      initialTiles: ck.initialTiles,
      initialScore: ck.initialScore,
      truncatedMoves: ck.truncatedMoves,
      replayEvents: ck.replayEvents,
    };
  }

  // Account for possible 36-tile checkpoint initialTiles growth when fitting within 512 KB
  const maxCheckpointOverhead = 2048;
  const boundedEvents = fitReplayEventsToSerializedLimit(
    baseRecord.replayEvents,
    (events) =>
      JSON.stringify({
        ...baseRecord,
        replayEvents: events,
        initialScore: baseRecord.score,
        truncatedMoves: baseRecord.moves,
      }),
    Math.max(0, MAX_BACKUP_SERIALIZED_CHARS - maxCheckpointOverhead)
  );
  if (boundedEvents.length === 0) {
    return existingGlobal;
  }

  let trimmed: BestReplayRecord;
  if (boundedEvents.length < baseRecord.replayEvents.length) {
    const drop = baseRecord.replayEvents.length - boundedEvents.length;
    const ck = advanceReplayCheckpoint(
      baseRecord.initialTiles,
      baseRecord.replayEvents,
      drop,
      baseRecord.gridSize,
      baseRecord.spawnMode,
      baseRecord.blockedCells ?? [],
      baseRecord.initialScore ?? 0,
      baseRecord.truncatedMoves ?? 0
    );
    trimmed = {
      ...baseRecord,
      initialTiles: ck.initialTiles,
      initialScore: ck.initialScore,
      truncatedMoves: ck.truncatedMoves,
      replayEvents: ck.replayEvents,
    };
  } else {
    trimmed = baseRecord;
  }

  const serialized = JSON.stringify(trimmed);
  if (serialized.length > MAX_BACKUP_SERIALIZED_CHARS) {
    return existingGlobal;
  }

  if (beatsGlobal) {
    if (existingGlobal) {
      const existingGlobalModeKey = getBestReplayKey(
        existingGlobal.gridSize,
        existingGlobal.spawnMode
      );
      const existingGlobalMode =
        existingGlobalModeKey === modeKey
          ? existingMode
          : readReplayFromKey(existingGlobalModeKey);
      if (!existingGlobalMode || existingGlobal.score > existingGlobalMode.score) {
        try {
          localStorage.setItem(existingGlobalModeKey, JSON.stringify(existingGlobal));
        } catch {
          // ignore quota errors
        }
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY_BEST_REPLAY, serialized);
    } catch {
      // ignore quota errors
    }
  }
  if (beatsMode) {
    try {
      localStorage.setItem(modeKey, serialized);
    } catch {
      // ignore quota errors
    }
  }
  return beatsGlobal ? trimmed : existingGlobal;
}

export function clearBestReplay(): void {
  try {
    const toRemove: string[] = [STORAGE_KEY_BEST_REPLAY];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${STORAGE_KEY_BEST_REPLAY}_`)) {
        toRemove.push(key);
      }
    }
    toRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}
