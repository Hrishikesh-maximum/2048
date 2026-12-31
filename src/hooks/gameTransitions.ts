import type {
  BestReplayRecord,
  Direction,
  GameState,
  PowerUpCharges,
  ReplayEvent,
  SavedGameState,
  Tile,
} from '../types/game';
import {
  canMakeAnyMove,
  hasWinningTile,
  nextSeededRandom,
  spawnRandomTile,
} from '../utils/gameLogic';
import { advanceReplayCheckpoint } from '../utils/replayFrames';

export interface PostMoveComputation {
  nextRngState: number;
  updatedTiles: Tile[];
  biggestTile: number;
  won: boolean;
  gameOver: boolean;
  nextPowerUps: PowerUpCharges;
  nextMilestoneMax: number;
  replayWindow: {
    initialTiles: GameState['initialTiles'];
    initialScore: number;
    truncatedMoves: number;
    replayEvents: ReplayEvent[];
  };
}

/**
 * Computes the spawned tile, win/loss outcome, Arcade power-up milestones,
 * and bounded replay checkpoint window after a board slide completes.
 */
export function computePostMoveOutcome(params: {
  snap: GameState;
  movedTiles: Tile[];
  direction: Direction;
  newScore: number;
  newMoves: number;
  autoContinue2048: boolean;
}): PostMoveComputation {
  const { snap, movedTiles, direction, newScore, newMoves, autoContinue2048 } = params;
  const size = snap.gridSize;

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
    : spawnRandomTile(movedTiles, size, snap.spawnMode, rng, newMoves, snap.blockedCells);
  const updatedTiles = spawnedTile ? [...movedTiles, spawnedTile] : movedTiles;
  const biggestTile = updatedTiles.reduce((max, t) => Math.max(max, t.value), 1);

  const won =
    !snap.hasWon && !snap.hasContinued && hasWinningTile(updatedTiles, snap.spawnMode);
  const gameOver = !canMakeAnyMove(updatedTiles, size, snap.spawnMode, snap.blockedCells);

  let nextPowerUps = snap.powerUps;
  let nextMilestoneMax = snap.powerUpMilestoneMax;
  if (snap.spawnMode === 'arcade' && biggestTile >= 128 && biggestTile > nextMilestoneMax) {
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

  void autoContinue2048;

  return {
    nextRngState,
    updatedTiles,
    biggestTile,
    won,
    gameOver,
    nextPowerUps,
    nextMilestoneMax,
    replayWindow,
  };
}

export function buildReplayCandidate(params: {
  snap: GameState;
  score: number;
  biggestTile: number;
  moves: number;
  elapsedSeconds: number;
  replayWindow: PostMoveComputation['replayWindow'];
  ownerUserId?: number;
}): BestReplayRecord {
  const { snap, score, biggestTile, moves, elapsedSeconds, replayWindow, ownerUserId } = params;
  return {
    score,
    biggestTile,
    moves,
    timerSeconds: elapsedSeconds,
    gridSize: snap.gridSize,
    spawnMode: snap.spawnMode,
    blockedCells: snap.blockedCells,
    initialTiles: replayWindow.initialTiles,
    ...(replayWindow.initialScore ? { initialScore: replayWindow.initialScore } : {}),
    ...(replayWindow.truncatedMoves ? { truncatedMoves: replayWindow.truncatedMoves } : {}),
    replayEvents: replayWindow.replayEvents,
    recordedAt: new Date().toISOString(),
    ...(ownerUserId !== undefined ? { ownerUserId } : {}),
  };
}

/** Pure state transition committing a resolved move onto GameState. */
export function applyCommittedMoveState(
  prev: GameState,
  params: {
    snap: GameState;
    outcome: PostMoveComputation;
    newScore: number;
    newMoves: number;
    timeBonusSec: number;
    autoContinue2048: boolean;
    previousStateSnapshot: SavedGameState;
    ownerUserId?: number;
  }
): GameState {
  const {
    snap,
    outcome,
    newScore,
    newMoves,
    timeBonusSec,
    autoContinue2048,
    previousStateSnapshot,
    ownerUserId,
  } = params;

  if (
    prev.isGameOver ||
    prev.timeUp ||
    prev.gridSize !== snap.gridSize ||
    prev.spawnMode !== snap.spawnMode ||
    prev.playMode !== snap.playMode
  ) {
    return prev;
  }

  return {
    ...prev,
    rngState: outcome.nextRngState,
    tiles: outcome.updatedTiles,
    score: newScore,
    bestScore: Math.max(prev.bestScore, newScore),
    moves: newMoves,
    timer: prev.spawnMode === 'blitz' ? prev.timer + timeBonusSec : prev.timer,
    isGameOver: outcome.gameOver,
    hasWon: outcome.won ? true : prev.hasWon,
    hasContinued: outcome.won && autoContinue2048 ? true : prev.hasContinued,
    winRecorded: outcome.won ? true : prev.winRecorded,
    powerUps: outcome.nextPowerUps,
    freezeActive: false,
    powerUpMilestoneMax: outcome.nextMilestoneMax,
    initialTiles: outcome.replayWindow.initialTiles,
    initialScore: outcome.replayWindow.initialScore,
    truncatedMoves: outcome.replayWindow.truncatedMoves,
    replayEvents: outcome.replayWindow.replayEvents,
    ownerUserId: prev.ownerUserId ?? ownerUserId,
    history:
      prev.playMode === 'daily' || prev.playMode === 'duel'
        ? []
        : [...prev.history.slice(-4), previousStateSnapshot],
  };
}

/**
 * Pure state transition restoring the latest Undo snapshot without refunding real time
 * elapsed in Blitz while reverting any Blitz merge bonus added by that move.
 */
export function applyUndoStateTransition(prev: GameState): GameState {
  if (
    prev.playMode === 'daily' ||
    prev.playMode === 'duel' ||
    prev.history.length === 0 ||
    prev.timeUp
  ) {
    return prev;
  }

  const lastHistory = prev.history[prev.history.length - 1];
  const newHistory = prev.history.slice(0, -1);
  const blitzBonusToRevert =
    prev.spawnMode === 'blitz' &&
    typeof lastHistory.blitzBonusSec === 'number' &&
    lastHistory.blitzBonusSec > 0
      ? lastHistory.blitzBonusSec
      : 0;
  const nextTimer =
    prev.spawnMode === 'blitz' ? Math.max(0, prev.timer - blitzBonusToRevert) : prev.timer;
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
}
