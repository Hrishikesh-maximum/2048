import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DuelChallenge, DuelRoomPlayer, DuelRoomSnapshot, PlayMode } from '../types/game';
import {
  fetchDuelRoomSnapshot,
  getDuelPlayerId,
  sanitizeRoomSeed,
  subscribeToLocalDuelUpdates,
  syncDuelRoom,
} from '../utils/duelSync';

interface UseDuelRoomOptions {
  playMode: PlayMode;
  duel: DuelChallenge | null;
  playerName: string;
  score: number;
  biggestTile: number;
  moves: number;
  isGameEnded: boolean;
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
  onOpponentJoined,
  onErrorToast,
}: UseDuelRoomOptions): UseDuelRoomResult {
  const playerId = useMemo(() => getDuelPlayerId(), []);
  const [scopedState, setScopedState] = useState<ScopedDuelRoomState | null>(null);
  const joinedNotifiedRef = useRef<string | null>(null);
  const latestTelemetryRef = useRef({
    score,
    biggestTile,
    moves,
    isGameEnded,
    playerName,
  });

  useEffect(() => {
    latestTelemetryRef.current = {
      score,
      biggestTile,
      moves,
      isGameEnded,
      playerName,
    };
  }, [score, biggestTile, moves, isGameEnded, playerName]);

  const activeSeed = playMode === 'duel' && duel ? sanitizeRoomSeed(duel.seed) : null;
  const activeGrid = duel?.gridSize ?? 4;
  const activeMode = duel?.spawnMode ?? 'progressive';

  const duelRoom = activeSeed && scopedState?.seed === activeSeed ? scopedState.room : null;
  const duelRoomError = activeSeed && scopedState?.seed === activeSeed ? scopedState.error : null;

  const applyRoomUpdate = useCallback(
    (seed: string, room: DuelRoomSnapshot | null) => {
      setScopedState({ seed, room, error: null });
      if (room && room.players.length >= 2) {
        const opp = room.players.find((p) => p.id !== playerId);
        if (opp && joinedNotifiedRef.current !== room.seed) {
          joinedNotifiedRef.current = room.seed;
          onOpponentJoined?.(opp.name);
        }
      }
    },
    [playerId, onOpponentJoined]
  );

  // Join & subscribe when entering a duel room
  useEffect(() => {
    if (!activeSeed) {
      joinedNotifiedRef.current = null;
      return;
    }

    let cancelled = false;
    joinedNotifiedRef.current = null;

    const unsubscribeLocal = subscribeToLocalDuelUpdates(activeSeed, (incoming) => {
      if (cancelled) return;
      applyRoomUpdate(activeSeed, incoming);
    });

    const performJoin = async () => {
      const t = latestTelemetryRef.current;
      const result = await syncDuelRoom({
        seed: activeSeed,
        playerId,
        playerName: t.playerName,
        gridSize: activeGrid,
        spawnMode: activeMode,
        score: t.score,
        biggestTile: t.biggestTile,
        moves: t.moves,
        finished: t.isGameEnded,
        action: 'join',
      });
      if (cancelled) return;
      if (!result.ok && result.full) {
        const msg = result.error || 'This duel room already has 2 players.';
        setScopedState({ seed: activeSeed, room: result.room, error: msg });
        onErrorToast?.(msg);
        return;
      }
      if (result.room) {
        applyRoomUpdate(activeSeed, result.room);
      }
    };

    void performJoin();

    const pollInterval = setInterval(() => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void fetchDuelRoomSnapshot(activeSeed).then((room) => {
        if (cancelled || !room) return;
        applyRoomUpdate(activeSeed, room);
      });
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
      unsubscribeLocal();
    };
  }, [activeSeed, activeGrid, activeMode, playerId, applyRoomUpdate, onErrorToast]);

  const joinedCount = duelRoom?.players.length ?? 0;

  // Push live score/move/end-state updates immediately during an active duel
  useEffect(() => {
    if (!activeSeed || duelRoomError) return;
    if (joinedCount < 2 && moves === 0 && score === 0 && !isGameEnded) {
      return;
    }

    let cancelled = false;
    void syncDuelRoom({
      seed: activeSeed,
      playerId,
      playerName,
      gridSize: activeGrid,
      spawnMode: activeMode,
      score,
      biggestTile,
      moves,
      finished: isGameEnded,
      action: 'sync',
    }).then((res) => {
      if (cancelled || !res.ok || !res.room) return;
      applyRoomUpdate(activeSeed, res.room);
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeSeed,
    activeGrid,
    activeMode,
    playerId,
    playerName,
    score,
    biggestTile,
    moves,
    isGameEnded,
    duelRoomError,
    joinedCount,
    applyRoomUpdate,
  ]);

  const leaveActiveDuelRoom = useCallback(async () => {
    if (!activeSeed) return;
    const t = latestTelemetryRef.current;
    await syncDuelRoom({
      seed: activeSeed,
      playerId,
      playerName: t.playerName,
      gridSize: activeGrid,
      spawnMode: activeMode,
      score: t.score,
      biggestTile: t.biggestTile,
      moves: t.moves,
      finished: true,
      action: 'leave',
    });
    setScopedState(null);
  }, [activeSeed, activeGrid, activeMode, playerId]);

  // Clean up waiting-room slot if user closes the tab before opponent joins
  useEffect(() => {
    if (!activeSeed || joinedCount >= 2 || typeof window === 'undefined') return;
    const onPageHide = () => {
      const t = latestTelemetryRef.current;
      void syncDuelRoom({
        seed: activeSeed,
        playerId,
        playerName: t.playerName,
        gridSize: activeGrid,
        spawnMode: activeMode,
        score: t.score,
        biggestTile: t.biggestTile,
        moves: t.moves,
        finished: true,
        action: 'leave',
      });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [activeSeed, activeGrid, activeMode, playerId, joinedCount]);

  const mePlayer = duelRoom?.players.find((p) => p.id === playerId) ?? null;
  const opponentPlayer = duelRoom?.players.find((p) => p.id !== playerId) ?? null;
  const isDuelWaiting = Boolean(
    activeSeed && !duelRoomError && (!duelRoom || duelRoom.players.length < 2)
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
