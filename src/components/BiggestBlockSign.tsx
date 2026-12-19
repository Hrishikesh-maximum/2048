import React from 'react';
import { Crown, ArrowUpRight } from 'lucide-react';
import type { GridSize, PlayMode, SpawnMode, Tile } from '../types/game';
import type { ThemeId, TileFont, TileShape } from '../types/settings';
import {
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { getAvailableSpawnValues } from '../utils/gameLogic';

interface BiggestBlockSignProps {
  tiles: Tile[];
  isDark: boolean;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  themeId?: ThemeId;
  highContrast?: boolean;
  tileShape?: TileShape;
  tileFont?: TileFont;
  animationsEnabled?: boolean;
}

export const BiggestBlockSign: React.FC<BiggestBlockSignProps> = ({
  tiles,
  isDark,
  gridSize,
  spawnMode,
  playMode,
  themeId,
  highContrast = false,
  tileShape = 'rounded',
  tileFont = 'sans',
  animationsEnabled = true,
}) => {
  const biggestValue = tiles.reduce((max, t) => Math.max(max, t.value), 2);
  const tileStyle = getTileStyle(biggestValue, isDark, 4, themeId, highContrast);
  const tileRadius = getTileShapeClass(tileShape, 4);
  const fontClass = getTileFontClass(tileFont);
  const spawnValues = getAvailableSpawnValues(tiles, spawnMode);

  const isVictoryReached = biggestValue >= 2048;
  const nextTile = biggestValue * 2;
  const progressPercent = isVictoryReached
    ? 100
    : Math.min(100, Math.max(8, Math.round((Math.log2(biggestValue) / 11) * 100)));

  const nextUnlockTarget = biggestValue < 128 ? 128 : biggestValue * 2;
  const nextUnlockTile = nextUnlockTarget / 16;

  let signFontSize = 'text-xl md:text-2xl font-black';
  if (biggestValue >= 100 && biggestValue < 1000) {
    signFontSize = 'text-lg md:text-xl font-black';
  } else if (biggestValue >= 1000 && biggestValue < 10000) {
    signFontSize = 'text-sm md:text-base font-extrabold tracking-tight';
  } else if (biggestValue >= 10000 && biggestValue < 100000) {
    signFontSize = 'text-xs md:text-sm font-extrabold tracking-tighter';
  } else if (biggestValue >= 100000 && biggestValue < 1000000) {
    signFontSize = 'text-[10px] md:text-xs font-extrabold tracking-tighter';
  } else if (biggestValue >= 1000000) {
    signFontSize = 'text-[9px] md:text-[10px] font-extrabold tracking-tighter';
  }

  return (
    <section
      aria-label="Biggest block sign"
      className="w-full rounded-2xl p-3 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-md backdrop-blur-md transition-colors duration-300"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5">
          <Crown size={14} className="text-amber-500 dark:text-amber-400 shrink-0" />
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-700 dark:text-slate-200">
            Biggest Block
          </span>
        </div>
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-slate-800 text-stone-500 dark:text-slate-400 border border-stone-200/70 dark:border-slate-700/60">
          {playMode === 'daily' ? 'Daily' : `${gridSize}×${gridSize}`}
        </span>
      </div>

      {/* Compact Tile Showcase + Goal Bar */}
      <div className="flex items-center gap-3 mb-2.5">
        <div
          className="shrink-0 p-1.5 rounded-xl shadow-inner"
          style={{ backgroundColor: 'var(--board-bg)' }}
        >
          <div
            key={biggestValue}
            className={`w-14 h-14 md:w-16 md:h-16 ${tileRadius} ${fontClass} flex items-center justify-center select-none ring-1 ring-white/25 ${
              animationsEnabled ? 'animate-tile-merge' : ''
            } ${animationsEnabled && tileStyle.isGoldenGlow ? 'animate-celebrate' : ''}`}
            style={{
              background: tileStyle.background,
              color: tileStyle.color,
              boxShadow: tileStyle.boxShadow,
              border: tileStyle.border,
            }}
          >
            <span className={`${signFontSize} leading-none drop-shadow-sm`}>
              {biggestValue}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-stone-500 dark:text-slate-400">Next</span>
            <span className="font-extrabold text-stone-800 dark:text-slate-100">
              {nextTile}
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-stone-200/90 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 ease-out"
              style={{
                width: `${progressPercent}%`,
                backgroundImage: 'linear-gradient(to right, var(--accent-from), var(--accent-to))',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] font-semibold text-stone-400 dark:text-slate-500">
            <span>{isVictoryReached ? 'Endless' : 'Goal 2048'}</span>
            <span className="text-amber-600 dark:text-amber-400">{progressPercent}%</span>
          </div>
        </div>
      </div>

      {/* Compact Spawning Pool */}
      <div className="pt-2 border-t border-stone-200/70 dark:border-slate-800">
        <div className="flex items-center justify-between gap-1 mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-slate-500">
            Spawns
          </span>
          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
            {spawnMode === 'classic' ? (
              'Classic (2 & 4)'
            ) : (
              <>
                <ArrowUpRight size={10} />
                {nextUnlockTarget} → +{nextUnlockTile}
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {spawnValues.map((val, idx, arr) => {
            const chipStyle = getTileStyle(val, isDark, 4, themeId, highContrast);
            const isLatest = val >= 8 && idx === arr.length - 1;
            return (
              <span
                key={val}
                className={`min-w-[24px] h-5 px-1 rounded text-[10px] ${fontClass} font-extrabold inline-flex items-center justify-center ${
                  isLatest ? 'ring-1 ring-amber-400' : ''
                }`}
                style={{
                  background: chipStyle.background,
                  color: chipStyle.color,
                  border: chipStyle.border,
                }}
                title={isLatest ? `Latest unlocked spawn (${val})` : `Spawns ${val}`}
              >
                {val}
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
};
