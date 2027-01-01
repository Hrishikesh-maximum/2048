import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { computeKeyedDigestHex } from './auth.js';
import { DatabaseNotConfiguredError, getPool } from './db.js';
import {
  getQueryParam,
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from './http.js';
import { enforceDistributedRateLimit } from './rateLimit.js';
import { parseGridSize, parseMode } from './scoreValidation.js';

export type DuelSpawnMode =
  | 'progressive'
  | 'classic'
  | 'fibonacci'
  | 'arcade'
  | 'blitz'
  | 'maze';

export interface DuelRoomPlayer {
  id: string;
  name: string;
  score: number;
  biggestTile: number;
  moves: number;
  wins?: number;
  finished: boolean;
  left?: boolean;
  lastSeen: number;
}

export interface DuelRoomSnapshot {
  seed: string;
  round?: number;
  roundSeed?: string;
  lastRoundWinnerId?: string | null;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  status: 'waiting' | 'active' | 'finished';
  version?: number;
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  players: DuelRoomPlayer[];
}

interface DuelInternalPlayer extends DuelRoomPlayer {
  secretHash: string;
  lastSeq: number;
  wins: number;
}

interface DuelInternalRoom {
  seed: string;
  round: number;
  roundSeed: string;
  lastRoundWinnerId?: string | null;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  status: 'waiting' | 'active' | 'finished';
  version: number;
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  players: DuelInternalPlayer[];
}

interface QuickMatchQueueRecord {
  seed: string;
  playerId: string;
  updatedAt: number;
}

interface DuelRoomRow extends RowDataPacket {
  room_json: string;
}

interface DuelMutationRequest {
  seed: string;
  playerId: string;
  secretHash: string;
  legacySecretHash?: string;
  playerName: string | null;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  score: number;
  biggestTile: number;
  moves: number;
  finished: boolean;
  expectedRound?: number;
  action: 'join' | 'sync' | 'leave' | 'rematch';
  seq: number;
  now: number;
}

interface DuelMutationOutcome {
  httpStatus: 200 | 403 | 409;
  full?: boolean;
  configMismatch?: boolean;
  stale?: boolean;
  error?: string;
  room: DuelInternalRoom | null;
}

class DuelPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuelPersistenceError';
  }
}

const DUEL_ROOM_TTL_SEC = 3600;
const DUEL_ROOM_TTL_MS = DUEL_ROOM_TTL_SEC * 1000;
const QUICKMATCH_WAIT_TTL_MS = 35_000;
const MAX_LOCAL_ROOMS = 500;
const DUEL_REDIS_PREFIX = 'duel:2048:';
const QUICKMATCH_KEY_PREFIX = '__QM_';

const VALID_DUEL_MODES = new Set<string>([
  'progressive',
  'classic',
  'fibonacci',
  'arcade',
  'blitz',
  'maze',
]);

// Minimal Compare-And-Swap Lua scripts: all domain logic stays unified in TypeScript
const REDIS_CAS_SET_LUA = `
local curr = redis.call('GET', KEYS[1])
if (curr == false and ARGV[1] == '') or curr == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
  return 1
end
return 0
`;

const REDIS_CAS_DEL_LUA = `
local curr = redis.call('GET', KEYS[1])
if curr == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

const ensuredDuelPools = new WeakSet<object>();

const globalDuelStore = globalThis as unknown as {
  __game2048DuelRooms?: Map<string, DuelInternalRoom>;
  __game2048DuelQueues?: Map<string, QuickMatchQueueRecord>;
  __game2048DuelLocks?: Map<string, Promise<void>>;
};

function getLocalRoomMap(): Map<string, DuelInternalRoom> {
  if (!globalDuelStore.__game2048DuelRooms) {
    globalDuelStore.__game2048DuelRooms = new Map();
  }
  return globalDuelStore.__game2048DuelRooms;
}

function getLocalQueueMap(): Map<string, QuickMatchQueueRecord> {
  if (!globalDuelStore.__game2048DuelQueues) {
    globalDuelStore.__game2048DuelQueues = new Map();
  }
  return globalDuelStore.__game2048DuelQueues;
}

function getLockMap(): Map<string, Promise<void>> {
  if (!globalDuelStore.__game2048DuelLocks) {
    globalDuelStore.__game2048DuelLocks = new Map();
  }
  return globalDuelStore.__game2048DuelLocks;
}

async function withRoomLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const locks = getLockMap();
  const prev = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.catch(() => undefined).then(() => current);
  locks.set(key, chained);

  await prev.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (locks.get(key) === chained) {
      locks.delete(key);
    }
  }
}

function pruneLocalRooms(now: number): void {
  const map = getLocalRoomMap();
  if (map.size <= 100) return;
  for (const [k, room] of map.entries()) {
    if (now - room.updatedAt > DUEL_ROOM_TTL_MS) {
      map.delete(k);
    }
  }
  while (map.size >= MAX_LOCAL_ROOMS) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

function sanitizeDuelSeed(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleaned.length < 3 || cleaned.length > 24) return null;
  if (cleaned.startsWith('__')) return null;
  return cleaned;
}

function sanitizePlayerId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (cleaned.length < 6 || cleaned.length > 48) return null;
  return cleaned;
}

function sanitizePlayerSecret(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 16 || cleaned.length > 96) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(cleaned)) return null;
  return cleaned;
}

function hashSecret(secret: string): string {
  return computeKeyedDigestHex(secret);
}

function hashLegacySecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

function matchesPlayerSecret(storedHash: string, req: DuelMutationRequest): boolean {
  if (timingSafeEqualHex(storedHash, req.secretHash)) return true;
  if (req.legacySecretHash && timingSafeEqualHex(storedHash, req.legacySecretHash)) {
    return true;
  }
  return false;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function sanitizePlayerName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (code < 32 || (code >= 127 && code <= 159)) return false;
      if (
        (code >= 0x200b && code <= 0x200f) ||
        (code >= 0x2028 && code <= 0x202f) ||
        (code >= 0x2060 && code <= 0x206f) ||
        code === 0xfeff
      ) {
        return false;
      }
      return ch !== '<' && ch !== '>';
    })
    .join('')
    .trim()
    .slice(0, 32);
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeBoundedInt(raw: unknown, max: number, defaultValue = 0): number | null {
  if (raw === undefined || raw === null) return defaultValue;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const val = Math.floor(raw);
  if (val < 0 || val > max) return null;
  return val;
}

function computeStatus(players: DuelRoomPlayer[]): DuelRoomSnapshot['status'] {
  if (players.length < 2) return 'waiting';
  return players.every((p) => p.finished) ? 'finished' : 'active';
}

function buildRoundSeed(seed: string, round: number): string {
  return round <= 1 ? seed : `${seed}-R${round}`;
}

function toPublicSnapshot(room: DuelInternalRoom | null): DuelRoomSnapshot | null {
  if (!room) return null;
  return {
    seed: room.seed,
    round: room.round,
    roundSeed: room.roundSeed,
    ...(room.lastRoundWinnerId !== undefined
      ? { lastRoundWinnerId: room.lastRoundWinnerId }
      : {}),
    gridSize: room.gridSize,
    spawnMode: room.spawnMode,
    status: room.status,
    version: room.version,
    createdAt: room.createdAt,
    ...(room.startedAt !== undefined ? { startedAt: room.startedAt } : {}),
    updatedAt: room.updatedAt,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      biggestTile: p.biggestTile,
      moves: p.moves,
      wins: p.wins,
      finished: p.finished,
      ...(p.left === true ? { left: true } : {}),
      lastSeen: p.lastSeen,
    })),
  };
}

function normalizeInternalRoom(raw: unknown): DuelInternalRoom | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const seed = sanitizeDuelSeed(obj.seed);
  const gridSize = parseGridSize(obj.gridSize);
  const mode = parseMode(obj.spawnMode);
  if (!seed || !gridSize || !mode || !VALID_DUEL_MODES.has(mode)) return null;

  const rawPlayers = Array.isArray(obj.players) ? obj.players : [];
  const players: DuelInternalPlayer[] = [];
  for (const item of rawPlayers.slice(0, 2)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const p = item as Record<string, unknown>;
    const id = sanitizePlayerId(p.id);
    if (!id) continue;
    const secretHash =
      typeof p.secretHash === 'string' && /^[a-f0-9]{64}$/.test(p.secretHash)
        ? p.secretHash
        : '';
    players.push({
      id,
      secretHash,
      lastSeq: sanitizeBoundedInt(p.lastSeq, 1_000_000_000, 0) ?? 0,
      name: sanitizePlayerName(p.name) ?? 'Player',
      score: sanitizeBoundedInt(p.score, 100_000_000, 0) ?? 0,
      biggestTile: sanitizeBoundedInt(p.biggestTile, 134_217_728, 0) ?? 0,
      moves: sanitizeBoundedInt(p.moves, 200_000, 0) ?? 0,
      wins: sanitizeBoundedInt(p.wins, 10_000, 0) ?? 0,
      finished: p.finished === true,
      ...(p.left === true ? { left: true } : {}),
      lastSeen:
        typeof p.lastSeen === 'number' && Number.isFinite(p.lastSeen) ? p.lastSeen : Date.now(),
    });
  }

  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : createdAt;
  const startedAt =
    typeof obj.startedAt === 'number' && Number.isFinite(obj.startedAt)
      ? obj.startedAt
      : undefined;
  const version = sanitizeBoundedInt(obj.version, 1_000_000_000, 1) ?? 1;
  const round = sanitizeBoundedInt(obj.round, 10_000, 1) || 1;
  const roundSeed =
    typeof obj.roundSeed === 'string' && obj.roundSeed.length >= 3
      ? obj.roundSeed
      : buildRoundSeed(seed, round);
  const lastRoundWinnerId =
    obj.lastRoundWinnerId === null || typeof obj.lastRoundWinnerId === 'string'
      ? obj.lastRoundWinnerId
      : undefined;

  return {
    seed,
    round,
    roundSeed,
    ...(lastRoundWinnerId !== undefined ? { lastRoundWinnerId } : {}),
    gridSize,
    spawnMode: mode as DuelSpawnMode,
    status: computeStatus(players),
    version,
    createdAt,
    ...(startedAt !== undefined ? { startedAt } : {}),
    updatedAt,
    players,
  };
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token || typeof fetch !== 'function') return null;
  return { url, token };
}

function hasMySqlEnvConfig(): boolean {
  return Boolean(
    process.env.DATABASE_URL?.trim() ||
      process.env.MYSQL_URL?.trim() ||
      (process.env.DB_HOST?.trim() && process.env.DB_USER?.trim() && process.env.DB_PASSWORD !== undefined)
  );
}

async function ensureDuelMysqlTable(pool: Pool): Promise<void> {
  if (ensuredDuelPools.has(pool)) return;
  await pool.query(
    `CREATE TABLE IF NOT EXISTS duel_rooms (
       seed VARCHAR(36) NOT NULL PRIMARY KEY,
       room_json MEDIUMTEXT NOT NULL,
       updated_at BIGINT NOT NULL,
       INDEX idx_duel_updated (updated_at)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
  ensuredDuelPools.add(pool);
}

function applyRoomMutation(
  existingRoom: DuelInternalRoom | null,
  req: DuelMutationRequest
): DuelMutationOutcome {
  if (req.action === 'leave') {
    if (!existingRoom) {
      return { httpStatus: 200, room: null };
    }
    const target = existingRoom.players.find((p) => p.id === req.playerId);
    if (!target) {
      return { httpStatus: 200, room: existingRoom };
    }
    if (!matchesPlayerSecret(target.secretHash, req)) {
      return {
        httpStatus: 403,
        error: 'Unauthorized player credential for this duel slot.',
        room: existingRoom,
      };
    }
    if (
      (req.expectedRound !== undefined && req.expectedRound !== existingRoom.round) ||
      (req.expectedRound === undefined && existingRoom.round > 1)
    ) {
      return { httpStatus: 200, stale: true, room: existingRoom };
    }
    if (req.seq > 0 && target.lastSeq > 0 && req.seq < target.lastSeq) {
      return { httpStatus: 200, stale: true, room: existingRoom };
    }

    const nextPlayers: DuelInternalPlayer[] =
      existingRoom.status === 'waiting'
        ? existingRoom.players.filter((p) => p.id !== req.playerId)
        : existingRoom.players.map((p) =>
            p.id === req.playerId
              ? {
                  ...p,
                  secretHash: req.secretHash,
                  left: true,
                  finished: true,
                  lastSeen: req.now,
                  lastSeq: Math.max(p.lastSeq, req.seq),
                }
              : p
          );

    const updated: DuelInternalRoom = {
      ...existingRoom,
      status: computeStatus(nextPlayers),
      version: existingRoom.version + 1,
      updatedAt: req.now,
      players: nextPlayers,
    };
    return { httpStatus: 200, room: updated };
  }

  if (req.action === 'rematch') {
    if (!existingRoom) {
      return {
        httpStatus: 409,
        error: 'Duel room no longer exists.',
        room: null,
      };
    }
    const requester = existingRoom.players.find((p) => p.id === req.playerId);
    if (!requester || !matchesPlayerSecret(requester.secretHash, req)) {
      return {
        httpStatus: 403,
        error: 'Unauthorized player credential for rematch.',
        room: existingRoom,
      };
    }
    if (existingRoom.players.length < 2 || existingRoom.players.some((p) => p.left)) {
      return {
        httpStatus: 409,
        error: 'Both active players are required for a rematch.',
        room: existingRoom,
      };
    }
    // Idempotent check: if opponent already triggered rematch to next round, join smoothly without bumping twice
    if (
      req.expectedRound !== undefined &&
      req.expectedRound > 0 &&
      existingRoom.round > req.expectedRound
    ) {
      return { httpStatus: 200, room: existingRoom };
    }
    if (existingRoom.status !== 'finished') {
      return {
        httpStatus: 409,
        error: 'Finish the current round before starting a rematch.',
        room: existingRoom,
      };
    }

    const [p1, p2] = existingRoom.players;
    let roundWinnerId: string | null = 'tie';
    if (p1.score > p2.score) {
      roundWinnerId = p1.id;
    } else if (p2.score > p1.score) {
      roundWinnerId = p2.id;
    }

    const nextRound = existingRoom.round + 1;
    const baseTile = existingRoom.spawnMode === 'fibonacci' ? 1 : 2;
    const nextPlayers: DuelInternalPlayer[] = existingRoom.players.map((p) => ({
      ...p,
      ...(p.id === req.playerId ? { secretHash: req.secretHash } : {}),
      wins: p.wins + (p.id === roundWinnerId ? 1 : 0),
      score: 0,
      biggestTile: baseTile,
      moves: 0,
      finished: false,
      left: undefined,
      lastSeq: 0,
      lastSeen: req.now,
    }));

    return {
      httpStatus: 200,
      room: {
        ...existingRoom,
        round: nextRound,
        roundSeed: buildRoundSeed(existingRoom.seed, nextRound),
        lastRoundWinnerId: roundWinnerId,
        status: 'active',
        version: existingRoom.version + 1,
        startedAt: req.now,
        updatedAt: req.now,
        players: nextPlayers,
      },
    };
  }

  if (
    !existingRoom &&
    req.action === 'sync' &&
    req.expectedRound !== undefined &&
    req.expectedRound > 1
  ) {
    return { httpStatus: 200, stale: true, room: null };
  }

  if (
    existingRoom &&
    (existingRoom.gridSize !== req.gridSize || existingRoom.spawnMode !== req.spawnMode)
  ) {
    return {
      httpStatus: 409,
      configMismatch: true,
      error: `Duel room ${existingRoom.seed} uses ${existingRoom.gridSize}×${existingRoom.gridSize} ${existingRoom.spawnMode}.`,
      room: existingRoom,
    };
  }

  const room: DuelInternalRoom = existingRoom
    ? {
        ...existingRoom,
        players: existingRoom.players.map((p) => ({ ...p })),
      }
    : {
        seed: req.seed,
        round: 1,
        roundSeed: buildRoundSeed(req.seed, 1),
        gridSize: req.gridSize,
        spawnMode: req.spawnMode,
        status: 'waiting',
        version: 0,
        createdAt: req.now,
        updatedAt: req.now,
        players: [],
      };

  const existingIdx = room.players.findIndex((p) => p.id === req.playerId);
  const defaultLabel =
    existingIdx === 0 || (existingIdx === -1 && room.players.length === 0)
      ? 'Player 1'
      : 'Player 2';
  const playerName = req.playerName ?? defaultLabel;

  if (existingIdx === -1) {
    if (
      req.action === 'sync' &&
      existingRoom &&
      ((req.expectedRound !== undefined && req.expectedRound !== existingRoom.round) ||
        (req.expectedRound === undefined && existingRoom.round > 1))
    ) {
      return { httpStatus: 200, stale: true, room: existingRoom };
    }
    if (room.players.length >= 2) {
      return {
        httpStatus: 409,
        full: true,
        error: 'This duel room already has 2 players.',
        room,
      };
    }
    room.players.push({
      id: req.playerId,
      secretHash: req.secretHash,
      lastSeq: req.seq,
      name: playerName,
      score: req.score,
      biggestTile: req.biggestTile,
      moves: req.moves,
      wins: 0,
      finished: req.finished,
      lastSeen: req.now,
    });
  } else {
    const prev = room.players[existingIdx];
    if (!matchesPlayerSecret(prev.secretHash, req)) {
      return {
        httpStatus: 403,
        error: 'Unauthorized player credential for this duel slot.',
        room,
      };
    }
    if (
      req.action === 'sync' &&
      existingRoom &&
      ((req.expectedRound !== undefined && req.expectedRound !== existingRoom.round) ||
        (req.expectedRound === undefined && existingRoom.round > 1))
    ) {
      return { httpStatus: 200, stale: true, room: existingRoom };
    }
    if (req.seq > 0 && prev.lastSeq > 0 && req.seq < prev.lastSeq) {
      return { httpStatus: 200, stale: true, room };
    }
    // Reject same-round mulligans/reverts once a player has finished or scored
    const lockedFinished = prev.finished || Boolean(prev.left);
    room.players[existingIdx] = {
      ...prev,
      secretHash: req.secretHash,
      name: playerName,
      score: lockedFinished ? prev.score : Math.max(prev.score, req.score),
      biggestTile: lockedFinished
        ? prev.biggestTile
        : Math.max(prev.biggestTile, req.biggestTile),
      moves: lockedFinished ? prev.moves : Math.max(prev.moves, req.moves),
      finished: lockedFinished ? true : req.finished,
      left: prev.left,
      lastSeen: req.now,
      lastSeq: Math.max(prev.lastSeq, req.seq),
    };
  }

  room.version += 1;
  room.updatedAt = req.now;
  if (room.players.length < 2) {
    room.status = 'waiting';
  } else {
    if (room.startedAt === undefined) {
      room.startedAt = req.now;
    }
    room.status = computeStatus(room.players);
    if (room.status === 'finished') {
      const [p1, p2] = room.players;
      room.lastRoundWinnerId =
        p1.score > p2.score ? p1.id : p2.score > p1.score ? p2.id : 'tie';
    }
  }

  return { httpStatus: 200, room };
}

async function redisPipeline(commands: string[][]): Promise<Array<{ result?: unknown; error?: string }>> {
  const redis = getRedisCredentials();
  if (!redis) {
    throw new DuelPersistenceError('Redis not configured.');
  }
  let res: Response;
  try {
    res = await fetch(`${redis.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(1500),
    });
  } catch (err) {
    throw new DuelPersistenceError(
      err instanceof Error ? err.message : 'Redis request failed.'
    );
  }
  if (!res.ok) {
    throw new DuelPersistenceError(`Redis returned HTTP ${res.status}.`);
  }
  const results = (await res.json()) as Array<{ result?: unknown; error?: string }>;
  if (!Array.isArray(results)) {
    throw new DuelPersistenceError('Malformed Redis pipeline response.');
  }
  for (const item of results) {
    if (item?.error) {
      throw new DuelPersistenceError(item.error);
    }
  }
  return results;
}

async function readRoom(seed: string): Promise<DuelInternalRoom | null> {
  const now = Date.now();
  if (getRedisCredentials()) {
    const results = await redisPipeline([['GET', `${DUEL_REDIS_PREFIX}${seed}`]]);
    const raw = results[0]?.result;
    if (typeof raw !== 'string' || raw.length === 0) {
      getLocalRoomMap().delete(seed);
      return null;
    }
    const parsed = normalizeInternalRoom(JSON.parse(raw));
    if (!parsed || now - parsed.updatedAt > DUEL_ROOM_TTL_MS) {
      getLocalRoomMap().delete(seed);
      return null;
    }
    getLocalRoomMap().set(seed, parsed);
    return parsed;
  }

  if (hasMySqlEnvConfig()) {
    try {
      const pool = await getPool();
      await ensureDuelMysqlTable(pool);
      const [rows] = await pool.execute<DuelRoomRow[]>(
        'SELECT room_json FROM duel_rooms WHERE seed = ? LIMIT 1',
        [seed]
      );
      const raw = rows[0]?.room_json;
      if (!raw) return null;
      const parsed = normalizeInternalRoom(JSON.parse(raw));
      if (!parsed || now - parsed.updatedAt > DUEL_ROOM_TTL_MS) {
        return null;
      }
      return parsed;
    } catch (err) {
      if (!(err instanceof DatabaseNotConfiguredError)) {
        throw new DuelPersistenceError(
          err instanceof Error ? err.message : 'Database read failed.'
        );
      }
    }
  }

  const local = getLocalRoomMap().get(seed) ?? null;
  if (!local) return null;
  if (now - local.updatedAt > DUEL_ROOM_TTL_MS) {
    getLocalRoomMap().delete(seed);
    return null;
  }
  return local;
}

async function mutateRoomAtomically(req: DuelMutationRequest): Promise<DuelMutationOutcome> {
  if (getRedisCredentials()) {
    const key = `${DUEL_REDIS_PREFIX}${req.seed}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const getResults = await redisPipeline([['GET', key]]);
      const prevRaw = typeof getResults[0]?.result === 'string' ? getResults[0].result : '';
      const rawParsed = prevRaw.length > 0 ? normalizeInternalRoom(JSON.parse(prevRaw)) : null;
      const validExisting =
        rawParsed && req.now - rawParsed.updatedAt <= DUEL_ROOM_TTL_MS ? rawParsed : null;

      const outcome = applyRoomMutation(validExisting, req);
      if (outcome.httpStatus !== 200 || outcome.stale || !outcome.room) {
        return outcome;
      }

      const nextRaw = JSON.stringify(outcome.room);
      const casResults = await redisPipeline([
        ['EVAL', REDIS_CAS_SET_LUA, '1', key, prevRaw, nextRaw, String(DUEL_ROOM_TTL_SEC)],
      ]);
      if (Number(casResults[0]?.result) === 1) {
        pruneLocalRooms(req.now);
        getLocalRoomMap().set(req.seed, outcome.room);
        return outcome;
      }
    }
    throw new DuelPersistenceError('Concurrent update contention on duel room.');
  }

  if (hasMySqlEnvConfig()) {
    let conn: PoolConnection | null = null;
    try {
      const pool = await getPool();
      await ensureDuelMysqlTable(pool);
      conn = await pool.getConnection();
      await conn.beginTransaction();

      const [rows] = await conn.execute<DuelRoomRow[]>(
        'SELECT room_json FROM duel_rooms WHERE seed = ? LIMIT 1 FOR UPDATE',
        [req.seed]
      );
      const raw = rows[0]?.room_json;
      const parsed = raw ? normalizeInternalRoom(JSON.parse(raw)) : null;
      const validExisting =
        parsed && req.now - parsed.updatedAt <= DUEL_ROOM_TTL_MS ? parsed : null;

      const outcome = applyRoomMutation(validExisting, req);
      if (outcome.httpStatus !== 200 || outcome.stale || !outcome.room) {
        await conn.rollback();
        return outcome;
      }

      await conn.execute(
        `INSERT INTO duel_rooms (seed, room_json, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE room_json = VALUES(room_json), updated_at = VALUES(updated_at)`,
        [req.seed, JSON.stringify(outcome.room), req.now]
      );
      await conn.commit();
      pruneLocalRooms(req.now);
      getLocalRoomMap().set(req.seed, outcome.room);
      return outcome;
    } catch (err) {
      if (conn) {
        await conn.rollback().catch(() => undefined);
      }
      if (!(err instanceof DatabaseNotConfiguredError)) {
        throw new DuelPersistenceError(
          err instanceof Error ? err.message : 'Database duel write failed.'
        );
      }
    } finally {
      conn?.release();
    }
  }

  return withRoomLock(req.seed, async () => {
    const existing = getLocalRoomMap().get(req.seed) ?? null;
    const validExisting =
      existing && req.now - existing.updatedAt <= DUEL_ROOM_TTL_MS ? existing : null;
    const outcome = applyRoomMutation(validExisting, req);
    if (outcome.httpStatus === 200 && outcome.room && !outcome.stale) {
      pruneLocalRooms(req.now);
      getLocalRoomMap().set(req.seed, outcome.room);
    }
    return outcome;
  });
}

function generateQuickMatchSeed(): string {
  const bytes = randomBytes(3);
  const token = bytes.toString('hex').toUpperCase().slice(0, 5);
  return `QM-${token}`;
}

function parseQueueEntryRaw(
  raw: string,
  now: number
): QuickMatchQueueRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<QuickMatchQueueRecord>;
    if (
      parsed &&
      typeof parsed.seed === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.updatedAt === 'number' &&
      now - parsed.updatedAt <= QUICKMATCH_WAIT_TTL_MS
    ) {
      return parsed as QuickMatchQueueRecord;
    }
  } catch {
    return null;
  }
  return null;
}

async function readQueueEntryWithRaw(
  queueKey: string,
  now: number
): Promise<{ entry: QuickMatchQueueRecord | null; raw: string }> {
  if (getRedisCredentials()) {
    const res = await redisPipeline([['GET', `${DUEL_REDIS_PREFIX}q:${queueKey}`]]);
    const raw = typeof res[0]?.result === 'string' ? res[0].result : '';
    return { entry: parseQueueEntryRaw(raw, now), raw };
  }

  if (hasMySqlEnvConfig()) {
    const pool = await getPool();
    await ensureDuelMysqlTable(pool);
    const [rows] = await pool.execute<DuelRoomRow[]>(
      'SELECT room_json FROM duel_rooms WHERE seed = ? LIMIT 1',
      [queueKey]
    );
    const raw = rows[0]?.room_json ?? '';
    return { entry: parseQueueEntryRaw(raw, now), raw };
  }

  const local = getLocalQueueMap().get(queueKey) ?? null;
  if (!local) return { entry: null, raw: '' };
  const raw = JSON.stringify(local);
  if (now - local.updatedAt > QUICKMATCH_WAIT_TTL_MS) {
    getLocalQueueMap().delete(queueKey);
    return { entry: null, raw: '' };
  }
  return { entry: local, raw };
}

async function casSetQueueEntry(
  queueKey: string,
  expectedRaw: string,
  entry: QuickMatchQueueRecord
): Promise<boolean> {
  const nextRaw = JSON.stringify(entry);
  if (getRedisCredentials()) {
    const redisKey = `${DUEL_REDIS_PREFIX}q:${queueKey}`;
    const res = await redisPipeline([
      ['EVAL', REDIS_CAS_SET_LUA, '1', redisKey, expectedRaw, nextRaw, '40'],
    ]);
    return Number(res[0]?.result) === 1;
  }

  if (hasMySqlEnvConfig()) {
    let conn: PoolConnection | null = null;
    try {
      const pool = await getPool();
      await ensureDuelMysqlTable(pool);
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [rows] = await conn.execute<DuelRoomRow[]>(
        'SELECT room_json FROM duel_rooms WHERE seed = ? LIMIT 1 FOR UPDATE',
        [queueKey]
      );
      const currRaw = rows[0]?.room_json ?? '';
      if (currRaw !== expectedRaw) {
        await conn.rollback();
        return false;
      }
      await conn.execute(
        `INSERT INTO duel_rooms (seed, room_json, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE room_json = VALUES(room_json), updated_at = VALUES(updated_at)`,
        [queueKey, nextRaw, entry.updatedAt]
      );
      await conn.commit();
      return true;
    } catch (err) {
      if (conn) await conn.rollback().catch(() => undefined);
      throw err;
    } finally {
      conn?.release();
    }
  }

  const local = getLocalQueueMap().get(queueKey) ?? null;
  const currRaw = local ? JSON.stringify(local) : '';
  if (currRaw !== expectedRaw) return false;
  getLocalQueueMap().set(queueKey, entry);
  return true;
}

async function casDeleteQueueEntry(queueKey: string, expectedRaw: string): Promise<boolean> {
  if (!expectedRaw) return false;
  if (getRedisCredentials()) {
    const redisKey = `${DUEL_REDIS_PREFIX}q:${queueKey}`;
    const res = await redisPipeline([['EVAL', REDIS_CAS_DEL_LUA, '1', redisKey, expectedRaw]]);
    return Number(res[0]?.result) === 1;
  }

  if (hasMySqlEnvConfig()) {
    let conn: PoolConnection | null = null;
    try {
      const pool = await getPool();
      await ensureDuelMysqlTable(pool);
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [rows] = await conn.execute<DuelRoomRow[]>(
        'SELECT room_json FROM duel_rooms WHERE seed = ? LIMIT 1 FOR UPDATE',
        [queueKey]
      );
      const currRaw = rows[0]?.room_json ?? '';
      if (currRaw !== expectedRaw) {
        await conn.rollback();
        return false;
      }
      await conn.execute('DELETE FROM duel_rooms WHERE seed = ?', [queueKey]);
      await conn.commit();
      return true;
    } catch (err) {
      if (conn) await conn.rollback().catch(() => undefined);
      throw err;
    } finally {
      conn?.release();
    }
  }

  const local = getLocalQueueMap().get(queueKey) ?? null;
  const currRaw = local ? JSON.stringify(local) : '';
  if (currRaw !== expectedRaw) return false;
  getLocalQueueMap().delete(queueKey);
  return true;
}

async function refreshQuickMatchQueueEntry(room: DuelInternalRoom, now: number): Promise<void> {
  if (!room.seed.startsWith('QM-') || room.status !== 'waiting' || room.players.length !== 1) {
    return;
  }
  const waiter = room.players[0];
  if (now - waiter.lastSeen > QUICKMATCH_WAIT_TTL_MS) {
    return;
  }
  const queueKey = `${QUICKMATCH_KEY_PREFIX}${room.gridSize}_${room.spawnMode}`;
  await withRoomLock(queueKey, async () => {
    const { entry, raw } = await readQueueEntryWithRaw(queueKey, now);
    if (!entry || entry.seed === room.seed) {
      await casSetQueueEntry(queueKey, raw, {
        seed: room.seed,
        playerId: waiter.id,
        updatedAt: now,
      });
    }
  });
}

async function performQuickMatch(params: {
  playerId: string;
  secretHash: string;
  legacySecretHash?: string;
  playerName: string | null;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  now: number;
}): Promise<DuelMutationOutcome> {
  const queueKey = `${QUICKMATCH_KEY_PREFIX}${params.gridSize}_${params.spawnMode}`;
  return withRoomLock(queueKey, async () => {
    let lastCreated: DuelMutationOutcome | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { entry: candidate, raw: prevRaw } = await readQueueEntryWithRaw(queueKey, params.now);
      if (candidate && candidate.playerId !== params.playerId) {
        // Atomically claim the queue entry before joining so concurrent matchers don't collide
        const claimed = await casDeleteQueueEntry(queueKey, prevRaw);
        if (!claimed) {
          continue;
        }
        const existing = await readRoom(candidate.seed);
        if (
          existing &&
          existing.status === 'waiting' &&
          existing.players.length === 1 &&
          params.now - existing.players[0].lastSeen <= QUICKMATCH_WAIT_TTL_MS
        ) {
          const joined = await mutateRoomAtomically({
            seed: candidate.seed,
            playerId: params.playerId,
            secretHash: params.secretHash,
            legacySecretHash: params.legacySecretHash,
            playerName: params.playerName,
            gridSize: params.gridSize,
            spawnMode: params.spawnMode,
            score: 0,
            biggestTile: params.spawnMode === 'fibonacci' ? 1 : 2,
            moves: 0,
            finished: false,
            action: 'join',
            seq: 1,
            now: params.now,
          });
          if (joined.httpStatus === 200) {
            return joined;
          }
        }
        continue;
      }

      const freshSeed =
        candidate && candidate.playerId === params.playerId
          ? candidate.seed
          : generateQuickMatchSeed();
      const created = await mutateRoomAtomically({
        seed: freshSeed,
        playerId: params.playerId,
        secretHash: params.secretHash,
        legacySecretHash: params.legacySecretHash,
        playerName: params.playerName,
        gridSize: params.gridSize,
        spawnMode: params.spawnMode,
        score: 0,
        biggestTile: params.spawnMode === 'fibonacci' ? 1 : 2,
        moves: 0,
        finished: false,
        action: 'join',
        seq: 1,
        now: params.now,
      });
      if (created.httpStatus !== 200 || created.room?.status !== 'waiting') {
        return created;
      }
      lastCreated = created;

      let enqueued = false;
      try {
        enqueued = await casSetQueueEntry(queueKey, prevRaw, {
          seed: freshSeed,
          playerId: params.playerId,
          updatedAt: params.now,
        });
      } catch {
        // Room creation already committed; do not report a failed match on queue write error
        return created;
      }
      if (enqueued) {
        return created;
      }
      // Another player just enqueued concurrently; leave our solo room and retry matching them
      await mutateRoomAtomically({
        seed: freshSeed,
        playerId: params.playerId,
        secretHash: params.secretHash,
        legacySecretHash: params.legacySecretHash,
        playerName: params.playerName,
        gridSize: params.gridSize,
        spawnMode: params.spawnMode,
        score: 0,
        biggestTile: params.spawnMode === 'fibonacci' ? 1 : 2,
        moves: 0,
        finished: false,
        action: 'leave',
        seq: 2,
        now: params.now,
      }).catch(() => undefined);
    }

    if (lastCreated) {
      return lastCreated;
    }
    throw new DuelPersistenceError('Unable to coordinate quick match queue.');
  });
}

export async function handleDuelRoomRequest(
  req: IncomingMessage,
  res: ServerResponse,
  rawDuelParam: string
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    if (!(await enforceDistributedRateLimit(req, res, 'duel-get', 240, 60_000))) return;

    const seed = sanitizeDuelSeed(rawDuelParam);
    if (!seed) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel room seed.' });
      return;
    }

    try {
      const room = await readRoom(seed);
      if (room) {
        await refreshQuickMatchQueueEntry(room, Date.now()).catch(() => undefined);
      }
      sendJson(res, 200, { ok: true, room: toPublicSnapshot(room) });
    } catch (err) {
      if (err instanceof DuelPersistenceError) {
        sendJson(res, 503, { ok: false, error: 'Duel room store temporarily unavailable.' });
        return;
      }
      throw err;
    }
    return;
  }

  if (req.method === 'POST') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'duel-post', 240, 60_000))) return;

    let body: {
      seed?: unknown;
      playerId?: unknown;
      playerSecret?: unknown;
      playerName?: unknown;
      gridSize?: unknown;
      spawnMode?: unknown;
      score?: unknown;
      biggestTile?: unknown;
      moves?: unknown;
      finished?: unknown;
      expectedRound?: unknown;
      action?: unknown;
      seq?: unknown;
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

    const action =
      body.action === 'join' ||
      body.action === 'leave' ||
      body.action === 'sync' ||
      body.action === 'rematch' ||
      body.action === 'quickmatch'
        ? body.action
        : 'sync';

    const playerId = sanitizePlayerId(body.playerId ?? getQueryParam(req, 'playerId'));
    const playerSecret = sanitizePlayerSecret(body.playerSecret);
    if (!playerId || !playerSecret) {
      sendJson(res, 400, { ok: false, error: 'Missing valid player credentials.' });
      return;
    }

    const gridSize = parseGridSize(body.gridSize ?? 4);
    const parsedMode = parseMode(body.spawnMode ?? 'progressive');
    if (!gridSize || !parsedMode || !VALID_DUEL_MODES.has(parsedMode)) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel board configuration.' });
      return;
    }

    try {
      const secretHash = hashSecret(playerSecret);
      const legacySecretHash = hashLegacySecret(playerSecret);
      if (action === 'quickmatch') {
        const outcome = await performQuickMatch({
          playerId,
          secretHash,
          legacySecretHash,
          playerName: sanitizePlayerName(body.playerName),
          gridSize,
          spawnMode: parsedMode as DuelSpawnMode,
          now: Date.now(),
        });
        const publicRoom = toPublicSnapshot(outcome.room);
        if (outcome.httpStatus !== 200) {
          sendJson(res, outcome.httpStatus, {
            ok: false,
            error: outcome.error || 'Unable to match right now.',
            room: publicRoom,
          });
          return;
        }
        sendJson(res, 200, { ok: true, room: publicRoom });
        return;
      }

      const seed = sanitizeDuelSeed(body.seed ?? (rawDuelParam !== '1' ? rawDuelParam : null));
      if (!seed) {
        sendJson(res, 400, { ok: false, error: 'Missing valid duel seed.' });
        return;
      }

      const score = sanitizeBoundedInt(body.score, 100_000_000, 0);
      const biggestTile = sanitizeBoundedInt(body.biggestTile, 134_217_728, 0);
      const moves = sanitizeBoundedInt(body.moves, 200_000, 0);
      const seq = sanitizeBoundedInt(body.seq, 1_000_000_000, 0);
      const expectedRound =
        body.expectedRound === undefined || body.expectedRound === null
          ? undefined
          : sanitizeBoundedInt(body.expectedRound, 10_000, 1);

      if (
        score === null ||
        biggestTile === null ||
        moves === null ||
        seq === null ||
        expectedRound === null ||
        (expectedRound !== undefined && expectedRound < 1)
      ) {
        sendJson(res, 400, { ok: false, error: 'Invalid duel score telemetry.' });
        return;
      }

      const now = Date.now();
      const outcome = await mutateRoomAtomically({
        seed,
        playerId,
        secretHash,
        legacySecretHash,
        playerName: sanitizePlayerName(body.playerName),
        gridSize,
        spawnMode: parsedMode as DuelSpawnMode,
        score,
        biggestTile,
        moves,
        finished: body.finished === true,
        ...(expectedRound !== undefined ? { expectedRound } : {}),
        action,
        seq,
        now,
      });

      if (action === 'leave' && outcome.httpStatus === 200 && (!outcome.room || outcome.room.players.length === 0)) {
        const queueKey = `${QUICKMATCH_KEY_PREFIX}${gridSize}_${parsedMode}`;
        await withRoomLock(queueKey, async () => {
          const { entry, raw } = await readQueueEntryWithRaw(queueKey, now);
          if (entry && entry.seed === seed) {
            await casDeleteQueueEntry(queueKey, raw);
          }
        }).catch(() => undefined);
      } else if (
        (action === 'sync' || action === 'join') &&
        outcome.httpStatus === 200 &&
        !outcome.stale &&
        outcome.room
      ) {
        await refreshQuickMatchQueueEntry(outcome.room, now).catch(() => undefined);
      }

      const publicRoom = toPublicSnapshot(outcome.room);
      if (outcome.httpStatus !== 200) {
        sendJson(res, outcome.httpStatus, {
          ok: false,
          ...(outcome.full ? { full: true } : {}),
          ...(outcome.configMismatch ? { configMismatch: true } : {}),
          error: outcome.error || 'Duel room request rejected.',
          room: publicRoom,
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        ...(outcome.stale ? { stale: true } : {}),
        room: publicRoom,
      });
    } catch (err) {
      if (err instanceof DuelPersistenceError) {
        sendJson(res, 503, { ok: false, error: 'Failed to persist duel room update.' });
        return;
      }
      throw err;
    }
    return;
  }

  methodNotAllowed(res, ['GET', 'POST']);
}
