import type { DuelRoomPlayer, DuelRoomSnapshot, GridSize, SpawnMode } from '../types/game';

const DUEL_PLAYER_ID_KEY = '2048_duel_tab_player_id';
const DUEL_PLAYER_SECRET_KEY = '2048_duel_tab_player_secret';
const DUEL_LOCAL_ROOM_PREFIX = '2048_duel_room_v1_';
const DUEL_ID_LEASE_PREFIX = '2048_duel_id_lease_v1_';
const DUEL_LEASE_TTL_MS = 30_000;
const DUEL_CHANNEL_NAME = '2048-duel-room-v1';

const TAB_INSTANCE_ID = `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

let fallbackTabPlayerId: string | null = null;
let fallbackTabPlayerSecret: string | null = null;
let claimedLeasePlayerId: string | null = null;
let leaseHooksInstalled = false;

const roomQueueBySeed = new Map<string, Promise<unknown>>();
const roomSeqBySeed = new Map<string, number>();
const latestRoomBySeed = new Map<string, DuelRoomSnapshot>();
const latestServerVersionBySeed = new Map<string, number>();

function generateOpaqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let encoded = '';
    for (const b of bytes) {
      encoded += b.toString(16).padStart(2, '0');
    }
    return `${prefix}_${encoded}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function getSafeSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage ?? null : null;
  } catch {
    return null;
  }
}

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage ?? null : null;
  } catch {
    return null;
  }
}

function getLeaseStorageKey(playerId: string): string {
  return `${DUEL_ID_LEASE_PREFIX}${playerId}`;
}

function isPlayerIdClaimedByAnotherTab(playerId: string): boolean {
  const ls = getSafeLocalStorage();
  if (!ls) return false;
  try {
    const raw = ls.getItem(getLeaseStorageKey(playerId));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { instance?: unknown; ts?: unknown } | null;
    if (!parsed || typeof parsed.instance !== 'string' || typeof parsed.ts !== 'number') {
      return false;
    }
    return (
      parsed.instance !== TAB_INSTANCE_ID &&
      Date.now() - parsed.ts < DUEL_LEASE_TTL_MS
    );
  } catch {
    return false;
  }
}

function claimPlayerIdLease(playerId: string): void {
  claimedLeasePlayerId = playerId;
  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      ls.setItem(
        getLeaseStorageKey(playerId),
        JSON.stringify({ instance: TAB_INSTANCE_ID, ts: Date.now() })
      );
    } catch {
      // Ignore storage quota errors on lease write
    }
  }

  if (!leaseHooksInstalled && typeof window !== 'undefined') {
    leaseHooksInstalled = true;
    const releaseLease = () => {
      if (!claimedLeasePlayerId) return;
      const store = getSafeLocalStorage();
      if (!store) return;
      try {
        const key = getLeaseStorageKey(claimedLeasePlayerId);
        const raw = store.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { instance?: unknown } | null;
        if (parsed?.instance === TAB_INSTANCE_ID) {
          store.removeItem(key);
        }
      } catch {
        // Ignore cleanup errors on unload
      }
    };
    window.addEventListener('pagehide', releaseLease);
    window.addEventListener('beforeunload', releaseLease);
  }
}

export function getDuelPlayerId(): string {
  const ss = getSafeSessionStorage();
  if (ss) {
    try {
      const existing = ss.getItem(DUEL_PLAYER_ID_KEY);
      if (
        existing &&
        /^[A-Za-z0-9_-]{6,48}$/.test(existing) &&
        !isPlayerIdClaimedByAnotherTab(existing)
      ) {
        claimPlayerIdLease(existing);
        return existing;
      }
      const generated = generateOpaqueId('dp');
      const generatedSecret = generateOpaqueId('dpsec');
      ss.setItem(DUEL_PLAYER_ID_KEY, generated);
      ss.setItem(DUEL_PLAYER_SECRET_KEY, generatedSecret);
      claimPlayerIdLease(generated);
      return generated;
    } catch {
      // Fall through to per-context in-memory ID
    }
  }
  if (!fallbackTabPlayerId) {
    fallbackTabPlayerId = generateOpaqueId('dp');
  }
  claimPlayerIdLease(fallbackTabPlayerId);
  return fallbackTabPlayerId;
}

export function getDuelPlayerSecret(): string {
  // Ensure ID claim/rotation check ran first so duplicated opener tabs also rotate secrets
  getDuelPlayerId();
  const ss = getSafeSessionStorage();
  if (ss) {
    try {
      const existing = ss.getItem(DUEL_PLAYER_SECRET_KEY);
      if (existing && /^[A-Za-z0-9_-]{12,96}$/.test(existing)) {
        return existing;
      }
      const generated = generateOpaqueId('dpsec');
      ss.setItem(DUEL_PLAYER_SECRET_KEY, generated);
      return generated;
    } catch {
      // Fall through to per-context in-memory secret
    }
  }
  if (!fallbackTabPlayerSecret) {
    fallbackTabPlayerSecret = generateOpaqueId('dpsec');
  }
  return fallbackTabPlayerSecret;
}

export function nextDuelRoomSeq(seed: string): number {
  const normalized = sanitizeRoomSeed(seed);
  const next = (roomSeqBySeed.get(normalized) ?? 0) + 1;
  roomSeqBySeed.set(normalized, next);
  return next;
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

export function isRoomNewerOrEqual(
  candidate: DuelRoomSnapshot,
  current: DuelRoomSnapshot | null
): boolean {
  if (!current) return true;
  if (candidate.seed !== current.seed) return true;
  const candRound = candidate.round ?? 1;
  const currRound = current.round ?? 1;
  if (candRound !== currRound) {
    return candRound > currRound;
  }
  const candVer = typeof candidate.version === 'number' ? candidate.version : 0;
  const currVer = typeof current.version === 'number' ? current.version : 0;
  if (candVer > 0 && currVer > 0 && candVer !== currVer) {
    return candVer > currVer;
  }
  if (candidate.updatedAt !== current.updatedAt) {
    return candidate.updatedAt > current.updatedAt;
  }
  return candidate.players.length >= current.players.length;
}

function commitLatestRoom(
  seed: string,
  candidate: DuelRoomSnapshot,
  opts: { fromServer?: boolean } = {}
): { accepted: boolean; snapshot: DuelRoomSnapshot } {
  const normalized = sanitizeRoomSeed(seed);
  const current = latestRoomBySeed.get(normalized) ?? null;

  if (opts.fromServer && typeof candidate.version === 'number') {
    const prevServerVer = latestServerVersionBySeed.get(normalized) ?? 0;
    if (candidate.version < prevServerVer && current) {
      return { accepted: false, snapshot: current };
    }
    latestServerVersionBySeed.set(normalized, candidate.version);
    latestRoomBySeed.set(normalized, candidate);
    return { accepted: true, snapshot: candidate };
  }

  if (current && !isRoomNewerOrEqual(candidate, current)) {
    return { accepted: false, snapshot: current };
  }
  latestRoomBySeed.set(normalized, candidate);
  return { accepted: true, snapshot: candidate };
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
  const maxVersion = Math.max(a.version ?? 0, b.version ?? 0);

  return {
    seed: a.seed,
    gridSize: a.gridSize,
    spawnMode: a.spawnMode,
    status: computeDuelRoomStatus(players),
    ...(maxVersion > 0 ? { version: maxVersion } : {}),
    createdAt: Math.min(a.createdAt, b.createdAt),
    ...(startedAt !== undefined ? { startedAt } : {}),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
    players,
  };
}

export function readLocalDuelRoom(seed: string): DuelRoomSnapshot | null {
  try {
    const ls = getSafeLocalStorage();
    if (!ls) return null;
    const raw = ls.getItem(getLocalRoomStorageKey(seed));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DuelRoomSnapshot;
    if (!parsed || typeof parsed.seed !== 'string' || !Array.isArray(parsed.players)) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > 3600_000) {
      ls.removeItem(getLocalRoomStorageKey(seed));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalDuelRoom(room: DuelRoomSnapshot): void {
  try {
    const ls = getSafeLocalStorage();
    ls?.setItem(getLocalRoomStorageKey(room.seed), JSON.stringify(room));
  } catch {
    // Ignore storage quota or SecurityError in restricted environments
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
          const committed = commitLatestRoom(normalizedSeed, msg);
          onRoom(committed.snapshot);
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
        const committed = commitLatestRoom(normalizedSeed, parsed);
        onRoom(committed.snapshot);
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
  playerSecret?: string;
  playerName: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  score: number;
  biggestTile: number;
  moves: number;
  finished: boolean;
  expectedRound?: number;
  action: 'join' | 'sync' | 'leave' | 'rematch' | 'quickmatch';
  seq?: number;
}

export interface DuelSyncResult {
  ok: boolean;
  full?: boolean;
  configMismatch?: boolean;
  unauthorized?: boolean;
  staleRound?: boolean;
  remoteAck: boolean;
  room: DuelRoomSnapshot | null;
  error?: string;
}

function enqueueRoomOperation<T>(seed: string, task: () => Promise<T>): Promise<T> {
  const normalized = sanitizeRoomSeed(seed);
  const prev = roomQueueBySeed.get(normalized) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.catch(() => undefined);
  roomQueueBySeed.set(normalized, tracked);
  return next.finally(() => {
    if (roomQueueBySeed.get(normalized) === tracked) {
      roomQueueBySeed.delete(normalized);
    }
  });
}

function applyLocalTransition(
  existing: DuelRoomSnapshot | null,
  payload: DuelSyncPayload
): Omit<DuelSyncResult, 'remoteAck'> {
  const now = Date.now();
  const seed = sanitizeRoomSeed(payload.seed);
  if (payload.action === 'leave') {
    if (!existing) return { ok: true, room: null };
    const currRound = existing.round ?? 1;
    if (payload.expectedRound !== undefined && payload.expectedRound !== currRound) {
      return { ok: false, staleRound: true, room: existing, error: 'Stale duel round.' };
    }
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
      version: (existing.version ?? 0) + 1,
      updatedAt: now,
      players: nextPlayers,
    };
    const committed = commitLatestRoom(seed, updated);
    if (committed.accepted) {
      broadcastDuelRoomUpdate(committed.snapshot);
    }
    return { ok: true, room: committed.snapshot };
  }

  if (payload.action === 'rematch') {
    if (!existing || existing.players.length < 2) {
      return { ok: false, room: existing, error: 'Both active players are required for a rematch.' };
    }
    const currRound = existing.round ?? 1;
    if (payload.expectedRound !== undefined && currRound > payload.expectedRound) {
      return { ok: true, room: existing };
    }
    if (existing.status !== 'finished') {
      return { ok: false, room: existing, error: 'Finish the current round before starting a rematch.' };
    }
    const [p1, p2] = existing.players;
    const winnerId = p1.score > p2.score ? p1.id : p2.score > p1.score ? p2.id : 'tie';
    const nextRound = currRound + 1;
    const baseTile = existing.spawnMode === 'fibonacci' ? 1 : 2;
    const nextPlayers: DuelRoomPlayer[] = existing.players.map((p) => ({
      ...p,
      wins: (p.wins ?? 0) + (p.id === winnerId ? 1 : 0),
      score: 0,
      biggestTile: baseTile,
      moves: 0,
      finished: false,
      left: undefined,
      lastSeen: now,
    }));
    const rematched: DuelRoomSnapshot = {
      ...existing,
      round: nextRound,
      roundSeed: `${seed}-R${nextRound}`,
      lastRoundWinnerId: winnerId,
      status: 'active',
      version: (existing.version ?? 0) + 1,
      startedAt: now,
      updatedAt: now,
      players: nextPlayers,
    };
    const committed = commitLatestRoom(seed, rematched);
    if (committed.accepted) {
      broadcastDuelRoomUpdate(committed.snapshot);
    }
    return { ok: true, room: committed.snapshot };
  }

  if (existing && payload.expectedRound !== undefined) {
    const currRound = existing.round ?? 1;
    if (payload.expectedRound !== currRound) {
      return { ok: false, staleRound: true, room: existing, error: 'Stale duel round.' };
    }
  }

  if (
    existing &&
    (existing.gridSize !== payload.gridSize || existing.spawnMode !== payload.spawnMode)
  ) {
    return {
      ok: false,
      configMismatch: true,
      room: existing,
      error: `Duel room ${existing.seed} uses ${existing.gridSize}×${existing.gridSize} ${existing.spawnMode}.`,
    };
  }

  const base: DuelRoomSnapshot = existing
    ? { ...existing, players: existing.players.map((p) => ({ ...p })) }
    : {
        seed,
        round: 1,
        roundSeed: seed,
        gridSize: payload.gridSize,
        spawnMode: payload.spawnMode,
        status: 'waiting',
        version: 0,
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
      wins: 0,
      finished: payload.finished,
      lastSeen: now,
    });
  } else {
    const prev = base.players[idx];
    const lockedFinished = prev.finished || Boolean(prev.left);
    base.players[idx] = {
      ...prev,
      name: payload.playerName || prev.name,
      score: lockedFinished ? prev.score : Math.max(prev.score, payload.score),
      biggestTile: lockedFinished ? prev.biggestTile : Math.max(prev.biggestTile, payload.biggestTile),
      moves: lockedFinished ? prev.moves : Math.max(prev.moves, payload.moves),
      finished: lockedFinished ? true : payload.finished,
      left: prev.left,
      lastSeen: now,
    };
  }

  if (base.players.length >= 2 && base.startedAt === undefined) {
    base.startedAt = now;
  }
  base.version = (base.version ?? 0) + 1;
  base.updatedAt = now;
  base.status = computeDuelRoomStatus(base.players);
  const committed = commitLatestRoom(seed, base);
  if (committed.accepted) {
    broadcastDuelRoomUpdate(committed.snapshot);
  }
  return { ok: true, room: committed.snapshot };
}

export async function syncDuelRoom(payload: DuelSyncPayload): Promise<DuelSyncResult> {
  const seed = sanitizeRoomSeed(payload.seed);
  const seq = payload.seq ?? nextDuelRoomSeq(seed);
  const effectivePayload: DuelSyncPayload = {
    ...payload,
    seed,
    seq,
    playerSecret: payload.playerSecret || getDuelPlayerSecret(),
  };

  return enqueueRoomOperation(seed, async () => {
    const localCurrent = readLocalDuelRoom(seed) ?? latestRoomBySeed.get(seed) ?? null;
    const localResult = applyLocalTransition(localCurrent, effectivePayload);
    if (!localResult.ok) {
      return { ...localResult, remoteAck: false };
    }

    if (typeof fetch !== 'function') {
      return { ...localResult, remoteAck: false };
    }

    try {
      const res = await fetch('/api/scores?duel=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: effectivePayload.action === 'leave',
        body: JSON.stringify(effectivePayload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        full?: boolean;
        configMismatch?: boolean;
        staleRound?: boolean;
        error?: string;
        room?: DuelRoomSnapshot | null;
      };

      if (res.status === 409 && data?.full) {
        const authoritative = data.room ?? localCurrent;
        if (authoritative) {
          if (typeof authoritative.version === 'number') {
            latestServerVersionBySeed.set(seed, authoritative.version);
          }
          latestRoomBySeed.set(seed, authoritative);
          broadcastDuelRoomUpdate(authoritative);
        }
        return {
          ok: false,
          full: true,
          remoteAck: false,
          room: authoritative ?? null,
          error: data.error || 'This duel room already has 2 players.',
        };
      }

      if (res.status === 409 && data?.configMismatch) {
        const authoritative = data.room ?? localCurrent;
        if (authoritative) {
          if (typeof authoritative.version === 'number') {
            latestServerVersionBySeed.set(seed, authoritative.version);
          }
          latestRoomBySeed.set(seed, authoritative);
          broadcastDuelRoomUpdate(authoritative);
        }
        return {
          ok: false,
          configMismatch: true,
          remoteAck: false,
          room: authoritative ?? null,
          error: data.error || 'Duel room configuration mismatch.',
        };
      }

      if (res.status === 409 && data?.staleRound) {
        const authoritative = data.room ?? localCurrent;
        if (authoritative) {
          if (typeof authoritative.version === 'number') {
            latestServerVersionBySeed.set(seed, authoritative.version);
          }
          latestRoomBySeed.set(seed, authoritative);
          broadcastDuelRoomUpdate(authoritative);
        }
        return {
          ok: false,
          staleRound: true,
          remoteAck: false,
          room: authoritative ?? null,
          error: data.error || 'Stale duel round.',
        };
      }

      if (res.status === 403) {
        const authoritative = data.room ?? localCurrent;
        if (authoritative) {
          latestRoomBySeed.set(seed, authoritative);
          broadcastDuelRoomUpdate(authoritative);
        }
        return {
          ok: false,
          unauthorized: true,
          remoteAck: false,
          room: authoritative ?? null,
          error: data.error || 'Unauthorized player credential.',
        };
      }

      if (res.ok && data?.ok) {
        const serverRoom = data.room ?? null;
        if (!serverRoom) {
          return { ok: true, remoteAck: true, room: null };
        }
        const committed = commitLatestRoom(seed, serverRoom, { fromServer: true });
        if (committed.accepted) {
          broadcastDuelRoomUpdate(committed.snapshot);
        }
        return { ok: true, remoteAck: true, room: committed.snapshot };
      }
    } catch {
      // Offline / static preview: fall back cleanly to same-origin local mirror
    }

    return { ...localResult, remoteAck: false };
  });
}

export async function fetchDuelRoomSnapshot(seed: string): Promise<DuelRoomSnapshot | null> {
  const normalized = sanitizeRoomSeed(seed);
  const local = readLocalDuelRoom(normalized);
  const cached = latestRoomBySeed.get(normalized) ?? null;
  const bestLocal =
    local && cached
      ? isRoomNewerOrEqual(local, cached)
        ? local
        : cached
      : local ?? cached;

  if (typeof fetch !== 'function') return bestLocal;

  try {
    const encodedSeed = encodeURIComponent(normalized);
    const res = await fetch(`/api/scores?duel=${encodedSeed}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; room?: DuelRoomSnapshot | null };
      if (data?.ok) {
        if (data.room) {
          const committed = commitLatestRoom(normalized, data.room, { fromServer: true });
          if (committed.accepted) {
            writeLocalDuelRoom(committed.snapshot);
          }
          return committed.snapshot;
        }
        return bestLocal;
      }
    }
  } catch {
    // Offline fallback
  }
  return bestLocal;
}

export async function requestQuickMatchRoom(params: {
  playerId: string;
  playerSecret: string;
  playerName: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
}): Promise<DuelSyncResult> {
  if (typeof fetch === 'function') {
    try {
      const res = await fetch('/api/scores?duel=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          action: 'quickmatch',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        room?: DuelRoomSnapshot | null;
      };
      if (res.ok && data?.ok && data.room) {
        const committed = commitLatestRoom(data.room.seed, data.room, { fromServer: true });
        if (committed.accepted) {
          broadcastDuelRoomUpdate(committed.snapshot);
        }
        return { ok: true, remoteAck: true, room: committed.snapshot };
      }
      if (!res.ok) {
        return { ok: false, remoteAck: false, room: null, error: data?.error };
      }
    } catch {
      // Offline / static preview fallback below
    }
  }

  const fallbackSeed = `QM-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return syncDuelRoom({
    seed: fallbackSeed,
    playerId: params.playerId,
    playerSecret: params.playerSecret,
    playerName: params.playerName,
    gridSize: params.gridSize,
    spawnMode: params.spawnMode,
    score: 0,
    biggestTile: params.spawnMode === 'fibonacci' ? 1 : 2,
    moves: 0,
    finished: false,
    action: 'join',
  });
}
