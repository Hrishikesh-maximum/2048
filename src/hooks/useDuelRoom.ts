import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DuelChallenge,
  DuelRoomPlayer,
  DuelRoomSnapshot,
  GridSize,
  PlayMode,
  SpawnMode,
} from '../types/game';
import {
  fetchDuelRoomSnapshot,
  getDuelPlayerId,
  getDuelPlayerSecret,
  isRoomNewerOrEqual,
  nextDuelRoomSeq,
  sanitizeRoomSeed,
  subscribeToLocalDuelUpdates,
  syncDuelRoom,
  type DuelSyncPayload,
} from '../utils/duelSync';

interface UseDuelRoomOptions {
  playMode: PlayMode;
  duel: DuelChallenge | null;
  playerName: string;
  score: number;
  biggestTile: number;
  moves: number;
  isGameEnded: boolean;
  onRoomConfigMismatch?: (gridSize: GridSize, spawnMode: SpawnMode) => void;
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
  onOpponentJoined,
  onErrorToast,
}: UseDuelRoomOptions): UseDuelRoomResult {
  const playerId = useMemo(() => getDuelPlayerId(), []);
  const playerSecret = useMemo(() => getDuelPlayerSecret(), []);
  const [scopedState, setScopedState] = useState<ScopedDuelRoomState | null>(null);
  const sessionGenRef = useRef(0);
  const latestRoomRef = useRef<{ seed: string; room: DuelRoomSnapshot | null }>({
    seed: '',
    room: null,
  });
  const joinedNotifiedRef = useRef<string | null>(null);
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
    };
  }, [score, biggestTile, moves, isGameEnded, playerName, duel?.gridSize, duel?.spawnMode]);

  const activeSeed = playMode === 'duel' && duel ? sanitizeRoomSeed(duel.seed) : null;
  const activeGrid = duel?.gridSize ?? 4;
  const activeMode = duel?.spawnMode ?? 'progressive';

  const clearPendingRetry = useCallback(() => {
    pendingRetryRef.current = null;
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const applyRoomUpdate = useCallback(
    (seed: string, incoming: DuelRoomSnapshot | null, clearErrorIfMember = true) => {
      if (!incoming) return;

      const latestForSeed =
        latestRoomRef.current.seed === seed ? latestRoomRef.current.room : null;
      if (latestForSeed && !isRoomNewerOrEqual(incoming, latestForSeed)) {
        return;
      }
      latestRoomRef.current = { seed, room: incoming };

      const isMember = incoming.players.some((p) => p.id === playerId);
      setScopedState((prev) => {
        const sameSeed = prev?.seed === seed;
        if (sameSeed && prev.room && !isRoomNewerOrEqual(incoming, prev.room)) {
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
      }
    },
    [playerId, onOpponentJoined]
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

          void syncDuelRoom(pending.payload).then((res) => {
            if (sessionGenRef.current !== pending.sessionGen) return;
            if (res.remoteAck) {
              pendingRetryRef.current = null;
              if (res.room) {
                applyRoomUpdate(pending.payload.seed, res.room);
              }
              return;
            }
            if (!res.ok && (res.full || res.configMismatch || res.unauthorized)) {
              pendingRetryRef.current = null;
              return;
            }
            scheduleNext(pending.attempt + 1);
          });
        }, delayMs);
      };

      scheduleNext(startAttempt);
    },
    [applyRoomUpdate]
  );

  // Scope room session lifecycle strictly to activeSeed + player identity (so mode changes release slot)
  useEffect(() => {
    if (!activeSeed) {
      sessionGenRef.current += 1;
      latestRoomRef.current = { seed: '', room: null };
      joinedNotifiedRef.current = null;
      clearPendingRetry();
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
      void syncDuelRoom({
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
        action: 'leave',
        seq: nextDuelRoomSeq(activeSeed),
      });
    };
  }, [activeSeed, playerId, playerSecret, clearPendingRetry]);

  // Join, subscribe & poll while in an active duel room
  useEffect(() => {
    if (!activeSeed) return;

    let cancelled = false;
    const sessionGen = sessionGenRef.current;

    const handleRoomResult = (room: DuelRoomSnapshot | null, fromPoll = false) => {
      if (cancelled || !room) return;
      if (room.gridSize !== activeGrid || room.spawnMode !== activeMode) {
        applyRoomUpdate(activeSeed, room, false);
        onRoomConfigMismatch?.(room.gridSize, room.spawnMode);
        return;
      }
      // Read-only polls must preserve admission failures until join actually succeeds
      applyRoomUpdate(activeSeed, room, !fromPoll);
    };

    const unsubscribeLocal = subscribeToLocalDuelUpdates(activeSeed, (incoming) => {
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
        action: 'join',
        seq: nextDuelRoomSeq(activeSeed),
      };
      const result = await syncDuelRoom(joinPayload);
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

    const pollInterval = setInterval(() => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void fetchDuelRoomSnapshot(activeSeed).then((room) => {
        handleRoomResult(room, true);
      });
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
      unsubscribeLocal();
    };
  }, [
    activeSeed,
    activeGrid,
    activeMode,
    playerId,
    playerSecret,
    applyRoomUpdate,
    onRoomConfigMismatch,
    onErrorToast,
    scheduleTelemetryRetry,
  ]);

  const isMember = Boolean(duelRoom?.players.some((p) => p.id === playerId));
  const joinedCount = duelRoom?.players.length ?? 0;

  // Push live score/move/end-state updates immediately during an active duel, retrying if final delivery fails
  useEffect(() => {
    if (!activeSeed || duelRoomError || !isMember) return;
    if (joinedCount < 2 && moves === 0 && score === 0 && !isGameEnded) {
      return;
    }

    let cancelled = false;
    const sessionGen = sessionGenRef.current;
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
      action: 'sync',
      seq: nextDuelRoomSeq(activeSeed),
    };

    void syncDuelRoom(payload).then((res) => {
      if (cancelled) return;
      if (!res.ok && res.configMismatch && res.room) {
        applyRoomUpdate(activeSeed, res.room, false);
        onRoomConfigMismatch?.(res.room.gridSize, res.room.spawnMode);
        return;
      }
      if (!res.ok) return;
      if (res.room) {
        applyRoomUpdate(activeSeed, res.room, true);
      }
      if (res.remoteAck) {
        clearPendingRetry();
      } else if (isGameEnded) {
        scheduleTelemetryRetry(sessionGen, payload, 0);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeSeed,
    activeGrid,
    activeMode,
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
    if (!activeSeed) return;
    const currentGen = sessionGenRef.current;
    const exitGen = ++sessionGenRef.current;
    explicitLeftSeedsRef.current.add(`${currentGen}:${activeSeed}`);
    clearPendingRetry();

    const t = latestTelemetryRef.current;
    await syncDuelRoom({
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
      action: 'leave',
      seq: nextDuelRoomSeq(activeSeed),
    });

    if (sessionGenRef.current === exitGen) {
      latestRoomRef.current = { seed: '', room: null };
      setScopedState(null);
    }
  }, [activeSeed, activeGrid, activeMode, playerId, playerSecret, clearPendingRetry]);

  // Clean up waiting-room slot if user closes the tab before opponent joins
  useEffect(() => {
    if (!activeSeed || joinedCount >= 2 || typeof window === 'undefined') return;
    const onPageHide = () => {
      const t = latestTelemetryRef.current;
      void syncDuelRoom({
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
        action: 'leave',
        seq: nextDuelRoomSeq(activeSeed),
      });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [activeSeed, activeGrid, activeMode, playerId, playerSecret, joinedCount]);

  const mePlayer = duelRoom?.players.find((p) => p.id === playerId) ?? null;
  const opponentPlayer = duelRoom?.players.find((p) => p.id !== playerId) ?? null;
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
  };
}
