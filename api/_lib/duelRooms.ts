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
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  players: DuelRoomPlayer[];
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
  __game2048DuelRooms?: Map<string, DuelRoomSnapshot>;
};

function getLocalRoomMap(): Map<string, DuelRoomSnapshot> {
  if (!globalDuelStore.__game2048DuelRooms) {
    globalDuelStore.__game2048DuelRooms = new Map();
  }
  return globalDuelStore.__game2048DuelRooms;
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

function sanitizePlayerName(raw: unknown, fallback = 'Player'): string {
  if (typeof raw !== 'string') return fallback;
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
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeScoreInt(raw: unknown, max: number): number | null {
  if (raw === undefined || raw === null) return 0;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const val = Math.floor(raw);
  if (val < 0 || val > max) return null;
  return val;
}

function normalizeSnapshot(raw: unknown): DuelRoomSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const seed = sanitizeDuelSeed(obj.seed);
  const gridSize = parseGridSize(obj.gridSize);
  const mode = parseMode(obj.spawnMode);
  if (!seed || !gridSize || !mode || !VALID_DUEL_MODES.has(mode)) return null;

  const rawPlayers = Array.isArray(obj.players) ? obj.players : [];
  const players: DuelRoomPlayer[] = [];
  for (const item of rawPlayers.slice(0, 2)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const p = item as Record<string, unknown>;
    const id = sanitizePlayerId(p.id);
    if (!id) continue;
    const score = sanitizeScoreInt(p.score, 100_000_000) ?? 0;
    const biggestTile = sanitizeScoreInt(p.biggestTile, 134_217_728) ?? 0;
    const moves = sanitizeScoreInt(p.moves, 200_000) ?? 0;
    players.push({
      id,
      name: sanitizePlayerName(p.name),
      score,
      biggestTile,
      moves,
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

  const status: DuelRoomSnapshot['status'] =
    players.length < 2
      ? 'waiting'
      : players.every((p) => p.finished)
        ? 'finished'
        : 'active';

  return {
    seed,
    gridSize,
    spawnMode: mode as DuelSpawnMode,
    status,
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

async function readRoom(seed: string): Promise<DuelRoomSnapshot | null> {
  const now = Date.now();
  const redis = getRedisCredentials();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([['GET', `${DUEL_REDIS_PREFIX}${seed}`]]),
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        const results = (await res.json()) as Array<{ result?: unknown }>;
        const raw = results?.[0]?.result;
        if (typeof raw === 'string' && raw.length > 0) {
          const parsed = normalizeSnapshot(JSON.parse(raw));
          if (parsed && now - parsed.updatedAt <= DUEL_ROOM_TTL_MS) {
            getLocalRoomMap().set(seed, parsed);
            return parsed;
          }
        }
      }
    } catch {
      // Fall back to process-local map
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

async function writeRoom(room: DuelRoomSnapshot): Promise<void> {
  const now = Date.now();
  pruneLocalRooms(now);
  getLocalRoomMap().set(room.seed, room);

  const redis = getRedisCredentials();
  if (redis) {
    try {
      await fetch(`${redis.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['SET', `${DUEL_REDIS_PREFIX}${room.seed}`, JSON.stringify(room), 'EX', String(DUEL_ROOM_TTL_SEC)],
        ]),
        signal: AbortSignal.timeout(1200),
      });
    } catch {
      // Keep local snapshot active if Redis write times out
    }
  }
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

    const room = await readRoom(seed);
    sendJson(res, 200, { ok: true, room });
    return;
  }

  if (req.method === 'POST') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'duel-post', 240, 60_000))) return;

    let body: {
      seed?: unknown;
      playerId?: unknown;
      playerName?: unknown;
      gridSize?: unknown;
      spawnMode?: unknown;
      score?: unknown;
      biggestTile?: unknown;
      moves?: unknown;
      finished?: unknown;
      action?: unknown;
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
    const action =
      body.action === 'join' || body.action === 'leave' || body.action === 'sync'
        ? body.action
        : 'sync';

    if (!seed || !playerId) {
      sendJson(res, 400, { ok: false, error: 'Missing valid duel seed or player identity.' });
      return;
    }

    const gridSize = parseGridSize(body.gridSize ?? 4);
    const parsedMode = parseMode(body.spawnMode ?? 'progressive');
    if (!gridSize || !parsedMode || !VALID_DUEL_MODES.has(parsedMode)) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel board configuration.' });
      return;
    }

    const score = sanitizeScoreInt(body.score, 100_000_000);
    const biggestTile = sanitizeScoreInt(body.biggestTile, 134_217_728);
    const moves = sanitizeScoreInt(body.moves, 200_000);
    if (score === null || biggestTile === null || moves === null) {
      sendJson(res, 400, { ok: false, error: 'Invalid duel score telemetry.' });
      return;
    }

    const now = Date.now();
    const existingRoom = await readRoom(seed);

    if (action === 'leave') {
      if (!existingRoom) {
        sendJson(res, 200, { ok: true, room: null });
        return;
      }

      const targetIndex = existingRoom.players.findIndex((p) => p.id === playerId);
      if (targetIndex === -1) {
        sendJson(res, 200, { ok: true, room: existingRoom });
        return;
      }

      let nextPlayers: DuelRoomPlayer[];
      if (existingRoom.status === 'waiting') {
        nextPlayers = existingRoom.players.filter((p) => p.id !== playerId);
      } else {
        nextPlayers = existingRoom.players.map((p) =>
          p.id === playerId ? { ...p, left: true, finished: true, lastSeen: now } : p
        );
      }

      const nextStatus: DuelRoomSnapshot['status'] =
        nextPlayers.length < 2
          ? 'waiting'
          : nextPlayers.every((p) => p.finished)
            ? 'finished'
            : 'active';

      const updated: DuelRoomSnapshot = {
        ...existingRoom,
        status: nextStatus,
        updatedAt: now,
        players: nextPlayers,
      };
      await writeRoom(updated);
      sendJson(res, 200, { ok: true, room: updated });
      return;
    }

    const room: DuelRoomSnapshot = existingRoom
      ? {
          ...existingRoom,
          players: existingRoom.players.map((p) => ({ ...p })),
        }
      : {
          seed,
          gridSize,
          spawnMode: parsedMode as DuelSpawnMode,
          status: 'waiting',
          createdAt: now,
          updatedAt: now,
          players: [],
        };

    const existingIdx = room.players.findIndex((p) => p.id === playerId);
    const defaultLabel =
      existingIdx === 0 || (existingIdx === -1 && room.players.length === 0)
        ? 'Player 1'
        : 'Player 2';
    const playerName = sanitizePlayerName(body.playerName, defaultLabel);
    const finished = body.finished === true;

    if (existingIdx === -1) {
      if (room.players.length >= 2) {
        sendJson(res, 409, {
          ok: false,
          full: true,
          error: 'This duel room already has 2 players.',
          room,
        });
        return;
      }
      room.players.push({
        id: playerId,
        name: playerName,
        score,
        biggestTile,
        moves,
        finished,
        lastSeen: now,
      });
    } else {
      const prev = room.players[existingIdx];
      room.players[existingIdx] = {
        ...prev,
        name: playerName,
        score,
        biggestTile,
        moves,
        finished: prev.left ? true : finished,
        left: undefined,
        lastSeen: now,
      };
    }

    room.updatedAt = now;
    if (room.players.length < 2) {
      room.status = 'waiting';
    } else {
      if (room.startedAt === undefined) {
        room.startedAt = now;
      }
      room.status = room.players.every((p) => p.finished) ? 'finished' : 'active';
    }

    await writeRoom(room);
    sendJson(res, 200, { ok: true, room });
    return;
  }

  methodNotAllowed(res, ['GET', 'POST']);
}
