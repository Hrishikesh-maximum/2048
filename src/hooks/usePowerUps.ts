import { useCallback, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  ActivePowerUpTool,
  BestReplayRecord,
  GameState,
  GridSize,
  ReplayEvent,
  SavedGameState,
  SpawnMode,
  Tile,
} from '../types/game';
import type { AchievementCheckContext } from '../utils/achievements';
import {
  applyHammerPowerUp,
  applySwapPowerUp,
  canMakeAnyMove,
  serializeTiles,
} from '../utils/gameLogic';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface UsePowerUpsOptions {
  gameState: GameState;
  setGameState: Dispatch<SetStateAction<GameState>>;
  isMovingRef: MutableRefObject<boolean>;
  hapticsEnabled: boolean;
  currentUserIdRef?: { current: number | undefined };
  setIsAutoPlaying: Dispatch<SetStateAction<boolean>>;
  onGameOverOrReset?: (
    gridSize: GridSize,
    score: number,
    biggestTile: number,
    moves: number,
    spawnMode?: SpawnMode
  ) => void;
  onAchievementCheck?: (ctx: AchievementCheckContext) => void;
  onBestReplayCandidate?: (record: BestReplayRecord) => void;
}

/**
 * Encapsulates Arcade power-up targeting and board mutations (Hammer, Swap, Freeze).
 */
export function usePowerUps({
  gameState,
  setGameState,
  isMovingRef,
  hapticsEnabled,
  currentUserIdRef,
  setIsAutoPlaying,
  onGameOverOrReset,
  onAchievementCheck,
  onBestReplayCandidate,
}: UsePowerUpsOptions) {
  const [activePowerUpTool, setActivePowerUpTool] = useState<ActivePowerUpTool>(null);
  const [swapFirstTileId, setSwapFirstTileId] = useState<string | null>(null);

  const resetPowerUpSelection = useCallback(() => {
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
  }, []);

  const buildUndoSnapshot = useCallback(
    (): SavedGameState => ({
      tiles: gameState.tiles,
      score: gameState.score,
      moves: gameState.moves,
      powerUps: gameState.powerUps,
      freezeActive: gameState.freezeActive,
      powerUpMilestoneMax: gameState.powerUpMilestoneMax,
    }),
    [
      gameState.tiles,
      gameState.score,
      gameState.moves,
      gameState.powerUps,
      gameState.freezeActive,
      gameState.powerUpMilestoneMax,
    ]
  );

  const activatePowerUp = useCallback(
    (type: 'hammer' | 'swap' | 'freeze') => {
      if (isMovingRef.current) return;
      if (gameState.spawnMode !== 'arcade' || gameState.isGameOver || gameState.timeUp) return;
      if (gameState.powerUps[type] <= 0) return;

      soundManager.playClick();
      setIsAutoPlaying(false);

      if (type === 'freeze') {
        if (gameState.freezeActive) return;
        const snapshot = buildUndoSnapshot();
        const runOwnerUserId = gameState.ownerUserId ?? currentUserIdRef?.current;
        const nextFreezeEvent: ReplayEvent = {
          kind: 'powerup',
          type: 'freeze',
          tilesAfter: serializeTiles(gameState.tiles),
          scoreAfter: gameState.score,
        };
        setGameState((prev) => ({
          ...prev,
          freezeActive: true,
          powerUps: { ...prev.powerUps, freeze: Math.max(0, prev.powerUps.freeze - 1) },
          replayEvents: [...prev.replayEvents.slice(-1499), nextFreezeEvent],
          ownerUserId: prev.ownerUserId ?? runOwnerUserId,
          history:
            prev.playMode === 'daily' || prev.playMode === 'duel'
              ? []
              : [...prev.history.slice(-4), snapshot],
        }));
        onAchievementCheck?.({
          biggestTile: gameState.tiles.reduce((m, t) => Math.max(m, t.value), 1),
          score: gameState.score,
          gridSize: gameState.gridSize,
          spawnMode: gameState.spawnMode,
          playMode: gameState.playMode,
          timerSeconds: gameState.elapsedSeconds,
          undosUsed: gameState.undosUsed,
          hintsUsed: gameState.hintsUsed,
          hasWon: gameState.hasWon,
          isGameOver: gameState.isGameOver,
          powerUpUsed: true,
        });
        return;
      }

      if (activePowerUpTool === type) {
        setActivePowerUpTool(null);
        setSwapFirstTileId(null);
      } else {
        setActivePowerUpTool(type);
        setSwapFirstTileId(null);
      }
    },
    [
      gameState,
      activePowerUpTool,
      isMovingRef,
      currentUserIdRef,
      buildUndoSnapshot,
      setGameState,
      setIsAutoPlaying,
      onAchievementCheck,
    ]
  );

  const commitTilePowerUp = useCallback(
    (type: 'hammer' | 'swap', nextTiles: Tile[]) => {
      const gameOver = !canMakeAnyMove(
        nextTiles,
        gameState.gridSize,
        gameState.spawnMode,
        gameState.blockedCells
      );
      if (gameOver) {
        soundManager.playGameOver();
        if (hapticsEnabled) triggerHaptic('gameover');
        setIsAutoPlaying(false);
      } else {
        soundManager.playMerge(type === 'swap' ? 32 : 16);
        if (hapticsEnabled) triggerHaptic('merge');
      }

      const snapshot = buildUndoSnapshot();
      const runOwnerUserId = gameState.ownerUserId ?? currentUserIdRef?.current;
      const evt: ReplayEvent = {
        kind: 'powerup',
        type,
        tilesAfter: serializeTiles(nextTiles),
        scoreAfter: gameState.score,
      };
      const updatedEvents = [...gameState.replayEvents.slice(-1499), evt];
      const biggestTile = nextTiles.reduce((m, t) => Math.max(m, t.value), 1);

      setGameState((prev) => ({
        ...prev,
        tiles: nextTiles,
        powerUps: { ...prev.powerUps, [type]: Math.max(0, prev.powerUps[type] - 1) },
        isGameOver: gameOver,
        replayEvents: updatedEvents,
        ownerUserId: prev.ownerUserId ?? runOwnerUserId,
        history:
          prev.playMode === 'daily' || prev.playMode === 'duel'
            ? []
            : [...prev.history.slice(-4), snapshot],
      }));

      setActivePowerUpTool(null);
      setSwapFirstTileId(null);

      if (gameOver) {
        if (gameState.playMode !== 'duel') {
          onGameOverOrReset?.(
            gameState.gridSize,
            gameState.score,
            biggestTile,
            gameState.moves,
            gameState.spawnMode
          );
        }
        onBestReplayCandidate?.({
          score: gameState.score,
          biggestTile,
          moves: gameState.moves,
          timerSeconds: gameState.elapsedSeconds,
          gridSize: gameState.gridSize,
          spawnMode: gameState.spawnMode,
          blockedCells: gameState.blockedCells,
          initialTiles: gameState.initialTiles,
          ...(gameState.initialScore ? { initialScore: gameState.initialScore } : {}),
          ...(gameState.truncatedMoves ? { truncatedMoves: gameState.truncatedMoves } : {}),
          replayEvents: updatedEvents,
          recordedAt: new Date().toISOString(),
          ...(runOwnerUserId !== undefined ? { ownerUserId: runOwnerUserId } : {}),
        });
      }

      onAchievementCheck?.({
        biggestTile,
        score: gameState.score,
        gridSize: gameState.gridSize,
        spawnMode: gameState.spawnMode,
        playMode: gameState.playMode,
        timerSeconds: gameState.elapsedSeconds,
        undosUsed: gameState.undosUsed,
        hintsUsed: gameState.hintsUsed,
        hasWon: gameState.hasWon,
        isGameOver: gameOver,
        powerUpUsed: true,
      });
    },
    [
      gameState,
      hapticsEnabled,
      currentUserIdRef,
      buildUndoSnapshot,
      setGameState,
      setIsAutoPlaying,
      onGameOverOrReset,
      onBestReplayCandidate,
      onAchievementCheck,
    ]
  );

  const handleTileClick = useCallback(
    (tileId: string) => {
      if (isMovingRef.current) return;
      if (gameState.isGameOver || gameState.timeUp) return;
      if (!activePowerUpTool) return;

      if (activePowerUpTool === 'hammer') {
        const nextTiles = applyHammerPowerUp(gameState.tiles, tileId);
        if (!nextTiles) return;
        commitTilePowerUp('hammer', nextTiles);
        return;
      }

      if (activePowerUpTool === 'swap') {
        if (!swapFirstTileId) {
          soundManager.playClick();
          setSwapFirstTileId(tileId);
          return;
        }
        if (swapFirstTileId === tileId) {
          setSwapFirstTileId(null);
          return;
        }
        const nextTiles = applySwapPowerUp(gameState.tiles, swapFirstTileId, tileId);
        if (!nextTiles) return;
        commitTilePowerUp('swap', nextTiles);
      }
    },
    [activePowerUpTool, swapFirstTileId, gameState.isGameOver, gameState.timeUp, gameState.tiles, isMovingRef, commitTilePowerUp]
  );

  return {
    activePowerUpTool,
    swapFirstTileId,
    activatePowerUp,
    handleTileClick,
    resetPowerUpSelection,
  };
}
