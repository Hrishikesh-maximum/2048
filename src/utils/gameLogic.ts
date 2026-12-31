import type {
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  SpawnMode,
  Tile,
} from '../types/game';
import { tryWasmCanMakeAnyMove, tryWasmMoveBoard } from './wasmEngine';

export const INITIAL_BLITZ_SECONDS = 120;

let tileCounter = 0;

export function generateTileId(): string {
  tileCounter += 1;
  return `tile-${tileCounter}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function hashStringToSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0 || 1;
}

export function nextSeededRandom(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, nextState];
}

const FIB_INDEX = new Map<number, number>();
(() => {
  const seq = [1, 2];
  for (let i = 2; i < 40; i++) {
    seq.push(seq[i - 1] + seq[i - 2]);
  }
  seq.forEach((v, idx) => {
    FIB_INDEX.set(v, idx);
  });
})();

export function getWinTarget(spawnMode: SpawnMode = 'progressive'): number {
  return spawnMode === 'fibonacci' ? 2584 : 2048;
}

export function getDefaultBlockedCells(
  gridSize: GridSize,
  spawnMode: SpawnMode
): GridCell[] {
  if (spawnMode !== 'maze') return [];
  if (gridSize === 4) {
    return [
      { row: 1, col: 1 },
      { row: 2, col: 2 },
    ];
  }
  if (gridSize === 5) {
    return [
      { row: 1, col: 1 },
      { row: 1, col: 3 },
      { row: 3, col: 2 },
    ];
  }
  return [
    { row: 1, col: 1 },
    { row: 1, col: 4 },
    { row: 4, col: 1 },
    { row: 4, col: 4 },
  ];
}

export function getBlitzTimeBonusSec(highestMergedTile: number): number {
  if (highestMergedTile >= 2048) return 30;
  if (highestMergedTile >= 1024) return 20;
  if (highestMergedTile >= 512) return 12;
  if (highestMergedTile >= 256) return 8;
  if (highestMergedTile >= 128) return 5;
  if (highestMergedTile >= 64) return 3;
  return 0;
}

export function getComboBonusMultiplier(streak: number): number {
  if (streak >= 5) return 0.5;
  if (streak === 4) return 0.4;
  if (streak === 3) return 0.25;
  if (streak === 2) return 0.1;
  return 0;
}

export function canTileValuesMerge(
  aValue: number,
  bValue: number,
  spawnMode: SpawnMode = 'progressive'
): boolean {
  if (spawnMode === 'fibonacci') {
    if (aValue === 1 && bValue === 1) return true;
    const idxA = FIB_INDEX.get(aValue);
    const idxB = FIB_INDEX.get(bValue);
    if (idxA === undefined || idxB === undefined) return false;
    return Math.abs(idxA - idxB) === 1;
  }
  return aValue === bValue;
}

export function canTilesMerge(
  a: Tile,
  b: Tile,
  spawnMode: SpawnMode = 'progressive'
): boolean {
  if (a.frozen || b.frozen) return false;
  return canTileValuesMerge(a.value, b.value, spawnMode);
}

export function getBoardMatrix(tiles: Tile[], gridSize: GridSize = 4): (Tile | null)[][] {
  const matrix: (Tile | null)[][] = Array.from({ length: gridSize }, () =>
    Array<Tile | null>(gridSize).fill(null)
  );

  for (const tile of tiles) {
    if (!Number.isInteger(tile.row) || !Number.isInteger(tile.col)) continue;
    const rowIndex = Math.trunc(tile.row);
    const colIndex = Math.trunc(tile.col);
    if (rowIndex >= 0 && rowIndex < gridSize && colIndex >= 0 && colIndex < gridSize) {
      const targetRow = matrix[rowIndex];
      if (Array.isArray(targetRow)) {
        targetRow[colIndex] = tile;
      }
    }
  }

  return matrix;
}

export function getEmptyPositions(
  tiles: Tile[],
  gridSize: GridSize = 4,
  blockedCells: GridCell[] = []
): GridCell[] {
  const occupied = new Set<string>();
  for (const tile of tiles) {
    occupied.add(`${tile.row},${tile.col}`);
  }
  for (const wall of blockedCells) {
    occupied.add(`${wall.row},${wall.col}`);
  }

  const empty: GridCell[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (!occupied.has(`${r},${c}`)) {
        empty.push({ row: r, col: c });
      }
    }
  }

  return empty;
}

export function getAvailableSpawnValues(
  tiles: Tile[],
  spawnMode: SpawnMode = 'progressive'
): number[] {
  if (spawnMode === 'fibonacci') {
    return [1, 2];
  }
  if (spawnMode === 'classic') {
    return [2, 4];
  }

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

export function pickSpawnValue(
  tiles: Tile[],
  spawnMode: SpawnMode = 'progressive',
  rng: () => number = Math.random
): number {
  if (spawnMode === 'fibonacci') {
    return rng() < 0.8 ? 1 : 2;
  }

  const values = getAvailableSpawnValues(tiles, spawnMode);
  if (values.length === 2) {
    return rng() < 0.9 ? 2 : 4;
  }

  const maxValue = tiles.reduce((max, t) => Math.max(max, t.value), 0);
  const maxIndex = values.length - 1;

  const stepsAbove256 = maxValue >= 512 ? Math.floor(Math.log2(maxValue)) - 8 : 0;
  const peakIndex = Math.min(stepsAbove256, maxIndex - 1);

  const weights = values.map((_, idx) => {
    if (idx < peakIndex) {
      return 1 / Math.pow(2.2, peakIndex - idx);
    }
    return 1 / Math.pow(1.5, idx - peakIndex);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let roll = rng() * totalWeight;
  for (let i = 0; i < values.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      return values[i];
    }
  }
  return values[peakIndex];
}

export function spawnRandomTile(
  tiles: Tile[],
  gridSize: GridSize = 4,
  spawnMode: SpawnMode = 'progressive',
  rng: () => number = Math.random,
  moves: number = 0,
  blockedCells: GridCell[] = []
): Tile | null {
  const empty = getEmptyPositions(tiles, gridSize, blockedCells);
  if (empty.length === 0) return null;

  const randomIndex = Math.floor(rng() * empty.length);
  const position = empty[randomIndex];
  const value = pickSpawnValue(tiles, spawnMode, rng);

  let frozen: boolean | undefined;
  let multiplier: 2 | undefined;

  if (spawnMode === 'arcade') {
    const hasFrozenAlready = tiles.some((t) => t.frozen);
    const bonusCount = tiles.filter((t) => t.multiplier === 2).length;
    if (moves > 0 && moves % 18 === 0 && !hasFrozenAlready && empty.length >= 4) {
      frozen = true;
    } else if (moves >= 8 && bonusCount < 2 && rng() < 0.14) {
      multiplier = 2;
    }
  }

  return {
    id: generateTileId(),
    value,
    row: position.row,
    col: position.col,
    isNew: true,
    isMerged: false,
    ...(frozen ? { frozen: true } : {}),
    ...(multiplier ? { multiplier: 2 } : {}),
  };
}

export function initializeBoard(
  gridSize: GridSize = 4,
  spawnMode: SpawnMode = 'progressive',
  rng: () => number = Math.random,
  blockedCells: GridCell[] = []
): Tile[] {
  const tile1 = spawnRandomTile([], gridSize, spawnMode, rng, 0, blockedCells);
  const initialTiles: Tile[] = tile1 ? [tile1] : [];
  const tile2 = spawnRandomTile(initialTiles, gridSize, spawnMode, rng, 0, blockedCells);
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
  highestMergedTile: number;
}

function getLineSegments(gridSize: GridSize, wallPositions: Set<number>, isForward: boolean): [number, number][] {
  const segments: [number, number][] = [];
  let start = 0;
  for (let pos = 0; pos <= gridSize; pos++) {
    if (pos === gridSize || wallPositions.has(pos)) {
      if (pos - 1 >= start) {
        segments.push([start, pos - 1]);
      }
      start = pos + 1;
    }
  }
  return isForward ? segments.reverse() : segments;
}

/**
 * Executes a move in the given direction across Classic, Progressive, Fibonacci, Arcade, Blitz & Maze rules.
 */
export function moveBoard(
  currentTiles: Tile[],
  direction: Direction,
  gridSize: GridSize = 4,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = []
): MoveResult {
  const wasmResult = tryWasmMoveBoard(
    currentTiles,
    direction,
    gridSize,
    spawnMode,
    blockedCells,
    generateTileId
  );
  if (wasmResult) {
    return wasmResult;
  }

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
  let highestMergedTile = 0;
  const mergedPositions: GridCell[] = [];

  const isHorizontal = direction === 'LEFT' || direction === 'RIGHT';
  const isForward = direction === 'RIGHT' || direction === 'DOWN';

  const newTiles: Tile[] = [];

  for (let lineIdx = 0; lineIdx < gridSize; lineIdx++) {
    const wallPositions = new Set<number>(
      blockedCells
        .filter((w) => (isHorizontal ? w.row === lineIdx : w.col === lineIdx))
        .map((w) => (isHorizontal ? w.col : w.row))
    );

    const lineTiles = tiles.filter((t) =>
      isHorizontal ? t.row === lineIdx : t.col === lineIdx
    );

    const segments = getLineSegments(gridSize, wallPositions, isForward);

    for (const [segStart, segEnd] of segments) {
      const segTiles = lineTiles.filter((t) => {
        const p = isHorizontal ? t.col : t.row;
        return p >= segStart && p <= segEnd;
      });

      if (segTiles.length === 0) continue;

      segTiles.sort((a, b) => {
        const posA = isHorizontal ? a.col : a.row;
        const posB = isHorizontal ? b.col : b.row;
        return isForward ? posB - posA : posA - posB;
      });

      let targetIdx = isForward ? segEnd : segStart;
      const step = isForward ? -1 : 1;

      let i = 0;
      while (i < segTiles.length) {
        const current = segTiles[i];

        if (current.frozen) {
          const pinnedPos = isHorizontal ? current.col : current.row;
          newTiles.push({
            ...current,
            isMerged: false,
            isNew: false,
          });
          targetIdx = pinnedPos + step;
          i += 1;
          continue;
        }

        const next = i + 1 < segTiles.length ? segTiles[i + 1] : null;

        if (next && !next.frozen && canTilesMerge(current, next, spawnMode)) {
          const mergedValue = current.value + next.value;
          const multiplier = current.multiplier === 2 || next.multiplier === 2 ? 2 : 1;
          scoreGained += mergedValue * multiplier;
          mergedCount += 1;
          if (mergedValue > highestMergedTile) highestMergedTile = mergedValue;

          const destRow = isHorizontal ? lineIdx : targetIdx;
          const destCol = isHorizontal ? targetIdx : lineIdx;
          mergedPositions.push({ row: destRow, col: destCol });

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
  }

  if (mergedPositions.length > 0) {
    for (const tile of newTiles) {
      if (!tile.frozen) continue;
      const isAdjacentToMerge = mergedPositions.some(
        (pos) => Math.abs(tile.row - pos.row) + Math.abs(tile.col - pos.col) === 1
      );
      if (isAdjacentToMerge) {
        tile.frozen = false;
      }
    }
  }

  return {
    tiles: newTiles,
    scoreGained,
    hasMoved,
    mergedCount,
    highestMergedTile,
  };
}

export function canMakeAnyMove(
  tiles: Tile[],
  gridSize: GridSize = 4,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = []
): boolean {
  const wasmCanMove = tryWasmCanMakeAnyMove(tiles, gridSize, spawnMode, blockedCells);
  if (wasmCanMove !== null) {
    return wasmCanMove;
  }

  const playableCells = gridSize * gridSize - blockedCells.length;
  if (tiles.length < playableCells) {
    return true;
  }

  const wallSet = new Set(blockedCells.map((w) => `${w.row},${w.col}`));
  const matrix = getBoardMatrix(tiles, gridSize);

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (wallSet.has(`${r},${c}`)) continue;
      const curr = matrix[r][c];
      if (!curr) return true;
      if (c < gridSize - 1 && !wallSet.has(`${r},${c + 1}`)) {
        const right = matrix[r][c + 1];
        if (!right || canTilesMerge(curr, right, spawnMode)) return true;
      }
      if (r < gridSize - 1 && !wallSet.has(`${r + 1},${c}`)) {
        const down = matrix[r + 1][c];
        if (!down || canTilesMerge(curr, down, spawnMode)) return true;
      }
    }
  }

  return false;
}

export function hasWinningTile(tiles: Tile[], spawnMode: SpawnMode = 'progressive'): boolean {
  const target = getWinTarget(spawnMode);
  return tiles.some((t) => t.value >= target);
}

export function applyHammerPowerUp(tiles: Tile[], tileId: string): Tile[] | null {
  const target = tiles.find((t) => t.id === tileId);
  if (!target) return null;

  if (target.frozen) {
    return tiles.map((t) => (t.id === tileId ? { ...t, frozen: false, isNew: true } : t));
  }

  if (tiles.length <= 1) return null;
  return tiles.filter((t) => t.id !== tileId);
}

export function applySwapPowerUp(tiles: Tile[], idA: string, idB: string): Tile[] | null {
  if (idA === idB) return null;
  const tileA = tiles.find((t) => t.id === idA);
  const tileB = tiles.find((t) => t.id === idB);
  if (!tileA || !tileB) return null;

  return tiles.map((t) => {
    if (t.id === idA) {
      return { ...t, row: tileB.row, col: tileB.col, prevRow: tileA.row, prevCol: tileA.col };
    }
    if (t.id === idB) {
      return { ...t, row: tileA.row, col: tileA.col, prevRow: tileB.row, prevCol: tileB.col };
    }
    return t;
  });
}

export function serializeTiles(tiles: Tile[]): CompactTileSnapshot[] {
  return tiles.map((t) => ({
    v: t.value,
    r: t.row,
    c: t.col,
    ...(t.frozen ? { f: 1 as const } : {}),
    ...(t.multiplier === 2 ? { m: 2 as const } : {}),
  }));
}

export function hydrateTiles(snapshots: CompactTileSnapshot[], prefix = 'replay'): Tile[] {
  return snapshots.map((s, idx) => ({
    id: `${prefix}-${idx}-${s.r}-${s.c}-${s.v}`,
    value: s.v,
    row: s.r,
    col: s.c,
    ...(s.f === 1 ? { frozen: true } : {}),
    ...(s.m === 2 ? { multiplier: 2 } : {}),
  }));
}
