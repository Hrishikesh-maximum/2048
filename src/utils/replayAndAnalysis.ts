import type {
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  MistakeFinding,
  ReplayEvent,
  SpawnMode,
  Tile,
} from '../types/game';
import { hydrateTiles, moveBoard } from './gameLogic';
import { scoreCandidateMoves } from './hintAI';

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
  blockedCells: GridCell[] = []
): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  let currentTiles = hydrateTiles(initialTiles, 'r0');
  const startBiggest = currentTiles.reduce((max, t) => Math.max(max, t.value), 1);

  frames.push({
    moveNumber: 0,
    tiles: currentTiles,
    score: 0,
    biggestTile: startBiggest,
    actionLabel: 'Board Initialized',
  });

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.kind === 'powerup') {
      currentTiles = hydrateTiles(evt.tilesAfter, `rp${i + 1}`);
      frames.push({
        moveNumber: i + 1,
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
      moveNumber: i + 1,
      tiles: currentTiles,
      score: evt.scoreAfter,
      biggestTile: currentTiles.reduce((max, t) => Math.max(max, t.value), 1),
      actionLabel: `Move ${evt.dir}`,
    });
  }

  return frames;
}

export function analyzeTopMistakes(
  initialTiles: CompactTileSnapshot[],
  events: ReplayEvent[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  topN: number = 3,
  blockedCells: GridCell[] = []
): MistakeFinding[] {
  const frames = reconstructReplayFrames(initialTiles, events, gridSize, spawnMode, blockedCells);
  const moveIndices: number[] = [];

  for (let i = 0; i < events.length; i++) {
    if (events[i].kind === 'move') {
      moveIndices.push(i);
    }
  }

  if (moveIndices.length === 0) return [];

  const step = Math.max(1, Math.floor(moveIndices.length / 36));
  const findings: MistakeFinding[] = [];

  for (let idx = 0; idx < moveIndices.length; idx += step) {
    const eventIndex = moveIndices[idx];
    const evt = events[eventIndex];
    if (evt.kind !== 'move') continue;

    const beforeFrame = frames[eventIndex];
    if (!beforeFrame) continue;

    const candidates = scoreCandidateMoves(
      beforeFrame.tiles,
      gridSize,
      spawnMode,
      2,
      blockedCells
    );
    if (candidates.length < 2) continue;

    const best = candidates[0];
    const played = candidates.find((c) => c.dir === evt.dir);
    if (!played || best.dir === evt.dir) continue;

    const evalDelta = Math.round((best.score - played.score) * 10) / 10;
    if (evalDelta <= 1.2) continue;

    findings.push({
      moveNumber: eventIndex + 1,
      playedDir: evt.dir as Direction,
      bestDir: best.dir,
      evalDelta,
      scoreBefore: beforeFrame.score,
      tilesBefore: beforeFrame.tiles.map((t) => ({
        v: t.value,
        r: t.row,
        c: t.col,
        ...(t.frozen ? { f: 1 as const } : {}),
        ...(t.multiplier === 2 ? { m: 2 as const } : {}),
      })),
    });
  }

  findings.sort((a, b) => b.evalDelta - a.evalDelta);
  return findings.slice(0, topN);
}
