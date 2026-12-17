import type { Direction, GridSize, Tile } from '../types/game';
import { canMakeAnyMove, moveBoard } from './gameLogic';

const DIRECTIONS: Direction[] = ['UP', 'LEFT', 'DOWN', 'RIGHT'];

function evaluateBoard(tiles: Tile[], gridSize: GridSize): number {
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
      totalLogSum += Math.log2(t.value);
      if (t.value > maxVal) {
        maxVal = t.value;
        maxRow = t.row;
        maxCol = t.col;
      }
    }
  }

  const emptyCount = gridSize * gridSize - tiles.length;

  // Monotonicity across rows and columns
  let monoLeftRight = 0;
  let monoRightLeft = 0;
  let monoUpDown = 0;
  let monoDownUp = 0;
  let smoothness = 0;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const curr = matrix[r][c];
      const currLog = curr > 0 ? Math.log2(curr) : 0;

      if (c + 1 < gridSize) {
        const right = matrix[r][c + 1];
        const rightLog = right > 0 ? Math.log2(right) : 0;
        if (currLog > rightLog) monoLeftRight += rightLog - currLog;
        else monoRightLeft += currLog - rightLog;
        if (curr > 0 && right > 0) {
          smoothness -= Math.abs(currLog - rightLog);
          if (curr === right) smoothness += currLog * 0.6;
        }
      }

      if (r + 1 < gridSize) {
        const down = matrix[r + 1][c];
        const downLog = down > 0 ? Math.log2(down) : 0;
        if (currLog > downLog) monoUpDown += downLog - currLog;
        else monoDownUp += currLog - downLog;
        if (curr > 0 && down > 0) {
          smoothness -= Math.abs(currLog - downLog);
          if (curr === down) smoothness += currLog * 0.6;
        }
      }
    }
  }

  const monotonicity = Math.max(monoLeftRight, monoRightLeft) + Math.max(monoUpDown, monoDownUp);

  const inCorner =
    (maxRow === 0 || maxRow === gridSize - 1) && (maxCol === 0 || maxCol === gridSize - 1);
  const cornerBonus = inCorner ? Math.log2(maxVal || 2) * 3.5 : 0;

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
  isPlayerTurn: boolean
): number {
  if (depth === 0 || !canMakeAnyMove(tiles, gridSize)) {
    return evaluateBoard(tiles, gridSize);
  }

  if (isPlayerTurn) {
    let best = -Infinity;
    for (const dir of DIRECTIONS) {
      const moved = moveBoard(tiles, dir, gridSize);
      if (!moved.hasMoved) continue;
      const val =
        moved.scoreGained * 0.05 + searchBestScore(moved.tiles, gridSize, depth - 1, false);
      if (val > best) best = val;
    }
    return best === -Infinity ? evaluateBoard(tiles, gridSize) : best;
  }

  // Chance node: sample up to 4 empty cells for fast response
  const occupied = new Set(tiles.map((t) => `${t.row},${t.col}`));
  const emptyCells: { row: number; col: number }[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (!occupied.has(`${r},${c}`)) {
        emptyCells.push({ row: r, col: c });
      }
    }
  }

  if (emptyCells.length === 0) {
    return evaluateBoard(tiles, gridSize);
  }

  const sampleStep = Math.max(1, Math.floor(emptyCells.length / 4));
  let total = 0;
  let samples = 0;

  for (let i = 0; i < emptyCells.length && samples < 4; i += sampleStep) {
    const cell = emptyCells[i];
    const withTwo: Tile[] = [
      ...tiles,
      { id: 'sim-2', value: 2, row: cell.row, col: cell.col },
    ];
    total += searchBestScore(withTwo, gridSize, depth - 1, true);
    samples += 1;
  }

  return total / samples;
}

/**
 * Returns the recommended best next direction using a fast Expectimax heuristic.
 */
export function getBestMoveHint(tiles: Tile[], gridSize: GridSize): Direction | null {
  const depth = gridSize === 4 ? 3 : 2;
  let bestDir: Direction | null = null;
  let bestScore = -Infinity;

  for (const dir of DIRECTIONS) {
    const result = moveBoard(tiles, dir, gridSize);
    if (!result.hasMoved) continue;

    const score =
      result.scoreGained * 0.1 + searchBestScore(result.tiles, gridSize, depth - 1, false);
    if (score > bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }

  return bestDir;
}
