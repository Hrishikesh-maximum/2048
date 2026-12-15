import React from 'react';
import type { GridSize, Tile } from '../types/game';
import { getTileStyle } from '../utils/tileColors';

interface TileViewProps {
  tile: Tile;
  isDark: boolean;
  gridSize: GridSize;
}

export const TileView: React.FC<TileViewProps> = React.memo(({ tile, isDark, gridSize }) => {
  const styleInfo = getTileStyle(tile.value, isDark, gridSize);

  const gapPercent = gridSize === 6 ? 2 : 2.5;
  const cellPercent = (100 - (gridSize - 1) * gapPercent) / gridSize;
  const stepPercent = cellPercent + gapPercent;

  const leftPercent = tile.col * stepPercent;
  const topPercent = tile.row * stepPercent;

  let animationClass = '';
  if (tile.isNew) {
    animationClass = 'animate-tile-spawn';
  } else if (tile.isMerged) {
    animationClass = 'animate-tile-merge';
  }

  const celebrationClass = styleInfo.isGoldenGlow ? 'animate-celebrate' : '';
  const radiusClass = gridSize === 6 ? 'rounded-lg sm:rounded-xl' : 'rounded-xl';

  return (
    <div
      className={`absolute flex items-center justify-center ${radiusClass} font-bold select-none transition-[left,top] duration-150 ease-out will-change-[left,top,transform] ${animationClass} ${celebrationClass}`}
      style={{
        left: `${leftPercent}%`,
        top: `${topPercent}%`,
        width: `${cellPercent}%`,
        height: `${cellPercent}%`,
        background: styleInfo.background,
        color: styleInfo.color,
        boxShadow: styleInfo.boxShadow,
      }}
    >
      <span className={`${styleInfo.fontSize} leading-none drop-shadow-sm`}>
        {tile.value}
      </span>
    </div>
  );
});
