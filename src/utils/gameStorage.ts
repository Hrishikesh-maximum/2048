import type {
  DuelChallenge,
  GameState,
  GridCell,
  GridSize,
  PlayMode,
  PowerUpCharges,
  ReplayEvent,
  SavedGameState,
  SpawnMode,
  Tile,
} from '../types/game';
import {
  INITIAL_BLITZ_SECONDS,
  getDefaultBlockedCells,
  getTodayDateKey,
  hashStringToSeed,
  initializeBoard,
  nextSeededRandom,
  serializeTiles,
} from './gameLogic';
import { fitReplayEventsToSerializedLimit, MAX_BACKUP_SERIALIZED_CHARS } from './backup';
import { advanceReplayCheckpoint } from './replayFrames';
import { parseDuelFromSearch } from './duel';

const STORAGE_KEY_GRID_SIZE = '2048_grid_size';
const STORAGE_KEY_SPAWN_MODE = '2048_spawn_mode';
const STORAGE_KEY_PLAY_MODE = '2048_play_mode';
const LEGACY_KEY_BEST = '2048_best_score';
const LEGACY_KEY_STATE = '2048_game_state';

export function defaultPowerUps(spawnMode: SpawnMode): PowerUpCharges {
  return spawnMode === 'arcade'
    ? { hammer: 1, swap: 1, freeze: 1 }
    : { hammer: 0, swap: 0, freeze: 0 };
}

export function getBestKey(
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

export function getStateKey(
  size: GridSize,
  spawnMode: SpawnMode,
  playMode: PlayMode,
  dailyDate: string,
  duel: DuelChallenge | null
): string {
  if (playMode === 'daily') return `2048_daily_state_${dailyDate}`;
  if (playMode === 'duel' && duel) {
    const round = duel.round ?? 1;
    return `2048_duel_state_${duel.seed}__r${round}`;
  }
  if (spawnMode === 'progressive') return `2048_game_state_${size}`;
  if (spawnMode === 'fibonacci') return `2048_fib_state_${size}`;
  if (spawnMode === 'arcade') return `2048_arcade_state_${size}`;
  if (spawnMode === 'blitz') return `2048_blitz_state_${size}`;
  if (spawnMode === 'maze') return `2048_maze_state_${size}`;
  return `2048_game_state_${size}_classic`;
}

export function loadBestScore(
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

export function createFreshBoard(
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
    const activeSeed = duel.roundSeed || duel.seed;
    let seed = hashStringToSeed(`duel-${activeSeed}-${duel.gridSize}-${duel.spawnMode}`);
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

export function loadGameState(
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
    const primaryRaw = localStorage.getItem(
      getStateKey(effectiveSize, effectiveSpawnMode, playMode, dailyDate, duel)
    );
    const legacyDuelRaw =
      primaryRaw === null && playMode === 'duel' && duel && (duel.round ?? 1) === 1
        ? (localStorage.getItem(`2048_duel_state_${duel.roundSeed || duel.seed}`) ??
          (duel.roundSeed && duel.roundSeed !== duel.seed
            ? localStorage.getItem(`2048_duel_state_${duel.seed}`)
            : null))
        : null;
    const raw =
      primaryRaw ??
      legacyDuelRaw ??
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
          const initialScore =
            typeof parsed.initialScore === 'number' &&
            Number.isFinite(parsed.initialScore) &&
            parsed.initialScore >= 0
              ? Math.floor(parsed.initialScore)
              : 0;
          const truncatedMoves =
            typeof parsed.truncatedMoves === 'number' &&
            Number.isInteger(parsed.truncatedMoves) &&
            parsed.truncatedMoves > 0
              ? parsed.truncatedMoves
              : 0;
          const replayEvents: ReplayEvent[] = Array.isArray(parsed.replayEvents)
            ? parsed.replayEvents
            : [];

          const loadedTimeUp = Boolean(parsed.timeUp);
          const loadedTimeUpRecorded =
            typeof parsed.timeUpRecorded === 'boolean' ? parsed.timeUpRecorded : loadedTimeUp;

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
            initialScore,
            truncatedMoves,
            replayEvents,
            history: validHistory,
            ...(typeof parsed.ownerUserId === 'number' &&
            Number.isInteger(parsed.ownerUserId) &&
            parsed.ownerUserId > 0
              ? { ownerUserId: parsed.ownerUserId }
              : {}),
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
    initialScore: 0,
    truncatedMoves: 0,
    replayEvents: [],
    history: [],
  };
}

export function loadInitialGridSize(): GridSize {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GRID_SIZE);
    if (raw === '5') return 5;
    if (raw === '6') return 6;
    return 4;
  } catch {
    return 4;
  }
}

export function loadInitialSpawnMode(): SpawnMode {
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

export function loadInitialGameState(): GameState {
  if (typeof window !== 'undefined') {
    const urlDuel = parseDuelFromSearch(window.location.search);
    if (urlDuel) {
      return loadGameState(urlDuel.gridSize, urlDuel.spawnMode, 'duel', urlDuel);
    }
  }
  return loadGameState(loadInitialGridSize(), loadInitialSpawnMode(), loadInitialPlayMode(), null);
}

const boundedReplayCache = new WeakMap<
  ReplayEvent[],
  {
    baseBudget: number;
    boundedEventsJson: string;
    initialTiles?: GameState['initialTiles'];
    initialScore?: number;
    truncatedMoves?: number;
  }
>();

export function persistGameSnapshot(gameState: GameState, timeUpHandled: boolean): void {
  if (gameState.isPractice) return;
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
    const buildBaseState = (
      initTiles: GameState['initialTiles'],
      initScore: number,
      truncMoves: number
    ) => ({
      tiles: gameState.tiles,
      score: gameState.score,
      moves: gameState.moves,
      timer: gameState.timer,
      elapsedSeconds: gameState.elapsedSeconds,
      rngState: gameState.rngState,
      isGameOver: gameState.isGameOver,
      timeUp: gameState.timeUp,
      timeUpRecorded: Boolean(
        gameState.timeUpRecorded || (gameState.timeUp && timeUpHandled)
      ),
      hasWon: gameState.hasWon,
      hasContinued: gameState.hasContinued,
      winRecorded: gameState.winRecorded,
      undosUsed: gameState.undosUsed,
      hintsUsed: gameState.hintsUsed,
      powerUps: gameState.powerUps,
      freezeActive: gameState.freezeActive,
      powerUpMilestoneMax: gameState.powerUpMilestoneMax,
      initialTiles: initTiles,
      initialScore: initScore,
      truncatedMoves: truncMoves,
      history: gameState.history.slice(-5),
      ...(gameState.ownerUserId !== undefined ? { ownerUserId: gameState.ownerUserId } : {}),
    });

    const baseJson = JSON.stringify(
      buildBaseState(
        gameState.initialTiles,
        gameState.initialScore ?? 0,
        gameState.truncatedMoves ?? 0
      )
    );
    // Reserve room for `,"replayEvents":` plus optional 36-tile checkpoint initialTiles expansion
    const maxReplayChars = Math.max(0, MAX_BACKUP_SERIALIZED_CHARS - baseJson.length - 2048);
    const cached = boundedReplayCache.get(gameState.replayEvents);
    let finalBaseJson = baseJson;
    let boundedEventsJson: string;

    if (cached && cached.boundedEventsJson.length <= maxReplayChars) {
      boundedEventsJson = cached.boundedEventsJson;
      if (cached.initialTiles !== undefined) {
        finalBaseJson = JSON.stringify(
          buildBaseState(
            cached.initialTiles,
            cached.initialScore ?? 0,
            cached.truncatedMoves ?? 0
          )
        );
      }
    } else {
      const boundedReplayEvents = fitReplayEventsToSerializedLimit(
        gameState.replayEvents,
        (events) => `${baseJson.slice(0, -1)},"replayEvents":${JSON.stringify(events)}}`,
        Math.max(0, MAX_BACKUP_SERIALIZED_CHARS - 2048)
      );
      if (boundedReplayEvents.length < gameState.replayEvents.length) {
        const drop = gameState.replayEvents.length - boundedReplayEvents.length;
        const ck = advanceReplayCheckpoint(
          gameState.initialTiles,
          gameState.replayEvents,
          drop,
          gameState.gridSize,
          gameState.spawnMode,
          gameState.blockedCells,
          gameState.initialScore ?? 0,
          gameState.truncatedMoves ?? 0
        );
        finalBaseJson = JSON.stringify(
          buildBaseState(ck.initialTiles, ck.initialScore, ck.truncatedMoves)
        );
        boundedEventsJson = JSON.stringify(ck.replayEvents);
        boundedReplayCache.set(gameState.replayEvents, {
          baseBudget: maxReplayChars,
          boundedEventsJson,
          initialTiles: ck.initialTiles,
          initialScore: ck.initialScore,
          truncatedMoves: ck.truncatedMoves,
        });
      } else {
        boundedEventsJson = JSON.stringify(boundedReplayEvents);
        boundedReplayCache.set(gameState.replayEvents, {
          baseBudget: maxReplayChars,
          boundedEventsJson,
        });
      }
    }

    localStorage.setItem(
      getStateKey(
        gameState.gridSize,
        gameState.spawnMode,
        gameState.playMode,
        gameState.dailyDate,
        gameState.duel
      ),
      `${finalBaseJson.slice(0, -1)},"replayEvents":${boundedEventsJson}}`
    );
  } catch (e) {
    console.error('Failed to save game state', e);
  }
}

export function clearPersistedGameKeys(): void {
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
}

const STORAGE_KEY_DAILY_STREAK = '2048_daily_streak';

export interface DailyStreakState {
  streak: number;
  lastDate: string | null;
}

export function loadDailyStreak(): DailyStreakState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DAILY_STREAK);
    if (!raw) return { streak: 0, lastDate: null };
    const parsed = JSON.parse(raw) as Partial<DailyStreakState>;
    const streak =
      typeof parsed.streak === 'number' && Number.isInteger(parsed.streak) && parsed.streak >= 0
        ? parsed.streak
        : 0;
    const lastDate =
      typeof parsed.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastDate)
        ? parsed.lastDate
        : null;
    return { streak, lastDate };
  } catch {
    return { streak: 0, lastDate: null };
  }
}

export function recordDailyParticipation(todayDate: string): DailyStreakState {
  const prev = loadDailyStreak();
  if (prev.lastDate === todayDate && prev.streak > 0) {
    return prev;
  }
  let nextStreak = 1;
  if (prev.lastDate) {
    const prevMs = Date.parse(`${prev.lastDate}T00:00:00Z`);
    const todayMs = Date.parse(`${todayDate}T00:00:00Z`);
    if (Number.isFinite(prevMs) && Number.isFinite(todayMs)) {
      const diffDays = Math.round((todayMs - prevMs) / 86_400_000);
      if (diffDays === 1) {
        nextStreak = Math.max(1, prev.streak) + 1;
      }
    }
  }
  const next: DailyStreakState = { streak: nextStreak, lastDate: todayDate };
  try {
    localStorage.setItem(STORAGE_KEY_DAILY_STREAK, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
