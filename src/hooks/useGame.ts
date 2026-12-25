import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  ActivePowerUpTool,
  BestReplayRecord,
  Direction,
  DuelChallenge,
  GameState,
  GridCell,
  GridSize,
  PlayMode,
  PowerUpCharges,
  ReplayEvent,
  SavedGameState,
  ScorePopup,
  SpawnMode,
  Tile,
} from '../types/game';
import type { AnimationSpeed, AutoPlaySpeed } from '../types/settings';
import type { AchievementCheckContext } from '../utils/achievements';
import {
  INITIAL_BLITZ_SECONDS,
  applyHammerPowerUp,
  applySwapPowerUp,
  canMakeAnyMove,
  getBlitzTimeBonusSec,
  getComboBonusMultiplier,
  getDefaultBlockedCells,
  getTodayDateKey,
  hashStringToSeed,
  hasWinningTile,
  initializeBoard,
  moveBoard,
  nextSeededRandom,
  serializeTiles,
  spawnRandomTile,
} from '../utils/gameLogic';
import { getBestMoveHint } from '../utils/hintAI';
import { fitReplayEventsToSerializedLimit, MAX_BACKUP_SERIALIZED_CHARS } from '../utils/backup';
import { parseDuelFromSearch } from '../utils/duel';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

const STORAGE_KEY_GRID_SIZE = '2048_grid_size';
const STORAGE_KEY_SPAWN_MODE = '2048_spawn_mode';
const STORAGE_KEY_PLAY_MODE = '2048_play_mode';
const LEGACY_KEY_BEST = '2048_best_score';
const LEGACY_KEY_STATE = '2048_game_state';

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

function defaultPowerUps(spawnMode: SpawnMode): PowerUpCharges {
  return spawnMode === 'arcade'
    ? { hammer: 1, swap: 1, freeze: 1 }
    : { hammer: 0, swap: 0, freeze: 0 };
}

function getBestKey(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  dailyDate: string,
  duel: DuelChallenge | null
): string {
  if (playMode === 'daily') return `2048_daily_best_${dailyDate}`;
  if (playMode === 'duel' && duel) return `2048_duel_best_${duel.seed}`;
  if (spawnMode === 'progressive') return `2048_best_score_${size}`;
  if (spawnMode === 'fibonacci') return `2048_fib_best_${size}`;
  if (spawnMode === 'arcade') return `2048_arcade_best_${size}`;
  if (spawnMode === 'blitz') return `2048_blitz_best_${size}`;
  if (spawnMode === 'maze') return `2048_maze_best_${size}`;
  return `2048_best_score_${size}_classic`;
}

function getStateKey(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  dailyDate: string,
  duel: DuelChallenge | null
): string {
  if (playMode === 'daily') return `2048_daily_state_${dailyDate}`;
  if (playMode === 'duel' && duel) return `2048_duel_state_${duel.seed}`;
  if (spawnMode === 'progressive') return `2048_game_state_${size}`;
  if (spawnMode === 'fibonacci') return `2048_fib_state_${size}`;
  if (spawnMode === 'arcade') return `2048_arcade_state_${size}`;
  if (spawnMode === 'blitz') return `2048_blitz_state_${size}`;
  if (spawnMode === 'maze') return `2048_maze_state_${size}`;
  return `2048_game_state_${size}_classic`;
}

function loadBestScore(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  dailyDate: string,
  duel: DuelChallenge | null
): number {
  try {
    const saved = localStorage.getItem(getBestKey(size, spawnMode, playMode, dailyDate, duel));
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
    candidate.value >= 1 &&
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

function sanitizePowerUps(raw: unknown, spawnMode: SpawnMode): PowerUpCharges {
  if (!raw || typeof raw !== 'object') return defaultPowerUps(spawnMode);
  const obj = raw as Record<string, unknown>;
  const safeNum = (k: keyof PowerUpCharges, fallback: number) =>
    typeof obj[k] === 'number' && Number.isFinite(obj[k]) && (obj[k] as number) >= 0
      ? Math.min(20, Math.floor(obj[k] as number))
      : fallback;
  const def = defaultPowerUps(spawnMode);
  return {
    hammer: safeNum('hammer', def.hammer),
    swap: safeNum('swap', def.swap),
    freeze: safeNum('freeze', def.freeze),
  };
}

function createFreshBoard(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  dailyDate: string,
  duel: DuelChallenge | null
): {
  tiles: Tile[];
  rngState: number;
  blockedCells: GridCell[];
} {
  const blockedCells = getDefaultBlockedCells(size, spawnMode);

  if (playMode === 'daily') {
    let seed = hashStringToSeed(`daily-${dailyDate}`);
    const rng = () => {
      const [val, next] = nextSeededRandom(seed);
      seed = next;
      return val;
    };
    const tiles = initializeBoard(4, 'progressive', rng, []);
    return { tiles, rngState: seed, blockedCells: [] };
  }

  if (playMode === 'duel' && duel) {
    const duelWalls = getDefaultBlockedCells(duel.gridSize, duel.spawnMode);
    let seed = hashStringToSeed(`duel-${duel.seed}-${duel.gridSize}-${duel.spawnMode}`);
    const rng = () => {
      const [val, next] = nextSeededRandom(seed);
      seed = next;
      return val;
    };
    const tiles = initializeBoard(duel.gridSize, duel.spawnMode, rng, duelWalls);
    return { tiles, rngState: seed, blockedCells: duelWalls };
  }

  return {
    tiles: initializeBoard(size, spawnMode, Math.random, blockedCells),
    rngState: 0,
    blockedCells,
  };
}

function loadGameState(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  duel: DuelChallenge | null = null
): GameState {
  const effectiveSize: GridSize =
    playMode === 'daily' ? 4 : playMode === 'duel' && duel ? duel.gridSize : size;
  const effectiveSpawnMode: SpawnMode =
    playMode === 'daily'
      ? 'progressive'
      : playMode === 'duel' && duel
      ? duel.spawnMode
      : spawnMode;
  const dailyDate = getTodayDateKey();
  const best = loadBestScore(effectiveSize, effectiveSpawnMode, playMode, dailyDate, duel);
  const defaultWalls = getDefaultBlockedCells(effectiveSize, effectiveSpawnMode);
  const defaultTimer = effectiveSpawnMode === 'blitz' ? INITIAL_BLITZ_SECONDS : 0;

  try {
    const raw =
      localStorage.getItem(
        getStateKey(effectiveSize, effectiveSpawnMode, playMode, dailyDate, duel)
      ) ??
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
              : defaultTimer;
          const loadedElapsedSeconds =
            typeof parsed.elapsedSeconds === 'number' &&
            Number.isFinite(parsed.elapsedSeconds) &&
            parsed.elapsedSeconds >= 0
              ? Math.floor(parsed.elapsedSeconds)
              : effectiveSpawnMode === 'blitz'
              ? Math.max(0, defaultTimer - loadedTimer)
              : Math.floor(loadedTimer);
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

          const initialTiles = Array.isArray(parsed.initialTiles)
            ? parsed.initialTiles
            : serializeTiles(validTiles);
          const replayEvents: ReplayEvent[] = Array.isArray(parsed.replayEvents)
            ? parsed.replayEvents.slice(-1500)
            : [];

          const loadedTimeUp = Boolean(parsed.timeUp);
          const loadedTimeUpRecorded =
            typeof parsed.timeUpRecorded === 'boolean'
              ? parsed.timeUpRecorded
              : loadedTimeUp;

          return {
            gridSize: effectiveSize,
            spawnMode: effectiveSpawnMode,
            playMode,
            dailyDate,
            duel,
            rngState:
              typeof parsed.rngState === 'number' && Number.isFinite(parsed.rngState)
                ? parsed.rngState
                : hashStringToSeed(`daily-${dailyDate}`),
            blockedCells: defaultWalls,
            tiles: validTiles,
            score: loadedScore,
            bestScore: Math.max(best, loadedScore),
            moves: loadedMoves,
            timer: loadedTimer,
            elapsedSeconds: loadedElapsedSeconds,
            isGameOver: Boolean(parsed.isGameOver),
            timeUp: loadedTimeUp,
            timeUpRecorded: loadedTimeUpRecorded,
            hasWon: Boolean(parsed.hasWon),
            hasContinued: Boolean(parsed.hasContinued),
            winRecorded: Boolean(parsed.winRecorded || parsed.hasWon),
            undosUsed:
              typeof parsed.undosUsed === 'number' && parsed.undosUsed >= 0
                ? Math.floor(parsed.undosUsed)
                : 0,
            hintsUsed:
              typeof parsed.hintsUsed === 'number' && parsed.hintsUsed >= 0
                ? Math.floor(parsed.hintsUsed)
                : 0,
            powerUps: sanitizePowerUps(parsed.powerUps, effectiveSpawnMode),
            freezeActive: Boolean(parsed.freezeActive),
            powerUpMilestoneMax:
              typeof parsed.powerUpMilestoneMax === 'number' && parsed.powerUpMilestoneMax >= 64
                ? parsed.powerUpMilestoneMax
                : 64,
            initialTiles,
            replayEvents,
            history: validHistory,
          };
        }
      }
    }
  } catch (e) {
    console.error('Failed to load saved game state', e);
  }

  const fresh = createFreshBoard(effectiveSize, effectiveSpawnMode, playMode, dailyDate, duel);
  return {
    gridSize: effectiveSize,
    spawnMode: effectiveSpawnMode,
    playMode,
    dailyDate,
    duel,
    rngState: fresh.rngState,
    blockedCells: fresh.blockedCells,
    tiles: fresh.tiles,
    score: 0,
    bestScore: best,
    moves: 0,
    timer: defaultTimer,
    elapsedSeconds: 0,
    isGameOver: false,
    timeUp: false,
    timeUpRecorded: false,
    hasWon: false,
    hasContinued: false,
    winRecorded: false,
    undosUsed: 0,
    hintsUsed: 0,
    powerUps: defaultPowerUps(effectiveSpawnMode),
    freezeActive: false,
    powerUpMilestoneMax: 64,
    initialTiles: serializeTiles(fresh.tiles),
    replayEvents: [],
    history: [],
  };
}

function loadInitialGridSize(): GridSize {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GRID_SIZE);
    if (raw === '5') return 5;
    if (raw === '6') return 6;
    return 4;
  } catch {
    return 4;
  }
}

function loadInitialSpawnMode(): SpawnMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SPAWN_MODE);
    if (
      raw === 'classic' ||
      raw === 'fibonacci' ||
      raw === 'arcade' ||
      raw === 'blitz' ||
      raw === 'maze'
    ) {
      return raw;
    }
    return 'progressive';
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

function loadInitialGameState(): GameState {
  if (typeof window !== 'undefined') {
    const urlDuel = parseDuelFromSearch(window.location.search);
    if (urlDuel) {
      return loadGameState(urlDuel.gridSize, urlDuel.spawnMode, 'duel', urlDuel);
    }
  }
  return loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), loadInitialPlayMode(), null);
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

  const timeUpHandledRef = useRef(false);

  // Timer interval (counts up normally, counts down in Blitz while also tracking real elapsed seconds)
  useEffect(() => {
    if (isPaused || gameState.isGameOver || (gameState.hasWon && !effectiveHasContinued)) {
      return;
    }

    const interval = setInterval(() => {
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
  }, [isPaused, gameState.isGameOver, gameState.hasWon, effectiveHasContinued]);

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
      onGameOverOrReset?.(gameState.gridSize, gameState.score, big, gameState.moves);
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
      replayEvents: gameState.replayEvents,
      recordedAt: new Date().toISOString(),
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
    gameState.replayEvents,
    hapticsEnabled,
    onGameOverOrReset,
    onBestReplayCandidate,
  ]);

  // Persist game state to localStorage
  useEffect(() => {
    try {
      if (gameState.playMode === 'standard') {
        localStorage.setItem(STORAGE_KEY_GRID_SIZE, String(gameState.gridSize));
        localStorage.setItem(STORAGE_KEY_SPAWN_MODE, gameState.spawnMode);
      }
      if (gameState.playMode !== 'duel') {
        localStorage.setItem(STORAGE_KEY_PLAY_MODE, gameState.playMode);
      }
      localStorage.setItem(
        getBestKey(
          gameState.gridSize,
          gameState.spawnMode,
          gameState.playMode,
          gameState.dailyDate,
          gameState.duel
        ),
        gameState.bestScore.toString()
      );
      const basePersistedState = {
        tiles: gameState.tiles,
        score: gameState.score,
        moves: gameState.moves,
        timer: gameState.timer,
        elapsedSeconds: gameState.elapsedSeconds,
        rngState: gameState.rngState,
        isGameOver: gameState.isGameOver,
        timeUp: gameState.timeUp,
        timeUpRecorded: Boolean(
          gameState.timeUpRecorded || (gameState.timeUp && timeUpHandledRef.current)
        ),
        hasWon: gameState.hasWon,
        hasContinued: gameState.hasContinued,
        winRecorded: gameState.winRecorded,
        undosUsed: gameState.undosUsed,
        hintsUsed: gameState.hintsUsed,
        powerUps: gameState.powerUps,
        freezeActive: gameState.freezeActive,
        powerUpMilestoneMax: gameState.powerUpMilestoneMax,
        initialTiles: gameState.initialTiles,
        history: gameState.history.slice(-5),
      };
      const boundedReplayEvents = fitReplayEventsToSerializedLimit(
        gameState.replayEvents,
        (events) => JSON.stringify({ ...basePersistedState, replayEvents: events }),
        MAX_BACKUP_SERIALIZED_CHARS
      );
      localStorage.setItem(
        getStateKey(
          gameState.gridSize,
          gameState.spawnMode,
          gameState.playMode,
          gameState.dailyDate,
          gameState.duel
        ),
        JSON.stringify({
          ...basePersistedState,
          replayEvents: boundedReplayEvents,
        })
      );
    } catch (e) {
      console.error('Failed to save game state', e);
    }
  }, [gameState]);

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
    const timer = setTimeout(() => {
      if (isMovingRef.current) return;
      const dir = getBestMoveHint(
        gameState.tiles,
        gameState.gridSize,
        gameState.spawnMode,
        gameState.blockedCells
      );
      if (!dir) {
        setIsAutoPlaying(false);
        return;
      }
      handleMove(dir, true);
    }, intervalMs);

    return () => clearTimeout(timer);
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
    handleMove,
  ]);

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
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('2048_best_score') ||
            key.startsWith('2048_game_state') ||
            key.startsWith('2048_daily_') ||
            key.startsWith('2048_fib_') ||
            key.startsWith('2048_arcade_') ||
            key.startsWith('2048_blitz_') ||
            key.startsWith('2048_maze_') ||
            key.startsWith('2048_duel_'))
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
