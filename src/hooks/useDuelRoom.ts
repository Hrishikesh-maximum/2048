import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DuelChallenge,
  DuelRoomPlayer,
  DuelRoomSnapshot,
  GridSize,
  PlayMode,
  SpawnMode,
} from '../types/game';
import type { DuelSyncPayload } from '../utils/duelSync';

type DuelSyncModule = typeof import('../utils/duelSync');

let duelSyncModulePromise: Promise<DuelSyncModule> | null = null;
function loadDuelSync(): Promise<DuelSyncModule> {
  if (!duelSyncModulePromise) {
    duelSyncModulePromise = import('../utils/duelSync').catch((err) => {
      duelSyncModulePromise = null;
      throw err;
    });
  }
  return duelSyncModulePromise;
}

function fallbackSanitizeSeed(seed: string): string {
  return seed.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

interface UseDuelRoomOptions {
  playMode: PlayMode;
  duel: DuelChallenge | null;
  playerName: string;
  score: number;
  biggestTile: number;
  moves: number;
  isGameEnded: boolean;
  onRoomConfigMismatch?: (gridSize: GridSize, spawnMode: SpawnMode) => void;
  onDuelRematchStarted?: (round: number, roundSeed: string) => void;
  onOpponentJoined?: (opponentName: string) => void;
  onErrorToast?: (message: string) => void;
}

export interface UseDuelRoomResult {
  duelPlayerId: string;
  duelRoom: DuelRoomSnapshot | null;
  isDuelWaiting: boolean;
  duelRoomError: string | null;
  mePlayer: DuelRoomPlayer | null;
  opponentPlayer: DuelRoomPlayer | null;
  leaveActiveDuelRoom: () => Promise<void>;
  triggerDuelRematch: () => Promise<boolean>;
  findQuickMatch: (gridSize: GridSize, spawnMode: SpawnMode) => Promise<DuelRoomSnapshot | null>;
}

interface ScopedDuelRoomState {
  seed: string;
  room: DuelRoomSnapshot | null;
  error: string | null;
}

const POLL_INTERVAL_MS = 1200;

export function useDuelRoom({
  playMode,
  duel,
  playerName,
  score,
  biggestTile,
  moves,
  isGameEnded,
  onRoomConfigMismatch,
  onDuelRematchStarted,
  onOpponentJoined,
  onErrorToast,
}: UseDuelRoomOptions): UseDuelRoomResult {
  const [identity, setIdentity] = useState<{ playerId: string; playerSecret: string } | null>(null);
  const [scopedState, setScopedState] = useState<ScopedDuelRoomState | null>(null);
  const sessionGenRef = useRef(0);
  const latestRoomRef = useRef<{ seed: string; room: DuelRoomSnapshot | null }>({
    seed: '',
    room: null,
  });
  const joinedNotifiedRef = useRef<string | null>(null);
  const rematchNotifiedRoundRef = useRef<number>(duel?.round ?? 1);
  const explicitLeftSeedsRef = useRef<Set<string>>(new Set());
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRetryRef = useRef<{
    sessionGen: number;
    payload: DuelSyncPayload;
    attempt: number;
  } | null>(null);
  const latestTelemetryRef = useRef({
    score,
    biggestTile,
    moves,
    isGameEnded,
    playerName,
    gridSize: duel?.gridSize ?? (4 as GridSize),
    spawnMode: duel?.spawnMode ?? ('progressive' as SpawnMode),
    round: duel?.round ?? 1,
  });

  useEffect(() => {
    latestTelemetryRef.current = {
      score,
      biggestTile,
      moves,
      isGameEnded,
      playerName,
      gridSize: duel?.gridSize ?? 4,
      spawnMode: duel?.spawnMode ?? 'progressive',
      round: duel?.round ?? 1,
    };
  }, [score, biggestTile, moves, isGameEnded, playerName, duel?.gridSize, duel?.spawnMode, duel?.round]);

  const activeSeed = playMode === 'duel' && duel ? fallbackSanitizeSeed(duel.seed) : null;
  const activeGrid = duel?.gridSize ?? 4;
  const activeMode = duel?.spawnMode ?? 'progressive';
  const activeDuelRound = duel?.round ?? 1;

  useEffect(() => {
    rematchNotifiedRoundRef.current = activeDuelRound;
  }, [activeDuelRound, activeSeed]);

  // Lazy-load identity & sync helpers only when entering Duel mode
  useEffect(() => {
    if (!activeSeed || identity) return;
    let cancelled = false;
    void loadDuelSync().then((mod) => {
      if (cancelled) return;
      setIdentity({
        playerId: mod.getDuelPlayerId(),
        playerSecret: mod.getDuelPlayerSecret(),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeSeed, identity]);

  const playerId = identity?.playerId ?? '';
  const playerSecret = identity?.playerSecret ?? '';

  const clearPendingRetry = useCallback(() => {
    pendingRetryRef.current = null;
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const applyRoomUpdate = useCallback(
    (
      seed: string,
      incoming: DuelRoomSnapshot | null,
      mod: DuelSyncModule,
      clearErrorIfMember = true
    ) => {
      if (!incoming || !playerId) return;

      const latestForSeed =
        latestRoomRef.current.seed === seed ? latestRoomRef.current.room : null;
      if (latestForSeed && !mod.isRoomNewerOrEqual(incoming, latestForSeed)) {
        return;
      }
      latestRoomRef.current = { seed, room: incoming };

      const isMember = incoming.players.some((p) => p.id === playerId);
      setScopedState((prev) => {
        const sameSeed = prev?.seed === seed;
        if (sameSeed && prev.room && !mod.isRoomNewerOrEqual(incoming, prev.room)) {
          return prev;
        }
        const nextError =
          clearErrorIfMember && isMember
            ? null
            : sameSeed
              ? prev.error
              : null;
        return { seed, room: incoming, error: nextError };
      });

      if (isMember && incoming.players.length >= 2) {
        const opp = incoming.players.find((p) => p.id !== playerId);
        if (opp && joinedNotifiedRef.current !== incoming.seed) {
          joinedNotifiedRef.current = incoming.seed;
          onOpponentJoined?.(opp.name);
        }
        const incomingRound = incoming.round ?? 1;
        if (incomingRound > rematchNotifiedRoundRef.current) {
          rematchNotifiedRoundRef.current = incomingRound;
          onDuelRematchStarted?.(
            incomingRound,
            incoming.roundSeed || `${incoming.seed}-R${incomingRound}`
          );
        }
      }
    },
    [playerId, onOpponentJoined, onDuelRematchStarted]
  );

  const duelRoom = activeSeed && scopedState?.seed === activeSeed ? scopedState.room : null;
  const duelRoomError = activeSeed && scopedState?.seed === activeSeed ? scopedState.error : null;

  const scheduleTelemetryRetry = useCallback(
    (sessionGen: number, payload: DuelSyncPayload, startAttempt: number) => {
      if (typeof fetch !== 'function' || sessionGenRef.current !== sessionGen) return;

      const scheduleNext = (attempt: number) => {
        if (sessionGenRef.current !== sessionGen) return;
        if (retryTimerRef.current !== null) {
          clearTimeout(retryTimerRef.current);
        }
        pendingRetryRef.current = { sessionGen, payload, attempt };
        const delayMs = Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4));
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          const pending = pendingRetryRef.current;
          if (!pending || sessionGenRef.current !== pending.sessionGen) return;
          if (
            pending.payload.expectedRound !== undefined &&
            latestTelemetryRef.current.round !== pending.payload.expectedRound
          ) {
            pendingRetryRef.current = null;
            return;
          }

          void loadDuelSync().then((mod) =>
            mod.syncDuelRoom(pending.payload).then((res) => {
              if (sessionGenRef.current !== pending.sessionGen) return;
              if (res.remoteAck) {
                pendingRetryRef.current = null;
                if (res.room) {
                  applyRoomUpdate(pending.payload.seed, res.room, mod);
                }
                return;
              }
              if (!res.ok && (res.full || res.configMismatch || res.unauthorized || res.staleRound)) {
                pendingRetryRef.current = null;
                return;
              }
              scheduleNext(pending.attempt + 1);
            })
          );
        }, delayMs);
      };

      scheduleNext(startAttempt);
    },
    [applyRoomUpdate]
  );

  // Scope room session lifecycle strictly to activeSeed + player identity (so mode changes release slot)
  useEffect(() => {
    if (!activeSeed || !playerId || !playerSecret) {
      if (!activeSeed) {
        sessionGenRef.current += 1;
        latestRoomRef.current = { seed: '', room: null };
        joinedNotifiedRef.current = null;
        clearPendingRetry();
      }
      return;
    }

    const sessionGen = ++sessionGenRef.current;
    const explicitLeftSeeds = explicitLeftSeedsRef.current;
    latestRoomRef.current = { seed: activeSeed, room: null };
    explicitLeftSeeds.delete(`${sessionGen}:${activeSeed}`);
    joinedNotifiedRef.current = null;

    return () => {
      clearPendingRetry();
      const leaveKey = `${sessionGen}:${activeSeed}`;
      if (explicitLeftSeeds.has(leaveKey)) {
        return;
      }
      explicitLeftSeeds.add(leaveKey);
      const t = latestTelemetryRef.current;
      void loadDuelSync().then((mod) =>
        mod.syncDuelRoom({
          seed: activeSeed,
          playerId,
          playerSecret,
          playerName: t.playerName,
          gridSize: t.gridSize,
          spawnMode: t.spawnMode,
          score: t.score,
          biggestTile: t.biggestTile,
          moves: t.moves,
          finished: true,
          expectedRound: t.round,
          action: 'leave',
          seq: mod.nextDuelRoomSeq(activeSeed),
        })
      );
    };
  }, [activeSeed, playerId, playerSecret, clearPendingRetry]);

  // Join, subscribe & poll while in an active duel room
  useEffect(() => {
    if (!activeSeed || !playerId || !playerSecret) return;

    let cancelled = false;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let unsubscribeLocal: (() => void) | null = null;
    const sessionGen = sessionGenRef.current;

    void loadDuelSync().then((mod) => {
      if (cancelled) return;

      const handleRoomResult = (room: DuelRoomSnapshot | null, fromPoll = false) => {
        if (cancelled || !room) return;
        if (room.gridSize !== activeGrid || room.spawnMode !== activeMode) {
          applyRoomUpdate(activeSeed, room, mod, false);
          onRoomConfigMismatch?.(room.gridSize, room.spawnMode);
          return;
        }
        applyRoomUpdate(activeSeed, room, mod, !fromPoll);
      };

      unsubscribeLocal = mod.subscribeToLocalDuelUpdates(activeSeed, (incoming) => {
        handleRoomResult(incoming, true);
      });

      const performJoin = async () => {
        const t = latestTelemetryRef.current;
        const joinPayload: DuelSyncPayload = {
          seed: activeSeed,
          playerId,
          playerSecret,
          playerName: t.playerName,
          gridSize: activeGrid,
          spawnMode: activeMode,
          score: t.score,
          biggestTile: t.biggestTile,
          moves: t.moves,
          finished: t.isGameEnded,
          expectedRound: t.round,
          action: 'join',
          seq: mod.nextDuelRoomSeq(activeSeed),
        };
        const result = await mod.syncDuelRoom(joinPayload);
        if (cancelled) return;
        if (!result.ok && result.configMismatch && result.room) {
          handleRoomResult(result.room, true);
          return;
        }
        if (!result.ok && (result.full || result.unauthorized)) {
          const msg = result.error || 'This duel room already has 2 players.';
          latestRoomRef.current = { seed: activeSeed, room: result.room };
          setScopedState({ seed: activeSeed, room: result.room, error: msg });
          onErrorToast?.(msg);
          return;
        }
        if (result.room) {
          handleRoomResult(result.room, false);
        }
        if (!result.remoteAck && result.ok) {
          scheduleTelemetryRetry(sessionGen, joinPayload, 0);
        }
      };

      void performJoin();

      pollInterval = setInterval(() => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          return;
        }
        void mod.fetchDuelRoomSnapshot(activeSeed).then((room) => {
          handleRoomResult(room, true);
        });
      }, POLL_INTERVAL_MS);
    });

    return () => {
      cancelled = true;
      if (pollInterval !== null) clearInterval(pollInterval);
      unsubscribeLocal?.();
    };
  }, [
    activeSeed,
    activeGrid,
    activeMode,
    activeDuelRound,
    playerId,
    playerSecret,
    applyRoomUpdate,
    onRoomConfigMismatch,
    onErrorToast,
    scheduleTelemetryRetry,
  ]);

  const isMember = Boolean(playerId && duelRoom?.players.some((p) => p.id === playerId));
  const joinedCount = duelRoom?.players.length ?? 0;

  // Push live score/move/end-state updates immediately during an active duel, retrying if final delivery fails
  useEffect(() => {
    if (!activeSeed || !playerId || !playerSecret || duelRoomError || !isMember) return;
    if (joinedCount < 2 && moves === 0 && score === 0 && !isGameEnded) {
      return;
    }

    let cancelled = false;
    const sessionGen = sessionGenRef.current;

    void loadDuelSync().then((mod) => {
      if (cancelled) return;
      const payload: DuelSyncPayload = {
        seed: activeSeed,
        playerId,
        playerSecret,
        playerName,
        gridSize: activeGrid,
        spawnMode: activeMode,
        score,
        biggestTile,
        moves,
        finished: isGameEnded,
        expectedRound: activeDuelRound,
        action: 'sync',
        seq: mod.nextDuelRoomSeq(activeSeed),
      };

      void mod.syncDuelRoom(payload).then((res) => {
        if (cancelled) return;
        if (!res.ok && res.configMismatch && res.room) {
          applyRoomUpdate(activeSeed, res.room, mod, false);
          onRoomConfigMismatch?.(res.room.gridSize, res.room.spawnMode);
          return;
        }
        if (!res.ok) return;
        if (res.room) {
          applyRoomUpdate(activeSeed, res.room, mod, true);
        }
        if (res.remoteAck) {
          clearPendingRetry();
        } else if (isGameEnded) {
          scheduleTelemetryRetry(sessionGen, payload, 0);
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeSeed,
    activeGrid,
    activeMode,
    activeDuelRound,
    playerId,
    playerSecret,
    playerName,
    score,
    biggestTile,
    moves,
    isGameEnded,
    duelRoomError,
    isMember,
    joinedCount,
    applyRoomUpdate,
    onRoomConfigMismatch,
    clearPendingRetry,
    scheduleTelemetryRetry,
  ]);

  const leaveActiveDuelRoom = useCallback(async () => {
    if (!activeSeed || !playerId || !playerSecret) return;
    const currentGen = sessionGenRef.current;
    const exitGen = ++sessionGenRef.current;
    explicitLeftSeedsRef.current.add(`${currentGen}:${activeSeed}`);
    clearPendingRetry();

    const t = latestTelemetryRef.current;
    const mod = await loadDuelSync();
    await mod.syncDuelRoom({
      seed: activeSeed,
      playerId,
      playerSecret,
      playerName: t.playerName,
      gridSize: activeGrid,
      spawnMode: activeMode,
      score: t.score,
      biggestTile: t.biggestTile,
      moves: t.moves,
      finished: true,
      expectedRound: t.round,
      action: 'leave',
      seq: mod.nextDuelRoomSeq(activeSeed),
    });

    if (sessionGenRef.current === exitGen) {
      latestRoomRef.current = { seed: '', room: null };
      setScopedState(null);
    }
  }, [activeSeed, activeGrid, activeMode, playerId, playerSecret, clearPendingRetry]);

  const triggerDuelRematch = useCallback(async (): Promise<boolean> => {
    if (!activeSeed || !playerId || !playerSecret) return false;
    const sessionGen = sessionGenRef.current;
    const mod = await loadDuelSync();
    if (sessionGenRef.current !== sessionGen) return false;
    const res = await mod.syncDuelRoom({
      seed: activeSeed,
      playerId,
      playerSecret,
      playerName: latestTelemetryRef.current.playerName,
      gridSize: activeGrid,
      spawnMode: activeMode,
      score: latestTelemetryRef.current.score,
      biggestTile: latestTelemetryRef.current.biggestTile,
      moves: latestTelemetryRef.current.moves,
      finished: true,
      expectedRound: duelRoom?.round ?? activeDuelRound,
      action: 'rematch',
      seq: mod.nextDuelRoomSeq(activeSeed),
    });
    if (sessionGenRef.current !== sessionGen) return false;
    if (res.ok && res.remoteAck && res.room) {
      applyRoomUpdate(activeSeed, res.room, mod, true);
      return true;
    }
    if (res.ok && !res.remoteAck) {
      onErrorToast?.('Unable to confirm rematch with server. Please try again.');
      return false;
    }
    if (res.error) {
      onErrorToast?.(res.error);
    }
    return false;
  }, [activeSeed, activeGrid, activeMode, activeDuelRound, playerId, playerSecret, duelRoom?.round, applyRoomUpdate, onErrorToast]);

  const findQuickMatch = useCallback(
    async (gridSize: GridSize, spawnMode: SpawnMode): Promise<DuelRoomSnapshot | null> => {
      const mod = await loadDuelSync();
      const creds = identity ?? {
        playerId: mod.getDuelPlayerId(),
        playerSecret: mod.getDuelPlayerSecret(),
      };
      if (!identity) {
        setIdentity(creds);
      }
      const res = await mod.requestQuickMatchRoom({
        playerId: creds.playerId,
        playerSecret: creds.playerSecret,
        playerName: latestTelemetryRef.current.playerName,
        gridSize,
        spawnMode,
      });
      if (res.ok && res.room) {
        return res.room;
      }
      if (res.error) {
        onErrorToast?.(res.error);
      }
      return null;
    },
    [identity, onErrorToast]
  );

  // Clean up waiting-room slot if user closes the tab before opponent joins
  useEffect(() => {
    if (!activeSeed || !playerId || !playerSecret || joinedCount >= 2 || typeof window === 'undefined') {
      return;
    }
    const onPageHide = () => {
      const t = latestTelemetryRef.current;
      void loadDuelSync().then((mod) =>
        mod.syncDuelRoom({
          seed: activeSeed,
          playerId,
          playerSecret,
          playerName: t.playerName,
          gridSize: activeGrid,
          spawnMode: activeMode,
          score: t.score,
          biggestTile: t.biggestTile,
          moves: t.moves,
          finished: true,
          expectedRound: t.round,
          action: 'leave',
          seq: mod.nextDuelRoomSeq(activeSeed),
        })
      );
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [activeSeed, activeGrid, activeMode, playerId, playerSecret, joinedCount]);

  const mePlayer = playerId ? duelRoom?.players.find((p) => p.id === playerId) ?? null : null;
  const opponentPlayer = playerId ? duelRoom?.players.find((p) => p.id !== playerId) ?? null : null;
  const hasConfigMismatch = Boolean(
    duelRoom &&
      activeSeed &&
      (duelRoom.gridSize !== activeGrid || duelRoom.spawnMode !== activeMode)
  );
  const isDuelWaiting = Boolean(
    activeSeed &&
      !duelRoomError &&
      (!duelRoom || !mePlayer || duelRoom.players.length < 2 || hasConfigMismatch)
  );

  return {
    duelPlayerId: playerId,
    duelRoom,
    isDuelWaiting,
    duelRoomError,
    mePlayer,
    opponentPlayer,
    leaveActiveDuelRoom,
    triggerDuelRematch,
    findQuickMatch,
  };
}
