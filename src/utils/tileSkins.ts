import type { SpawnMode } from '../types/game';
import type { TileSkin } from '../types/settings';

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

const ELEMENTS: { symbol: string; num: string }[] = [
  { symbol: 'H', num: '1' },
  { symbol: 'He', num: '2' },
  { symbol: 'Li', num: '3' },
  { symbol: 'Be', num: '4' },
  { symbol: 'B', num: '5' },
  { symbol: 'C', num: '6' },
  { symbol: 'N', num: '7' },
  { symbol: 'O', num: '8' },
  { symbol: 'F', num: '9' },
  { symbol: 'Ne', num: '10' },
  { symbol: 'Au', num: '79' }, // 2048 tier
  { symbol: 'Ag', num: '47' },
  { symbol: 'Pt', num: '78' },
  { symbol: 'Ti', num: '22' },
  { symbol: 'Co', num: '27' },
  { symbol: 'Kr', num: '36' },
  { symbol: 'Xe', num: '54' },
  { symbol: 'U', num: '92' },
];

const COSMIC_NAMES = [
  'Quark',
  'Atom',
  'Dust',
  'Rock',
  'Moon',
  'Earth',
  'Giant',
  'Sun',
  'Nova',
  'Nebula',
  'Star+',
  'Pulsar',
  'Quasar',
  'Galaxy',
  'Void',
  'Cosmos',
  'Eternity',
  'Infinity',
];

const FIB_SEQUENCE: number[] = (() => {
  const seq = [1, 2];
  for (let i = 2; i < 40; i++) {
    seq.push(seq[i - 1] + seq[i - 2]);
  }
  return seq;
})();

const FIB_INDEX = new Map<number, number>(FIB_SEQUENCE.map((val, idx) => [val, idx]));

/**
 * Maps a numeric tile value to its 0-based progression tier (0 = 2 / fib 1, 10 = 2048 / fib 144+, etc.).
 */
export function getTileTierIndex(value: number, spawnMode: SpawnMode = 'progressive'): number {
  if (spawnMode === 'fibonacci') {
    const idx = FIB_INDEX.get(value);
    if (idx !== undefined) return idx;
  }
  if (value <= 1) return 0;
  return Math.max(0, Math.round(Math.log2(value)) - 1);
}

/**
 * Maps Fibonacci numbers onto canonical power-of-two palette slots so colors step crisply.
 */
export function getPaletteValueForTile(value: number, spawnMode: SpawnMode = 'progressive'): number {
  if (spawnMode !== 'fibonacci') return value;
  const idx = FIB_INDEX.get(value);
  if (idx === undefined) return value;
  // Map fib step 0..16 -> 2, 4, 8, ..., 131072+
  // Ensure victory tile 2584 maps to 2048 (tier index 10 in canonical power-of-2 progression)
  // Fib sequence: 0:1, 1:2, 2:3, 3:5, 4:8, 5:13, 6:21, 7:34, 8:55, 9:89, 10:144, 11:233, 12:377, 13:610, 14:987, 15:1597, 16:2584
  if (idx === 16) return 2048;
  if (idx > 16) return Math.pow(2, idx - 5); // 4181 -> 4096, 6765 -> 8192, etc.
  if (idx >= 10) return Math.pow(2, Math.min(10, Math.max(7, idx - 5)));
  return Math.pow(2, idx + 1);
}

function toSuperscript(num: number): string {
  return String(num)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('');
}

export interface FormattedTileDisplay {
  main: string;
  sub?: string;
  compact: boolean;
}

export function formatTileDisplay(
  value: number,
  skin: TileSkin = 'numbers',
  spawnMode: SpawnMode = 'progressive'
): FormattedTileDisplay {
  if (skin === 'numbers' || (skin === 'exponents' && spawnMode === 'fibonacci')) {
    return { main: String(value), compact: String(value).length >= 5 };
  }

  const tier = getTileTierIndex(value, spawnMode);

  if (skin === 'exponents') {
    const exp = Math.max(1, Math.round(Math.log2(Math.max(2, value))));
    return { main: `2${toSuperscript(exp)}`, sub: value >= 1024 ? String(value) : undefined, compact: false };
  }

  if (skin === 'elements') {
    const entry = ELEMENTS[Math.min(tier, ELEMENTS.length - 1)];
    return { main: entry.symbol, sub: entry.num, compact: false };
  }

  // cosmic skin
  const label = COSMIC_NAMES[Math.min(tier, COSMIC_NAMES.length - 1)];
  return { main: label, sub: String(value), compact: label.length >= 6 };
}
