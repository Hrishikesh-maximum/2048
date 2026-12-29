import React from 'react';
import { Snowflake } from 'lucide-react';
import type { GridSize, SpawnMode, Tile } from '../types/game';
import type { ThemeId, TileFont, TileShape, TileSkin } from '../types/settings';
import {
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { formatTileDisplay } from '../utils/tileSkins';

interface TileViewProps {
  tile: Tile;
  isDark: boolean;
  gridSize: GridSize;
  spawnMode?: SpawnMode;
  themeId?: ThemeId;
  highContrast?: boolean;
  ambientGlow?: boolean;
  tileShape?: TileShape;
  tileFont?: TileFont;
  tileSkin?: TileSkin;
  animationsEnabled?: boolean;
  isTargeting?: boolean;
  isSwapSelected?: boolean;
  onTileClick?: (tileId: string) => void;
}

export const TileView: React.FC<TileViewProps> = React.memo(
  ({
    tile,
    isDark,
    gridSize,
    spawnMode = 'progressive',
    themeId,
    highContrast = false,
    ambientGlow = true,
    tileShape = 'rounded',
    tileFont = 'sans',
    tileSkin = 'numbers',
    animationsEnabled = true,
    isTargeting = false,
    isSwapSelected = false,
    onTileClick,
  }) => {
    const paletteMode = spawnMode === 'fibonacci' ? 'fibonacci' : 'progressive';
    const styleInfo = getTileStyle(
      tile.value,
      isDark,
      gridSize,
      themeId,
      highContrast,
      paletteMode
    );
    const display = formatTileDisplay(tile.value, tileSkin, spawnMode);

    const gapPercent = gridSize === 6 ? 2 : 2.5;
    const cellPercent = (100 - (gridSize - 1) * gapPercent) / gridSize;
    const stepPercent = cellPercent + gapPercent;

    // Express coordinates relative to tile size so sliding runs purely on GPU transform
    const translateXPercent = (tile.col * stepPercent * 100) / cellPercent;
    const translateYPercent = (tile.row * stepPercent * 100) / cellPercent;

    const hasPrevOrigin =
      tile.isMerged &&
      tile.prevRow !== undefined &&
      tile.prevCol !== undefined &&
      (tile.prevRow !== tile.row || tile.prevCol !== tile.col);

    const fromXPercent = hasPrevOrigin
      ? ((tile.prevCol! * stepPercent * 100) / cellPercent)
      : translateXPercent;
    const fromYPercent = hasPrevOrigin
      ? ((tile.prevRow! * stepPercent * 100) / cellPercent)
      : translateYPercent;

    let animationClass = '';
    if (animationsEnabled) {
      if (tile.isNew) {
        animationClass = 'animate-tile-spawn';
      } else if (tile.isMerged && !hasPrevOrigin) {
        animationClass = 'animate-tile-merge';
      }
    }

    const outerSlideAnimClass =
      animationsEnabled && hasPrevOrigin ? 'animate-tile-slide-merge' : '';

    const celebrationClass =
      ambientGlow && styleInfo.isGoldenGlow ? 'animate-celebrate' : '';
    const radiusClass = getTileShapeClass(tileShape, gridSize);
    const fontClass = getTileFontClass(tileFont);

    let effectiveFontSize = styleInfo.fontSize;
    if (tileSkin === 'cosmic' && display.main.length >= 5) {
      effectiveFontSize =
        gridSize === 6
          ? 'text-[10px] sm:text-xs font-semibold tracking-tight leading-tight px-0.5 text-center max-w-full truncate'
          : 'text-[11px] sm:text-base font-semibold tracking-normal leading-tight px-1 text-center max-w-full truncate';
    } else if (tileSkin === 'elements') {
      effectiveFontSize =
        gridSize === 6
          ? 'text-base sm:text-xl font-bold'
          : 'text-2xl sm:text-4xl font-bold';
    }

    const targetingClasses = isTargeting
      ? isSwapSelected
        ? 'cursor-pointer ring-2 ring-[var(--accent)] scale-[0.95]'
        : 'cursor-pointer hover:ring-2 hover:ring-[var(--accent)]/60 hover:scale-[0.94] animate-tile-collapse'
      : '';

    const frozenStyle = tile.frozen
      ? 'inset 0 0 0 2px rgba(56, 189, 248, 0.9)'
      : undefined;

    const tileShadow = tile.frozen
      ? frozenStyle
      : ambientGlow && (styleInfo.isGoldenGlow || (tile.value >= 128 && styleInfo.boxShadow))
      ? styleInfo.boxShadow
      : isDark
      ? '0 2px 6px rgba(2, 6, 23, 0.32)'
      : '0 2px 5px rgba(51, 44, 38, 0.1)';

    return (
      <div
        className={`absolute left-0 top-0 select-none tile-slide-transition will-change-transform ${outerSlideAnimClass} ${
          isSwapSelected ? 'z-20' : ''
        }`}
        style={
          {
            width: `${cellPercent}%`,
            height: `${cellPercent}%`,
            transform: `translate3d(${translateXPercent}%, ${translateYPercent}%, 0)`,
            ...(hasPrevOrigin
              ? {
                  '--tile-from-x': `${fromXPercent}%`,
                  '--tile-from-y': `${fromYPercent}%`,
                  '--tile-to-x': `${translateXPercent}%`,
                  '--tile-to-y': `${translateYPercent}%`,
                }
              : {}),
          } as React.CSSProperties
        }
      >
        <div
          role={isTargeting ? 'button' : undefined}
          tabIndex={isTargeting ? 0 : undefined}
          aria-label={
            isTargeting
              ? `${display.main} tile at row ${tile.row + 1}, column ${tile.col + 1}`
              : undefined
          }
          onClick={isTargeting && onTileClick ? () => onTileClick(tile.id) : undefined}
          onKeyDown={
            isTargeting && onTileClick
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTileClick(tile.id);
                  }
                }
              : undefined
          }
          className={`relative w-full h-full flex flex-col items-center justify-center ${radiusClass} ${fontClass} font-bold transition-transform duration-150 ${animationClass} ${celebrationClass} ${targetingClasses}`}
          style={{
            background: styleInfo.background,
            color: styleInfo.color,
            boxShadow: tileShadow,
            border: styleInfo.border,
          }}
        >
          <span className={`${effectiveFontSize} leading-none slashed-zero-nums`}>
            {display.main}
          </span>

          {display.sub && (
            <span
              className={`${
                gridSize === 6 ? 'text-[10px]' : 'text-[11px]'
              } font-medium opacity-85 leading-none mt-0.5 slashed-zero-nums`}
            >
              {display.sub}
            </span>
          )}

          {tile.frozen && (
            <span
              title="Frozen tile — merge adjacent to thaw or use Hammer"
              className={`absolute top-0.5 right-0.5 sm:top-1 sm:right-1 ${
                gridSize === 6 ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-4 h-4'
              } rounded-sm bg-sky-600 text-white flex items-center justify-center`}
            >
              <Snowflake size={gridSize === 6 ? 9 : 10} strokeWidth={1.75} />
            </span>
          )}

          {tile.multiplier === 2 && !tile.frozen && (
            <span
              title="2× Score Multiplier — next merge gives double points"
              className={`absolute top-0.5 left-0.5 sm:top-1 sm:left-1 ${
                gridSize === 6 ? 'px-1 text-[9px] sm:text-[10px]' : 'px-1 text-[10px]'
              } py-0.5 rounded-sm bg-amber-300 text-stone-950 font-bold leading-none slashed-zero-nums`}
            >
              2×
            </span>
          )}
        </div>
      </div>
    );
  }
);

TileView.displayName = 'TileView';
