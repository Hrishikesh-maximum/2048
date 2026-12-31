import type { DuelRoomPlayer, DuelRoomSnapshot, GridSize, SpawnMode } from '../types/game';

const DUEL_PLAYER_ID_KEY = '2048_duel_tab_player_id';
const DUEL_LOCAL_ROOM_PREFIX = '2048_duel_room_v1_';
const DUEL_CHANNEL_NAME = '2048-duel-room-v1';

let fallbackTabPlayerId: string | null = null;

export function getDuelPlayerId(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(DUEL_PLAYER_ID_KEY);
      if (existing && /^[A-Za-z0-9_-]{6,48}$/.test(existing)) {
        return existing;
      }
      const generated = `dp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(DUEL_PLAYER_ID_KEY, generated);
      return generated;
    }
  } catch {
    // Ignore restricted sessionStorage contexts
  }
  if (!fallbackTabPlayerId) {
    fallbackTabPlayerId = `dp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return fallbackTabPlayerId;
}

export function sanitizeRoomSeed(seed: string): string {
  return seed.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function getLocalRoomStorageKey(seed: string): string {
  return `${DUEL_LOCAL_ROOM_PREFIX}${sanitizeRoomSeed(seed)}`;
}

export function computeDuelRoomStatus(players: DuelRoomPlayer[]): DuelRoomSnapshot['status'] {
  if (players.length < 2) return 'waiting';
  return players.every((p) => p.finished) ? 'finished' : 'active';
}

export function mergeDuelRooms(
  a: DuelRoomSnapshot | null,
  b: DuelRoomSnapshot | null
): DuelRoomSnapshot | null {
  if (!a) return b;
  if (!b) return a;
  if (a.seed !== b.seed) return a.updatedAt >= b.updatedAt ? a : b;

  const byId = new Map<string, DuelRoomPlayer>();
  for (const list of [a.players, b.players]) {
    for (const p of list) {
      const prev = byId.get(p.id);
      if (!prev || p.lastSeen >= prev.lastSeen) {
        byId.set(p.id, p);
      }
    }
  }

  const players = Array.from(byId.values()).slice(0, 2);
  const startedAt =
    a.startedAt !== undefined && b.startedAt !== undefined
      ? Math.min(a.startedAt, b.startedAt)
      : (a.startedAt ?? b.startedAt);

  return {
    seed: a.seed,
    gridSize: a.gridSize,
    spawnMode: a.spawnMode,
    status: computeDuelRoomStatus(players),
    createdAt: Math.min(a.createdAt, b.createdAt),
    ...(startedAt !== undefined ? { startedAt } : {}),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
    players,
  };
}

export function readLocalDuelRoom(seed: string): DuelRoomSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(getLocalRoomStorageKey(seed));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DuelRoomSnapshot;
    if (!parsed || typeof parsed.seed !== 'string' || !Array.isArray(parsed.players)) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > 3600_000) {
      window.localStorage.removeItem(getLocalRoomStorageKey(seed));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalDuelRoom(room: DuelRoomSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(getLocalRoomStorageKey(room.seed), JSON.stringify(room));
  } catch {
    // Ignore storage quota errors for ephemeral duel mirror
  }
}

export function broadcastDuelRoomUpdate(room: DuelRoomSnapshot): void {
  writeLocalDuelRoom(room);
  if (typeof BroadcastChannel !== 'function') return;
  try {
    const ch = new BroadcastChannel(DUEL_CHANNEL_NAME);
    ch.postMessage(room);
    ch.close();
  } catch {
    // Ignore unsupported BroadcastChannel environments
  }
}

export function subscribeToLocalDuelUpdates(
  seed: string,
  onRoom: (room: DuelRoomSnapshot) => void
): () => void {
  const normalizedSeed = sanitizeRoomSeed(seed);
  const storageKey = getLocalRoomStorageKey(normalizedSeed);
  let channel: BroadcastChannel | null = null;

  if (typeof BroadcastChannel === 'function') {
    try {
      channel = new BroadcastChannel(DUEL_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const msg = event.data as DuelRoomSnapshot | null;
        if (msg && msg.seed === normalizedSeed && Array.isArray(msg.players)) {
          onRoom(msg);
        }
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as DuelRoomSnapshot;
      if (parsed && parsed.seed === normalizedSeed && Array.isArray(parsed.players)) {
        onRoom(parsed);
      }
    } catch {
      // Ignore corrupt local event
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    channel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export interface DuelSyncPayload {
  seed: string;
  playerId: string;
  playerName: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  score: number;
  biggestTile: number;
  moves: number;
  finished: boolean;
  action: 'join' | 'sync' | 'leave';
}

export interface DuelSyncResult {
  ok: boolean;
  full?: boolean;
  room: DuelRoomSnapshot | null;
  error?: string;
}

function applyLocalTransition(
  existing: DuelRoomSnapshot | null,
  payload: DuelSyncPayload
): DuelSyncResult {
  const now = Date.now();
  const seed = sanitizeRoomSeed(payload.seed);
  if (payload.action === 'leave') {
    if (!existing) return { ok: true, room: null };
    const nextPlayers =
      existing.status === 'waiting'
        ? existing.players.filter((p) => p.id !== payload.playerId)
        : existing.players.map((p) =>
            p.id === payload.playerId
              ? { ...p, left: true, finished: true, lastSeen: now }
              : p
          );
    const updated: DuelRoomSnapshot = {
      ...existing,
      status: computeDuelRoomStatus(nextPlayers),
      updatedAt: now,
      players: nextPlayers,
    };
    broadcastDuelRoomUpdate(updated);
    return { ok: true, room: updated };
  }

  const base: DuelRoomSnapshot = existing
    ? { ...existing, players: existing.players.map((p) => ({ ...p })) }
    : {
        seed,
        gridSize: payload.gridSize,
        spawnMode: payload.spawnMode,
        status: 'waiting',
        createdAt: now,
        updatedAt: now,
        players: [],
      };

  const idx = base.players.findIndex((p) => p.id === payload.playerId);
  if (idx === -1) {
    if (base.players.length >= 2) {
      return {
        ok: false,
        full: true,
        room: base,
        error: 'This duel room already has 2 players.',
      };
    }
    base.players.push({
      id: payload.playerId,
      name: payload.playerName || 'Player',
      score: payload.score,
      biggestTile: payload.biggestTile,
      moves: payload.moves,
      finished: payload.finished,
      lastSeen: now,
    });
  } else {
    base.players[idx] = {
      ...base.players[idx],
      name: payload.playerName || base.players[idx].name,
      score: payload.score,
      biggestTile: payload.biggestTile,
      moves: payload.moves,
      finished: payload.finished,
      left: undefined,
      lastSeen: now,
    };
  }

  if (base.players.length >= 2 && base.startedAt === undefined) {
    base.startedAt = now;
  }
  base.updatedAt = now;
  base.status = computeDuelRoomStatus(base.players);
  broadcastDuelRoomUpdate(base);
  return { ok: true, room: base };
}

export async function syncDuelRoom(payload: DuelSyncPayload): Promise<DuelSyncResult> {
  const localCurrent = readLocalDuelRoom(payload.seed);
  const localResult = applyLocalTransition(localCurrent, payload);
  if (!localResult.ok) {
    return localResult;
  }

  if (typeof fetch !== 'function') {
    return localResult;
  }

  try {
    const res = await fetch('/api/scores?duel=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: payload.action === 'leave',
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      full?: boolean;
      error?: string;
      room?: DuelRoomSnapshot | null;
    };
    if (res.status === 409 && data?.full) {
      return {
        ok: false,
        full: true,
        room: data.room ?? localResult.room,
        error: data.error || 'This duel room already has 2 players.',
      };
    }
    if (res.ok && data?.ok) {
      const serverRoom = data.room ?? null;
      if (payload.action !== 'leave' && serverRoom) {
        const nextRoom =
          serverRoom.updatedAt >= (localResult.room?.updatedAt ?? 0)
            ? serverRoom
            : mergeDuelRooms(serverRoom, localResult.room);
        if (nextRoom) broadcastDuelRoomUpdate(nextRoom);
        return { ok: true, room: nextRoom };
      }
      if (payload.action === 'leave' && serverRoom) {
        broadcastDuelRoomUpdate(serverRoom);
      }
      return { ok: true, room: serverRoom ?? localResult.room };
    }
  } catch {
    // Offline / static preview: fall back cleanly to same-origin local mirror
  }

  return localResult;
}

export async function fetchDuelRoomSnapshot(seed: string): Promise<DuelRoomSnapshot | null> {
  const local = readLocalDuelRoom(seed);
  if (typeof fetch !== 'function') return local;

  try {
    const encodedSeed = encodeURIComponent(sanitizeRoomSeed(seed));
    const res = await fetch(`/api/scores?duel=${encodedSeed}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; room?: DuelRoomSnapshot | null };
      if (data?.ok) {
        if (data.room) {
          const nextRoom =
            !local || data.room.updatedAt >= local.updatedAt
              ? data.room
              : mergeDuelRooms(data.room, local);
          if (nextRoom) writeLocalDuelRoom(nextRoom);
          return nextRoom;
        }
        return local;
      }
    }
  } catch {
    // Offline fallback
  }
  return local;
}
