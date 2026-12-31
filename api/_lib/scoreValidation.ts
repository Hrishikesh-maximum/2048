export type ApiScoreMode =
  | 'progressive'
  | 'classic'
  | 'daily'
  | 'fibonacci'
  | 'arcade'
  | 'blitz'
  | 'maze';

const VALID_MODES = new Set<string>([
  'progressive',
  'classic',
  'daily',
  'fibonacci',
  'arcade',
  'blitz',
  'maze',
]);

const VALID_FIBONACCI_TILES = (() => {
  const set = new Set<number>();
  let a = 1;
  let b = 2;
  while (b <= 134_217_728) {
    set.add(b);
    const next = a + b;
    a = b;
    b = next;
  }
  return set;
})();

export function parseGridSize(raw: unknown): 4 | 5 | 6 | null {
  if (raw === 4 || raw === '4') return 4;
  if (raw === 5 || raw === '5') return 5;
  if (raw === 6 || raw === '6') return 6;
  return null;
}

export function parseMode(raw: unknown): ApiScoreMode | null {
  if (raw === undefined || raw === null || raw === '') return 'progressive';
  if (typeof raw === 'string' && VALID_MODES.has(raw)) {
    return raw as ApiScoreMode;
  }
  return null;
}

export function parseDateKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return null;
  }
  return trimmed;
}

export function isWithinAllowedDailyWindow(dateKey: string): boolean {
  const nowUtc = new Date();
  const targetMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(targetMs)) return false;
  const todayMs = Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate());
  const diffDays = Math.abs(targetMs - todayMs) / 86_400_000;
  return diffDays <= 1;
}

function isPowerOfTwo(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 2 && Number.isInteger(Math.log2(n));
}

export function isValidTileForMode(tile: number, mode: ApiScoreMode, gridSize: 4 | 5 | 6): boolean {
  if (mode === 'fibonacci') {
    const maxFib = gridSize === 4 ? 10946 : gridSize === 5 ? 832040 : 134_217_728;
    return Number.isSafeInteger(tile) && tile <= maxFib && VALID_FIBONACCI_TILES.has(tile);
  }
  const maxPow2 = gridSize === 4 ? 131_072 : 134_217_728;
  return tile <= maxPow2 && isPowerOfTwo(tile);
}

export function getMinimumMovesForTile(tile: number, mode: ApiScoreMode): number {
  if (mode === 'fibonacci') {
    return tile < 3 ? 0 : Math.max(1, Math.ceil((tile - 4) / 2));
  }
  if (tile < 8) return 0;
  if (mode === 'classic') {
    return Math.max(1, Math.ceil((tile - 8) / 4));
  }
  if (tile < 128) {
    return Math.max(1, Math.ceil((tile - 8) / 4));
  }
  const tierStepsAbove128 = Math.max(0, Math.round(Math.log2(tile)) - 7);
  return 30 + 16 * tierStepsAbove128;
}

function getMaxClassicScoreForMoves(moves: number): number {
  const totalSpawnedValue = 8 + 4 * moves;
  // Strict upper bound accounting for worst-case 4-spawns and 1.5x Combo Fever multiplier
  return Math.ceil(1.5 * totalSpawnedValue * Math.log2(Math.max(4, totalSpawnedValue)));
}

function getMaxProgressiveSpawnSum(moves: number, biggestTile: number): number {
  let rem = Math.max(0, moves);
  let sum = 8;

  const baseSteps = Math.min(rem, 30);
  sum += baseSteps * 4;
  rem -= baseSteps;

  if (rem > 0 && biggestTile >= 128) {
    let tierPeak = 128;
    let maxSpawn = 8;
    while (rem > 0 && tierPeak < biggestTile) {
      const steps = Math.min(rem, 16);
      sum += steps * maxSpawn;
      rem -= steps;
      tierPeak *= 2;
      maxSpawn *= 2;
    }
    const maxPerSpawn = Math.max(4, Math.floor(biggestTile / 16));
    sum += rem * maxPerSpawn;
  } else if (rem > 0) {
    sum += rem * 4;
  }

  return sum;
}

export function getMaxScoreForSubmission(
  moves: number,
  biggestTile: number,
  mode: ApiScoreMode
): number {
  if (mode === 'classic') {
    return getMaxClassicScoreForMoves(moves);
  }
  if (mode === 'fibonacci') {
    const totalSpawnedFib = 4 + 2 * moves;
    return Math.ceil(1.5 * totalSpawnedFib * 32);
  }
  const totalSpawnedValue = getMaxProgressiveSpawnSum(moves, biggestTile);
  const weightBits = Math.log2(
    Math.max(4, biggestTile, totalSpawnedValue < 128 ? totalSpawnedValue : biggestTile)
  );
  const feverMultiplier = mode === 'arcade' ? 3.0 : 1.5;
  return Math.ceil(feverMultiplier * totalSpawnedValue * weightBits);
}

export function usesNormalizedModeTable(gridSize: 4 | 5 | 6, mode: ApiScoreMode): boolean {
  return (
    gridSize === 5 ||
    mode === 'fibonacci' ||
    mode === 'arcade' ||
    mode === 'blitz' ||
    mode === 'maze'
  );
}
