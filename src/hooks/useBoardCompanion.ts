import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Direction,
  GridCell,
  GridSize,
  SpawnMode,
  Tile,
} from '../types/game';
import type { CompanionId } from '../types/settings';
import { scoreCandidateMovesAsync } from '../utils/aiWorkerClient';
import {
  buildContextReaction,
  buildMilestoneReactionMessage,
  COMPANION_COOLDOWN_MOVES,
  COMPANION_COMBO_COOLDOWN_MOVES,
  evaluateMoveForCompanion,
  getMilestoneThreshold,
  type CompanionReaction,
} from '../utils/companions';

export interface MoveCommittedContext {
  beforeTiles: Tile[];
  direction: Direction;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  blockedCells: GridCell[];
  mergedCount: number;
  highestMergedTile: number;
  biggestTile: number;
  comboStreak: number;
  moveNumber: number;
  fromAutoPlay: boolean;
  isGameOver: boolean;
}

interface UseBoardCompanionOptions {
  enabled: boolean;
  companionId: CompanionId;
  gameKey: string;
  moves: number;
  tiles: Tile[];
  isBlitz?: boolean;
  blitzSeconds?: number;
  isGameOver?: boolean;
  duelScoreDelta?: number | null;
  duelOppBiggestTile?: number;
  isDuelWon?: boolean;
}

interface ScopedReaction {
  reaction: CompanionReaction;
  companionId: CompanionId;
  gameKey: string;
}

function getPeakTile(tiles: Tile[]): number {
  let max = 0;
  for (const t of tiles) {
    if (t.value > max) max = t.value;
  }
  return max;
}

const REACTION_TTL_MS = 6500;

export function useBoardCompanion({
  enabled,
  companionId,
  gameKey,
  moves,
  tiles,
  isBlitz = false,
  blitzSeconds = 0,
  isGameOver = false,
  duelScoreDelta = null,
  duelOppBiggestTile,
  isDuelWon = false,
}: UseBoardCompanionOptions) {
  const [scopedReaction, setScopedReaction] = useState<ScopedReaction | null>(null);
  const [prevTrack, setPrevTrack] = useState({
    enabled,
    companionId,
    gameKey,
    moves,
  });

  // Adjust derived reaction synchronously during render on lifecycle invalidation
  // (reset, undo, disable, character change, or active game switch) so stale
  // messages can never reappear after their fade timer is cancelled.
  if (
    prevTrack.enabled !== enabled ||
    prevTrack.companionId !== companionId ||
    prevTrack.gameKey !== gameKey ||
    (moves === 0 && prevTrack.moves !== 0) ||
    moves < prevTrack.moves
  ) {
    setPrevTrack({ enabled, companionId, gameKey, moves });
    if (scopedReaction !== null) {
      setScopedReaction(null);
    }
  } else if (prevTrack.moves !== moves) {
    setPrevTrack({ enabled, companionId, gameKey, moves });
  }

  const celebratedPeakRef = useRef<number>(getPeakTile(tiles));
  const lastReactionMoveRef = useRef<number>(moves);
  const prevMovesRef = useRef<number>(moves);
  const prevGameKeyRef = useRef<string>(gameKey);
  const blitzWarnedRef = useRef<boolean>(false);
  const gameOverNotifiedRef = useRef<boolean>(false);
  const prevDuelAheadRef = useRef<boolean | null>(null);
  const prevDuelOppRef = useRef<{ gameKey: string; peak: number }>({
    gameKey,
    peak: duelOppBiggestTile ?? 0,
  });
  const latestMovesRef = useRef<number>(moves);
  const latestEnabledRef = useRef<boolean>(enabled);
  const latestCompanionIdRef = useRef<CompanionId>(companionId);
  const latestGameKeyRef = useRef<string>(gameKey);
  const evalAbortRef = useRef<AbortController | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionIdRef = useRef<number>(0);

  useEffect(() => {
    latestMovesRef.current = moves;
    latestEnabledRef.current = enabled;
    latestCompanionIdRef.current = companionId;
    latestGameKeyRef.current = gameKey;
  }, [moves, enabled, companionId, gameKey]);

  const cancelPendingEvaluation = useCallback(() => {
    if (evalAbortRef.current) {
      evalAbortRef.current.abort();
      evalAbortRef.current = null;
    }
  }, []);

  const clearScheduledFade = useCallback(() => {
    if (clearTimerRef.current !== null) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  const showReaction = useCallback(
    (
      mood: 'milestone' | 'good' | 'bad',
      message: string,
      moveNumber: number,
      targetCompanion: CompanionId,
      targetGameKey: string
    ) => {
      clearScheduledFade();
      reactionIdRef.current += 1;
      const next: ScopedReaction = {
        reaction: {
          id: reactionIdRef.current,
          mood,
          message,
          moveNumber,
        },
        companionId: targetCompanion,
        gameKey: targetGameKey,
      };
      setScopedReaction(next);
      clearTimerRef.current = setTimeout(() => {
        clearTimerRef.current = null;
        setScopedReaction((prev) =>
          prev?.reaction.id === next.reaction.id ? null : prev
        );
      }, REACTION_TTL_MS);
    },
    [clearScheduledFade]
  );

  useEffect(() => {
    if (!enabled) {
      cancelPendingEvaluation();
      clearScheduledFade();
    }
  }, [enabled, cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    cancelPendingEvaluation();
    clearScheduledFade();
  }, [companionId, cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    const gameChanged = prevGameKeyRef.current !== gameKey;
    if (gameChanged || moves === 0) {
      cancelPendingEvaluation();
      clearScheduledFade();
      celebratedPeakRef.current = getPeakTile(tiles);
      lastReactionMoveRef.current = gameChanged ? moves : 0;
      blitzWarnedRef.current = false;
      gameOverNotifiedRef.current = false;
      prevDuelAheadRef.current = null;
    } else if (moves < prevMovesRef.current) {
      // Undo reverted moves within the same game; retain peak floor so Undo cannot farm milestones
      cancelPendingEvaluation();
      clearScheduledFade();
      lastReactionMoveRef.current = Math.min(lastReactionMoveRef.current, moves);
      celebratedPeakRef.current = Math.max(celebratedPeakRef.current, getPeakTile(tiles));
    }
    prevGameKeyRef.current = gameKey;
    prevMovesRef.current = moves;
  }, [gameKey, moves, tiles, cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    return () => {
      cancelPendingEvaluation();
      clearScheduledFade();
    };
  }, [cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    if (!enabled || moves === 0) return;
    if (isGameOver && !gameOverNotifiedRef.current) {
      gameOverNotifiedRef.current = true;
      cancelPendingEvaluation();
      const ctxReply = buildContextReaction(
        companionId,
        duelScoreDelta !== null
          ? { kind: 'duel-finish', won: isDuelWon }
          : { kind: 'game-over', biggestTile: getPeakTile(tiles) }
      );
      showReaction(ctxReply.mood, ctxReply.message, moves, companionId, gameKey);
      return;
    }
    if (!isGameOver) {
      gameOverNotifiedRef.current = false;
    }
    if (isBlitz && !blitzWarnedRef.current && blitzSeconds > 0 && blitzSeconds <= 15) {
      blitzWarnedRef.current = true;
      cancelPendingEvaluation();
      const ctxReply = buildContextReaction(companionId, {
        kind: 'blitz-crunch',
        secondsLeft: blitzSeconds,
      });
      showReaction(ctxReply.mood, ctxReply.message, moves, companionId, gameKey);
    }
  }, [
    enabled,
    moves,
    isGameOver,
    isDuelWon,
    duelScoreDelta,
    isBlitz,
    blitzSeconds,
    companionId,
    gameKey,
    tiles,
    cancelPendingEvaluation,
    showReaction,
  ]);

  useEffect(() => {
    if (!enabled || moves < 3 || duelScoreDelta === null || isGameOver) {
      if (duelScoreDelta === null) prevDuelAheadRef.current = null;
      return;
    }
    if (duelScoreDelta === 0) return;
    const nowAhead = duelScoreDelta > 0;
    if (prevDuelAheadRef.current !== null && prevDuelAheadRef.current !== nowAhead) {
      cancelPendingEvaluation();
      const ctxReply = buildContextReaction(companionId, {
        kind: 'duel-overtake',
        ahead: nowAhead,
      });
      showReaction(ctxReply.mood, ctxReply.message, moves, companionId, gameKey);
    }
    prevDuelAheadRef.current = nowAhead;
  }, [
    enabled,
    moves,
    duelScoreDelta,
    isGameOver,
    companionId,
    gameKey,
    cancelPendingEvaluation,
    showReaction,
  ]);

  useEffect(() => {
    if (prevDuelOppRef.current.gameKey !== gameKey) {
      prevDuelOppRef.current = {
        gameKey,
        peak: duelOppBiggestTile ?? 0,
      };
      return;
    }
    if (duelOppBiggestTile === undefined) return;
    if (duelOppBiggestTile < 128) {
      if (duelOppBiggestTile > prevDuelOppRef.current.peak) {
        prevDuelOppRef.current.peak = duelOppBiggestTile;
      }
      return;
    }
    if (duelOppBiggestTile <= prevDuelOppRef.current.peak) return;
    prevDuelOppRef.current.peak = duelOppBiggestTile;
    if (!enabled || isGameOver) return;
    cancelPendingEvaluation();
    const ctxReply = buildContextReaction(companionId, {
      kind: 'duel-milestone',
      tileValue: duelOppBiggestTile,
    });
    showReaction(ctxReply.mood, ctxReply.message, moves, companionId, gameKey);
  }, [
    enabled,
    duelOppBiggestTile,
    isGameOver,
    companionId,
    gameKey,
    moves,
    cancelPendingEvaluation,
    showReaction,
  ]);

  const notifyMoveCommitted = useCallback(
    (ctx: MoveCommittedContext) => {
      const targetGameKey = latestGameKeyRef.current;
      const milestoneFloor = getMilestoneThreshold(ctx.spawnMode);
      const isNewMilestone =
        ctx.biggestTile >= milestoneFloor && ctx.biggestTile > celebratedPeakRef.current;

      if (isNewMilestone) {
        celebratedPeakRef.current = ctx.biggestTile;
        cancelPendingEvaluation();
        lastReactionMoveRef.current = ctx.moveNumber;
        if (latestEnabledRef.current) {
          const activeId = latestCompanionIdRef.current;
          showReaction(
            'milestone',
            buildMilestoneReactionMessage(activeId, ctx.biggestTile, ctx.moveNumber),
            ctx.moveNumber,
            activeId,
            targetGameKey
          );
        }
        return;
      }

      if (!latestEnabledRef.current || ctx.fromAutoPlay || ctx.isGameOver) {
        return;
      }

      if (ctx.comboStreak >= 4 && ctx.moveNumber - lastReactionMoveRef.current >= 2) {
        lastReactionMoveRef.current = ctx.moveNumber;
        const activeId = latestCompanionIdRef.current;
        const comboReply = buildContextReaction(activeId, {
          kind: 'combo-fever',
          comboStreak: ctx.comboStreak,
        });
        showReaction(
          comboReply.mood,
          comboReply.message,
          ctx.moveNumber,
          activeId,
          targetGameKey
        );
        return;
      }

      const bigBurst =
        ctx.comboStreak >= 3 || ctx.mergedCount >= 2 || ctx.highestMergedTile >= 64;
      const minGap = bigBurst
        ? COMPANION_COMBO_COOLDOWN_MOVES
        : COMPANION_COOLDOWN_MOVES;
      const movesSinceReaction = ctx.moveNumber - lastReactionMoveRef.current;

      if (ctx.moveNumber < 4 || movesSinceReaction < minGap) {
        return;
      }

      cancelPendingEvaluation();
      const ctrl = new AbortController();
      evalAbortRef.current = ctrl;
      const evalDepth = ctx.gridSize === 4 ? 3 : 2;

      void scoreCandidateMovesAsync(
        ctx.beforeTiles,
        ctx.gridSize,
        ctx.spawnMode,
        ctx.blockedCells,
        ctrl.signal,
        evalDepth
      )
        .then((candidates) => {
          if (evalAbortRef.current === ctrl) {
            evalAbortRef.current = null;
          }
          if (ctrl.signal.aborted || !latestEnabledRef.current) return;
          if (latestGameKeyRef.current !== targetGameKey) return;
          if (latestMovesRef.current - ctx.moveNumber > 1) return;

          const latestGap = ctx.moveNumber - lastReactionMoveRef.current;
          if (latestGap < minGap) return;

          const activeId = latestCompanionIdRef.current;
          const verdict = evaluateMoveForCompanion({
            companionId: activeId,
            playedDir: ctx.direction,
            candidates,
            moveNumber: ctx.moveNumber,
            movesSinceReaction: latestGap,
            mergedCount: ctx.mergedCount,
            highestMergedTile: ctx.highestMergedTile,
            comboStreak: ctx.comboStreak,
          });
          if (!verdict) return;

          lastReactionMoveRef.current = ctx.moveNumber;
          showReaction(
            verdict.mood,
            verdict.message,
            ctx.moveNumber,
            activeId,
            targetGameKey
          );
        })
        .catch(() => {
          if (evalAbortRef.current === ctrl) {
            evalAbortRef.current = null;
          }
        });
    },
    [cancelPendingEvaluation, showReaction]
  );

  const visibleReaction =
    enabled &&
    scopedReaction &&
    (moves > 0 || scopedReaction.reaction.moveNumber === 0) &&
    scopedReaction.companionId === companionId &&
    scopedReaction.gameKey === gameKey
      ? scopedReaction.reaction
      : null;

  return {
    reaction: visibleReaction,
    notifyMoveCommitted,
  };
}
