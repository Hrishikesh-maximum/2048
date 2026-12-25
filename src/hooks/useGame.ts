import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  ActivePowerUpTool,
  BestReplayRecord,
  Direction,
  DuelChallenge,
  GameState,
  GridSize,
  ReplayEvent,
  SavedGameState,
  ScorePopup,
  SpawnMode,
  Tile,
} from '../types/game';
import { useGameTimers } from './useGameTimers';
import type { AnimationSpeed, AutoPlaySpeed } from '../types/settings';
import type { AchievementCheckContext } from '../utils/achievements';
import {
  INITIAL_BLITZ_SECONDS,
  applyHammerPowerUp,
  applySwapPowerUp,
  canMakeAnyMove,
  getBlitzTimeBonusSec,
  getComboBonusMultiplier,
  getTodayDateKey,
  hasWinningTile,
  moveBoard,
  nextSeededRandom,
  serializeTiles,
  spawnRandomTile,
} from '../utils/gameLogic';
import { getBestMoveHint } from '../utils/hintAI';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import {
  clearPersistedGameKeys,
  createFreshBoard,
  defaultPowerUps,
  getBestKey,
  loadBestScore,
  loadGameState,
  loadInitialGameState,
  loadInitialGridSize,
  loadInitialSpawnMode,
  persistGameSnapshot,
} from '../utils/gameStorage';

type ConfettiRunner = ((options?: Record<string, unknown>) => unknown) & {
  create?: (
    canvas?: HTMLCanvasElement,
    options?: { resize?: boolean; useWorker?: boolean }
  ) => (options?: Record<string, unknown>) => unknown;
};

let cachedConfettiRunner: ((options?: Record<string, unknown>) => unknown) | null = null;
function launchVictoryConfetti() {
  const options = {
    particleCount: 120,
    spread: 80,
    origin: { y: 0.5 },
    colors: ['#f59e0b', '#fbbf24', '#fcd34d', '#ea580c', '#38bdf8'],
  };

  if (cachedConfettiRunner) {
    try {
      cachedConfettiRunner(options);
    } catch {
      // Ignore canvas errors in headless environments
    }
    return;
  }

  void import('canvas-confetti')
    .then((mod) => {
      const confetti = mod.default as unknown as ConfettiRunner;
      if (!cachedConfettiRunner && typeof confetti.create === 'function') {
        cachedConfettiRunner = confetti.create(undefined, { resize: true, useWorker: false });
      }
      const runner = cachedConfettiRunner || confetti;
      runner(options);
    })
    .catch(() => {
      // Ignore canvas errors in headless environments
    });
}

interface UseGameOptions {
  soundEnabled: boolean;
  soundVolume?: number;
  hapticsEnabled?: boolean;
  animationsEnabled?: boolean;
  animationSpeed?: AnimationSpeed;
  autoPlaySpeed?: AutoPlaySpeed;
  confettiEnabled?: boolean;
  autoContinue2048?: boolean;
  isPaused?: boolean;
  onWin2048?: (gridSize: GridSize, timer: number, score: number, biggestTile: number) => void;
  onGameOverOrReset?: (gridSize: GridSize, score: number, biggestTile: number, moves: number) => void;
  onProgress?: (gridSize: GridSize, score: number, biggestTile: number) => void;
  onAchievementCheck?: (ctx: AchievementCheckContext) => void;
  onBestReplayCandidate?: (record: BestReplayRecord) => void;
}

export function useGame({
  soundEnabled,
  soundVolume = 80,
  hapticsEnabled = true,
  animationsEnabled = true,
  animationSpeed = 'normal',
  autoPlaySpeed = 'normal',
  confettiEnabled = true,
  autoContinue2048 = false,
  isPaused = false,
  onWin2048,
  onGameOverOrReset,
  onProgress,
  onAchievementCheck,
  onBestReplayCandidate,
}: UseGameOptions) {
  useEffect(() => {
    soundManager.setMuted(!soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    soundManager.setVolume(soundVolume);
  }, [soundVolume]);

  const [gameState, setGameState] = useState<GameState>(loadInitialGameState);
  const [scorePopups, setScorePopups] = useState<ScorePopup[]>([]);
  const [comboStreak, setComboStreak] = useState(0);
  const [blitzBonusSec, setBlitzBonusSec] = useState<number | null>(null);
  const [hintDirection, setHintDirection] = useState<Direction | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [activePowerUpTool, setActivePowerUpTool] = useState<ActivePowerUpTool>(null);
  const [swapFirstTileId, setSwapFirstTileId] = useState<string | null>(null);
  const [slidingTiles, setSlidingTiles] = useState<Tile[] | null>(null);

  const isMovingRef = useRef(false);
  const moveEpochRef = useRef(0);
  const moveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuedDirectionRef = useRef<Direction | null>(null);
  const blitzToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMergeTimeRef = useRef<number>(0);
  const comboStreakRef = useRef<number>(0);
  const comboResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedSecondsRef = useRef<number>(gameState.elapsedSeconds);
  const liveMetaRef = useRef({
    timer: gameState.timer,
    elapsedSeconds: gameState.elapsedSeconds,
    moves: gameState.moves,
    spawnMode: gameState.spawnMode,
    isEnded: gameState.isGameOver || Boolean(gameState.timeUp),
  });

  const clearPendingMove = useCallback(() => {
    moveEpochRef.current += 1;
    if (moveTimeoutRef.current !== null) {
      clearTimeout(moveTimeoutRef.current);
      moveTimeoutRef.current = null;
    }
    queuedDirectionRef.current = null;
    isMovingRef.current = false;
    setSlidingTiles(null);
  }, []);

  useEffect(() => {
    elapsedSecondsRef.current = gameState.elapsedSeconds;
    liveMetaRef.current = {
      timer: gameState.timer,
      elapsedSeconds: gameState.elapsedSeconds,
      moves: gameState.moves,
      spawnMode: gameState.spawnMode,
      isEnded: gameState.isGameOver || Boolean(gameState.timeUp),
    };
  }, [
    gameState.timer,
    gameState.elapsedSeconds,
    gameState.moves,
    gameState.spawnMode,
    gameState.isGameOver,
    gameState.timeUp,
  ]);

  useEffect(() => {
    return () => {
      if (moveTimeoutRef.current !== null) clearTimeout(moveTimeoutRef.current);
      if (comboResetTimerRef.current !== null) clearTimeout(comboResetTimerRef.current);
      if (blitzToastTimerRef.current !== null) clearTimeout(blitzToastTimerRef.current);
    };
  }, []);

  const effectiveHasContinued = gameState.hasContinued || autoContinue2048;

  const handleMove = useCallback(
    (direction: Direction, fromAutoPlay = false) => {
      if (isMovingRef.current) {
        if (!fromAutoPlay && !gameState.isGameOver && !gameState.timeUp && !liveMetaRef.current.isEnded) {
          queuedDirectionRef.current = direction;
        }
        return;
      }
      if (gameState.isGameOver || gameState.timeUp || liveMetaRef.current.isEnded) return;
      if (gameState.hasWon && !effectiveHasContinued) return;

      const size = gameState.gridSize;
      const result = moveBoard(
        gameState.tiles,
        direction,
        size,
        gameState.spawnMode,
        gameState.blockedCells
      );

      if (!result.hasMoved) {
        if (fromAutoPlay) setIsAutoPlaying(false);
        return;
      }

      setHintDirection(null);
      setActivePowerUpTool(null);
      setSwapFirstTileId(null);
      isMovingRef.current = true;
      setSlidingTiles(result.tiles);
      const moveEpoch = ++moveEpochRef.current;

      // Combo Fever Streak calculation on fast consecutive merges (< 2.5s window)
      const nowMs = Date.now();
      let feverBonus = 0;
      if (result.mergedCount > 0) {
        const nextStreak =
          !fromAutoPlay && nowMs - lastMergeTimeRef.current <= 2500
            ? Math.min(5, comboStreakRef.current + 1)
            : 1;
        lastMergeTimeRef.current = nowMs;
        comboStreakRef.current = nextStreak;
        setComboStreak(nextStreak);

        if (comboResetTimerRef.current !== null) {
          clearTimeout(comboResetTimerRef.current);
        }
        comboResetTimerRef.current = setTimeout(() => {
          comboStreakRef.current = 0;
          setComboStreak(0);
        }, 2500);

        const rate = getComboBonusMultiplier(nextStreak);
        if (rate > 0) {
          feverBonus = Math.round(result.scoreGained * rate);
        }

        const highestVal = result.highestMergedTile || 4;
        soundManager.playMerge(highestVal * Math.max(1, Math.min(4, nextStreak - 1)));
        if (hapticsEnabled) triggerHaptic('merge');
      } else {
        soundManager.playMove();
      }

      const totalTurnScore = result.scoreGained + feverBonus;

      if (totalTurnScore > 0) {
        const popupId = `score-${Date.now()}-${Math.random()}`;
        setScorePopups((prev) => [...prev, { id: popupId, value: totalTurnScore }]);
        setTimeout(() => {
          setScorePopups((prev) => prev.filter((p) => p.id !== popupId));
        }, 800);
      }

      // Blitz time bonus on 64+ merges (applied & toasted only when move commits)
      const timeBonusSec =
        gameState.spawnMode === 'blitz' && result.highestMergedTile >= 64
          ? getBlitzTimeBonusSec(result.highestMergedTile)
          : 0;

      const previousStateSnapshot: SavedGameState = {
        tiles: gameState.tiles,
        score: gameState.score,
        moves: gameState.moves,
        powerUps: gameState.powerUps,
        freezeActive: gameState.freezeActive,
        ...(timeBonusSec > 0 ? { blitzBonusSec: timeBonusSec } : {}),
      };

      const newScore = gameState.score + totalTurnScore;
      const newMoves = gameState.moves + 1;
      const moveDelayMs = fromAutoPlay
        ? autoPlaySpeed === 'turbo'
          ? 35
          : autoPlaySpeed === 'fast'
          ? 70
          : 110
        : !animationsEnabled
        ? 0
        : animationSpeed === 'fast'
        ? 65
        : animationSpeed === 'smooth'
        ? 165
        : 110;

      moveTimeoutRef.current = setTimeout(() => {
        if (moveEpoch !== moveEpochRef.current || liveMetaRef.current.isEnded) {
          setSlidingTiles(null);
          queuedDirectionRef.current = null;
          return;
        }
        moveTimeoutRef.current = null;
        setSlidingTiles(null);

        const currentElapsed = elapsedSecondsRef.current;

        if (timeBonusSec > 0) {
          setBlitzBonusSec(timeBonusSec);
          if (blitzToastTimerRef.current !== null) {
            clearTimeout(blitzToastTimerRef.current);
          }
          blitzToastTimerRef.current = setTimeout(() => setBlitzBonusSec(null), 1100);
        }

        let nextRngState = gameState.rngState;
        const rng =
          gameState.playMode === 'daily' || gameState.playMode === 'duel'
            ? () => {
                const [val, next] = nextSeededRandom(nextRngState);
                nextRngState = next;
                return val;
              }
            : Math.random;

        const spawnedTile = gameState.freezeActive
          ? null
          : spawnRandomTile(
              result.tiles,
              size,
              gameState.spawnMode,
              rng,
              newMoves,
              gameState.blockedCells
            );
        const updatedTiles = spawnedTile ? [...result.tiles, spawnedTile] : result.tiles;

        const biggestTile = updatedTiles.reduce((max, t) => Math.max(max, t.value), 1);
        const won =
          !gameState.hasWon &&
          !gameState.hasContinued &&
          hasWinningTile(updatedTiles, gameState.spawnMode);
        const gameOver = !canMakeAnyMove(
          updatedTiles,
          size,
          gameState.spawnMode,
          gameState.blockedCells
        );

        let nextPowerUps = gameState.powerUps;
        let nextMilestoneMax = gameState.powerUpMilestoneMax;
        if (
          gameState.spawnMode === 'arcade' &&
          biggestTile >= 128 &&
          biggestTile > nextMilestoneMax
        ) {
          const updatedCharges = { ...nextPowerUps };
          let tier = Math.max(128, nextMilestoneMax * 2);
          while (tier <= biggestTile) {
            const stepIdx = Math.round(Math.log2(tier)) - 7;
            if (stepIdx % 3 === 0) updatedCharges.hammer += 1;
            else if (stepIdx % 3 === 1) updatedCharges.swap += 1;
            else updatedCharges.freeze += 1;
            tier *= 2;
          }
          nextPowerUps = updatedCharges;
          nextMilestoneMax = biggestTile;
        }

        const nextReplayEvent: ReplayEvent = {
          kind: 'move',
          dir: direction,
          ...(spawnedTile
            ? {
                spawn: {
                  v: spawnedTile.value,
                  r: spawnedTile.row,
                  c: spawnedTile.col,
                  ...(spawnedTile.frozen ? { f: 1 as const } : {}),
                  ...(spawnedTile.multiplier === 2 ? { m: 2 as const } : {}),
                },
              }
            : {}),
          scoreAfter: newScore,
        };
        const updatedEvents = [...gameState.replayEvents.slice(-1499), nextReplayEvent];

        if (won) {
          soundManager.playWin();
          if (hapticsEnabled) triggerHaptic('win');
          if (confettiEnabled && animationsEnabled) launchVictoryConfetti();
          if (!gameState.winRecorded && gameState.playMode !== 'duel') {
            onWin2048?.(size, currentElapsed, newScore, biggestTile);
          }
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: gameState.spawnMode,
            blockedCells: gameState.blockedCells,
            initialTiles: gameState.initialTiles,
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
          });
          if (!autoContinue2048) {
            setIsAutoPlaying(false);
          }
        } else if (gameOver) {
          soundManager.playGameOver();
          if (hapticsEnabled) triggerHaptic('gameover');
          setIsAutoPlaying(false);
          if (gameState.playMode !== 'duel') {
            onGameOverOrReset?.(size, newScore, biggestTile, newMoves);
          }
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: gameState.spawnMode,
            blockedCells: gameState.blockedCells,
            initialTiles: gameState.initialTiles,
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
          });
        } else if (newScore > gameState.bestScore && newMoves >= 4) {
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: gameState.spawnMode,
            blockedCells: gameState.blockedCells,
            initialTiles: gameState.initialTiles,
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
          });
        }

        if (
          gameState.playMode === 'daily' ||
          (gameState.playMode === 'standard' &&
            (gameState.spawnMode === 'progressive' || gameState.spawnMode === 'classic'))
        ) {
          onProgress?.(size, newScore, biggestTile);
        }

        onAchievementCheck?.({
          biggestTile,
          score: newScore,
          gridSize: size,
          spawnMode: gameState.spawnMode,
          playMode: gameState.playMode,
          timerSeconds: currentElapsed,
          undosUsed: gameState.undosUsed,
          hintsUsed: gameState.hintsUsed,
          hasWon: won || gameState.hasWon,
          isGameOver: gameOver,
        });

        setGameState((prev) => {
          if (
            prev.isGameOver ||
            prev.timeUp ||
            prev.gridSize !== size ||
            prev.spawnMode !== gameState.spawnMode ||
            prev.playMode !== gameState.playMode
          ) {
            return prev;
          }
          return {
            ...prev,
            rngState: nextRngState,
            tiles: updatedTiles,
            score: newScore,
            bestScore: Math.max(prev.bestScore, newScore),
            moves: newMoves,
            timer: prev.spawnMode === 'blitz' ? prev.timer + timeBonusSec : prev.timer,
            isGameOver: gameOver,
            hasWon: won ? true : prev.hasWon,
            hasContinued: won && autoContinue2048 ? true : prev.hasContinued,
            winRecorded: won ? true : prev.winRecorded,
            powerUps: nextPowerUps,
            freezeActive: false,
            powerUpMilestoneMax: nextMilestoneMax,
            replayEvents: updatedEvents,
            history:
              prev.playMode === 'daily' || prev.playMode === 'duel'
                ? []
                : [...prev.history.slice(-4), previousStateSnapshot],
          };
        });

        isMovingRef.current = false;
      }, moveDelayMs);
    },
    [
      gameState,
      effectiveHasContinued,
      hapticsEnabled,
      animationsEnabled,
      animationSpeed,
      autoPlaySpeed,
      confettiEnabled,
      autoContinue2048,
      onWin2048,
      onGameOverOrReset,
      onProgress,
      onAchievementCheck,
      onBestReplayCandidate,
    ]
  );

  const { timeUpHandledRef } = useGameTimers({
    gameState,
    setGameState,
    isPaused,
    effectiveHasContinued,
    isAutoPlaying,
    setIsAutoPlaying,
    autoPlaySpeed,
    hapticsEnabled,
    isMovingRef,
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
  });

  // Persist game state to localStorage
  useEffect(() => {
    persistGameSnapshot(gameState, timeUpHandledRef.current);
  }, [gameState, timeUpHandledRef]);

  const toggleAutoPlay = useCallback(() => {
    if (gameState.playMode === 'daily' || gameState.playMode === 'duel') return;
    if (gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) return;
    soundManager.playClick();
    setIsAutoPlaying((prev) => !prev);
  }, [gameState.playMode, gameState.isGameOver, gameState.hasWon, effectiveHasContinued]);

  const stopAutoPlay = useCallback(() => {
    setIsAutoPlaying(false);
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
    [gameState, activePowerUpTool, onAchievementCheck]
  );

  const handleTileClick = useCallback(
    (tileId: string) => {
      if (isMovingRef.current) return;
      if (gameState.isGameOver || gameState.timeUp) return;
      if (!activePowerUpTool) return;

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
      }
    },
    [activePowerUpTool, swapFirstTileId, gameState, hapticsEnabled, onAchievementCheck]
  );

  const undoLastMove = useCallback(() => {
    if (
      gameState.playMode === 'daily' ||
      gameState.playMode === 'duel' ||
      gameState.history.length === 0 ||
      gameState.timeUp
    ) {
      return;
    }
    clearPendingMove();
    setIsAutoPlaying(false);
    setHintDirection(null);
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
    setBlitzBonusSec(null);
    soundManager.playClick();

    const lastHistory = gameState.history[gameState.history.length - 1];
    const newHistory = gameState.history.slice(0, -1);
    const blitzBonusToRevert =
      gameState.spawnMode === 'blitz' &&
      typeof lastHistory.blitzBonusSec === 'number' &&
      lastHistory.blitzBonusSec > 0
        ? lastHistory.blitzBonusSec
        : 0;

    setGameState((prev) => {
      if (prev.timeUp) return prev;
      const nextTimer =
        prev.spawnMode === 'blitz'
          ? Math.max(0, prev.timer - blitzBonusToRevert)
          : prev.timer;
      const timedOutByRevert = prev.spawnMode === 'blitz' && nextTimer <= 0;
      return {
        ...prev,
        tiles: lastHistory.tiles,
        score: lastHistory.score,
        moves: lastHistory.moves,
        timer: nextTimer,
        powerUps: lastHistory.powerUps ?? prev.powerUps,
        freezeActive: lastHistory.freezeActive ?? false,
        undosUsed: prev.undosUsed + 1,
        isGameOver: timedOutByRevert,
        timeUp: timedOutByRevert ? true : prev.timeUp,
        replayEvents: prev.replayEvents.slice(0, -1),
        history: newHistory,
      };
    });
  }, [gameState.history, gameState.playMode, gameState.spawnMode, gameState.timeUp, clearPendingMove]);

  const resetGame = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
    setBlitzBonusSec(null);
    soundManager.playClick();

    if (!gameState.isGameOver && gameState.moves > 0 && gameState.playMode !== 'duel') {
      const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 1);
      onGameOverOrReset?.(gameState.gridSize, gameState.score, biggestTile, gameState.moves);
    }

    setGameState((prev) => {
      const dailyDate = getTodayDateKey();
      const fresh = createFreshBoard(
        prev.gridSize,
        prev.spawnMode,
        prev.playMode,
        dailyDate,
        prev.duel
      );
      return {
        ...prev,
        dailyDate,
        rngState: fresh.rngState,
        blockedCells: fresh.blockedCells,
        tiles: fresh.tiles,
        score: 0,
        bestScore: prev.bestScore,
        moves: 0,
        timer: prev.spawnMode === 'blitz' ? INITIAL_BLITZ_SECONDS : 0,
        elapsedSeconds: 0,
        isGameOver: false,
        timeUp: false,
        timeUpRecorded: false,
        hasWon: false,
        hasContinued: false,
        winRecorded: false,
        undosUsed: 0,
        hintsUsed: 0,
        powerUps: defaultPowerUps(prev.spawnMode),
        freezeActive: false,
        powerUpMilestoneMax: 64,
        initialTiles: serializeTiles(fresh.tiles),
        replayEvents: [],
        history: [],
      };
    });
    setScorePopups([]);
  }, [
    clearPendingMove,
    gameState.isGameOver,
    gameState.moves,
    gameState.tiles,
    gameState.gridSize,
    gameState.score,
    gameState.playMode,
    onGameOverOrReset,
  ]);

  const changeGridSize = useCallback(
    (newSize: GridSize) => {
      if (gameState.playMode === 'daily' && newSize !== 4) return;
      if (newSize === gameState.gridSize && gameState.playMode === 'standard') return;
      clearPendingMove();
      setIsAutoPlaying(false);
      setComboStreak(0);
      comboStreakRef.current = 0;
      setHintDirection(null);
      setActivePowerUpTool(null);
      setSwapFirstTileId(null);
      soundManager.playClick();
      setGameState(loadGameState(newSize, gameState.spawnMode, 'standard', null));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove]
  );

  const changeSpawnMode = useCallback(
    (newSpawnMode: SpawnMode) => {
      if (newSpawnMode === gameState.spawnMode && gameState.playMode === 'standard') return;
      clearPendingMove();
      setIsAutoPlaying(false);
      setComboStreak(0);
      comboStreakRef.current = 0;
      setHintDirection(null);
      setActivePowerUpTool(null);
      setSwapFirstTileId(null);
      soundManager.playClick();
      setGameState(loadGameState(gameState.gridSize, newSpawnMode, 'standard', null));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove]
  );

  const toggleDailyChallenge = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
    soundManager.playClick();
    if (gameState.playMode === 'daily') {
      setGameState(loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), 'standard', null));
    } else {
      setGameState(loadGameState(4, 'progressive', 'daily', null));
    }
    setScorePopups([]);
  }, [gameState.playMode, clearPendingMove]);

  const startDuel = useCallback(
    (duel: DuelChallenge) => {
      clearPendingMove();
      setIsAutoPlaying(false);
      setComboStreak(0);
      comboStreakRef.current = 0;
      setHintDirection(null);
      setActivePowerUpTool(null);
      setSwapFirstTileId(null);
      soundManager.playClick();
      setGameState(loadGameState(duel.gridSize, duel.spawnMode, 'duel', duel));
      setScorePopups([]);
    },
    [clearPendingMove]
  );

  const exitDuel = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
    soundManager.playClick();
    if (typeof window !== 'undefined' && window.location.search.includes('seed=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setGameState(loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), 'standard', null));
    setScorePopups([]);
  }, [clearPendingMove]);

  const requestHint = useCallback(() => {
    if (gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) return;
    soundManager.playClick();
    const dir = getBestMoveHint(
      gameState.tiles,
      gameState.gridSize,
      gameState.spawnMode,
      gameState.blockedCells
    );
    setHintDirection(dir);
    setGameState((prev) => ({
      ...prev,
      hintsUsed: prev.hintsUsed + 1,
    }));
  }, [
    gameState.tiles,
    gameState.gridSize,
    gameState.spawnMode,
    gameState.blockedCells,
    gameState.isGameOver,
    gameState.hasWon,
    effectiveHasContinued,
  ]);

  const continuePlaying = useCallback(() => {
    soundManager.playClick();
    setGameState((prev) => ({
      ...prev,
      hasContinued: true,
    }));
  }, []);

  const mergeRemoteBestScores = useCallback((remoteBest4: number, remoteBest6: number) => {
    try {
      const local4 = loadBestScore(4, 'progressive', 'standard', getTodayDateKey(), null);
      const local6 = loadBestScore(6, 'progressive', 'standard', getTodayDateKey(), null);
      const merged4 = Math.max(local4, remoteBest4);
      const merged6 = Math.max(local6, remoteBest6);
      localStorage.setItem(getBestKey(4, 'progressive', 'standard', '', null), merged4.toString());
      localStorage.setItem(getBestKey(6, 'progressive', 'standard', '', null), merged6.toString());

      setGameState((prev) => {
        if (prev.playMode !== 'standard' || prev.spawnMode !== 'progressive') return prev;
        const mergedActive = prev.gridSize === 4 ? merged4 : prev.gridSize === 6 ? merged6 : prev.bestScore;
        if (mergedActive <= prev.bestScore) return prev;
        return {
          ...prev,
          bestScore: mergedActive,
        };
      });
    } catch (e) {
      console.error('Failed to merge remote best scores', e);
    }
  }, []);

  const reloadActiveBestFromStorage = useCallback(() => {
    setGameState((prev) => {
      const storedBest = loadBestScore(
        prev.gridSize,
        prev.spawnMode,
        prev.playMode,
        prev.dailyDate,
        prev.duel
      );
      const mergedBest = Math.max(prev.bestScore, storedBest);
      if (mergedBest === prev.bestScore) return prev;
      return { ...prev, bestScore: mergedBest };
    });
  }, []);

  const clearLocalSavedData = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
    clearPersistedGameKeys();

    setGameState((prev) => {
      const dailyDate = getTodayDateKey();
      const fresh = createFreshBoard(
        prev.gridSize,
        prev.spawnMode,
        prev.playMode,
        dailyDate,
        prev.duel
      );
      return {
        ...prev,
        dailyDate,
        rngState: fresh.rngState,
        blockedCells: fresh.blockedCells,
        tiles: fresh.tiles,
        score: 0,
        bestScore: 0,
        moves: 0,
        timer: prev.spawnMode === 'blitz' ? INITIAL_BLITZ_SECONDS : 0,
        elapsedSeconds: 0,
        isGameOver: false,
        timeUp: false,
        timeUpRecorded: false,
        hasWon: false,
        hasContinued: false,
        winRecorded: false,
        undosUsed: 0,
        hintsUsed: 0,
        powerUps: defaultPowerUps(prev.spawnMode),
        freezeActive: false,
        powerUpMilestoneMax: 64,
        initialTiles: serializeTiles(fresh.tiles),
        replayEvents: [],
        history: [],
      };
    });
    setScorePopups([]);
  }, [clearPendingMove]);

  useEffect(() => {
    const nextDir = queuedDirectionRef.current;
    if (!nextDir || isMovingRef.current) return;
    queuedDirectionRef.current = null;
    if (!gameState.isGameOver && !gameState.timeUp && !(gameState.hasWon && !effectiveHasContinued)) {
      handleMove(nextDir, false);
    }
  }, [
    gameState.moves,
    gameState.isGameOver,
    gameState.timeUp,
    gameState.hasWon,
    effectiveHasContinued,
    handleMove,
  ]);

  const cancelPowerUp = useCallback(() => {
    setActivePowerUpTool(null);
    setSwapFirstTileId(null);
  }, []);

  return {
    gameState,
    displayTiles: slidingTiles ?? gameState.tiles,
    gridSize: gameState.gridSize,
    spawnMode: gameState.spawnMode,
    playMode: gameState.playMode,
    dailyDate: gameState.dailyDate,
    duel: gameState.duel,
    blockedCells: gameState.blockedCells,
    bestScore: gameState.bestScore,
    scorePopups,
    comboStreak,
    blitzBonusSec,
    hintDirection,
    isAutoPlaying,
    activePowerUpTool,
    swapFirstTileId,
    handleMove,
    undoLastMove,
    resetGame,
    clearLocalSavedData,
    changeGridSize,
    changeSpawnMode,
    toggleDailyChallenge,
    startDuel,
    exitDuel,
    activatePowerUp,
    cancelPowerUp,
    handleTileClick,
    requestHint,
    toggleAutoPlay,
    stopAutoPlay,
    continuePlaying,
    mergeRemoteBestScores,
    reloadActiveBestFromStorage,
    canUndo:
      gameState.playMode !== 'daily' &&
      gameState.playMode !== 'duel' &&
      gameState.history.length > 0,
    undoCount:
      gameState.playMode === 'daily' || gameState.playMode === 'duel'
        ? 0
        : gameState.history.length,
  };
}
