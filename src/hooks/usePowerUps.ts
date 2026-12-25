import { useCallback, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { ActivePowerUpTool, GameState, ReplayEvent } from '../types/game';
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
  setIsAutoPlaying: Dispatch<SetStateAction<boolean>>;
  onAchievementCheck?: (ctx: AchievementCheckContext) => void;
}

/**
 * Encapsulates Arcade power-up targeting and board mutations (Hammer, Swap, Freeze).
 */
export function usePowerUps({
  gameState,
  setGameState,
  isMovingRef,
  hapticsEnabled,
  setIsAutoPlaying,
  onAchievementCheck,
}: UsePowerUpsOptions) {
  const [activePowerUpTool, setActivePowerUpTool] = useState<ActivePowerUpTool>(null);
  const [swapFirstTileId, setSwapFirstTileId] = useState<string | null>(null);

  const resetPowerUpSelection = useCallback(() => {
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
  }, []);

  const activatePowerUp = useCallback(
    (type: 'hammer' | 'swap' | 'freeze') => {
      if (isMovingRef.current) return;
      if (gameState.spawnMode !== 'arcade' || gameState.isGameOver || gameState.timeUp) return;
      if (gameState.powerUps[type] <= 0) return;

      soundManager.playClick();
      setIsAutoPlaying(false);

      if (type === 'freeze') {
        if (gameState.freezeActive) return;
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
    [gameState, activePowerUpTool, isMovingRef, setGameState, setIsAutoPlaying, onAchievementCheck]
  );

  const handleTileClick = useCallback(
    (tileId: string) => {
      if (isMovingRef.current) return;
      if (gameState.isGameOver || gameState.timeUp) return;
      if (!activePowerUpTool) return;

      const emitAchievement = (nextTiles: GameState['tiles']) => {
        onAchievementCheck?.({
          biggestTile: nextTiles.reduce((m, t) => Math.max(m, t.value), 1),
          score: gameState.score,
          gridSize: gameState.gridSize,
          spawnMode: gameState.spawnMode,
          playMode: gameState.playMode,
          timerSeconds: gameState.elapsedSeconds,
          undosUsed: gameState.undosUsed,
          hintsUsed: gameState.hintsUsed,
          hasWon: gameState.hasWon,
          isGameOver: false,
          powerUpUsed: true,
        });
      };

      if (activePowerUpTool === 'hammer') {
        const nextTiles = applyHammerPowerUp(gameState.tiles, tileId);
        if (!nextTiles) return;
        soundManager.playMerge(16);
        if (hapticsEnabled) triggerHaptic('merge');

        const evt: ReplayEvent = {
          kind: 'powerup',
          type: 'hammer',
          tilesAfter: serializeTiles(nextTiles),
          scoreAfter: gameState.score,
        };
        setGameState((prev) => ({
          ...prev,
          tiles: nextTiles,
          powerUps: { ...prev.powerUps, hammer: Math.max(0, prev.powerUps.hammer - 1) },
          isGameOver: !canMakeAnyMove(nextTiles, prev.gridSize, prev.spawnMode, prev.blockedCells),
          replayEvents: [...prev.replayEvents.slice(-1499), evt],
        }));
        setActivePowerUpTool(null);
        emitAchievement(nextTiles);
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
        soundManager.playMerge(32);
        if (hapticsEnabled) triggerHaptic('merge');

        const evt: ReplayEvent = {
          kind: 'powerup',
          type: 'swap',
          tilesAfter: serializeTiles(nextTiles),
          scoreAfter: gameState.score,
        };
        setGameState((prev) => ({
          ...prev,
          tiles: nextTiles,
          powerUps: { ...prev.powerUps, swap: Math.max(0, prev.powerUps.swap - 1) },
          isGameOver: !canMakeAnyMove(nextTiles, prev.gridSize, prev.spawnMode, prev.blockedCells),
          replayEvents: [...prev.replayEvents.slice(-1499), evt],
        }));
        setActivePowerUpTool(null);
        setSwapFirstTileId(null);
        emitAchievement(nextTiles);
      }
    },
    [
      activePowerUpTool,
      swapFirstTileId,
      gameState,
      isMovingRef,
      hapticsEnabled,
      setGameState,
      onAchievementCheck,
    ]
  );

  return {
    activePowerUpTool,
    swapFirstTileId,
    activatePowerUp,
    handleTileClick,
    resetPowerUpSelection,
  };
}
