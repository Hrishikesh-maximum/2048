import type { GridSize, SpawnMode } from '../types/game';
import type { ThemeId, TileFont, TilePalette, TileShape, TileSwatch } from '../types/settings';
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getThemeById,
} from './themes';
import { getPaletteValueForTile } from './tileSkins';
import { resolveAccessibleTileColors } from './contrast';

export function getTileShapeClass(shape: TileShape = 'rounded', gridSize: GridSize = 4): string {
  if (shape === 'sharp') return gridSize === 6 ? 'rounded-xs' : 'rounded-sm';
  if (shape === 'pill') return 'rounded-2xl';
  return gridSize === 6 ? 'rounded-lg sm:rounded-xl' : 'rounded-xl';
}

export function getBoardShapeClass(shape: TileShape = 'rounded'): string {
  if (shape === 'sharp') return 'rounded-md';
  if (shape === 'pill') return 'rounded-3xl';
  return 'rounded-2xl';
}

export function getTileFontClass(font: TileFont = 'sans'): string {
  if (font === 'mono') return 'font-mono';
  if (font === 'serif') return 'font-serif';
  return 'font-sans';
}

export interface TileStyle {
  background: string;
  color: string;
  fontSize: string;
  boxShadow?: string;
  border?: string;
  isGoldenGlow?: boolean;
}

const PALETTE_KEYS = new Set<number>([2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192]);

// Distinct high-contrast gradients for every power of 2 beyond 8192 (2^14 through 2^25)
const HIGH_TIER_SWATCHES: Record<number, TileSwatch> = {
  14: {
    // 16384 - Crimson Ruby
    background: 'linear-gradient(135deg, #be123c 0%, #f43f5e 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(244, 63, 94, 0.85)',
  },
  15: {
    // 32768 - Emerald Jade
    background: 'linear-gradient(135deg, #047857 0%, #10b981 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(16, 185, 129, 0.85)',
  },
  16: {
    // 65536 - Cobalt Sapphire
    background: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(59, 130, 246, 0.85)',
  },
  17: {
    // 131072 - Hot Magenta Orchid
    background: 'linear-gradient(135deg, #a21caf 0%, #ec4899 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(236, 72, 153, 0.88)',
  },
  18: {
    // 262144 - Inferno Flame
    background: 'linear-gradient(135deg, #c2410c 0%, #f97316 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(249, 115, 22, 0.88)',
  },
  19: {
    // 524288 - Deep Lagoon Teal
    background: 'linear-gradient(135deg, #0f766e 0%, #2dd4bf 100%)',
    color: '#ffffff',
    boxShadow: '0 0 32px rgba(45, 212, 191, 0.88)',
  },
  20: {
    // 1048576 - Royal Indigo
    background: 'linear-gradient(135deg, #4338ca 0%, #8b5cf6 100%)',
    color: '#ffffff',
    boxShadow: '0 0 34px rgba(139, 92, 246, 0.9)',
  },
  21: {
    // 2097152 - Citrus Lime Neon
    background: 'linear-gradient(135deg, #3f6212 0%, #84cc16 100%)',
    color: '#ffffff',
    boxShadow: '0 0 34px rgba(132, 204, 22, 0.88)',
  },
  22: {
    // 4194304 - Solar Honey Gold
    background: 'linear-gradient(135deg, #b45309 0%, #f59e0b 100%)',
    color: '#ffffff',
    boxShadow: '0 0 34px rgba(245, 158, 11, 0.9)',
  },
  23: {
    // 8388608 - Volcanic Scarlet
    background: 'linear-gradient(135deg, #991b1b 0%, #ef4444 100%)',
    color: '#ffffff',
    boxShadow: '0 0 34px rgba(239, 68, 68, 0.9)',
  },
  24: {
    // 16777216 - Arctic Cerulean
    background: 'linear-gradient(135deg, #0369a1 0%, #38bdf8 100%)',
    color: '#ffffff',
    boxShadow: '0 0 34px rgba(56, 189, 248, 0.9)',
  },
  25: {
    // 33554432 - Cosmic Prismatic Violet
    background: 'linear-gradient(135deg, #581c87 0%, #d946ef 55%, #06b6d4 100%)',
    color: '#ffffff',
    boxShadow: '0 0 36px rgba(217, 70, 239, 0.92)',
  },
};

function hslToHex(h: number, sPct: number, lPct: number): string {
  const s = sPct / 100;
  const l = lPct / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
      .toString(16)
      .padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}

function getHighTierSwatch(value: number): TileSwatch | null {
  if (value <= 8192 || !Number.isFinite(value)) return null;

  const exponent = Math.max(14, Math.round(Math.log2(value)));
  const preset = HIGH_TIER_SWATCHES[exponent];
  if (preset) return preset;

  // For 2^26 (67,108,864) and beyond, generate a unique WCAG-accessible hex gradient per exponent
  const step = exponent - 25;
  const hueA = Math.round((step * 137.508 + 24) % 360);
  const hueB = Math.round((hueA + 42) % 360);
  const hexA = hslToHex(hueA, 82, 36);
  const hexB = hslToHex(hueB, 88, 48);
  return {
    background: `linear-gradient(135deg, ${hexA} 0%, ${hexB} 100%)`,
    color: '#ffffff',
    boxShadow: `0 0 36px hsla(${hueB}, 90%, 56%, 0.88)`,
  };
}

export function getTileStyle(
  value: number,
  isDark: boolean,
  gridSize: GridSize = 4,
  themeId?: ThemeId,
  highContrast: boolean = false,
  spawnMode: SpawnMode = 'progressive'
): TileStyle {
  const mappedValue = getPaletteValueForTile(value, spawnMode);

  let fontSize: string;
  if (gridSize === 6) {
    fontSize = 'text-xl sm:text-3xl font-extrabold';
    if (value >= 100 && value < 1000) {
      fontSize = 'text-base sm:text-2xl font-extrabold';
    } else if (value >= 1000 && value < 10000) {
      fontSize = 'text-sm sm:text-lg font-bold tracking-tight';
    } else if (value >= 10000 && value < 100000) {
      fontSize = 'text-[11px] sm:text-sm font-bold tracking-tighter';
    } else if (value >= 100000 && value < 1000000) {
      fontSize = 'text-[10px] sm:text-xs font-bold tracking-tighter';
    } else if (value >= 1000000) {
      fontSize = 'text-[8px] sm:text-[10px] font-bold tracking-tighter';
    }
  } else if (gridSize === 5) {
    fontSize = 'text-2xl sm:text-4xl font-extrabold';
    if (value >= 100 && value < 1000) {
      fontSize = 'text-xl sm:text-3xl font-extrabold';
    } else if (value >= 1000 && value < 10000) {
      fontSize = 'text-base sm:text-2xl font-bold tracking-tight';
    } else if (value >= 10000 && value < 100000) {
      fontSize = 'text-sm sm:text-lg font-bold tracking-tighter';
    } else if (value >= 100000 && value < 1000000) {
      fontSize = 'text-xs sm:text-sm font-bold tracking-tighter';
    } else if (value >= 1000000) {
      fontSize = 'text-[10px] sm:text-xs font-bold tracking-tighter';
    }
  } else {
    fontSize = 'text-4xl sm:text-5xl font-extrabold';
    if (value >= 100 && value < 1000) {
      fontSize = 'text-3xl sm:text-4xl font-extrabold';
    } else if (value >= 1000 && value < 10000) {
      fontSize = 'text-2xl sm:text-3xl font-bold tracking-tight';
    } else if (value >= 10000 && value < 100000) {
      fontSize = 'text-xl sm:text-2xl font-bold tracking-tighter';
    } else if (value >= 100000 && value < 1000000) {
      fontSize = 'text-lg sm:text-xl font-bold tracking-tighter';
    } else if (value >= 1000000) {
      fontSize = 'text-sm sm:text-base font-bold tracking-tighter';
    }
  }

  const effectiveThemeId =
    themeId ?? (isDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID);
  const theme = getThemeById(effectiveThemeId);

  const swatch = PALETTE_KEYS.has(mappedValue)
    ? theme.palette[mappedValue as Exclude<keyof TilePalette, 'default'>]
    : (getHighTierSwatch(mappedValue) ?? theme.palette.default);

  const resolved = highContrast
    ? resolveAccessibleTileColors(swatch.background, swatch.color, 4.5)
    : { background: swatch.background, color: swatch.color };

  return {
    background: resolved.background,
    color: resolved.color,
    fontSize,
    boxShadow: swatch.boxShadow,
    border: highContrast
      ? theme.isDark
        ? '2px solid rgba(255, 255, 255, 0.5)'
        : '2px solid rgba(15, 23, 42, 0.45)'
      : undefined,
    isGoldenGlow: swatch.isGoldenGlow,
  };
}
