import React from 'react';
import type { GridSize, Tile } from '../types/game';
import type { ThemeId, TileFont, TileShape } from '../types/settings';
import {
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';

interface TileViewProps {
  tile: Tile;
  isDark: boolean;
  gridSize: GridSize;
  themeId?: ThemeId;
  highContrast?: boolean;
  tileShape?: TileShape;
  tileFont?: TileFont;
  animationsEnabled?: boolean;
}

export const TileView: React.FC<TileViewProps> = React.memo(
  ({
    tile,
    isDark,
    gridSize,
    themeId,
    highContrast = false,
    tileShape = 'rounded',
    tileFont = 'sans',
    animationsEnabled = true,
  }) => {
    const styleInfo = getTileStyle(tile.value, isDark, gridSize, themeId, highContrast);

    const gapPercent = gridSize === 6 ? 2 : 2.5;
    const cellPercent = (100 - (gridSize - 1) * gapPercent) / gridSize;
    const stepPercent = cellPercent + gapPercent;

    const leftPercent = tile.col * stepPercent;
    const topPercent = tile.row * stepPercent;

    let animationClass = '';
    if (animationsEnabled) {
      if (tile.isNew) {
        animationClass = 'animate-tile-spawn';
      } else if (tile.isMerged) {
        animationClass = 'animate-tile-merge';
      }
    }

    const celebrationClass = animationsEnabled && styleInfo.isGoldenGlow ? 'animate-celebrate' : '';
    const radiusClass = getTileShapeClass(tileShape, gridSize);
    const fontClass = getTileFontClass(tileFont);

    return (
      <div
        className={`absolute flex items-center justify-center ${radiusClass} ${fontClass} font-bold select-none tile-slide-transition will-change-[left,top,transform] ${animationClass} ${celebrationClass}`}
        style={{
          left: `${leftPercent}%`,
          top: `${topPercent}%`,
          width: `${cellPercent}%`,
          height: `${cellPercent}%`,
          background: styleInfo.background,
          color: styleInfo.color,
          boxShadow: styleInfo.boxShadow,
          border: styleInfo.border,
        }}
      >
        <span className={`${styleInfo.fontSize} leading-none drop-shadow-sm`}>
          {tile.value}
        </span>
      </div>
    );
  }
);
