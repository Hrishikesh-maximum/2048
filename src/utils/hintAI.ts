import type { Direction, GridCell, GridSize, SpawnMode, Tile } from '../types/game';
import {
  canMakeAnyMove,
  canTileValuesMerge,
  getEmptyPositions,
  moveBoard,
} from './gameLogic';
import { isWasmEngineReady, tryWasmScoreCandidateMoves } from './wasmEngine';

const DIRECTIONS: Direction[] = ['UP', 'LEFT', 'DOWN', 'RIGHT'];

function evaluateBoard(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = []
): number {
  const matrix: number[][] = Array(gridSize)
    .fill(0)
    .map(() => Array(gridSize).fill(0));

  let maxVal = 0;
  let maxRow = 0;
  let maxCol = 0;
  let totalLogSum = 0;

  for (const t of tiles) {
    if (t.row >= 0 && t.row < gridSize && t.col >= 0 && t.col < gridSize) {
      matrix[t.row][t.col] = t.value;
      totalLogSum += Math.log2(Math.max(1, t.value));
      if (t.value > maxVal) {
        maxVal = t.value;
        maxRow = t.row;
        maxCol = t.col;
      }
    }
  }

  const playableCells = gridSize * gridSize - blockedCells.length;
  const emptyCount = Math.max(0, playableCells - tiles.length);

  let monoLeftRight = 0;
  let monoRightLeft = 0;
  let monoUpDown = 0;
  let monoDownUp = 0;
  let smoothness = 0;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const curr = matrix[r][c];
      const currLog = curr > 0 ? Math.log2(Math.max(1, curr)) : 0;

      if (c + 1 < gridSize) {
        const right = matrix[r][c + 1];
        const rightLog = right > 0 ? Math.log2(Math.max(1, right)) : 0;
        if (currLog > rightLog) monoLeftRight += rightLog - currLog;
        else monoRightLeft += currLog - rightLog;
        if (curr > 0 && right > 0) {
          smoothness -= Math.abs(currLog - rightLog);
          if (canTileValuesMerge(curr, right, spawnMode)) smoothness += currLog * 0.6;
        }
      }

      if (r + 1 < gridSize) {
        const down = matrix[r + 1][c];
        const downLog = down > 0 ? Math.log2(Math.max(1, down)) : 0;
        if (currLog > downLog) monoUpDown += downLog - currLog;
        else monoDownUp += currLog - downLog;
        if (curr > 0 && down > 0) {
          smoothness -= Math.abs(currLog - downLog);
          if (canTileValuesMerge(curr, down, spawnMode)) smoothness += currLog * 0.6;
        }
      }
    }
  }

  const monotonicity = Math.max(monoLeftRight, monoRightLeft) + Math.max(monoUpDown, monoDownUp);

  const inCorner =
    (maxRow === 0 || maxRow === gridSize - 1) && (maxCol === 0 || maxCol === gridSize - 1);
  const cornerBonus = inCorner ? Math.log2(Math.max(2, maxVal)) * 3.5 : 0;

  return (
    emptyCount * 3.2 +
    monotonicity * 1.4 +
    smoothness * 0.35 +
    cornerBonus +
    totalLogSum * 0.25
  );
}

function searchBestScore(
  tiles: Tile[],
  gridSize: GridSize,
  depth: number,
  isPlayerTurn: boolean,
  spawnMode: SpawnMode,
  blockedCells: GridCell[]
): number {
  if (depth <= 0 || !canMakeAnyMove(tiles, gridSize, spawnMode, blockedCells)) {
    return evaluateBoard(tiles, gridSize, spawnMode, blockedCells);
  }

  if (isPlayerTurn) {
    let best = -Infinity;
    for (const dir of DIRECTIONS) {
      const moved = moveBoard(tiles, dir, gridSize, spawnMode, blockedCells);
      if (!moved.hasMoved) continue;
      const val =
        moved.scoreGained * 0.05 +
        searchBestScore(moved.tiles, gridSize, depth - 1, false, spawnMode, blockedCells);
      if (val > best) best = val;
    }
    return best === -Infinity ? evaluateBoard(tiles, gridSize, spawnMode, blockedCells) : best;
  }

  const emptyCells = getEmptyPositions(tiles, gridSize, blockedCells);

  if (emptyCells.length === 0) {
    return evaluateBoard(tiles, gridSize, spawnMode, blockedCells);
  }

  const sampleValue = spawnMode === 'fibonacci' ? 1 : 2;
  const sampleStep = Math.max(1, Math.floor(emptyCells.length / 4));
  let total = 0;
  let samples = 0;

  for (let i = 0; i < emptyCells.length && samples < 4; i += sampleStep) {
    const cell = emptyCells[i];
    const withSpawn: Tile[] = [
      ...tiles,
      { id: 'sim-spawn', value: sampleValue, row: cell.row, col: cell.col },
    ];
    total += searchBestScore(withSpawn, gridSize, depth - 1, true, spawnMode, blockedCells);
    samples += 1;
  }

  return total / samples;
}

export interface ScoredMoveCandidate {
  dir: Direction;
  score: number;
}

export function scoreCandidateMoves(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  depthOverride?: number,
  blockedCells: GridCell[] = []
): ScoredMoveCandidate[] {
  const wasmReady = isWasmEngineReady();
  // Deeper Expectimax search runs comfortably in stack-allocated Rust/Wasm
  const defaultDepth = wasmReady ? (gridSize === 4 ? 4 : 3) : gridSize === 4 ? 3 : 2;
  const depth =
    typeof depthOverride === 'number' && Number.isFinite(depthOverride)
      ? Math.max(1, Math.floor(depthOverride))
      : defaultDepth;

  if (wasmReady) {
    const wasmScored = tryWasmScoreCandidateMoves(
      tiles,
      gridSize,
      spawnMode,
      depth,
      blockedCells
    );
    if (wasmScored !== null) {
      return wasmScored;
    }
  }

  const candidates: ScoredMoveCandidate[] = [];

  for (const dir of DIRECTIONS) {
    const result = moveBoard(tiles, dir, gridSize, spawnMode, blockedCells);
    if (!result.hasMoved) continue;

    const score =
      result.scoreGained * 0.1 +
      searchBestScore(result.tiles, gridSize, depth - 1, false, spawnMode, blockedCells);
    candidates.push({ dir, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function getBestMoveHint(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = []
): Direction | null {
  const scored = scoreCandidateMoves(tiles, gridSize, spawnMode, undefined, blockedCells);
  return scored[0]?.dir ?? null;
}
