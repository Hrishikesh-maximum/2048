import type { Direction, GridSize, Tile } from '../types/game';

let tileCounter = 0;

export function generateTileId(): string {
  tileCounter += 1;
  return `tile-${tileCounter}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Returns a gridSize x gridSize matrix representation of tile values for easy inspection.
 */
export function getBoardMatrix(tiles: Tile[], gridSize: GridSize = 4): (Tile | null)[][] {
  const matrix: (Tile | null)[][] = Array(gridSize)
    .fill(null)
    .map(() => Array(gridSize).fill(null));

  for (const tile of tiles) {
    if (tile.row >= 0 && tile.row < gridSize && tile.col >= 0 && tile.col < gridSize) {
      matrix[tile.row][tile.col] = tile;
    }
  }

  return matrix;
}

/**
 * Finds all empty (row, col) coordinates.
 */
export function getEmptyPositions(
  tiles: Tile[],
  gridSize: GridSize = 4
): { row: number; col: number }[] {
  const occupied = new Set<string>();
  for (const tile of tiles) {
    occupied.add(`${tile.row},${tile.col}`);
  }

  const empty: { row: number; col: number }[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (!occupied.has(`${r},${c}`)) {
        empty.push({ row: r, col: c });
      }
    }
  }

  return empty;
}

/**
 * Returns the list of tile values that can spawn given the current board tiles.
 * - Default (max tile < 128): [2, 4]
 * - At max >= 128: adds 8
 * - At max >= 256: adds 16
 * - At max >= 512: adds 32, and continues scaling as maxTile / 16
 */
export function getAvailableSpawnValues(tiles: Tile[]): number[] {
  const maxValue = tiles.reduce((max, t) => Math.max(max, t.value), 0);
  if (maxValue < 128) {
    return [2, 4];
  }

  const maxSpawn = Math.floor(maxValue / 16);
  const values: number[] = [2, 4];
  let current = 8;
  while (current <= maxSpawn) {
    values.push(current);
    current *= 2;
  }
  return values;
}

/**
 * Picks a random spawn value from the unlocked pool with smooth probability weighting.
 * - Default (< 128): 90% chance of 2, 10% chance of 4.
 * - 128 & 256: weighted toward smaller tiles (1.5x per tier).
 * - >= 512: shifts the peak upward each tier (4 at 512, 8 at 1024, 16 at 2048...)
 *   so `2` and lower tiles gradually become less common as you progress.
 */
export function pickSpawnValue(tiles: Tile[]): number {
  const values = getAvailableSpawnValues(tiles);
  if (values.length === 2) {
    return Math.random() < 0.9 ? 2 : 4;
  }

  const maxValue = tiles.reduce((max, t) => Math.max(max, t.value), 0);
  const maxIndex = values.length - 1;

  // Before 512, peak is index 0 (tile 2). At 512 it shifts to index 1 (tile 4),
  // at 1024 to index 2 (tile 8), at 2048 to index 3 (tile 16), etc.
  const stepsAbove256 = maxValue >= 512 ? Math.floor(Math.log2(maxValue)) - 8 : 0;
  const peakIndex = Math.min(stepsAbove256, maxIndex - 1);

  const weights = values.map((_, idx) => {
    if (idx < peakIndex) {
      // Lower tiles below the peak decay faster (2.2x per tier below peak)
      return 1 / Math.pow(2.2, peakIndex - idx);
    }
    // Higher tiles above the peak decay smoothly (1.5x per tier above peak)
    return 1 / Math.pow(1.5, idx - peakIndex);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let roll = Math.random() * totalWeight;
  for (let i = 0; i < values.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      return values[i];
    }
  }
  return values[peakIndex];
}

/**
 * Spawns a new tile in a random empty position using progressive tile values.
 */
export function spawnRandomTile(tiles: Tile[], gridSize: GridSize = 4): Tile | null {
  const empty = getEmptyPositions(tiles, gridSize);
  if (empty.length === 0) return null;

  const randomIndex = Math.floor(Math.random() * empty.length);
  const position = empty[randomIndex];
  const value = pickSpawnValue(tiles);

  return {
    id: generateTileId(),
    value,
    row: position.row,
    col: position.col,
    isNew: true,
    isMerged: false,
  };
}

/**
 * Initializes a new board with 2 random tiles.
 */
export function initializeBoard(gridSize: GridSize = 4): Tile[] {
  const tile1 = spawnRandomTile([], gridSize);
  const initialTiles: Tile[] = tile1 ? [tile1] : [];
  const tile2 = spawnRandomTile(initialTiles, gridSize);
  if (tile2) {
    initialTiles.push(tile2);
  }
  return initialTiles;
}

export interface MoveResult {
  tiles: Tile[];
  scoreGained: number;
  hasMoved: boolean;
  mergedCount: number;
}

/**
 * Executes a move in the given direction.
 * Returns the new tiles, score gained, whether anything moved, and merge count.
 */
export function moveBoard(
  currentTiles: Tile[],
  direction: Direction,
  gridSize: GridSize = 4
): MoveResult {
  // Clear transient animation flags before computing move
  const tiles: Tile[] = currentTiles.map((t) => ({
    ...t,
    isNew: false,
    isMerged: false,
    prevRow: t.row,
    prevCol: t.col,
  }));

  let hasMoved = false;
  let scoreGained = 0;
  let mergedCount = 0;

  // Process gridSize lines (either rows or columns)
  const isHorizontal = direction === 'LEFT' || direction === 'RIGHT';
  const isForward = direction === 'RIGHT' || direction === 'DOWN';

  const newTiles: Tile[] = [];

  for (let lineIdx = 0; lineIdx < gridSize; lineIdx++) {
    // Collect all tiles on this line
    const lineTiles = tiles.filter((t) =>
      isHorizontal ? t.row === lineIdx : t.col === lineIdx
    );

    // Sort tiles along the line
    lineTiles.sort((a, b) => {
      const posA = isHorizontal ? a.col : a.row;
      const posB = isHorizontal ? b.col : b.row;
      return isForward ? posB - posA : posA - posB;
    });

    let targetIdx = isForward ? gridSize - 1 : 0;
    const step = isForward ? -1 : 1;

    let i = 0;
    while (i < lineTiles.length) {
      const current = lineTiles[i];
      const next = i + 1 < lineTiles.length ? lineTiles[i + 1] : null;

      // Check if current tile can merge with next tile
      if (next && current.value === next.value) {
        const mergedValue = current.value * 2;
        scoreGained += mergedValue;
        mergedCount += 1;

        const destRow = isHorizontal ? lineIdx : targetIdx;
        const destCol = isHorizontal ? targetIdx : lineIdx;

        // Check if either tile moved
        if (
          current.row !== destRow ||
          current.col !== destCol ||
          next.row !== destRow ||
          next.col !== destCol
        ) {
          hasMoved = true;
        }

        newTiles.push({
          id: generateTileId(),
          value: mergedValue,
          row: destRow,
          col: destCol,
          prevRow: current.row,
          prevCol: current.col,
          isMerged: true,
          isNew: false,
        });

        // Both original tiles are consumed
        targetIdx += step;
        i += 2;
      } else {
        const destRow = isHorizontal ? lineIdx : targetIdx;
        const destCol = isHorizontal ? targetIdx : lineIdx;

        if (current.row !== destRow || current.col !== destCol) {
          hasMoved = true;
        }

        newTiles.push({
          ...current,
          row: destRow,
          col: destCol,
          prevRow: current.row,
          prevCol: current.col,
          isMerged: false,
          isNew: false,
        });

        targetIdx += step;
        i += 1;
      }
    }
  }

  return {
    tiles: newTiles,
    scoreGained,
    hasMoved,
    mergedCount,
  };
}

/**
 * Checks if any valid move is possible on the current board.
 */
export function canMakeAnyMove(tiles: Tile[], gridSize: GridSize = 4): boolean {
  // If there are empty cells, moves are always possible
  if (tiles.length < gridSize * gridSize) {
    return true;
  }

  const matrix: number[][] = Array(gridSize)
    .fill(0)
    .map(() => Array(gridSize).fill(0));

  for (const t of tiles) {
    if (t.row >= 0 && t.row < gridSize && t.col >= 0 && t.col < gridSize) {
      matrix[t.row][t.col] = t.value;
    }
  }

  // Check adjacent cells horizontally and vertically
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const val = matrix[r][c];
      if (val === 0) return true;

      // Check right neighbor
      if (c < gridSize - 1 && matrix[r][c + 1] === val) return true;
      // Check bottom neighbor
      if (r < gridSize - 1 && matrix[r + 1][c] === val) return true;
    }
  }

  return false;
}

/**
 * Checks if any tile reached 2048 or higher.
 */
export function hasWinningTile(tiles: Tile[]): boolean {
  return tiles.some((t) => t.value >= 2048);
}
