import type {
  CompactTileSnapshot,
  GridCell,
  GridSize,
  ReplayEvent,
  SpawnMode,
  Tile,
} from '../types/game';
import { hydrateTiles, moveBoard, serializeTiles } from './gameLogic';

export interface ReplayFrame {
  moveNumber: number;
  tiles: Tile[];
  score: number;
  biggestTile: number;
  actionLabel: string;
}

export function reconstructReplayFrames(
  initialTiles: CompactTileSnapshot[],
  events: ReplayEvent[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  blockedCells: GridCell[] = [],
  initialScore: number = 0,
  truncatedMoves: number = 0
): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  let currentTiles = hydrateTiles(initialTiles, 'r0');
  const startBiggest = currentTiles.reduce((max, t) => Math.max(max, t.value), 1);

  frames.push({
    moveNumber: truncatedMoves,
    tiles: currentTiles,
    score: initialScore,
    biggestTile: startBiggest,
    actionLabel: truncatedMoves > 0 ? `Checkpoint (Move ${truncatedMoves})` : 'Board Initialized',
  });

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.kind === 'powerup') {
      currentTiles = hydrateTiles(evt.tilesAfter, `rp${i + 1}`);
      frames.push({
        moveNumber: truncatedMoves + i + 1,
        tiles: currentTiles,
        score: evt.scoreAfter,
        biggestTile: currentTiles.reduce((max, t) => Math.max(max, t.value), 1),
        actionLabel: `Power-Up: ${evt.type.toUpperCase()}`,
      });
      continue;
    }

    const moved = moveBoard(currentTiles, evt.dir, gridSize, spawnMode, blockedCells);
    let nextTiles = moved.tiles;
    if (evt.spawn) {
      nextTiles = [
        ...nextTiles,
        {
          id: `rspawn-${i + 1}`,
          value: evt.spawn.v,
          row: evt.spawn.r,
          col: evt.spawn.c,
          isNew: true,
          ...(evt.spawn.f === 1 ? { frozen: true } : {}),
          ...(evt.spawn.m === 2 ? { multiplier: 2 } : {}),
        },
      ];
    }
    currentTiles = nextTiles;
    frames.push({
      moveNumber: truncatedMoves + i + 1,
      tiles: currentTiles,
      score: evt.scoreAfter,
      biggestTile: currentTiles.reduce((max, t) => Math.max(max, t.value), 1),
      actionLabel: `Move ${evt.dir}`,
    });
  }

  return frames;
}

/**
 * Advances `(initialTiles, initialScore, truncatedMoves)` cleanly across `dropCount` leading
 * replay events so bounded timelines remain self-consistent from their checkpoint frame onward.
 */
export function advanceReplayCheckpoint(
  initialTiles: CompactTileSnapshot[],
  events: ReplayEvent[],
  dropCount: number,
  gridSize: GridSize,
  spawnMode: SpawnMode,
  blockedCells: GridCell[] = [],
  initialScore: number = 0,
  truncatedMoves: number = 0
): {
  initialTiles: CompactTileSnapshot[];
  initialScore: number;
  truncatedMoves: number;
  replayEvents: ReplayEvent[];
} {
  if (dropCount <= 0 || events.length === 0) {
    return { initialTiles, initialScore, truncatedMoves, replayEvents: events };
  }

  const clampedDrop = Math.min(dropCount, events.length);
  const droppedPrefix = events.slice(0, clampedDrop);
  const prefixFrames = reconstructReplayFrames(
    initialTiles,
    droppedPrefix,
    gridSize,
    spawnMode,
    blockedCells,
    initialScore,
    truncatedMoves
  );
  const checkpointFrame = prefixFrames[prefixFrames.length - 1];

  return {
    initialTiles: serializeTiles(checkpointFrame.tiles),
    initialScore: checkpointFrame.score,
    truncatedMoves: truncatedMoves + clampedDrop,
    replayEvents: events.slice(clampedDrop),
  };
}
