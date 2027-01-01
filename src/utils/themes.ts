import type { ThemeDefinition, ThemeId, TilePalette, TileSwatch } from '../types/settings';
import { pickAccessibleAccentInk, pickReadableInk } from './contrast';

function makePalette(
  tiers: Record<2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 512 | 1024, [string, string]> & {
    2048: string;
    text2048?: string;
    glow2048: string;
    4096: string;
    text4096?: string;
    8192: string;
    text8192?: string;
    default: [string, string];
  },
  isDark: boolean
): TilePalette {
  const baseShadow = isDark
    ? '0 4px 6px -1px rgba(0, 0, 0, 0.4)'
    : '0 2px 4px rgba(0, 0, 0, 0.08)';

  const entry = (bg: string, color: string, glow?: string): TileSwatch => ({
    background: bg,
    color,
    boxShadow: glow || baseShadow,
  });

  return {
    2: entry(tiers[2][0], tiers[2][1]),
    4: entry(tiers[4][0], tiers[4][1]),
    8: entry(tiers[8][0], tiers[8][1]),
    16: entry(tiers[16][0], tiers[16][1]),
    32: entry(tiers[32][0], tiers[32][1]),
    64: entry(tiers[64][0], tiers[64][1]),
    128: entry(tiers[128][0], tiers[128][1], `0 0 16px ${tiers[128][0]}88, ${baseShadow}`),
    256: entry(tiers[256][0], tiers[256][1], `0 0 20px ${tiers[256][0]}99, ${baseShadow}`),
    512: entry(tiers[512][0], tiers[512][1], `0 0 24px ${tiers[512][0]}aa, ${baseShadow}`),
    1024: entry(tiers[1024][0], tiers[1024][1], `0 0 28px ${tiers[1024][0]}bb, ${baseShadow}`),
    2048: {
      background: tiers[2048],
      color: tiers.text2048 ?? '#ffffff',
      boxShadow: `0 0 34px ${tiers.glow2048}, inset 0 0 8px rgba(255, 255, 255, 0.45)`,
      isGoldenGlow: true,
    },
    4096: entry(tiers[4096], tiers.text4096 ?? '#ffffff', '0 0 28px rgba(168, 85, 247, 0.75)'),
    8192: entry(tiers[8192], tiers.text8192 ?? '#ffffff', '0 0 28px rgba(6, 182, 212, 0.75)'),
    default: entry(tiers.default[0], tiers.default[1], '0 0 32px rgba(56, 189, 248, 0.85)'),
  };
}

export const THEMES: ThemeDefinition[] = [
  // ===================== LIGHT THEMES (8) =====================
  {
    id: 'classic-light',
    name: 'Classic Warm',
    tagline: 'Timeless cream & terracotta palette',
    isDark: false,
    pageBg: '#faf8ef',
    textPrimary: '#332c26',
    boardBg: '#bbada0',
    cellBg: 'rgba(205, 193, 180, 0.65)',
    ambientGlow: 'rgba(251, 191, 36, 0.14)',
    accentFrom: '#f59e0b',
    accentTo: '#f97316',
    celebrateGlow: 'rgba(237, 194, 46, 0.75)',
    palette: {
      2: { background: '#eee4da', color: '#776e65', boxShadow: '0 2px 4px rgba(0,0,0,0.06)' },
      4: { background: '#ede0c8', color: '#776e65', boxShadow: '0 2px 4px rgba(0,0,0,0.06)' },
      8: { background: '#f2b179', color: '#ffffff', boxShadow: '0 2px 4px rgba(0,0,0,0.08)' },
      16: { background: '#f59563', color: '#ffffff', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' },
      32: { background: '#f67c5f', color: '#ffffff', boxShadow: '0 3px 6px rgba(0,0,0,0.12)' },
      64: { background: '#f65e3b', color: '#ffffff', boxShadow: '0 3px 8px rgba(0,0,0,0.15)' },
      128: {
        background: '#edcf72',
        color: '#ffffff',
        boxShadow: '0 0 16px rgba(237, 207, 114, 0.55), 0 4px 6px rgba(0,0,0,0.12)',
      },
      256: {
        background: '#edcc61',
        color: '#ffffff',
        boxShadow: '0 0 20px rgba(237, 204, 97, 0.65), 0 4px 8px rgba(0,0,0,0.14)',
      },
      512: {
        background: '#edc850',
        color: '#ffffff',
        boxShadow: '0 0 24px rgba(237, 200, 80, 0.75), 0 4px 10px rgba(0,0,0,0.16)',
      },
      1024: {
        background: '#edc53f',
        color: '#ffffff',
        boxShadow: '0 0 28px rgba(237, 197, 63, 0.85), 0 5px 12px rgba(0,0,0,0.18)',
      },
      2048: {
        background: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fcd34d 100%)',
        color: '#ffffff',
        boxShadow:
          '0 0 35px rgba(251, 191, 36, 0.95), 0 0 15px rgba(245, 158, 11, 0.8), inset 0 0 8px rgba(255, 255, 255, 0.5)',
        isGoldenGlow: true,
      },
      4096: {
        background: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
        color: '#ffffff',
        boxShadow: '0 0 30px rgba(168, 85, 247, 0.85)',
      },
      8192: {
        background: 'linear-gradient(135deg, #0284c7 0%, #06b6d4 100%)',
        color: '#ffffff',
        boxShadow: '0 0 30px rgba(6, 182, 212, 0.85)',
      },
      default: {
        background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
        color: '#38bdf8',
        boxShadow: '0 0 35px rgba(56, 189, 248, 0.9)',
      },
    },
  },
  {
    id: 'sakura-blossom',
    name: 'Sakura Blossom',
    tagline: 'Soft spring petals & rosewood tiles',
    isDark: false,
    pageBg: '#fff5f7',
    textPrimary: '#4a1d2d',
    boardBg: '#dfbac6',
    cellBg: 'rgba(255, 232, 239, 0.68)',
    ambientGlow: 'rgba(244, 114, 182, 0.18)',
    accentFrom: '#ec4899',
    accentTo: '#f43f5e',
    celebrateGlow: 'rgba(236, 72, 153, 0.8)',
    palette: makePalette(
      {
        2: ['#ffe4ec', '#831843'],
        4: ['#fbcfe8', '#831843'],
        8: ['#f9a8d4', '#500724'],
        16: ['#f472b6', '#500724'],
        32: ['#ec4899', '#500724'],
        64: ['#db2777', '#ffffff'],
        128: ['#e11d48', '#ffffff'],
        256: ['#be123c', '#ffffff'],
        512: ['#9f1239', '#ffffff'],
        1024: ['#c026d3', '#ffffff'],
        2048: 'linear-gradient(135deg, #ec4899 0%, #f43f5e 50%, #fbbf24 100%)',
        glow2048: 'rgba(236, 72, 153, 0.9)',
        4096: 'linear-gradient(135deg, #7e22ce 0%, #a855f7 100%)',
        8192: 'linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)',
        default: ['linear-gradient(135deg, #3b0764 0%, #831843 100%)', '#fbcfe8'],
      },
      false
    ),
  },
  {
    id: 'ocean-breeze',
    name: 'Ocean Breeze',
    tagline: 'Sunlit seafoam & coastal lagoon',
    isDark: false,
    pageBg: '#f0f9ff',
    textPrimary: '#0c2d48',
    boardBg: '#9dc4dc',
    cellBg: 'rgba(224, 242, 254, 0.65)',
    ambientGlow: 'rgba(56, 189, 248, 0.18)',
    accentFrom: '#0284c7',
    accentTo: '#06b6d4',
    celebrateGlow: 'rgba(14, 165, 233, 0.85)',
    palette: makePalette(
      {
        2: ['#e0f2fe', '#0c4a6e'],
        4: ['#bae6fd', '#0c4a6e'],
        8: ['#7dd3fc', '#082f49'],
        16: ['#38bdf8', '#082f49'],
        32: ['#0ea5e9', '#082f49'],
        64: ['#0284c7', '#ffffff'],
        128: ['#06b6d4', '#083344'],
        256: ['#0891b2', '#083344'],
        512: ['#1d4ed8', '#ffffff'],
        1024: ['#1e40af', '#ffffff'],
        2048: 'linear-gradient(135deg, #0ea5e9 0%, #14b8a6 50%, #fbbf24 100%)',
        glow2048: 'rgba(14, 165, 233, 0.9)',
        4096: 'linear-gradient(135deg, #4338ca 0%, #7c3aed 100%)',
        8192: 'linear-gradient(135deg, #0f766e 0%, #10b981 100%)',
        default: ['linear-gradient(135deg, #082f49 0%, #1e3a8a 100%)', '#7dd3fc'],
      },
      false
    ),
  },
  {
    id: 'matcha-zen',
    name: 'Matcha Zen',
    tagline: 'Calm bamboo garden & jade ceramic',
    isDark: false,
    pageBg: '#f4f9f3',
    textPrimary: '#1c3525',
    boardBg: '#a6bea8',
    cellBg: 'rgba(232, 245, 233, 0.65)',
    ambientGlow: 'rgba(34, 197, 94, 0.16)',
    accentFrom: '#16a34a',
    accentTo: '#10b981',
    celebrateGlow: 'rgba(16, 185, 129, 0.85)',
    palette: makePalette(
      {
        2: ['#ecfdf5', '#14532d'],
        4: ['#d1fae5', '#14532d'],
        8: ['#86efac', '#14532d'],
        16: ['#4ade80', '#052e16'],
        32: ['#22c55e', '#052e16'],
        64: ['#16a34a', '#052e16'],
        128: ['#10b981', '#022c22'],
        256: ['#059669', '#022c22'],
        512: ['#0d9488', '#042f2e'],
        1024: ['#15803d', '#ffffff'],
        2048: 'linear-gradient(135deg, #10b981 0%, #84cc16 55%, #facc15 100%)',
        glow2048: 'rgba(16, 185, 129, 0.9)',
        4096: 'linear-gradient(135deg, #0284c7 0%, #14b8a6 100%)',
        8192: 'linear-gradient(135deg, #65a30d 0%, #eab308 100%)',
        default: ['linear-gradient(135deg, #052e16 0%, #134e4a 100%)', '#86efac'],
      },
      false
    ),
  },
  {
    id: 'lavender-dream',
    name: 'Lavender Dream',
    tagline: 'Airy wisteria mist & violet hues',
    isDark: false,
    pageBg: '#f6f3ff',
    textPrimary: '#2e1b4d',
    boardBg: '#c0b2e3',
    cellBg: 'rgba(237, 233, 254, 0.7)',
    ambientGlow: 'rgba(139, 92, 246, 0.16)',
    accentFrom: '#8b5cf6',
    accentTo: '#a855f7',
    celebrateGlow: 'rgba(139, 92, 246, 0.85)',
    palette: makePalette(
      {
        2: ['#f3e8ff', '#4c1d95'],
        4: ['#e9d5ff', '#4c1d95'],
        8: ['#c4b5fd', '#2e1065'],
        16: ['#a78bfa', '#2e1065'],
        32: ['#8b5cf6', '#ffffff'],
        64: ['#7c3aed', '#ffffff'],
        128: ['#9333ea', '#ffffff'],
        256: ['#6d28d9', '#ffffff'],
        512: ['#a21caf', '#ffffff'],
        1024: ['#5b21b6', '#ffffff'],
        2048: 'linear-gradient(135deg, #8b5cf6 0%, #d946ef 55%, #fbbf24 100%)',
        glow2048: 'rgba(168, 85, 247, 0.9)',
        4096: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
        8192: 'linear-gradient(135deg, #db2777 0%, #ec4899 100%)',
        default: ['linear-gradient(135deg, #2e1065 0%, #581c87 100%)', '#ddd6fe'],
      },
      false
    ),
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    tagline: 'Minimalist ice glass & crisp steel',
    isDark: false,
    pageBg: '#f4f7fb',
    textPrimary: '#1e293b',
    boardBg: '#bccad8',
    cellBg: 'rgba(241, 245, 249, 0.72)',
    ambientGlow: 'rgba(100, 116, 139, 0.14)',
    accentFrom: '#3b82f6',
    accentTo: '#6366f1',
    celebrateGlow: 'rgba(59, 130, 246, 0.8)',
    palette: makePalette(
      {
        2: ['#ffffff', '#334155'],
        4: ['#e2e8f0', '#1e293b'],
        8: ['#93c5fd', '#0f172a'],
        16: ['#60a5fa', '#0f172a'],
        32: ['#3b82f6', '#0f172a'],
        64: ['#2563eb', '#ffffff'],
        128: ['#6366f1', '#ffffff'],
        256: ['#4f46e5', '#ffffff'],
        512: ['#0ea5e9', '#082f49'],
        1024: ['#1e3a8a', '#ffffff'],
        2048: 'linear-gradient(135deg, #2563eb 0%, #06b6d4 55%, #f59e0b 100%)',
        glow2048: 'rgba(59, 130, 246, 0.9)',
        4096: 'linear-gradient(135deg, #4338ca 0%, #6366f1 100%)',
        8192: 'linear-gradient(135deg, #0f172a 0%, #334155 100%)',
        default: ['linear-gradient(135deg, #020617 0%, #1e293b 100%)', '#93c5fd'],
      },
      false
    ),
  },
  {
    id: 'peach-sorbet',
    name: 'Peach Sorbet',
    tagline: 'Bright citrus tangerine & sunlit coral',
    isDark: false,
    pageBg: '#fff7ed',
    textPrimary: '#431407',
    boardBg: '#ebb68d',
    cellBg: 'rgba(255, 237, 213, 0.68)',
    ambientGlow: 'rgba(251, 146, 60, 0.2)',
    accentFrom: '#f97316',
    accentTo: '#ef4444',
    celebrateGlow: 'rgba(249, 115, 22, 0.85)',
    palette: makePalette(
      {
        2: ['#ffedd5', '#7c2d12'],
        4: ['#fed7aa', '#7c2d12'],
        8: ['#fdba74', '#431407'],
        16: ['#fb923c', '#431407'],
        32: ['#f97316', '#431407'],
        64: ['#ea580c', '#431407'],
        128: ['#f43f5e', '#4c0519'],
        256: ['#e11d48', '#ffffff'],
        512: ['#d97706', '#451a03'],
        1024: ['#b45309', '#ffffff'],
        2048: 'linear-gradient(135deg, #f97316 0%, #fbbf24 55%, #f43f5e 100%)',
        glow2048: 'rgba(249, 115, 22, 0.9)',
        4096: 'linear-gradient(135deg, #dc2626 0%, #f59e0b 100%)',
        8192: 'linear-gradient(135deg, #9333ea 0%, #f43f5e 100%)',
        default: ['linear-gradient(135deg, #431407 0%, #9a3412 100%)', '#fed7aa'],
      },
      false
    ),
  },
  {
    id: 'desert-sand',
    name: 'Desert Sand',
    tagline: 'Sunbaked adobe, clay & canyon bronze',
    isDark: false,
    pageBg: '#fdf6ec',
    textPrimary: '#3e2723',
    boardBg: '#cbb299',
    cellBg: 'rgba(245, 232, 214, 0.65)',
    ambientGlow: 'rgba(217, 119, 6, 0.16)',
    accentFrom: '#b45309',
    accentTo: '#d97706',
    celebrateGlow: 'rgba(217, 119, 6, 0.85)',
    palette: makePalette(
      {
        2: ['#f5ebe0', '#4a3525'],
        4: ['#e3d5ca', '#4a3525'],
        8: ['#d5bdaf', '#3e2723'],
        16: ['#c68b59', '#271710'],
        32: ['#b5651d', '#ffffff'],
        64: ['#a0522d', '#ffffff'],
        128: ['#d97706', '#271710'],
        256: ['#b45309', '#ffffff'],
        512: ['#92400e', '#ffffff'],
        1024: ['#78350f', '#ffffff'],
        2048: 'linear-gradient(135deg, #b45309 0%, #f59e0b 55%, #fde047 100%)',
        glow2048: 'rgba(217, 119, 6, 0.9)',
        4096: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 100%)',
        8192: 'linear-gradient(135deg, #3f6212 0%, #ca8a04 100%)',
        default: ['linear-gradient(135deg, #271710 0%, #78350f 100%)', '#fde68a'],
      },
      false
    ),
  },

  // ===================== DARK THEMES (10) =====================
  {
    id: 'midnight-slate',
    name: 'Midnight Slate',
    tagline: 'Signature deep navy & amber glow',
    isDark: true,
    pageBg: '#090e1a',
    textPrimary: '#e2e8f0',
    boardBg: '#1e293b',
    cellBg: 'rgba(51, 65, 85, 0.45)',
    ambientGlow: 'rgba(245, 158, 11, 0.1)',
    accentFrom: '#f59e0b',
    accentTo: '#ea580c',
    celebrateGlow: 'rgba(251, 191, 36, 0.85)',
    palette: {
      2: { background: '#334155', color: '#f8fafc', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.4)' },
      4: { background: '#475569', color: '#f8fafc', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.4)' },
      8: { background: '#d97706', color: '#ffffff', boxShadow: '0 4px 10px rgba(217, 119, 6, 0.3)' },
      16: { background: '#ea580c', color: '#ffffff', boxShadow: '0 4px 12px rgba(234, 88, 12, 0.35)' },
      32: { background: '#e11d48', color: '#ffffff', boxShadow: '0 4px 14px rgba(225, 29, 72, 0.4)' },
      64: { background: '#dc2626', color: '#ffffff', boxShadow: '0 4px 16px rgba(220, 38, 38, 0.45)' },
      128: {
        background: '#eab308',
        color: '#ffffff',
        boxShadow: '0 0 16px rgba(237, 207, 114, 0.55), 0 4px 6px rgba(0,0,0,0.12)',
      },
      256: {
        background: '#ca8a04',
        color: '#ffffff',
        boxShadow: '0 0 20px rgba(237, 204, 97, 0.65), 0 4px 8px rgba(0,0,0,0.14)',
      },
      512: {
        background: '#b45309',
        color: '#ffffff',
        boxShadow: '0 0 24px rgba(237, 200, 80, 0.75), 0 4px 10px rgba(0,0,0,0.16)',
      },
      1024: {
        background: '#9a3412',
        color: '#ffffff',
        boxShadow: '0 0 28px rgba(237, 197, 63, 0.85), 0 5px 12px rgba(0,0,0,0.18)',
      },
      2048: {
        background: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fcd34d 100%)',
        color: '#ffffff',
        boxShadow:
          '0 0 35px rgba(251, 191, 36, 0.95), 0 0 15px rgba(245, 158, 11, 0.8), inset 0 0 8px rgba(255, 255, 255, 0.5)',
        isGoldenGlow: true,
      },
      4096: {
        background: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
        color: '#ffffff',
        boxShadow: '0 0 30px rgba(168, 85, 247, 0.85)',
      },
      8192: {
        background: 'linear-gradient(135deg, #0284c7 0%, #06b6d4 100%)',
        color: '#ffffff',
        boxShadow: '0 0 30px rgba(6, 182, 212, 0.85)',
      },
      default: {
        background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
        color: '#38bdf8',
        boxShadow: '0 0 35px rgba(56, 189, 248, 0.9)',
      },
    },
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    tagline: 'Electric cyan & hyper-magenta grid',
    isDark: true,
    pageBg: '#070312',
    textPrimary: '#f5d0fe',
    boardBg: '#1b1035',
    cellBg: 'rgba(67, 20, 120, 0.45)',
    ambientGlow: 'rgba(217, 70, 239, 0.16)',
    accentFrom: '#06b6d4',
    accentTo: '#ec4899',
    celebrateGlow: 'rgba(34, 211, 238, 0.9)',
    palette: makePalette(
      {
        2: ['#1e1b4b', '#67e8f9'],
        4: ['#312e81', '#a5f3fc'],
        8: ['#0891b2', '#ffffff'],
        16: ['#06b6d4', '#083344'],
        32: ['#db2777', '#ffffff'],
        64: ['#ec4899', '#ffffff'],
        128: ['#c026d3', '#ffffff'],
        256: ['#9333ea', '#ffffff'],
        512: ['#7c3aed', '#ffffff'],
        1024: ['#f43f5e', '#ffffff'],
        2048: 'linear-gradient(135deg, #06b6d4 0%, #d946ef 50%, #facc15 100%)',
        glow2048: 'rgba(34, 211, 238, 0.95)',
        4096: 'linear-gradient(135deg, #f43f5e 0%, #f97316 100%)',
        8192: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
        default: ['linear-gradient(135deg, #020617 0%, #701a75 100%)', '#22d3ee'],
      },
      true
    ),
  },
  {
    id: 'emerald-forest',
    name: 'Emerald Forest',
    tagline: 'Deep pine midnight & luminous jade',
    isDark: true,
    pageBg: '#04140e',
    textPrimary: '#d1fae5',
    boardBg: '#123528',
    cellBg: 'rgba(20, 83, 45, 0.45)',
    ambientGlow: 'rgba(16, 185, 129, 0.14)',
    accentFrom: '#10b981',
    accentTo: '#14b8a6',
    celebrateGlow: 'rgba(52, 211, 153, 0.9)',
    palette: makePalette(
      {
        2: ['#134e3a', '#d1fae5'],
        4: ['#166534', '#ecfdf5'],
        8: ['#15803d', '#ffffff'],
        16: ['#10b981', '#022c22'],
        32: ['#059669', '#022c22'],
        64: ['#0d9488', '#042f2e'],
        128: ['#0891b2', '#083344'],
        256: ['#65a30d', '#1a2e05'],
        512: ['#ca8a04', '#1c1917'],
        1024: ['#d97706', '#1c1917'],
        2048: 'linear-gradient(135deg, #10b981 0%, #facc15 55%, #f59e0b 100%)',
        glow2048: 'rgba(52, 211, 153, 0.92)',
        4096: 'linear-gradient(135deg, #0284c7 0%, #2dd4bf 100%)',
        8192: 'linear-gradient(135deg, #7c3aed 0%, #10b981 100%)',
        default: ['linear-gradient(135deg, #022c22 0%, #0f766e 100%)', '#6ee7b7'],
      },
      true
    ),
  },
  {
    id: 'synthwave-sunset',
    name: 'Synthwave 84',
    tagline: 'Retro 80s sunset & chrome horizon',
    isDark: true,
    pageBg: '#130826',
    textPrimary: '#fae8ff',
    boardBg: '#2a134d',
    cellBg: 'rgba(88, 28, 135, 0.42)',
    ambientGlow: 'rgba(244, 63, 94, 0.16)',
    accentFrom: '#f43f5e',
    accentTo: '#a855f7',
    celebrateGlow: 'rgba(251, 146, 60, 0.9)',
    palette: makePalette(
      {
        2: ['#3b1d60', '#fde68a'],
        4: ['#4c1d95', '#fbcfe8'],
        8: ['#7e22ce', '#ffffff'],
        16: ['#a21caf', '#ffffff'],
        32: ['#db2777', '#ffffff'],
        64: ['#f43f5e', '#4c0519'],
        128: ['#fb7185', '#1f0826'],
        256: ['#f97316', '#1f0826'],
        512: ['#f59e0b', '#1f0826'],
        1024: ['#eab308', '#1f0826'],
        2048: 'linear-gradient(135deg, #f43f5e 0%, #fb923c 50%, #fde047 100%)',
        glow2048: 'rgba(251, 146, 60, 0.95)',
        4096: 'linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%)',
        8192: 'linear-gradient(135deg, #ec4899 0%, #22d3ee 100%)',
        default: ['linear-gradient(135deg, #1e0a3c 0%, #9d174d 100%)', '#fde047'],
      },
      true
    ),
  },
  {
    id: 'volcanic-obsidian',
    name: 'Volcanic Ember',
    tagline: 'Charcoal basalt & molten magma glow',
    isDark: true,
    pageBg: '#0c0a09',
    textPrimary: '#f5f5f4',
    boardBg: '#292524',
    cellBg: 'rgba(68, 64, 60, 0.5)',
    ambientGlow: 'rgba(239, 68, 68, 0.14)',
    accentFrom: '#ef4444',
    accentTo: '#f97316',
    celebrateGlow: 'rgba(249, 115, 22, 0.9)',
    palette: makePalette(
      {
        2: ['#292524', '#e7e5e4'],
        4: ['#44403c', '#fafaf9'],
        8: ['#7f1d1d', '#fee2e2'],
        16: ['#991b1b', '#ffffff'],
        32: ['#b91c1c', '#ffffff'],
        64: ['#dc2626', '#ffffff'],
        128: ['#ea580c', '#1c1917'],
        256: ['#f97316', '#1c1917'],
        512: ['#d97706', '#1c1917'],
        1024: ['#f59e0b', '#1c1917'],
        2048: 'linear-gradient(135deg, #dc2626 0%, #f97316 50%, #fde047 100%)',
        glow2048: 'rgba(249, 115, 22, 0.95)',
        4096: 'linear-gradient(135deg, #fbbf24 0%, #fef08a 100%)',
        text4096: '#1c1917',
        8192: 'linear-gradient(135deg, #0ea5e9 0%, #ef4444 100%)',
        default: ['linear-gradient(135deg, #1c1917 0%, #9a3412 100%)', '#fde047'],
      },
      true
    ),
  },
  {
    id: 'dracula-velvet',
    name: 'Dracula Velvet',
    tagline: 'Beloved twilight purple, pink & cyan',
    isDark: true,
    pageBg: '#181622',
    textPrimary: '#f8f8f2',
    boardBg: '#282a36',
    cellBg: 'rgba(68, 71, 90, 0.55)',
    ambientGlow: 'rgba(189, 147, 249, 0.14)',
    accentFrom: '#bd93f9',
    accentTo: '#ff79c6',
    celebrateGlow: 'rgba(255, 121, 198, 0.85)',
    palette: makePalette(
      {
        2: ['#44475a', '#f8f8f2'],
        4: ['#6272a4', '#f8f8f2'],
        8: ['#8be9fd', '#282a36'],
        16: ['#50fa7b', '#282a36'],
        32: ['#bd93f9', '#181622'],
        64: ['#ff79c6', '#181622'],
        128: ['#ffb86c', '#282a36'],
        256: ['#ff5555', '#181622'],
        512: ['#9333ea', '#ffffff'],
        1024: ['#f1fa8c', '#282a36'],
        2048: 'linear-gradient(135deg, #bd93f9 0%, #ff79c6 50%, #f1fa8c 100%)',
        glow2048: 'rgba(189, 147, 249, 0.95)',
        4096: 'linear-gradient(135deg, #50fa7b 0%, #8be9fd 100%)',
        text4096: '#181622',
        8192: 'linear-gradient(135deg, #ff5555 0%, #ffb86c 100%)',
        default: ['linear-gradient(135deg, #282a36 0%, #6272a4 100%)', '#f1fa8c'],
      },
      true
    ),
  },
  {
    id: 'royal-amethyst',
    name: 'Royal Amethyst',
    tagline: 'Deep regal velvet & imperial gold',
    isDark: true,
    pageBg: '#10091f',
    textPrimary: '#ede9fe',
    boardBg: '#251745',
    cellBg: 'rgba(76, 29, 149, 0.42)',
    ambientGlow: 'rgba(168, 85, 247, 0.16)',
    accentFrom: '#9333ea',
    accentTo: '#f59e0b',
    celebrateGlow: 'rgba(250, 204, 21, 0.9)',
    palette: makePalette(
      {
        2: ['#2e1a5e', '#ede9fe'],
        4: ['#3b2178', '#f5f3ff'],
        8: ['#5b21b6', '#ffffff'],
        16: ['#6d28d9', '#ffffff'],
        32: ['#7c3aed', '#ffffff'],
        64: ['#9333ea', '#ffffff'],
        128: ['#a855f7', '#ffffff'],
        256: ['#c026d3', '#ffffff'],
        512: ['#d97706', '#ffffff'],
        1024: ['#eab308', '#1e1b4b'],
        2048: 'linear-gradient(135deg, #a855f7 0%, #f59e0b 55%, #fde047 100%)',
        glow2048: 'rgba(250, 204, 21, 0.92)',
        4096: 'linear-gradient(135deg, #2563eb 0%, #a855f7 100%)',
        8192: 'linear-gradient(135deg, #db2777 0%, #fbbf24 100%)',
        default: ['linear-gradient(135deg, #1e1038 0%, #701a75 100%)', '#fde047'],
      },
      true
    ),
  },
  {
    id: 'coffee-espresso',
    name: 'Espresso Roast',
    tagline: 'Roasted cocoa beans & golden crema',
    isDark: true,
    pageBg: '#120d0a',
    textPrimary: '#f5ebe0',
    boardBg: '#2c2018',
    cellBg: 'rgba(74, 53, 37, 0.5)',
    ambientGlow: 'rgba(217, 119, 6, 0.13)',
    accentFrom: '#d97706',
    accentTo: '#b45309',
    celebrateGlow: 'rgba(245, 158, 11, 0.85)',
    palette: makePalette(
      {
        2: ['#3d2c21', '#f5ebe0'],
        4: ['#4e3829', '#faf3eb'],
        8: ['#6f4e37', '#ffffff'],
        16: ['#8b5a2b', '#ffffff'],
        32: ['#a0522d', '#ffffff'],
        64: ['#b45309', '#ffffff'],
        128: ['#c2410c', '#ffffff'],
        256: ['#d97706', '#1c110a'],
        512: ['#e09132', '#1c110a'],
        1024: ['#eab308', '#1c110a'],
        2048: 'linear-gradient(135deg, #b45309 0%, #f59e0b 55%, #fef08a 100%)',
        glow2048: 'rgba(245, 158, 11, 0.9)',
        4096: 'linear-gradient(135deg, #7c2d12 0%, #f97316 100%)',
        8192: 'linear-gradient(135deg, #365314 0%, #eab308 100%)',
        default: ['linear-gradient(135deg, #1c110a 0%, #78350f 100%)', '#fde68a'],
      },
      true
    ),
  },
  {
    id: 'arctic-aurora',
    name: 'Arctic Aurora',
    tagline: 'Polar night sky & boreal ribbons',
    isDark: true,
    pageBg: '#03111a',
    textPrimary: '#e0f2fe',
    boardBg: '#0f293a',
    cellBg: 'rgba(21, 63, 89, 0.5)',
    ambientGlow: 'rgba(45, 212, 191, 0.16)',
    accentFrom: '#14b8a6',
    accentTo: '#38bdf8',
    celebrateGlow: 'rgba(45, 212, 191, 0.9)',
    palette: makePalette(
      {
        2: ['#16394d', '#e0f2fe'],
        4: ['#1b4d68', '#f0f9ff'],
        8: ['#0284c7', '#ffffff'],
        16: ['#0ea5e9', '#082f49'],
        32: ['#06b6d4', '#083344'],
        64: ['#14b8a6', '#042f2e'],
        128: ['#10b981', '#022c22'],
        256: ['#22c55e', '#052e16'],
        512: ['#6366f1', '#ffffff'],
        1024: ['#8b5cf6', '#ffffff'],
        2048: 'linear-gradient(135deg, #14b8a6 0%, #38bdf8 50%, #a855f7 100%)',
        glow2048: 'rgba(45, 212, 191, 0.95)',
        4096: 'linear-gradient(135deg, #2563eb 0%, #06b6d4 100%)',
        8192: 'linear-gradient(135deg, #a855f7 0%, #38bdf8 100%)',
        default: ['linear-gradient(135deg, #042f2e 0%, #1e3a8a 100%)', '#5eead4'],
      },
      true
    ),
  },
  {
    id: 'retro-terminal',
    name: 'Retro Terminal',
    tagline: 'Monochrome phosphor CRT & amber prompt',
    isDark: true,
    pageBg: '#030a04',
    textPrimary: '#bbf7d0',
    boardBg: '#0c1f10',
    cellBg: 'rgba(20, 83, 45, 0.35)',
    ambientGlow: 'rgba(34, 197, 94, 0.14)',
    accentFrom: '#22c55e',
    accentTo: '#16a34a',
    celebrateGlow: 'rgba(74, 222, 128, 0.95)',
    palette: makePalette(
      {
        2: ['#0b2612', '#86efac'],
        4: ['#11381b', '#bbf7d0'],
        8: ['#165226', '#dcfce7'],
        16: ['#15803d', '#ffffff'],
        32: ['#16a34a', '#052e16'],
        64: ['#22c55e', '#052e16'],
        128: ['#4ade80', '#052e16'],
        256: ['#84cc16', '#1a2e05'],
        512: ['#a3e635', '#1a2e05'],
        1024: ['#facc15', '#1a2e05'],
        2048: 'linear-gradient(135deg, #22c55e 0%, #a3e635 50%, #facc15 100%)',
        text2048: '#052e16',
        glow2048: 'rgba(74, 222, 128, 0.95)',
        4096: 'linear-gradient(135deg, #06b6d4 0%, #22c55e 100%)',
        8192: 'linear-gradient(135deg, #eab308 0%, #f97316 100%)',
        text8192: '#052e16',
        default: ['linear-gradient(135deg, #022c22 0%, #14532d 100%)', '#4ade80'],
      },
      true
    ),
  },
];

const THEME_MAP = new Map<ThemeId, ThemeDefinition>(THEMES.map((t) => [t.id, t]));

export const DEFAULT_LIGHT_THEME_ID: ThemeId = 'classic-light';
export const DEFAULT_DARK_THEME_ID: ThemeId = 'midnight-slate';

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEME_MAP.has(value as ThemeId);
}

export function normalizeThemeId(raw: unknown, fallbackIsDark = true): ThemeId {
  if (raw === 'light') return DEFAULT_LIGHT_THEME_ID;
  if (raw === 'dark') return DEFAULT_DARK_THEME_ID;
  if (isValidThemeId(raw)) return raw;
  return fallbackIsDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID;
}

export function getThemeById(id: ThemeId): ThemeDefinition {
  return THEME_MAP.get(id) ?? THEME_MAP.get(DEFAULT_DARK_THEME_ID)!;
}

export function applyThemeToDocument(theme: ThemeDefinition): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme.isDark) {
    root.classList.add('dark');
    root.classList.remove('light');
  } else {
    root.classList.remove('dark');
    root.classList.add('light');
  }
  root.style.setProperty('--bg-page', theme.pageBg);
  root.style.setProperty('--text-primary', theme.textPrimary);
  root.style.setProperty('--board-bg', theme.boardBg);
  root.style.setProperty('--cell-bg', theme.cellBg);
  root.style.setProperty('--accent-from', theme.accentFrom);
  root.style.setProperty('--accent-to', theme.accentTo);
  root.style.setProperty('--celebrate-glow', theme.celebrateGlow);
  const accessibleAccent = pickAccessibleAccentInk(
    theme.accentFrom,
    theme.pageBg,
    theme.isDark
  );
  root.style.setProperty('--accent', accessibleAccent);
  root.style.setProperty(
    '--accent-contrast',
    pickReadableInk(accessibleAccent, theme.isDark ? '#0f1115' : '#ffffff', 4.5)
  );
  root.style.setProperty(
    '--semantic-positive',
    theme.isDark ? '#4cc38a' : '#15803d'
  );
  root.style.setProperty(
    '--semantic-negative',
    theme.isDark ? '#e5484d' : '#dc2626'
  );
  root.style.setProperty(
    '--surface-card',
    theme.isDark
      ? `color-mix(in srgb, ${theme.pageBg} 93%, #ffffff)`
      : `color-mix(in srgb, ${theme.pageBg} 32%, #ffffff)`
  );
  root.style.setProperty(
    '--surface-raised',
    theme.isDark
      ? `color-mix(in srgb, ${theme.pageBg} 86%, #ffffff)`
      : `color-mix(in srgb, ${theme.pageBg} 84%, ${theme.textPrimary} 7%)`
  );
  root.style.setProperty(
    '--surface-subtle',
    theme.isDark
      ? `color-mix(in srgb, ${theme.pageBg} 90%, #ffffff)`
      : `color-mix(in srgb, ${theme.pageBg} 64%, #ffffff)`
  );
  root.style.setProperty(
    '--border-hairline',
    `color-mix(in srgb, ${theme.textPrimary} ${theme.isDark ? '11%' : '11%'}, transparent)`
  );
  root.style.setProperty(
    '--text-secondary',
    `color-mix(in srgb, ${theme.textPrimary} 80%, ${theme.pageBg})`
  );
  root.style.setProperty(
    '--text-muted',
    `color-mix(in srgb, ${theme.textPrimary} 70%, ${theme.pageBg})`
  );
  root.style.setProperty(
    '--card-shadow',
    theme.isDark
      ? '0 2px 10px -2px rgba(2, 6, 23, 0.45)'
      : `0 2px 10px -2px color-mix(in srgb, ${theme.accentFrom} 10%, rgba(51, 44, 38, 0.08))`
  );
  root.style.setProperty(
    '--modal-shadow',
    theme.isDark
      ? `0 20px 48px -10px color-mix(in srgb, ${theme.accentFrom} 10%, rgba(2, 6, 23, 0.72))`
      : `0 18px 42px -10px color-mix(in srgb, ${theme.accentFrom} 16%, rgba(51, 44, 38, 0.18))`
  );
  root.style.setProperty(
    '--shadow-colored',
    theme.isDark
      ? `0 10px 26px -8px color-mix(in srgb, ${theme.accentFrom} 10%, rgba(2, 6, 23, 0.68))`
      : `0 8px 22px -6px color-mix(in srgb, ${theme.accentFrom} 24%, color-mix(in srgb, ${theme.textPrimary} 12%, transparent))`
  );
  root.style.setProperty(
    '--shadow-accent',
    `0 8px 22px -6px color-mix(in srgb, ${theme.accentFrom} ${theme.isDark ? '34%' : '40%'}, transparent)`
  );
  root.style.setProperty(
    '--pill-bg',
    theme.isDark
      ? 'color-mix(in srgb, var(--surface-card) 84%, var(--surface-raised))'
      : `color-mix(in srgb, var(--surface-card) 86%, ${theme.accentFrom} 8%)`
  );
  root.style.setProperty(
    '--pill-border',
    theme.isDark
      ? 'var(--border-hairline)'
      : `color-mix(in srgb, ${theme.accentFrom} 20%, var(--border-hairline))`
  );
  root.style.setProperty(
    '--soft-gradient',
    theme.isDark
      ? 'linear-gradient(135deg, color-mix(in srgb, var(--surface-raised) 58%, var(--surface-card)), var(--surface-card))'
      : `linear-gradient(135deg, color-mix(in srgb, ${theme.accentFrom} 10%, var(--surface-card)), color-mix(in srgb, ${theme.accentTo} 5%, var(--surface-subtle)))`
  );
  root.style.setProperty(
    '--soft-border',
    theme.isDark
      ? 'var(--border-hairline)'
      : `color-mix(in srgb, ${theme.accentFrom} 18%, var(--border-hairline))`
  );
  root.style.setProperty(
    '--accent-soft',
    `color-mix(in srgb, ${theme.accentFrom} ${theme.isDark ? '16%' : '13%'}, transparent)`
  );
  root.style.setProperty(
    '--backdrop-scrim',
    theme.isDark
      ? 'rgba(2, 6, 18, 0.62)'
      : `color-mix(in srgb, ${theme.textPrimary} 34%, transparent)`
  );

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.pageBg);
  }
}
