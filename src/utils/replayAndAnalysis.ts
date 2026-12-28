import type {
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  MistakeFinding,
  ReplayEvent,
  SpawnMode,
} from '../types/game';
import { reconstructReplayFrames, type ReplayFrame } from './replayFrames';
import { scoreCandidateMoves } from './hintAI';

export { reconstructReplayFrames, type ReplayFrame };

export function analyzeTopMistakes(
  initialTiles: CompactTileSnapshot[],
  events: ReplayEvent[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  topN: number = 3,
  blockedCells: GridCell[] = [],
  initialScore: number = 0,
  truncatedMoves: number = 0
): MistakeFinding[] {
  const frames = reconstructReplayFrames(
    initialTiles,
    events,
    gridSize,
    spawnMode,
    blockedCells,
    initialScore,
    truncatedMoves
  );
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
      moveNumber: truncatedMoves + eventIndex + 1,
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
