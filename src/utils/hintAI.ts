import type { Direction, GridCell, GridSize, SpawnMode, Tile } from '../types/game';
import {
  canMakeAnyMove,
  canTileValuesMerge,
  getEmptyPositions,
  moveBoard,
} from './gameLogic';
import { isWasmEngineReady, tryWasmScoreCandidateMoves } from './wasmEngine';

const DIRECTIONS: Direction[] = ['UP', 'LEFT', 'DOWN', 'RIGHT'];

function snakeWeight(ar: number, ac: number, gridSize: GridSize, n2f: number): number {
  const sc = (ar & 1) === 0 ? ac : gridSize - 1 - ac;
  const pos = ar * gridSize + sc;
  const d = (gridSize * gridSize - pos) / n2f;
  return d * d;
}

function evaluateBoard(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = []
): number {
  const matrix: number[][] = Array(gridSize)
    .fill(0)
    .map(() => Array(gridSize).fill(0));
  const blockedGrid: boolean[][] = Array(gridSize)
    .fill(false)
    .map(() => Array(gridSize).fill(false));

  let effectiveBlocked = 0;
  for (const cell of blockedCells) {
    if (
      cell.row >= 0 &&
      cell.row < gridSize &&
      cell.col >= 0 &&
      cell.col < gridSize &&
      !blockedGrid[cell.row][cell.col]
    ) {
      blockedGrid[cell.row][cell.col] = true;
      effectiveBlocked += 1;
    }
  }

  let maxVal = 0;
  let maxRow = 0;
  let maxCol = 0;
  let totalLogSum = 0;
  let arcadeAdj = 0;

  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let s5 = 0;
  let s6 = 0;
  let s7 = 0;

  const n2f = gridSize * gridSize;
  const logs: number[][] = Array(gridSize)
    .fill(0)
    .map(() => Array(gridSize).fill(0));

  for (const t of tiles) {
    if (t.row >= 0 && t.row < gridSize && t.col >= 0 && t.col < gridSize) {
      matrix[t.row][t.col] = t.value;
      const lg = t.value > 0 ? Math.log2(Math.max(1, t.value)) : 0;
      logs[t.row][t.col] = lg;
      totalLogSum += lg;
      if (t.value > maxVal) {
        maxVal = t.value;
        maxRow = t.row;
        maxCol = t.col;
      }
      if (t.frozen) arcadeAdj -= 0.9;
      if (t.multiplier === 2) arcadeAdj += 1.2;

      if (t.value > 0) {
        const r = t.row;
        const c = t.col;
        const fr = gridSize - 1 - r;
        const fc = gridSize - 1 - c;
        s0 += lg * snakeWeight(r, c, gridSize, n2f);
        s1 += lg * snakeWeight(r, fc, gridSize, n2f);
        s2 += lg * snakeWeight(fr, c, gridSize, n2f);
        s3 += lg * snakeWeight(fr, fc, gridSize, n2f);
        s4 += lg * snakeWeight(c, r, gridSize, n2f);
        s5 += lg * snakeWeight(c, fr, gridSize, n2f);
        s6 += lg * snakeWeight(fc, r, gridSize, n2f);
        s7 += lg * snakeWeight(fc, fr, gridSize, n2f);
      }
    }
  }

  const playableCells = Math.max(0, gridSize * gridSize - effectiveBlocked);
  const emptyCount = Math.max(0, playableCells - tiles.length);

  let monoLeftRight = 0;
  let monoRightLeft = 0;
  let monoUpDown = 0;
  let monoDownUp = 0;
  let smoothness = 0;
  let trapPenalty = 0;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const curr = matrix[r][c];
      const currLog = logs[r][c];

      if (c + 1 < gridSize) {
        const right = matrix[r][c + 1];
        const rightLog = logs[r][c + 1];
        if (currLog > rightLog) monoLeftRight += rightLog - currLog;
        else monoRightLeft += currLog - rightLog;
        if (curr > 0 && right > 0) {
          smoothness -= Math.abs(currLog - rightLog);
          if (canTileValuesMerge(curr, right, spawnMode)) smoothness += currLog * 0.7;
        }
      }

      if (r + 1 < gridSize) {
        const down = matrix[r + 1][c];
        const downLog = logs[r + 1][c];
        if (currLog > downLog) monoUpDown += downLog - currLog;
        else monoDownUp += currLog - downLog;
        if (curr > 0 && down > 0) {
          smoothness -= Math.abs(currLog - downLog);
          if (canTileValuesMerge(curr, down, spawnMode)) smoothness += currLog * 0.7;
        }
      }

      if (curr > 0) {
        let hasEmptyAdj = false;
        let hasMergeAdj = false;
        let hasTileAdj = false;
        let minAdjLog = Infinity;

        const offsets: [number, number][] = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nc < 0 || nr >= gridSize || nc >= gridSize) continue;
          if (blockedGrid[nr][nc]) continue;
          const nVal = matrix[nr][nc];
          if (nVal === 0) {
            hasEmptyAdj = true;
            break;
          }
          hasTileAdj = true;
          if (canTileValuesMerge(curr, nVal, spawnMode)) {
            hasMergeAdj = true;
            break;
          }
          const nLog = logs[nr][nc];
          if (nLog < minAdjLog) {
            minAdjLog = nLog;
          }
        }

        if (!hasEmptyAdj && !hasMergeAdj && hasTileAdj && currLog < minAdjLog) {
          trapPenalty += Math.min(4.0, minAdjLog - currLog) * 1.1;
        }
      }
    }
  }

  const monotonicity = Math.max(monoLeftRight, monoRightLeft) + Math.max(monoUpDown, monoDownUp);

  const inCorner =
    (maxRow === 0 || maxRow === gridSize - 1) && (maxCol === 0 || maxCol === gridSize - 1);
  const cornerBonus = inCorner ? Math.log2(Math.max(2, maxVal)) * 3.5 : 0;
  const bestSnake = Math.max(s0, s1, s2, s3, s4, s5, s6, s7);

  return (
    emptyCount * 3.2 +
    monotonicity * 1.4 +
    smoothness * 0.35 +
    cornerBonus +
    bestSnake * 0.55 +
    totalLogSum * 0.25 +
    arcadeAdj -
    trapPenalty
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
  if (!canMakeAnyMove(tiles, gridSize, spawnMode, blockedCells)) {
    return evaluateBoard(tiles, gridSize, spawnMode, blockedCells) - 10_000;
  }
  if (depth <= 0) {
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
    return best === -Infinity
      ? evaluateBoard(tiles, gridSize, spawnMode, blockedCells) - 10_000
      : best;
  }

  const emptyCells = getEmptyPositions(tiles, gridSize, blockedCells);

  if (emptyCells.length === 0) {
    return evaluateBoard(tiles, gridSize, spawnMode, blockedCells);
  }

  const lowValue = spawnMode === 'fibonacci' ? 1 : 2;
  const highValue = spawnMode === 'fibonacci' ? 2 : 4;

  if (emptyCells.length <= 6) {
    let total = 0;
    for (const cell of emptyCells) {
      const lowSpawn: Tile[] = [
        ...tiles,
        { id: 'sim-spawn', value: lowValue, row: cell.row, col: cell.col },
      ];
      const lowScore = searchBestScore(
        lowSpawn,
        gridSize,
        depth - 1,
        true,
        spawnMode,
        blockedCells
      );

      const highSpawn: Tile[] = [
        ...tiles,
        { id: 'sim-spawn', value: highValue, row: cell.row, col: cell.col },
      ];
      const highScore = searchBestScore(
        highSpawn,
        gridSize,
        depth - 1,
        true,
        spawnMode,
        blockedCells
      );

      total += 0.9 * lowScore + 0.1 * highScore;
    }
    return total / emptyCells.length;
  }

  const sampleStep = Math.max(1, Math.floor(emptyCells.length / 6));
  let total = 0;
  let samples = 0;

  for (let i = 0; i < emptyCells.length && samples < 6; i += sampleStep) {
    const cell = emptyCells[i];
    const withSpawn: Tile[] = [
      ...tiles,
      { id: 'sim-spawn', value: lowValue, row: cell.row, col: cell.col },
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

function getAdaptiveDepth(
  tiles: Tile[],
  gridSize: GridSize,
  blockedCells: GridCell[],
  wasmReady: boolean
): number {
  const emptyCount = getEmptyPositions(tiles, gridSize, blockedCells).length;
  if (wasmReady) {
    if (gridSize === 4) {
      if (emptyCount <= 3) return 6;
      if (emptyCount <= 6) return 5;
      return 4;
    }
    return emptyCount <= 4 ? 4 : 3;
  }
  if (gridSize === 4) {
    return emptyCount <= 4 ? 4 : 3;
  }
  return 2;
}

export function scoreCandidateMoves(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  depthOverride?: number,
  blockedCells: GridCell[] = []
): ScoredMoveCandidate[] {
  const wasmReady = isWasmEngineReady();
  const depth =
    typeof depthOverride === 'number' && Number.isFinite(depthOverride)
      ? Math.max(1, Math.floor(depthOverride))
      : getAdaptiveDepth(tiles, gridSize, blockedCells, wasmReady);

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
