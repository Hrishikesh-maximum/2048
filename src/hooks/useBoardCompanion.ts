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
  gridSize: GridSize;
  spawnMode: SpawnMode;
  moves: number;
  tiles: Tile[];
}

interface ScopedReaction {
  reaction: CompanionReaction;
  companionId: CompanionId;
  gridSize: GridSize;
  spawnMode: SpawnMode;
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
  gridSize,
  spawnMode,
  moves,
  tiles,
}: UseBoardCompanionOptions) {
  const [scopedReaction, setScopedReaction] = useState<ScopedReaction | null>(null);

  const celebratedPeakRef = useRef<number>(getPeakTile(tiles));
  const lastReactionMoveRef = useRef<number>(moves);
  const prevMovesRef = useRef<number>(moves);
  const latestMovesRef = useRef<number>(moves);
  const latestEnabledRef = useRef<boolean>(enabled);
  const latestCompanionIdRef = useRef<CompanionId>(companionId);
  const latestGridSizeRef = useRef<GridSize>(gridSize);
  const latestSpawnModeRef = useRef<SpawnMode>(spawnMode);
  const evalAbortRef = useRef<AbortController | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionIdRef = useRef<number>(0);

  useEffect(() => {
    latestMovesRef.current = moves;
    latestEnabledRef.current = enabled;
    latestCompanionIdRef.current = companionId;
    latestGridSizeRef.current = gridSize;
    latestSpawnModeRef.current = spawnMode;
  }, [moves, enabled, companionId, gridSize, spawnMode]);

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
      targetGridSize: GridSize,
      targetSpawnMode: SpawnMode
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
        gridSize: targetGridSize,
        spawnMode: targetSpawnMode,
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

  // Reset per-run peak tracker on board mode/size changes
  useEffect(() => {
    cancelPendingEvaluation();
    clearScheduledFade();
    celebratedPeakRef.current = getPeakTile(tiles);
    lastReactionMoveRef.current = moves;
    prevMovesRef.current = moves;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridSize, spawnMode]);

  useEffect(() => {
    if (!enabled) {
      cancelPendingEvaluation();
      clearScheduledFade();
    }
  }, [enabled, cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    clearScheduledFade();
  }, [companionId, clearScheduledFade]);

  useEffect(() => {
    if (moves === 0) {
      cancelPendingEvaluation();
      clearScheduledFade();
      celebratedPeakRef.current = getPeakTile(tiles);
      lastReactionMoveRef.current = 0;
    } else if (moves < prevMovesRef.current) {
      // Undo reverted moves; keep peak floor so Undo cannot re-trigger the same tile celebration
      cancelPendingEvaluation();
      lastReactionMoveRef.current = Math.min(lastReactionMoveRef.current, moves);
      celebratedPeakRef.current = Math.max(celebratedPeakRef.current, getPeakTile(tiles));
    }
    prevMovesRef.current = moves;
  }, [moves, tiles, cancelPendingEvaluation, clearScheduledFade]);

  useEffect(() => {
    return () => {
      cancelPendingEvaluation();
      clearScheduledFade();
    };
  }, [cancelPendingEvaluation, clearScheduledFade]);

  const notifyMoveCommitted = useCallback(
    (ctx: MoveCommittedContext) => {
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
            ctx.gridSize,
            ctx.spawnMode
          );
        }
        return;
      }

      if (!latestEnabledRef.current || ctx.fromAutoPlay || ctx.isGameOver) {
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
          if (
            latestGridSizeRef.current !== ctx.gridSize ||
            latestSpawnModeRef.current !== ctx.spawnMode
          ) {
            return;
          }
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
            ctx.gridSize,
            ctx.spawnMode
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
    moves > 0 &&
    scopedReaction &&
    scopedReaction.companionId === companionId &&
    scopedReaction.gridSize === gridSize &&
    scopedReaction.spawnMode === spawnMode
      ? scopedReaction.reaction
      : null;

  return {
    reaction: visibleReaction,
    notifyMoveCommitted,
  };
}
