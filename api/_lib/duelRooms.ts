import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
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
  finished: boolean;
  left?: boolean;
  lastSeen: number;
}

export interface DuelRoomSnapshot {
  seed: string;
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
}

interface DuelInternalRoom {
  seed: string;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  status: 'waiting' | 'active' | 'finished';
  version: number;
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  players: DuelInternalPlayer[];
}

interface DuelMutationRequest {
  seed: string;
  playerId: string;
  secretHash: string;
  playerName: string | null;
  gridSize: 4 | 5 | 6;
  spawnMode: DuelSpawnMode;
  score: number;
  biggestTile: number;
  moves: number;
  finished: boolean;
  action: 'join' | 'sync' | 'leave';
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
const MAX_LOCAL_ROOMS = 500;
const DUEL_REDIS_PREFIX = 'duel:2048:';

const VALID_DUEL_MODES = new Set<string>([
  'progressive',
  'classic',
  'fibonacci',
  'arcade',
  'blitz',
  'maze',
]);

const globalDuelStore = globalThis as unknown as {
  __game2048DuelRooms?: Map<string, DuelInternalRoom>;
  __game2048DuelLocks?: Map<string, Promise<void>>;
};

function getLocalRoomMap(): Map<string, DuelInternalRoom> {
  if (!globalDuelStore.__game2048DuelRooms) {
    globalDuelStore.__game2048DuelRooms = new Map();
  }
  return globalDuelStore.__game2048DuelRooms;
}

function getLockMap(): Map<string, Promise<void>> {
  if (!globalDuelStore.__game2048DuelLocks) {
    globalDuelStore.__game2048DuelLocks = new Map();
  }
  return globalDuelStore.__game2048DuelLocks;
}

async function withRoomLock<T>(seed: string, task: () => Promise<T>): Promise<T> {
  const locks = getLockMap();
  const prev = locks.get(seed) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.catch(() => undefined).then(() => current);
  locks.set(seed, chained);

  await prev.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (locks.get(seed) === chained) {
      locks.delete(seed);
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
  if (cleaned.length < 12 || cleaned.length > 96) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(cleaned)) return null;
  return cleaned;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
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

function toPublicSnapshot(room: DuelInternalRoom | null): DuelRoomSnapshot | null {
  if (!room) return null;
  return {
    seed: room.seed,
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

  return {
    seed,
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
    if (!timingSafeEqualHex(target.secretHash, req.secretHash)) {
      return {
        httpStatus: 403,
        error: 'Unauthorized player credential for this duel slot.',
        room: existingRoom,
      };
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
      finished: req.finished,
      lastSeen: req.now,
    });
  } else {
    const prev = room.players[existingIdx];
    if (!timingSafeEqualHex(prev.secretHash, req.secretHash)) {
      return {
        httpStatus: 403,
        error: 'Unauthorized player credential for this duel slot.',
        room,
      };
    }
    if (req.seq > 0 && prev.lastSeq > 0 && req.seq < prev.lastSeq) {
      return { httpStatus: 200, stale: true, room };
    }
    room.players[existingIdx] = {
      ...prev,
      name: playerName,
      score: req.score,
      biggestTile: req.biggestTile,
      moves: req.moves,
      finished: prev.left ? true : req.finished,
      left: undefined,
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
  }

  return { httpStatus: 200, room };
}

// Atomic Redis Lua script performing single-round-trip GET -> validate/update -> SET EX
const DUEL_MUTATE_LUA = `
local raw = redis.call('GET', KEYS[1])
local req = cjson.decode(ARGV[1])
local ttl = tonumber(ARGV[2])
local room = nil
if raw and raw ~= false and #raw > 0 then
  room = cjson.decode(raw)
end

local function computeStatus(players)
  if #players < 2 then return 'waiting' end
  for i = 1, #players do
    if not players[i].finished then return 'active' end
  end
  return 'finished'
end

local function findPlayer(players, pid)
  for i = 1, #players do
    if players[i].id == pid then return i end
  end
  return nil
end

if req.action == 'leave' then
  if not room then
    return cjson.encode({ httpStatus = 200, room = cjson.null })
  end
  local idx = findPlayer(room.players, req.playerId)
  if not idx then
    return cjson.encode({ httpStatus = 200, room = room })
  end
  local prev = room.players[idx]
  if prev.secretHash ~= req.secretHash then
    return cjson.encode({ httpStatus = 403, error = 'Unauthorized player credential for this duel slot.', room = room })
  end
  if req.seq > 0 and prev.lastSeq and prev.lastSeq > 0 and req.seq < prev.lastSeq then
    return cjson.encode({ httpStatus = 200, stale = true, room = room })
  end
  if room.status == 'waiting' then
    table.remove(room.players, idx)
  else
    prev.left = true
    prev.finished = true
    prev.lastSeen = req.now
    prev.lastSeq = math.max(prev.lastSeq or 0, req.seq)
  end
  room.status = computeStatus(room.players)
  room.version = (room.version or 1) + 1
  room.updatedAt = req.now
  local encoded = cjson.encode(room)
  redis.call('SET', KEYS[1], encoded, 'EX', ttl)
  return cjson.encode({ httpStatus = 200, room = room })
end

if room and (room.gridSize ~= req.gridSize or room.spawnMode ~= req.spawnMode) then
  return cjson.encode({
    httpStatus = 409,
    configMismatch = true,
    error = 'Duel room ' .. room.seed .. ' uses ' .. tostring(room.gridSize) .. 'x' .. tostring(room.gridSize) .. ' ' .. room.spawnMode .. '.',
    room = room
  })
end

if not room then
  room = {
    seed = req.seed,
    gridSize = req.gridSize,
    spawnMode = req.spawnMode,
    status = 'waiting',
    version = 0,
    createdAt = req.now,
    updatedAt = req.now,
    players = {}
  }
end

local idx = findPlayer(room.players, req.playerId)
local defaultLabel = 'Player 2'
if idx == 1 or (not idx and #room.players == 0) then
  defaultLabel = 'Player 1'
end
local playerName = req.playerName or defaultLabel

if not idx then
  if #room.players >= 2 then
    return cjson.encode({
      httpStatus = 409,
      full = true,
      error = 'This duel room already has 2 players.',
      room = room
    })
  end
  table.insert(room.players, {
    id = req.playerId,
    secretHash = req.secretHash,
    lastSeq = req.seq,
    name = playerName,
    score = req.score,
    biggestTile = req.biggestTile,
    moves = req.moves,
    finished = req.finished,
    lastSeen = req.now
  })
else
  local prev = room.players[idx]
  if prev.secretHash ~= req.secretHash then
    return cjson.encode({ httpStatus = 403, error = 'Unauthorized player credential for this duel slot.', room = room })
  end
  if req.seq > 0 and prev.lastSeq and prev.lastSeq > 0 and req.seq < prev.lastSeq then
    return cjson.encode({ httpStatus = 200, stale = true, room = room })
  end
  prev.name = playerName
  prev.score = req.score
  prev.biggestTile = req.biggestTile
  prev.moves = req.moves
  if prev.left then
    prev.finished = true
  else
    prev.finished = req.finished
  end
  prev.left = nil
  prev.lastSeen = req.now
  prev.lastSeq = math.max(prev.lastSeq or 0, req.seq)
end

room.version = (room.version or 0) + 1
room.updatedAt = req.now
if #room.players < 2 then
  room.status = 'waiting'
else
  if not room.startedAt then
    room.startedAt = req.now
  end
  room.status = computeStatus(room.players)
end

local encoded = cjson.encode(room)
redis.call('SET', KEYS[1], encoded, 'EX', ttl)
return cjson.encode({ httpStatus = 200, room = room })
`;

async function readRoom(seed: string): Promise<DuelInternalRoom | null> {
  const now = Date.now();
  const redis = getRedisCredentials();
  if (redis) {
    let res: Response;
    try {
      res = await fetch(`${redis.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([['GET', `${DUEL_REDIS_PREFIX}${seed}`]]),
        signal: AbortSignal.timeout(1500),
      });
    } catch (err) {
      throw new DuelPersistenceError(
        err instanceof Error ? err.message : 'Redis read failed.'
      );
    }

    if (!res.ok) {
      throw new DuelPersistenceError(`Redis GET returned HTTP ${res.status}.`);
    }

    const results = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(results) || results[0]?.error) {
      throw new DuelPersistenceError(results?.[0]?.error || 'Redis GET pipeline error.');
    }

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

  const local = getLocalRoomMap().get(seed) ?? null;
  if (!local) return null;
  if (now - local.updatedAt > DUEL_ROOM_TTL_MS) {
    getLocalRoomMap().delete(seed);
    return null;
  }
  return local;
}

async function mutateRoomAtomically(req: DuelMutationRequest): Promise<DuelMutationOutcome> {
  const redis = getRedisCredentials();
  if (redis) {
    let res: Response;
    try {
      res = await fetch(`${redis.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          [
            'EVAL',
            DUEL_MUTATE_LUA,
            '1',
            `${DUEL_REDIS_PREFIX}${req.seed}`,
            JSON.stringify(req),
            String(DUEL_ROOM_TTL_SEC),
          ],
        ]),
        signal: AbortSignal.timeout(1500),
      });
    } catch (err) {
      throw new DuelPersistenceError(
        err instanceof Error ? err.message : 'Redis atomic update failed.'
      );
    }

    if (!res.ok) {
      throw new DuelPersistenceError(`Redis EVAL returned HTTP ${res.status}.`);
    }

    const results = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(results) || results[0]?.error || typeof results[0]?.result !== 'string') {
      throw new DuelPersistenceError(results?.[0]?.error || 'Redis EVAL pipeline failed.');
    }

    const rawOutcome = JSON.parse(results[0].result) as Record<string, unknown>;
    const normalizedRoom = normalizeInternalRoom(rawOutcome.room);
    if (normalizedRoom) {
      pruneLocalRooms(req.now);
      getLocalRoomMap().set(req.seed, normalizedRoom);
    }
    const httpStatus =
      rawOutcome.httpStatus === 403 || rawOutcome.httpStatus === 409
        ? rawOutcome.httpStatus
        : 200;
    return {
      httpStatus,
      full: rawOutcome.full === true,
      configMismatch: rawOutcome.configMismatch === true,
      stale: rawOutcome.stale === true,
      error: typeof rawOutcome.error === 'string' ? rawOutcome.error : undefined,
      room: normalizedRoom,
    };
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

    const seed = sanitizeDuelSeed(body.seed ?? (rawDuelParam !== '1' ? rawDuelParam : null));
    const playerId = sanitizePlayerId(body.playerId ?? getQueryParam(req, 'playerId'));
    const playerSecret = sanitizePlayerSecret(body.playerSecret);
    const action =
      body.action === 'join' || body.action === 'leave' || body.action === 'sync'
        ? body.action
        : 'sync';

    if (!seed || !playerId || !playerSecret) {
      sendJson(res, 400, { ok: false, error: 'Missing valid duel seed or player credentials.' });
      return;
    }

    const gridSize = parseGridSize(body.gridSize ?? 4);
    const parsedMode = parseMode(body.spawnMode ?? 'progressive');
    if (!gridSize || !parsedMode || !VALID_DUEL_MODES.has(parsedMode)) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel board configuration.' });
      return;
    }

    const score = sanitizeBoundedInt(body.score, 100_000_000, 0);
    const biggestTile = sanitizeBoundedInt(body.biggestTile, 134_217_728, 0);
    const moves = sanitizeBoundedInt(body.moves, 200_000, 0);
    const seq = sanitizeBoundedInt(body.seq, 1_000_000_000, 0);
    if (score === null || biggestTile === null || moves === null || seq === null) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel score telemetry.' });
      return;
    }

    try {
      const outcome = await mutateRoomAtomically({
        seed,
        playerId,
        secretHash: hashSecret(playerSecret),
        playerName: sanitizePlayerName(body.playerName),
        gridSize,
        spawnMode: parsedMode as DuelSpawnMode,
        score,
        biggestTile,
        moves,
        finished: body.finished === true,
        action,
        seq,
        now: Date.now(),
      });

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
