import { useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import type {
  Direction,
  GameState,
  GridSize,
  PlayMode,
  SavedGameState,
  ScorePopup,
  SpawnMode,
  Tile,
} from '../types/game';
import type { AnimationSpeed } from '../types/settings';
import {
  canMakeAnyMove,
  getTodayDateKey,
  hashStringToSeed,
  hasWinningTile,
  initializeBoard,
  moveBoard,
  nextSeededRandom,
  spawnRandomTile,
} from '../utils/gameLogic';
import { getBestMoveHint } from '../utils/hintAI';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

let workerFreeConfetti: ReturnType<typeof confetti.create> | null = null;
function launchVictoryConfetti() {
  try {
    if (!workerFreeConfetti && typeof confetti.create === 'function') {
      // Avoid blob: workers so strict CSP (worker-src 'self') never blocks celebration confetti
      workerFreeConfetti = confetti.create(undefined, { resize: true, useWorker: false });
    }
    const runner = workerFreeConfetti || confetti;
    runner({
      particleCount: 120,
      spread: 80,
      origin: { y: 0.5 },
      colors: ['#f59e0b', '#fbbf24', '#fcd34d', '#ea580c', '#38bdf8'],
    });
  } catch {
    // Ignore unsupported canvas errors in headless environments
  }
}

const STORAGE_KEY_GRID_SIZE = '2048_grid_size';
const STORAGE_KEY_SPAWN_MODE = '2048_spawn_mode';
const STORAGE_KEY_PLAY_MODE = '2048_play_mode';
const LEGACY_KEY_BEST = '2048_best_score';
const LEGACY_KEY_STATE = '2048_game_state';

function getBestKey(size: GridSize, spawnMode: SpawnMode, playMode: PlayMode, dailyDate: string): string {
  if (playMode === 'daily') {
    return `2048_daily_best_${dailyDate}`;
  }
  if (spawnMode === 'progressive') {
    return `2048_best_score_${size}`;
  }
  return `2048_best_score_${size}_classic`;
}

function getStateKey(size: GridSize, spawnMode: SpawnMode, playMode: PlayMode, dailyDate: string): string {
  if (playMode === 'daily') {
    return `2048_daily_state_${dailyDate}`;
  }
  if (spawnMode === 'progressive') {
    return `2048_game_state_${size}`;
  }
  return `2048_game_state_${size}_classic`;
}

function loadBestScore(size: GridSize, spawnMode: SpawnMode, playMode: PlayMode, dailyDate: string): number {
  try {
    const saved = localStorage.getItem(getBestKey(size, spawnMode, playMode, dailyDate));
    if (saved !== null) return parseInt(saved, 10) || 0;
    if (playMode === 'standard' && spawnMode === 'progressive' && size === 4) {
      const legacy = localStorage.getItem(LEGACY_KEY_BEST);
      if (legacy !== null) return parseInt(legacy, 10) || 0;
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

function isValidTile(tile: unknown, size: GridSize): tile is Tile {
  if (!tile || typeof tile !== 'object') return false;
  const candidate = tile as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.value === 'number' &&
    Number.isFinite(candidate.value) &&
    candidate.value >= 2 &&
    typeof candidate.row === 'number' &&
    Number.isInteger(candidate.row) &&
    candidate.row >= 0 &&
    candidate.row < size &&
    typeof candidate.col === 'number' &&
    Number.isInteger(candidate.col) &&
    candidate.col >= 0 &&
    candidate.col < size
  );
}

function createFreshBoard(size: GridSize, spawnMode: SpawnMode, playMode: PlayMode, dailyDate: string): {
  tiles: Tile[];
  rngState: number;
} {
  if (playMode === 'daily') {
    let seed = hashStringToSeed(`daily-${dailyDate}`);
    const rng = () => {
      const [val, next] = nextSeededRandom(seed);
      seed = next;
      return val;
    };
    const tiles = initializeBoard(4, 'progressive', rng);
    return { tiles, rngState: seed };
  }
  return {
    tiles: initializeBoard(size, spawnMode),
    rngState: 0,
  };
}

function loadGameState(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode
): GameState {
  const effectiveSize: GridSize = playMode === 'daily' ? 4 : size;
  const effectiveSpawnMode: SpawnMode = playMode === 'daily' ? 'progressive' : spawnMode;
  const dailyDate = getTodayDateKey();
  const best = loadBestScore(effectiveSize, effectiveSpawnMode, playMode, dailyDate);

  try {
    const raw =
      localStorage.getItem(getStateKey(effectiveSize, effectiveSpawnMode, playMode, dailyDate)) ??
      (playMode === 'standard' && effectiveSpawnMode === 'progressive' && effectiveSize === 4
        ? localStorage.getItem(LEGACY_KEY_STATE)
        : null);

    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tiles) && parsed.tiles.length > 0) {
        const validTiles = parsed.tiles.filter((t: unknown) => isValidTile(t, effectiveSize));
        if (validTiles.length > 0) {
          const loadedScore =
            typeof parsed.score === 'number' && Number.isFinite(parsed.score) && parsed.score >= 0
              ? parsed.score
              : 0;
          const loadedMoves =
            typeof parsed.moves === 'number' && Number.isFinite(parsed.moves) && parsed.moves >= 0
              ? parsed.moves
              : 0;
          const loadedTimer =
            typeof parsed.timer === 'number' && Number.isFinite(parsed.timer) && parsed.timer >= 0
              ? parsed.timer
              : 0;
          const validHistory = Array.isArray(parsed.history)
            ? parsed.history.filter(
                (entry: unknown): entry is SavedGameState =>
                  Boolean(entry) &&
                  typeof entry === 'object' &&
                  Array.isArray((entry as SavedGameState).tiles) &&
                  (entry as SavedGameState).tiles.every((t) => isValidTile(t, effectiveSize)) &&
                  typeof (entry as SavedGameState).score === 'number' &&
                  typeof (entry as SavedGameState).moves === 'number'
              )
            : [];

          return {
            gridSize: effectiveSize,
            spawnMode: effectiveSpawnMode,
            playMode,
            dailyDate,
            rngState:
              typeof parsed.rngState === 'number' && Number.isFinite(parsed.rngState)
                ? parsed.rngState
                : hashStringToSeed(`daily-${dailyDate}`),
            tiles: validTiles,
            score: loadedScore,
            bestScore: Math.max(best, loadedScore),
            moves: loadedMoves,
            timer: loadedTimer,
            isGameOver: Boolean(parsed.isGameOver),
            hasWon: Boolean(parsed.hasWon),
            hasContinued: Boolean(parsed.hasContinued),
            winRecorded: Boolean(parsed.winRecorded || parsed.hasWon),
            history: validHistory,
          };
        }
      }
    }
  } catch (e) {
    console.error('Failed to load saved game state', e);
  }

  const fresh = createFreshBoard(effectiveSize, effectiveSpawnMode, playMode, dailyDate);
  return {
    gridSize: effectiveSize,
    spawnMode: effectiveSpawnMode,
    playMode,
    dailyDate,
    rngState: fresh.rngState,
    tiles: fresh.tiles,
    score: 0,
    bestScore: best,
    moves: 0,
    timer: 0,
    isGameOver: false,
    hasWon: false,
    hasContinued: false,
    winRecorded: false,
    history: [],
  };
}

function loadInitialGridSize(): GridSize {
  try {
    return localStorage.getItem(STORAGE_KEY_GRID_SIZE) === '6' ? 6 : 4;
  } catch {
    return 4;
  }
}

function loadInitialSpawnMode(): SpawnMode {
  try {
    return localStorage.getItem(STORAGE_KEY_SPAWN_MODE) === 'classic' ? 'classic' : 'progressive';
  } catch {
    return 'progressive';
  }
}

function loadInitialPlayMode(): PlayMode {
  try {
    return localStorage.getItem(STORAGE_KEY_PLAY_MODE) === 'daily' ? 'daily' : 'standard';
  } catch {
    return 'standard';
  }
}

interface UseGameOptions {
  soundEnabled: boolean;
  soundVolume?: number;
  hapticsEnabled?: boolean;
  animationsEnabled?: boolean;
  animationSpeed?: AnimationSpeed;
  confettiEnabled?: boolean;
  autoContinue2048?: boolean;
  isPaused?: boolean;
  onWin2048?: (gridSize: GridSize, timer: number, score: number, biggestTile: number) => void;
  onGameOverOrReset?: (gridSize: GridSize, score: number, biggestTile: number, moves: number) => void;
  onProgress?: (gridSize: GridSize, score: number, biggestTile: number) => void;
}

export function useGame({
  soundEnabled,
  soundVolume = 80,
  hapticsEnabled = true,
  animationsEnabled = true,
  animationSpeed = 'normal',
  confettiEnabled = true,
  autoContinue2048 = false,
  isPaused = false,
  onWin2048,
  onGameOverOrReset,
  onProgress,
}: UseGameOptions) {
  useEffect(() => {
    soundManager.setMuted(!soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    soundManager.setVolume(soundVolume);
  }, [soundVolume]);

  const [gameState, setGameState] = useState<GameState>(() =>
    loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), loadInitialPlayMode())
  );
  const [scorePopups, setScorePopups] = useState<ScorePopup[]>([]);
  const [hintDirection, setHintDirection] = useState<Direction | null>(null);

  const isMovingRef = useRef(false);
  const moveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingMove = useCallback(() => {
    if (moveTimeoutRef.current !== null) {
      clearTimeout(moveTimeoutRef.current);
      moveTimeoutRef.current = null;
    }
    isMovingRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      if (moveTimeoutRef.current !== null) {
        clearTimeout(moveTimeoutRef.current);
      }
    };
  }, []);

  const effectiveHasContinued = gameState.hasContinued || autoContinue2048;

  // Timer interval (pauses when game ends or Settings/modals are open)
  useEffect(() => {
    if (isPaused || gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) {
      return;
    }

    const interval = setInterval(() => {
      setGameState((prev) => {
        if (prev.moves === 0 && prev.timer === 0) return prev;
        return {
          ...prev,
          timer: prev.timer + 1,
        };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isPaused, gameState.isGameOver, gameState.hasWon, effectiveHasContinued]);

  // Persist game state to localStorage
  useEffect(() => {
    try {
      if (gameState.playMode === 'standard') {
        localStorage.setItem(STORAGE_KEY_GRID_SIZE, String(gameState.gridSize));
        localStorage.setItem(STORAGE_KEY_SPAWN_MODE, gameState.spawnMode);
      }
      localStorage.setItem(STORAGE_KEY_PLAY_MODE, gameState.playMode);
      localStorage.setItem(
        getBestKey(gameState.gridSize, gameState.spawnMode, gameState.playMode, gameState.dailyDate),
        gameState.bestScore.toString()
      );
      localStorage.setItem(
        getStateKey(gameState.gridSize, gameState.spawnMode, gameState.playMode, gameState.dailyDate),
        JSON.stringify({
          tiles: gameState.tiles,
          score: gameState.score,
          moves: gameState.moves,
          timer: gameState.timer,
          rngState: gameState.rngState,
          isGameOver: gameState.isGameOver,
          hasWon: gameState.hasWon,
          hasContinued: gameState.hasContinued,
          winRecorded: gameState.winRecorded,
          history: gameState.history.slice(-5),
        })
      );
    } catch (e) {
      console.error('Failed to save game state', e);
    }
  }, [gameState]);

  // Execute move
  const handleMove = useCallback(
    (direction: Direction) => {
      if (isMovingRef.current) return;
      if (gameState.isGameOver) return;
      if (gameState.hasWon && !effectiveHasContinued) return;

      const size = gameState.gridSize;
      const result = moveBoard(gameState.tiles, direction, size);

      if (!result.hasMoved) {
        return;
      }

      setHintDirection(null);
      isMovingRef.current = true;

      if (result.mergedCount > 0) {
        const highestVal = result.tiles.reduce(
          (max, t) => (t.isMerged && t.value > max ? t.value : max),
          0
        );
        soundManager.playMerge(highestVal || 4);
        if (hapticsEnabled) {
          triggerHaptic('merge');
        }
      } else {
        soundManager.playMove();
      }

      if (result.scoreGained > 0) {
        const popupId = `score-${Date.now()}-${Math.random()}`;
        setScorePopups((prev) => [...prev, { id: popupId, value: result.scoreGained }]);
        setTimeout(() => {
          setScorePopups((prev) => prev.filter((p) => p.id !== popupId));
        }, 800);
      }

      const previousStateSnapshot: SavedGameState = {
        tiles: gameState.tiles,
        score: gameState.score,
        moves: gameState.moves,
      };

      const newScore = gameState.score + result.scoreGained;
      const newMoves = gameState.moves + 1;
      const moveDelayMs = !animationsEnabled
        ? 0
        : animationSpeed === 'fast'
        ? 65
        : animationSpeed === 'smooth'
        ? 165
        : 110;

      moveTimeoutRef.current = setTimeout(() => {
        moveTimeoutRef.current = null;

        let nextRngState = gameState.rngState;
        const rng =
          gameState.playMode === 'daily'
            ? () => {
                const [val, next] = nextSeededRandom(nextRngState);
                nextRngState = next;
                return val;
              }
            : Math.random;

        const spawnedTile = spawnRandomTile(result.tiles, size, gameState.spawnMode, rng);
        const updatedTiles = spawnedTile ? [...result.tiles, spawnedTile] : result.tiles;

        const biggestTile = updatedTiles.reduce((max, t) => Math.max(max, t.value), 2);
        const won = !gameState.hasWon && !gameState.hasContinued && hasWinningTile(updatedTiles);
        const gameOver = !canMakeAnyMove(updatedTiles, size);

        if (won) {
          soundManager.playWin();
          if (hapticsEnabled) {
            triggerHaptic('win');
          }
          if (confettiEnabled && animationsEnabled) {
            launchVictoryConfetti();
          }
          if (!gameState.winRecorded) {
            onWin2048?.(size, gameState.timer, newScore, biggestTile);
          }
        } else if (gameOver) {
          soundManager.playGameOver();
          if (hapticsEnabled) {
            triggerHaptic('gameover');
          }
          onGameOverOrReset?.(size, newScore, biggestTile, newMoves);
        }

        onProgress?.(size, newScore, biggestTile);

        setGameState((prev) => ({
          ...prev,
          rngState: nextRngState,
          tiles: updatedTiles,
          score: newScore,
          bestScore: Math.max(prev.bestScore, newScore),
          moves: newMoves,
          isGameOver: gameOver,
          hasWon: won ? true : prev.hasWon,
          hasContinued: won && autoContinue2048 ? true : prev.hasContinued,
          winRecorded: won ? true : prev.winRecorded,
          history:
            prev.playMode === 'daily'
              ? []
              : [...prev.history.slice(-4), previousStateSnapshot],
        }));

        isMovingRef.current = false;
      }, moveDelayMs);
    },
    [
      gameState,
      effectiveHasContinued,
      hapticsEnabled,
      animationsEnabled,
      animationSpeed,
      confettiEnabled,
      autoContinue2048,
      onWin2048,
      onGameOverOrReset,
      onProgress,
    ]
  );

  // Undo Last Move (disabled in Daily Challenge for fairness)
  const undoLastMove = useCallback(() => {
    if (gameState.playMode === 'daily' || gameState.history.length === 0) return;
    clearPendingMove();
    setHintDirection(null);
    soundManager.playClick();

    const lastHistory = gameState.history[gameState.history.length - 1];
    const newHistory = gameState.history.slice(0, -1);

    setGameState((prev) => ({
      ...prev,
      tiles: lastHistory.tiles,
      score: lastHistory.score,
      moves: lastHistory.moves,
      isGameOver: false,
      history: newHistory,
    }));
  }, [gameState.history, gameState.playMode, clearPendingMove]);

  // Restart / New Game
  const resetGame = useCallback(() => {
    clearPendingMove();
    setHintDirection(null);
    soundManager.playClick();

    if (!gameState.isGameOver && gameState.moves > 0) {
      const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 2);
      onGameOverOrReset?.(gameState.gridSize, gameState.score, biggestTile, gameState.moves);
    }

    setGameState((prev) => {
      const dailyDate = getTodayDateKey();
      const fresh = createFreshBoard(prev.gridSize, prev.spawnMode, prev.playMode, dailyDate);
      return {
        gridSize: prev.gridSize,
        spawnMode: prev.spawnMode,
        playMode: prev.playMode,
        dailyDate,
        rngState: fresh.rngState,
        tiles: fresh.tiles,
        score: 0,
        bestScore: prev.bestScore,
        moves: 0,
        timer: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        winRecorded: false,
        history: [],
      };
    });
    setScorePopups([]);
  }, [clearPendingMove, gameState.isGameOver, gameState.moves, gameState.tiles, gameState.gridSize, gameState.score, onGameOverOrReset]);

  const changeGridSize = useCallback(
    (newSize: GridSize) => {
      if (gameState.playMode === 'daily' && newSize !== 4) return;
      if (newSize === gameState.gridSize && gameState.playMode === 'standard') return;
      clearPendingMove();
      setHintDirection(null);
      soundManager.playClick();
      setGameState(loadGameState(newSize, gameState.spawnMode, 'standard'));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove]
  );

  const changeSpawnMode = useCallback(
    (newSpawnMode: SpawnMode) => {
      if (newSpawnMode === gameState.spawnMode && gameState.playMode === 'standard') return;
      clearPendingMove();
      setHintDirection(null);
      soundManager.playClick();
      setGameState(loadGameState(gameState.gridSize, newSpawnMode, 'standard'));
      setScorePopups([]);
    },
    [gameState.gridSize, gameState.spawnMode, gameState.playMode, clearPendingMove]
  );

  const toggleDailyChallenge = useCallback(() => {
    clearPendingMove();
    setHintDirection(null);
    soundManager.playClick();
    if (gameState.playMode === 'daily') {
      setGameState(loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), 'standard'));
    } else {
      setGameState(loadGameState(4, 'progressive', 'daily'));
    }
    setScorePopups([]);
  }, [gameState.playMode, clearPendingMove]);

  const requestHint = useCallback(() => {
    if (gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) return;
    soundManager.playClick();
    const dir = getBestMoveHint(gameState.tiles, gameState.gridSize);
    setHintDirection(dir);
  }, [gameState.tiles, gameState.gridSize, gameState.isGameOver, gameState.hasWon, effectiveHasContinued]);

  const continuePlaying = useCallback(() => {
    soundManager.playClick();
    setGameState((prev) => ({
      ...prev,
      hasContinued: true,
    }));
  }, []);

  const mergeRemoteBestScores = useCallback((remoteBest4: number, remoteBest6: number) => {
    try {
      const local4 = loadBestScore(4, 'progressive', 'standard', getTodayDateKey());
      const local6 = loadBestScore(6, 'progressive', 'standard', getTodayDateKey());
      const merged4 = Math.max(local4, remoteBest4);
      const merged6 = Math.max(local6, remoteBest6);
      localStorage.setItem(getBestKey(4, 'progressive', 'standard', ''), merged4.toString());
      localStorage.setItem(getBestKey(6, 'progressive', 'standard', ''), merged6.toString());

      setGameState((prev) => {
        if (prev.playMode !== 'standard' || prev.spawnMode !== 'progressive') return prev;
        const mergedActive = prev.gridSize === 4 ? merged4 : merged6;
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

  const clearLocalSavedData = useCallback(() => {
    clearPendingMove();
    setHintDirection(null);
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('2048_best_score') ||
            key.startsWith('2048_game_state') ||
            key.startsWith('2048_daily_'))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key));
    } catch {
      // ignore
    }

    setGameState((prev) => {
      const dailyDate = getTodayDateKey();
      const fresh = createFreshBoard(prev.gridSize, prev.spawnMode, prev.playMode, dailyDate);
      return {
        ...prev,
        dailyDate,
        rngState: fresh.rngState,
        tiles: fresh.tiles,
        score: 0,
        bestScore: 0,
        moves: 0,
        timer: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        winRecorded: false,
        history: [],
      };
    });
    setScorePopups([]);
  }, [clearPendingMove]);

  return {
    gameState,
    gridSize: gameState.gridSize,
    spawnMode: gameState.spawnMode,
    playMode: gameState.playMode,
    dailyDate: gameState.dailyDate,
    bestScore: gameState.bestScore,
    scorePopups,
    hintDirection,
    handleMove,
    undoLastMove,
    resetGame,
    clearLocalSavedData,
    changeGridSize,
    changeSpawnMode,
    toggleDailyChallenge,
    requestHint,
    continuePlaying,
    mergeRemoteBestScores,
    canUndo: gameState.playMode !== 'daily' && gameState.history.length > 0,
    undoCount: gameState.playMode === 'daily' ? 0 : gameState.history.length,
  };
}
