import React, { useRef, useEffect } from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import type { Tile, Direction, GridSize } from '../types/game';
import { TileView } from './TileView';

interface BoardProps {
  tiles: Tile[];
  isDark: boolean;
  gridSize: GridSize;
  hintDirection: Direction | null;
  onMove: (direction: Direction) => void;
}

const HINT_META: Record<Direction, { label: string; Icon: React.FC<{ size?: number }> }> = {
  UP: { label: 'Move Up', Icon: ArrowUp },
  DOWN: { label: 'Move Down', Icon: ArrowDown },
  LEFT: { label: 'Move Left', Icon: ArrowLeft },
  RIGHT: { label: 'Move Right', Icon: ArrowRight },
};

export const Board: React.FC<BoardProps> = ({
  tiles,
  isDark,
  gridSize,
  hintDirection,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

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

      const minSwipeDistance = 35;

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
  }, [onMove]);

  const gapPercent = gridSize === 6 ? 2 : 2.5;
  const totalCells = gridSize * gridSize;
  const cellRadiusClass = gridSize === 6 ? 'rounded-lg sm:rounded-xl' : 'rounded-xl';

  const hintMeta = hintDirection ? HINT_META[hintDirection] : null;

  return (
    <div className="w-full relative select-none touch-none">
      {/* Suggested Hint Pill */}
      {hintDirection && hintMeta && (
        <button
          type="button"
          onClick={() => onMove(hintDirection)}
          className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-extrabold shadow-lg shadow-amber-500/30 animate-bounce cursor-pointer"
          title="Click to make suggested move"
        >
          <hintMeta.Icon size={14} />
          <span>Hint: {hintMeta.label}</span>
        </button>
      )}

      <div
        ref={boardRef}
        className="w-full aspect-square relative rounded-2xl p-[3%] bg-[#bbada0] dark:bg-[#1e293b] shadow-xl ring-1 ring-black/10 dark:ring-white/10 transition-colors duration-300"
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
              className={`w-full h-full ${cellRadiusClass} bg-[#cdc1b4]/65 dark:bg-slate-800/85 shadow-inner transition-colors duration-300`}
            />
          ))}
        </div>

        {/* Dynamic Interactive Tiles Layer */}
        <div className="absolute inset-[3%] pointer-events-none">
          {tiles.map((tile) => (
            <TileView key={tile.id} tile={tile} isDark={isDark} gridSize={gridSize} />
          ))}
        </div>
      </div>
    </div>
  );
};
