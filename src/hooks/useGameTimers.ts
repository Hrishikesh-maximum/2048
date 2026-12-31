import { useEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import type { BestReplayRecord, Direction, GameState, GridSize, SpawnMode, Tile } from '../types/game';
import type { AutoPlaySpeed } from '../types/settings';
import { getBestMoveHintAsync } from '../utils/aiWorkerClient';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface LiveGameMeta {
  timer: number;
  elapsedSeconds: number;
  moves: number;
  spawnMode: GameState['spawnMode'];
  isEnded: boolean;
}

interface UseGameTimersOptions {
  gameState: GameState;
  setGameState: Dispatch<SetStateAction<GameState>>;
  isPaused: boolean;
  effectiveHasContinued: boolean;
  isAutoPlaying: boolean;
  setIsAutoPlaying: Dispatch<SetStateAction<boolean>>;
  autoPlaySpeed: AutoPlaySpeed;
  hapticsEnabled: boolean;
  isMovingRef: MutableRefObject<boolean>;
  isInteractionLockedRef?: RefObject<boolean>;
  timeUpHandledRef: MutableRefObject<boolean>;
  moveEpochRef: MutableRefObject<number>;
  moveTimeoutRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  queuedDirectionRef: MutableRefObject<Direction | null>;
  elapsedSecondsRef: MutableRefObject<number>;
  liveMetaRef: MutableRefObject<LiveGameMeta>;
  setSlidingTiles: Dispatch<SetStateAction<Tile[] | null>>;
  clearPendingMove: () => void;
  handleMove: (direction: Direction, fromAutoPlay?: boolean) => void;
  onGameOverOrReset?: (
    gridSize: GridSize,
    score: number,
    biggestTile: number,
    moves: number,
    spawnMode?: SpawnMode
  ) => void;
  onBestReplayCandidate?: (record: BestReplayRecord) => void;
}

/**
 * Manages the 1-second play/Blitz countdown interval, time-up settlement, and Expectimax AI Auto-Pilot loop.
 */
export function useGameTimers({
  gameState,
  setGameState,
  isPaused,
  effectiveHasContinued,
  isAutoPlaying,
  setIsAutoPlaying,
  autoPlaySpeed,
  hapticsEnabled,
  isMovingRef,
  isInteractionLockedRef,
  timeUpHandledRef,
  moveEpochRef,
  moveTimeoutRef,
  queuedDirectionRef,
  elapsedSecondsRef,
  liveMetaRef,
  setSlidingTiles,
  clearPendingMove,
  handleMove,
  onGameOverOrReset,
  onBestReplayCandidate,
}: UseGameTimersOptions) {

  // 1-second play/countdown interval (counts elapsed time independently of Blitz bonus seconds)
  useEffect(() => {
    if (isPaused || gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) {
      return;
    }

    const interval = setInterval(() => {
      if (isInteractionLockedRef?.current) return;
      const meta = liveMetaRef.current;
      if (meta.isEnded) return;
      if (meta.moves === 0 && (meta.spawnMode === 'blitz' || meta.timer === 0)) {
        return;
      }

      meta.elapsedSeconds += 1;
      elapsedSecondsRef.current = meta.elapsedSeconds;
      if (meta.spawnMode === 'blitz') {
        if (meta.timer <= 1) {
          meta.timer = 0;
          meta.isEnded = true;
          moveEpochRef.current += 1;
          if (moveTimeoutRef.current !== null) {
            clearTimeout(moveTimeoutRef.current);
            moveTimeoutRef.current = null;
          }
          queuedDirectionRef.current = null;
          isMovingRef.current = false;
          setSlidingTiles(null);
        } else {
          meta.timer -= 1;
        }
      } else {
        meta.timer += 1;
      }

      setGameState((prev) => {
        if (isInteractionLockedRef?.current) return prev;
        if (prev.isGameOver || prev.timeUp) return prev;
        if (prev.moves === 0 && (prev.spawnMode === 'blitz' || prev.timer === 0)) {
          return prev;
        }
        const nextElapsed = prev.elapsedSeconds + 1;
        if (prev.spawnMode === 'blitz') {
          if (prev.timer <= 1) {
            return {
              ...prev,
              timer: 0,
              elapsedSeconds: nextElapsed,
              isGameOver: true,
              timeUp: true,
            };
          }
          return {
            ...prev,
            timer: prev.timer - 1,
            elapsedSeconds: nextElapsed,
          };
        }
        return {
          ...prev,
          timer: prev.timer + 1,
          elapsedSeconds: nextElapsed,
        };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [
    isPaused,
    gameState.isGameOver,
    gameState.hasWon,
    effectiveHasContinued,
    setGameState,
    liveMetaRef,
    elapsedSecondsRef,
    moveEpochRef,
    moveTimeoutRef,
    queuedDirectionRef,
    isMovingRef,
    isInteractionLockedRef,
    setSlidingTiles,
  ]);

  // One-shot time-up settlement
  useEffect(() => {
    if (!gameState.timeUp) {
      timeUpHandledRef.current = false;
      return;
    }
    if (gameState.timeUpRecorded || timeUpHandledRef.current) return;
    timeUpHandledRef.current = true;
    clearPendingMove();
    soundManager.playGameOver();
    if (hapticsEnabled) triggerHaptic('gameover');
    const big = gameState.tiles.reduce((m, t) => Math.max(m, t.value), 2);
    if (gameState.playMode !== 'duel') {
      onGameOverOrReset?.(
        gameState.gridSize,
        gameState.score,
        big,
        gameState.moves,
        gameState.spawnMode
      );
    }
    onBestReplayCandidate?.({
      score: gameState.score,
      biggestTile: big,
      moves: gameState.moves,
      timerSeconds: gameState.elapsedSeconds,
      gridSize: gameState.gridSize,
      spawnMode: gameState.spawnMode,
      blockedCells: gameState.blockedCells,
      initialTiles: gameState.initialTiles,
      ...(gameState.initialScore ? { initialScore: gameState.initialScore } : {}),
      ...(gameState.truncatedMoves ? { truncatedMoves: gameState.truncatedMoves } : {}),
      replayEvents: gameState.replayEvents,
      recordedAt: new Date().toISOString(),
      ...(gameState.ownerUserId !== undefined ? { ownerUserId: gameState.ownerUserId } : {}),
    });
    setGameState((prev) =>
      prev.timeUp && !prev.timeUpRecorded ? { ...prev, timeUpRecorded: true } : prev
    );
  }, [
    clearPendingMove,
    gameState.timeUp,
    gameState.timeUpRecorded,
    gameState.tiles,
    gameState.playMode,
    gameState.gridSize,
    gameState.score,
    gameState.moves,
    gameState.elapsedSeconds,
    gameState.spawnMode,
    gameState.blockedCells,
    gameState.initialTiles,
    gameState.initialScore,
    gameState.truncatedMoves,
    gameState.replayEvents,
    gameState.ownerUserId,
    hapticsEnabled,
    onGameOverOrReset,
    onBestReplayCandidate,
    setGameState,
    timeUpHandledRef,
  ]);

  // Keep latest handleMove in a ref so 1-second timer state ticks don't abort in-flight Auto-Pilot worker searches
  const handleMoveRef = useRef(handleMove);
  useEffect(() => {
    handleMoveRef.current = handleMove;
  }, [handleMove]);

  // AI Auto-Pilot loop
  useEffect(() => {
    if (
      !isAutoPlaying ||
      isPaused ||
      gameState.isGameOver ||
      (gameState.hasWon && !effectiveHasContinued)
    ) {
      return;
    }

    const intervalMs = autoPlaySpeed === 'turbo' ? 95 : autoPlaySpeed === 'fast' ? 190 : 340;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (isMovingRef.current || isInteractionLockedRef?.current) return;
      void getBestMoveHintAsync(
        gameState.tiles,
        gameState.gridSize,
        gameState.spawnMode,
        gameState.blockedCells,
        controller.signal
      ).then((dir) => {
        if (controller.signal.aborted || isMovingRef.current || isInteractionLockedRef?.current) return;
        if (!dir) {
          setIsAutoPlaying(false);
          return;
        }
        handleMoveRef.current(dir, true);
      });
    }, intervalMs);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    isAutoPlaying,
    isPaused,
    autoPlaySpeed,
    gameState.isGameOver,
    gameState.hasWon,
    gameState.tiles,
    gameState.gridSize,
    gameState.spawnMode,
    gameState.blockedCells,
    effectiveHasContinued,
    isMovingRef,
    isInteractionLockedRef,
    setIsAutoPlaying,
  ]);
}
