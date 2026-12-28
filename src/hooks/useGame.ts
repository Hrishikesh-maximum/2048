import { useState, useEffect, useCallback, useRef, type RefObject } from 'react';
import type {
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
import { usePowerUps } from './usePowerUps';
import type { AnimationSpeed, AutoPlaySpeed } from '../types/settings';
import type { AchievementCheckContext } from '../utils/achievements';
import {
  INITIAL_BLITZ_SECONDS,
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
import { getBestMoveHintAsync } from '../utils/aiWorkerClient';
import { advanceReplayCheckpoint } from '../utils/replayFrames';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import { applyMergedExtraBests } from '../utils/backup';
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
  currentUserIdRef?: RefObject<number | undefined>;
  onWin2048?: (
    gridSize: GridSize,
    timer: number,
    score: number,
    biggestTile: number,
    spawnMode?: SpawnMode
  ) => void;
  onGameOverOrReset?: (
    gridSize: GridSize,
    score: number,
    biggestTile: number,
    moves: number,
    spawnMode?: SpawnMode
  ) => void;
  onProgress?: (
    gridSize: GridSize,
    score: number,
    biggestTile: number,
    spawnMode?: SpawnMode
  ) => void;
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
  currentUserIdRef,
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
  const [slidingTiles, setSlidingTiles] = useState<Tile[] | null>(null);

  const isMovingRef = useRef(false);
  const timeUpHandledRef = useRef(false);
  const moveEpochRef = useRef(0);
  const moveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuedDirectionRef = useRef<Direction | null>(null);
  const blitzToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMergeTimeRef = useRef<number>(0);
  const comboStreakRef = useRef<number>(0);
  const comboResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popupTimerIdsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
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

  const latestSnapshotRef = useRef(gameState);

  useEffect(() => {
    latestSnapshotRef.current = gameState;
    elapsedSecondsRef.current = gameState.elapsedSeconds;
    liveMetaRef.current = {
      timer: gameState.timer,
      elapsedSeconds: gameState.elapsedSeconds,
      moves: gameState.moves,
      spawnMode: gameState.spawnMode,
      isEnded: gameState.isGameOver || Boolean(gameState.timeUp),
    };
  }, [gameState]);

  useEffect(() => {
    const popupTimers = popupTimerIdsRef.current;
    return () => {
      if (moveTimeoutRef.current !== null) clearTimeout(moveTimeoutRef.current);
      if (comboResetTimerRef.current !== null) clearTimeout(comboResetTimerRef.current);
      if (blitzToastTimerRef.current !== null) clearTimeout(blitzToastTimerRef.current);
      for (const id of popupTimers) {
        clearTimeout(id);
      }
      popupTimers.clear();
    };
  }, []);

  const effectiveHasContinued = gameState.hasContinued || autoContinue2048;

  const {
    activePowerUpTool,
    swapFirstTileId,
    activatePowerUp,
    handleTileClick,
    resetPowerUpSelection,
  } = usePowerUps({
    gameState,
    setGameState,
    isMovingRef,
    hapticsEnabled,
    currentUserIdRef,
    setIsAutoPlaying,
    onGameOverOrReset,
    onAchievementCheck,
    onBestReplayCandidate,
  });

  const handleMove = useCallback(
    (direction: Direction, fromAutoPlay = false) => {
      const snap = latestSnapshotRef.current;
      const snapContinued = snap.hasContinued || autoContinue2048;
      if (isMovingRef.current) {
        if (!fromAutoPlay && !snap.isGameOver && !snap.timeUp && !liveMetaRef.current.isEnded) {
          queuedDirectionRef.current = direction;
        }
        return;
      }
      if (snap.isGameOver || snap.timeUp || liveMetaRef.current.isEnded) return;
      if (snap.hasWon && !snapContinued) return;

      const size = snap.gridSize;
      const result = moveBoard(
        snap.tiles,
        direction,
        size,
        snap.spawnMode,
        snap.blockedCells
      );

      if (!result.hasMoved) {
        if (fromAutoPlay) setIsAutoPlaying(false);
        return;
      }

      setHintDirection(null);
      resetPowerUpSelection();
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
        const tid = setTimeout(() => {
          popupTimerIdsRef.current.delete(tid);
          setScorePopups((prev) => prev.filter((p) => p.id !== popupId));
        }, 800);
        popupTimerIdsRef.current.add(tid);
      }

      // Blitz time bonus on 64+ merges (applied & toasted only when move commits)
      const timeBonusSec =
        snap.spawnMode === 'blitz' && result.highestMergedTile >= 64
          ? getBlitzTimeBonusSec(result.highestMergedTile)
          : 0;

      const previousStateSnapshot: SavedGameState = {
        tiles: snap.tiles,
        score: snap.score,
        moves: snap.moves,
        powerUps: snap.powerUps,
        freezeActive: snap.freezeActive,
        powerUpMilestoneMax: snap.powerUpMilestoneMax,
        ...(timeBonusSec > 0 ? { blitzBonusSec: timeBonusSec } : {}),
      };

      const newScore = snap.score + totalTurnScore;
      const newMoves = snap.moves + 1;
      const runOwnerUserId = snap.ownerUserId ?? currentUserIdRef?.current;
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

        let nextRngState = snap.rngState;
        const rng =
          snap.playMode === 'daily' || snap.playMode === 'duel'
            ? () => {
                const [val, next] = nextSeededRandom(nextRngState);
                nextRngState = next;
                return val;
              }
            : Math.random;

        const spawnedTile = snap.freezeActive
          ? null
          : spawnRandomTile(
              result.tiles,
              size,
              snap.spawnMode,
              rng,
              newMoves,
              snap.blockedCells
            );
        const updatedTiles = spawnedTile ? [...result.tiles, spawnedTile] : result.tiles;

        const biggestTile = updatedTiles.reduce((max, t) => Math.max(max, t.value), 1);
        const won =
          !snap.hasWon &&
          !snap.hasContinued &&
          hasWinningTile(updatedTiles, snap.spawnMode);
        const gameOver = !canMakeAnyMove(
          updatedTiles,
          size,
          snap.spawnMode,
          snap.blockedCells
        );

        let nextPowerUps = snap.powerUps;
        let nextMilestoneMax = snap.powerUpMilestoneMax;
        if (
          snap.spawnMode === 'arcade' &&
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
        const maxReplayCap = snap.playMode === 'daily' ? 3500 : 1500;
        const combinedEvents = [...snap.replayEvents, nextReplayEvent];
        const replayExcess = Math.max(0, combinedEvents.length - maxReplayCap);
        const replayWindow =
          replayExcess > 0
            ? advanceReplayCheckpoint(
                snap.initialTiles,
                combinedEvents,
                replayExcess,
                size,
                snap.spawnMode,
                snap.blockedCells,
                snap.initialScore ?? 0,
                snap.truncatedMoves ?? 0
              )
            : {
                initialTiles: snap.initialTiles,
                initialScore: snap.initialScore ?? 0,
                truncatedMoves: snap.truncatedMoves ?? 0,
                replayEvents: combinedEvents,
              };
        const updatedEvents = replayWindow.replayEvents;

        if (won) {
          soundManager.playWin();
          if (hapticsEnabled) triggerHaptic('win');
          if (confettiEnabled && animationsEnabled) launchVictoryConfetti();
          if (!snap.winRecorded && snap.playMode !== 'duel') {
            onWin2048?.(size, currentElapsed, newScore, biggestTile, snap.spawnMode);
          }
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: snap.spawnMode,
            blockedCells: snap.blockedCells,
            initialTiles: replayWindow.initialTiles,
            ...(replayWindow.initialScore ? { initialScore: replayWindow.initialScore } : {}),
            ...(replayWindow.truncatedMoves ? { truncatedMoves: replayWindow.truncatedMoves } : {}),
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
            ...(runOwnerUserId !== undefined ? { ownerUserId: runOwnerUserId } : {}),
          });
          if (!autoContinue2048) {
            setIsAutoPlaying(false);
          }
        } else if (gameOver) {
          soundManager.playGameOver();
          if (hapticsEnabled) triggerHaptic('gameover');
          setIsAutoPlaying(false);
          if (snap.playMode !== 'duel') {
            onGameOverOrReset?.(size, newScore, biggestTile, newMoves, snap.spawnMode);
          }
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: snap.spawnMode,
            blockedCells: snap.blockedCells,
            initialTiles: replayWindow.initialTiles,
            ...(replayWindow.initialScore ? { initialScore: replayWindow.initialScore } : {}),
            ...(replayWindow.truncatedMoves ? { truncatedMoves: replayWindow.truncatedMoves } : {}),
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
            ...(runOwnerUserId !== undefined ? { ownerUserId: runOwnerUserId } : {}),
          });
        } else if (newScore > snap.bestScore && newMoves >= 4) {
          onBestReplayCandidate?.({
            score: newScore,
            biggestTile,
            moves: newMoves,
            timerSeconds: currentElapsed,
            gridSize: size,
            spawnMode: snap.spawnMode,
            blockedCells: snap.blockedCells,
            initialTiles: replayWindow.initialTiles,
            ...(replayWindow.initialScore ? { initialScore: replayWindow.initialScore } : {}),
            ...(replayWindow.truncatedMoves ? { truncatedMoves: replayWindow.truncatedMoves } : {}),
            replayEvents: updatedEvents,
            recordedAt: new Date().toISOString(),
            ...(runOwnerUserId !== undefined ? { ownerUserId: runOwnerUserId } : {}),
          });
        }

        if (snap.playMode !== 'duel') {
          onProgress?.(size, newScore, biggestTile, snap.spawnMode);
        }

        onAchievementCheck?.({
          biggestTile,
          score: newScore,
          gridSize: size,
          spawnMode: snap.spawnMode,
          playMode: snap.playMode,
          timerSeconds: currentElapsed,
          undosUsed: snap.undosUsed,
          hintsUsed: snap.hintsUsed,
          hasWon: won || snap.hasWon,
          isGameOver: gameOver,
        });

        setGameState((prev) => {
          if (
            prev.isGameOver ||
            prev.timeUp ||
            prev.gridSize !== size ||
            prev.spawnMode !== snap.spawnMode ||
            prev.playMode !== snap.playMode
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
            initialTiles: replayWindow.initialTiles,
            initialScore: replayWindow.initialScore,
            truncatedMoves: replayWindow.truncatedMoves,
            replayEvents: updatedEvents,
            ownerUserId: prev.ownerUserId ?? runOwnerUserId,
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
      hapticsEnabled,
      animationsEnabled,
      animationSpeed,
      autoPlaySpeed,
      confettiEnabled,
      autoContinue2048,
      currentUserIdRef,
      onWin2048,
      onGameOverOrReset,
      onProgress,
      onAchievementCheck,
      onBestReplayCandidate,
      resetPowerUpSelection,
    ]
  );

  useGameTimers({
    gameState,
    setGameState,
    isPaused,
    effectiveHasContinued,
    isAutoPlaying,
    setIsAutoPlaying,
    autoPlaySpeed,
    hapticsEnabled,
    isMovingRef,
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
  });

  // Persist immediately on gameplay/state mutations, throttle timer-only ticks to every 5s, and flush on hide
  const prevPersistRef = useRef<{
    tiles: Tile[];
    moves: number;
    score: number;
    replayEvents: ReplayEvent[];
    powerUps: GameState['powerUps'];
    freezeActive: boolean;
    hasWon: boolean;
    hasContinued: boolean;
    isGameOver: boolean;
    timeUp: boolean;
    gridSize: GridSize;
    spawnMode: SpawnMode;
    playMode: GameState['playMode'];
  } | null>(null);

  useEffect(() => {
    const prev = prevPersistRef.current;
    const structuralChanged =
      !prev ||
      prev.tiles !== gameState.tiles ||
      prev.moves !== gameState.moves ||
      prev.score !== gameState.score ||
      prev.replayEvents !== gameState.replayEvents ||
      prev.powerUps !== gameState.powerUps ||
      prev.freezeActive !== gameState.freezeActive ||
      prev.hasWon !== gameState.hasWon ||
      prev.hasContinued !== gameState.hasContinued ||
      prev.isGameOver !== gameState.isGameOver ||
      prev.timeUp !== Boolean(gameState.timeUp) ||
      prev.gridSize !== gameState.gridSize ||
      prev.spawnMode !== gameState.spawnMode ||
      prev.playMode !== gameState.playMode;

    if (!structuralChanged && gameState.elapsedSeconds % 5 !== 0) {
      return;
    }

    prevPersistRef.current = {
      tiles: gameState.tiles,
      moves: gameState.moves,
      score: gameState.score,
      replayEvents: gameState.replayEvents,
      powerUps: gameState.powerUps,
      freezeActive: gameState.freezeActive,
      hasWon: gameState.hasWon,
      hasContinued: gameState.hasContinued,
      isGameOver: gameState.isGameOver,
      timeUp: Boolean(gameState.timeUp),
      gridSize: gameState.gridSize,
      spawnMode: gameState.spawnMode,
      playMode: gameState.playMode,
    };
    persistGameSnapshot(gameState, timeUpHandledRef.current);
  }, [gameState]);

  useEffect(() => {
    const handleFlush = () => {
      persistGameSnapshot(latestSnapshotRef.current, timeUpHandledRef.current);
    };
    window.addEventListener('pagehide', handleFlush);
    return () => window.removeEventListener('pagehide', handleFlush);
  }, []);

  const toggleAutoPlay = useCallback(() => {
    if (gameState.playMode === 'daily' || gameState.playMode === 'duel') return;
    if (gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) return;
    soundManager.playClick();
    setIsAutoPlaying((prev) => !prev);
  }, [gameState.playMode, gameState.isGameOver, gameState.hasWon, effectiveHasContinued]);

  const stopAutoPlay = useCallback(() => {
    setIsAutoPlaying(false);
  }, []);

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
    resetPowerUpSelection();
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
        powerUpMilestoneMax: lastHistory.powerUpMilestoneMax ?? prev.powerUpMilestoneMax,
        undosUsed: prev.undosUsed + 1,
        isGameOver: timedOutByRevert,
        timeUp: timedOutByRevert ? true : prev.timeUp,
        replayEvents: prev.replayEvents.slice(0, -1),
        history: newHistory,
      };
    });
  }, [
    gameState.history,
    gameState.playMode,
    gameState.spawnMode,
    gameState.timeUp,
    clearPendingMove,
    resetPowerUpSelection,
  ]);

  const resetGame = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    resetPowerUpSelection();
    setBlitzBonusSec(null);
    soundManager.playClick();

    if (!gameState.isGameOver && gameState.moves > 0 && gameState.playMode !== 'duel') {
      const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 1);
      onGameOverOrReset?.(
        gameState.gridSize,
        gameState.score,
        biggestTile,
        gameState.moves,
        gameState.spawnMode
      );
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
        initialScore: 0,
        truncatedMoves: 0,
        replayEvents: [],
        history: [],
        ownerUserId: undefined,
      };
    });
    setScorePopups([]);
  }, [
    clearPendingMove,
    resetPowerUpSelection,
    gameState.isGameOver,
    gameState.moves,
    gameState.tiles,
    gameState.gridSize,
    gameState.spawnMode,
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
      resetPowerUpSelection();
      soundManager.playClick();
      setGameState(loadGameState(newSize, gameState.spawnMode, 'standard', null));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove, resetPowerUpSelection]
  );

  const changeSpawnMode = useCallback(
    (newSpawnMode: SpawnMode) => {
      if (newSpawnMode === gameState.spawnMode && gameState.playMode === 'standard') return;
      clearPendingMove();
      setIsAutoPlaying(false);
      setComboStreak(0);
      comboStreakRef.current = 0;
      setHintDirection(null);
      resetPowerUpSelection();
      soundManager.playClick();
      setGameState(loadGameState(gameState.gridSize, newSpawnMode, 'standard', null));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove, resetPowerUpSelection]
  );

  const toggleDailyChallenge = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    resetPowerUpSelection();
    soundManager.playClick();
    if (gameState.playMode === 'daily') {
      setGameState(loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), 'standard', null));
    } else {
      setGameState(loadGameState(4, 'progressive', 'daily', null));
    }
    setScorePopups([]);
  }, [gameState.playMode, clearPendingMove, resetPowerUpSelection]);

  const startDuel = useCallback(
    (duel: DuelChallenge) => {
      clearPendingMove();
      setIsAutoPlaying(false);
      setComboStreak(0);
      comboStreakRef.current = 0;
      setHintDirection(null);
      resetPowerUpSelection();
      soundManager.playClick();
      setGameState(loadGameState(duel.gridSize, duel.spawnMode, 'duel', duel));
      setScorePopups([]);
    },
    [clearPendingMove, resetPowerUpSelection]
  );

  const exitDuel = useCallback(() => {
    clearPendingMove();
    setIsAutoPlaying(false);
    setComboStreak(0);
    comboStreakRef.current = 0;
    setHintDirection(null);
    resetPowerUpSelection();
    soundManager.playClick();
    if (typeof window !== 'undefined' && window.location.search.includes('seed=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setGameState(loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), 'standard', null));
    setScorePopups([]);
  }, [clearPendingMove, resetPowerUpSelection]);

  const hintAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => {
      hintAbortRef.current?.abort();
    };
  }, []);

  const requestHint = useCallback(() => {
    const snap = latestSnapshotRef.current;
    const snapContinued = snap.hasContinued || autoContinue2048;
    if (snap.isGameOver || snap.timeUp || (snap.hasWon && !snapContinued)) return;
    soundManager.playClick();
    hintAbortRef.current?.abort();
    const controller = new AbortController();
    hintAbortRef.current = controller;

    void getBestMoveHintAsync(
      snap.tiles,
      snap.gridSize,
      snap.spawnMode,
      snap.blockedCells,
      controller.signal
    ).then((dir) => {
      if (controller.signal.aborted) return;
      setHintDirection(dir);
    });

    setGameState((prev) => ({
      ...prev,
      hintsUsed: prev.hintsUsed + 1,
    }));
  }, [autoContinue2048]);

  const continuePlaying = useCallback(() => {
    soundManager.playClick();
    setGameState((prev) => ({
      ...prev,
      hasContinued: true,
    }));
  }, []);

  const mergeRemoteBestScores = useCallback(
    (
      remoteBest4: number,
      remoteBest6: number,
      remoteModeBests?: Record<string, number>
    ) => {
      try {
        if (remoteModeBests) {
          applyMergedExtraBests(remoteModeBests);
        }
        const local4 = loadBestScore(4, 'progressive', 'standard', getTodayDateKey(), null);
        const local6 = loadBestScore(6, 'progressive', 'standard', getTodayDateKey(), null);
        const merged4 = Math.max(local4, remoteBest4);
        const merged6 = Math.max(local6, remoteBest6);
        localStorage.setItem(getBestKey(4, 'progressive', 'standard', '', null), merged4.toString());
        localStorage.setItem(getBestKey(6, 'progressive', 'standard', '', null), merged6.toString());

        setGameState((prev) => {
          const modeStored = loadBestScore(
            prev.gridSize,
            prev.spawnMode,
            prev.playMode,
            prev.dailyDate,
            prev.duel
          );
          const mergedActive =
            prev.playMode === 'standard' && prev.spawnMode === 'progressive'
              ? prev.gridSize === 4
                ? Math.max(merged4, modeStored)
                : prev.gridSize === 6
                ? Math.max(merged6, modeStored)
                : modeStored
              : modeStored;
          if (mergedActive <= prev.bestScore) return prev;
          return {
            ...prev,
            bestScore: mergedActive,
          };
        });
      } catch (e) {
        console.error('Failed to merge remote best scores', e);
      }
    },
    []
  );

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
    resetPowerUpSelection();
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
        initialScore: 0,
        truncatedMoves: 0,
        replayEvents: [],
        history: [],
        ownerUserId: undefined,
      };
    });
    setScorePopups([]);
  }, [clearPendingMove, resetPowerUpSelection]);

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

  const cancelPowerUp = resetPowerUpSelection;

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
      gameState.history.length > 0 &&
      !gameState.timeUp,
    undoCount:
      gameState.playMode === 'daily' ||
      gameState.playMode === 'duel' ||
      gameState.timeUp
        ? 0
        : gameState.history.length,
  };
}
