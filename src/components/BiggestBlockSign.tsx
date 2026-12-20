import React from 'react';
import { Crown, ArrowUpRight } from 'lucide-react';
import type { GridSize, PlayMode, SpawnMode, Tile } from '../types/game';
import type { ThemeId, TileFont, TileShape, TileSkin } from '../types/settings';
import {
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { getAvailableSpawnValues, getWinTarget } from '../utils/gameLogic';
import { formatTileDisplay, getTileTierIndex } from '../utils/tileSkins';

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
  tileSkin?: TileSkin;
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
  tileSkin = 'numbers',
  animationsEnabled = true,
}) => {
  const biggestValue = tiles.reduce(
    (max, t) => Math.max(max, t.value),
    spawnMode === 'fibonacci' ? 1 : 2
  );
  const tileStyle = getTileStyle(
    biggestValue,
    isDark,
    4,
    themeId,
    highContrast,
    spawnMode === 'fibonacci' ? 'fibonacci' : 'progressive'
  );
  const tileRadius = getTileShapeClass(tileShape, 4);
  const fontClass = getTileFontClass(tileFont);
  const spawnValues = getAvailableSpawnValues(tiles, spawnMode);
  const display = formatTileDisplay(biggestValue, tileSkin, spawnMode);

  const winTarget = getWinTarget(spawnMode);
  const isVictoryReached = biggestValue >= winTarget;
  const maxStep = spawnMode === 'fibonacci' ? 16 : 10;
  const currentStep = getTileTierIndex(biggestValue, spawnMode);
  const progressPercent = isVictoryReached
    ? 100
    : Math.min(100, Math.max(8, Math.round(((currentStep + 1) / (maxStep + 1)) * 100)));

  const nextUnlockTarget = biggestValue < 128 ? 128 : biggestValue * 2;
  const nextUnlockTile = nextUnlockTarget / 16;

  let signFontSize = 'text-xl font-bold';
  if (display.main.length >= 6) {
    signFontSize = 'text-[11px] font-bold tracking-tight';
  } else if (display.main.length === 5) {
    signFontSize = 'text-xs font-bold';
  } else if (display.main.length === 4) {
    signFontSize = 'text-base font-bold';
  } else if (display.main.length === 3) {
    signFontSize = 'text-lg font-bold';
  }

  return (
    <section
      aria-label="Peak tile showcase"
      className="surface-card w-full rounded-2xl p-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Crown size={15} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
          <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            Peak tile
          </span>
        </div>
        <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {playMode === 'daily' ? 'Daily' : playMode === 'duel' ? 'Duel' : `${gridSize}×${gridSize}`}
        </span>
      </div>

      {/* Tile Showcase + Goal Bar */}
      <div className="flex items-center gap-3 mb-3">
        <div
          className="shrink-0 p-1.5 rounded-xl"
          style={{
            backgroundColor: 'var(--board-bg)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div
            key={biggestValue}
            className={`w-14 h-14 ${tileRadius} ${fontClass} flex flex-col items-center justify-center select-none ${
              animationsEnabled ? 'animate-tile-merge' : ''
            }`}
            style={{
              background: tileStyle.background,
              color: tileStyle.color,
              border: tileStyle.border,
            }}
          >
            <span className={`${signFontSize} leading-none tabular-nums`}>
              {display.main}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>Goal</span>
            <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {winTarget}
            </span>
          </div>

          <div
            className="w-full h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--surface-raised)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>
              {isVictoryReached ? 'Endless' : `To ${winTarget}`}
            </span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {progressPercent}%
            </span>
          </div>
        </div>
      </div>

      {/* Spawning Pool */}
      <div className="pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
        <div className="flex items-center justify-between gap-2 mb-2 text-xs">
          <span style={{ color: 'var(--text-secondary)' }}>Spawns</span>
          <span
            className="inline-flex items-center gap-1 font-mono tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            {spawnMode === 'classic' ? (
              '2, 4 only'
            ) : spawnMode === 'fibonacci' ? (
              '1, 2 only'
            ) : (
              <>
                <ArrowUpRight size={12} strokeWidth={1.6} />
                {nextUnlockTarget} → +{nextUnlockTile}
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {spawnValues.map((val, idx, arr) => {
            const chipStyle = getTileStyle(
              val,
              isDark,
              4,
              themeId,
              highContrast,
              spawnMode === 'fibonacci' ? 'fibonacci' : 'progressive'
            );
            const isLatest = val >= 8 && idx === arr.length - 1;
            return (
              <span
                key={val}
                className={`min-w-[26px] h-6 px-1.5 rounded-md text-xs ${fontClass} font-semibold tabular-nums inline-flex items-center justify-center ${
                  isLatest ? 'ring-1 ring-[var(--accent)]' : ''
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
