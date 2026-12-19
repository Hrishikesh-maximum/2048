import React, { useRef, useEffect } from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import type { Tile, Direction, GridSize } from '../types/game';
import type { SwipeSensitivity, ThemeId, TileFont, TileShape } from '../types/settings';
import { getBoardShapeClass, getTileShapeClass } from '../utils/tileColors';
import { TileView } from './TileView';

interface BoardProps {
  tiles: Tile[];
  isDark: boolean;
  gridSize: GridSize;
  hintDirection: Direction | null;
  onMove: (direction: Direction) => void;
  themeId?: ThemeId;
  highContrast?: boolean;
  tileShape?: TileShape;
  tileFont?: TileFont;
  animationsEnabled?: boolean;
  swipeSensitivity?: SwipeSensitivity;
}

const HINT_META: Record<Direction, { label: string; Icon: React.FC<{ size?: number }> }> = {
  UP: { label: 'Move Up', Icon: ArrowUp },
  DOWN: { label: 'Move Down', Icon: ArrowDown },
  LEFT: { label: 'Move Left', Icon: ArrowLeft },
  RIGHT: { label: 'Move Right', Icon: ArrowRight },
};

const SWIPE_THRESHOLD_PX: Record<SwipeSensitivity, number> = {
  low: 55,
  medium: 35,
  high: 18,
};

export const Board: React.FC<BoardProps> = ({
  tiles,
  isDark,
  gridSize,
  hintDirection,
  onMove,
  themeId,
  highContrast = false,
  tileShape = 'rounded',
  tileFont = 'sans',
  animationsEnabled = true,
  swipeSensitivity = 'medium',
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const minSwipeDistance = SWIPE_THRESHOLD_PX[swipeSensitivity];

  useEffect(() => {
    const boardEl = boardRef.current;
    if (!boardEl) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (touchStartRef.current) {
        e.preventDefault();
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current) return;
      const touchEnd = e.changedTouches[0];
      const deltaX = touchEnd.clientX - touchStartRef.current.x;
      const deltaY = touchEnd.clientY - touchStartRef.current.y;
      touchStartRef.current = null;

      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        if (Math.abs(deltaX) > minSwipeDistance) {
          onMove(deltaX > 0 ? 'RIGHT' : 'LEFT');
        }
      } else {
        if (Math.abs(deltaY) > minSwipeDistance) {
          onMove(deltaY > 0 ? 'DOWN' : 'UP');
        }
      }
    };

    boardEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    boardEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    boardEl.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      boardEl.removeEventListener('touchstart', handleTouchStart);
      boardEl.removeEventListener('touchmove', handleTouchMove);
      boardEl.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onMove, minSwipeDistance]);

  const gapPercent = gridSize === 6 ? 2 : 2.5;
  const totalCells = gridSize * gridSize;
  const boardRadiusClass = getBoardShapeClass(tileShape);
  const cellRadiusClass = getTileShapeClass(tileShape, gridSize);

  const hintMeta = hintDirection ? HINT_META[hintDirection] : null;

  return (
    <div className="w-full relative select-none touch-none">
      {/* Suggested Hint Pill */}
      {hintDirection && hintMeta && (
        <button
          type="button"
          onClick={() => onMove(hintDirection)}
          className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-white text-xs font-extrabold shadow-lg animate-bounce cursor-pointer"
          style={{
            backgroundImage: 'linear-gradient(to right, var(--accent-from), var(--accent-to))',
          }}
          title="Click to make suggested move"
        >
          <hintMeta.Icon size={14} />
          <span>Hint: {hintMeta.label}</span>
        </button>
      )}

      <div
        ref={boardRef}
        className={`w-full aspect-square relative ${boardRadiusClass} p-[3%] shadow-xl ring-1 ring-black/10 dark:ring-white/10 transition-all duration-300`}
        style={{ backgroundColor: 'var(--board-bg)' }}
      >
        {/* Background Grid Cells */}
        <div
          className="w-full h-full grid"
          style={{
            gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
            gap: `${gapPercent}%`,
          }}
        >
          {Array.from({ length: totalCells }).map((_, index) => (
            <div
              key={`bg-cell-${gridSize}-${index}`}
              className={`w-full h-full ${cellRadiusClass} shadow-inner transition-all duration-300`}
              style={{ backgroundColor: 'var(--cell-bg)' }}
            />
          ))}
        </div>

        {/* Dynamic Interactive Tiles Layer */}
        <div className="absolute inset-[3%] pointer-events-none">
          {tiles.map((tile) => (
            <TileView
              key={tile.id}
              tile={tile}
              isDark={isDark}
              gridSize={gridSize}
              themeId={themeId}
              highContrast={highContrast}
              tileShape={tileShape}
              tileFont={tileFont}
              animationsEnabled={animationsEnabled}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
