import type { GridCell, GridSize, PracticeDrillId, SpawnMode, Tile } from '../types/game';

export interface PracticeDrill {
  id: PracticeDrillId;
  title: string;
  description: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  tiles: Tile[];
  blockedCells: GridCell[];
  score: number;
}

interface DrillBlueprint {
  title: string;
  description: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  score: number;
  matrix: readonly (readonly number[])[];
}

function buildMatrixTiles(prefix: string, matrix: readonly (readonly number[])[]): Tile[] {
  const tiles: Tile[] = [];
  let idx = 0;
  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r];
    for (let c = 0; c < row.length; c++) {
      const value = row[c];
      if (value > 0) {
        idx += 1;
        tiles.push({
          id: `practice-${prefix}-${idx}`,
          value,
          row: r,
          col: c,
        });
      }
    }
  }
  return tiles;
}

const DRILL_BLUEPRINTS = new Map<PracticeDrillId, DrillBlueprint>([
  [
    'corner-1024',
    {
      title: 'Corner 1024 Chain',
      description: 'Collapse the 128 pair and sweep left to forge 2048.',
      gridSize: 4,
      spawnMode: 'progressive',
      score: 12400,
      matrix: [
        [1024, 512, 256, 128],
        [4, 8, 64, 128],
        [2, 16, 32, 0],
        [0, 0, 2, 4],
      ],
    },
  ],
  [
    'escape-tight',
    {
      title: 'Tight Classic Escape',
      description: 'Unpack a near-full 4×4 Classic board starting from row 4.',
      gridSize: 4,
      spawnMode: 'classic',
      score: 6840,
      matrix: [
        [512, 256, 128, 64],
        [32, 64, 32, 16],
        [16, 32, 16, 8],
        [4, 4, 8, 0],
      ],
    },
  ],
  [
    'fibonacci-987',
    {
      title: 'Fibonacci 987 Endgame',
      description: 'Chain adjacent Fibonacci pairs up and left to build 2584.',
      gridSize: 4,
      spawnMode: 'fibonacci',
      score: 14800,
      matrix: [
        [987, 610, 377, 233],
        [610, 377, 144, 89],
        [55, 34, 21, 13],
        [8, 5, 0, 0],
      ],
    },
  ],
]);

/**
 * Returns a fresh curated endgame drill board for isolated tactical practice.
 */
export function getPracticeDrill(id: PracticeDrillId): PracticeDrill {
  const spec = DRILL_BLUEPRINTS.get(id) ?? DRILL_BLUEPRINTS.get('corner-1024')!;
  return {
    id,
    title: spec.title,
    description: spec.description,
    gridSize: spec.gridSize,
    spawnMode: spec.spawnMode,
    tiles: buildMatrixTiles(id, spec.matrix),
    blockedCells: [],
    score: spec.score,
  };
}
