import React, { useRef, useEffect } from 'react';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Hammer,
  ArrowLeftRight,
  ShieldCheck,
  X,
  Flame,
  BrickWall,
} from 'lucide-react';
import type {
  ActivePowerUpTool,
  Direction,
  GridCell,
  GridSize,
  SpawnMode,
  Tile,
} from '../types/game';
import type { SwipeSensitivity, ThemeId, TileFont, TileShape, TileSkin } from '../types/settings';
import { getBoardShapeClass, getTileShapeClass } from '../utils/tileColors';
import { TileView } from './TileView';

interface BoardProps {
  tiles: Tile[];
  isDark: boolean;
  gridSize: GridSize;
  spawnMode?: SpawnMode;
  blockedCells?: GridCell[];
  comboStreak?: number;
  hintDirection: Direction | null;
  onMove: (direction: Direction) => void;
  themeId?: ThemeId;
  highContrast?: boolean;
  ambientGlow?: boolean;
  tileShape?: TileShape;
  tileFont?: TileFont;
  tileSkin?: TileSkin;
  animationsEnabled?: boolean;
  swipeSensitivity?: SwipeSensitivity;
  showDPad?: boolean;
  activePowerUpTool?: ActivePowerUpTool;
  swapFirstTileId?: string | null;
  freezeActive?: boolean;
  onTileClick?: (tileId: string) => void;
  onCancelPowerUp?: () => void;
}

const HINT_META: Record<Direction, { label: string; Icon: React.FC<{ size?: number; strokeWidth?: number }> }> = {
  UP: { label: 'Up', Icon: ArrowUp },
  DOWN: { label: 'Down', Icon: ArrowDown },
  LEFT: { label: 'Left', Icon: ArrowLeft },
  RIGHT: { label: 'Right', Icon: ArrowRight },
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
  spawnMode = 'progressive',
  blockedCells = [],
  comboStreak = 0,
  hintDirection,
  onMove,
  themeId,
  highContrast = false,
  ambientGlow = true,
  tileShape = 'rounded',
  tileFont = 'sans',
  tileSkin = 'numbers',
  animationsEnabled = true,
  swipeSensitivity = 'medium',
  showDPad = false,
  activePowerUpTool = null,
  swapFirstTileId = null,
  freezeActive = false,
  onTileClick,
  onCancelPowerUp,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const minSwipeDistance = SWIPE_THRESHOLD_PX[swipeSensitivity];

  useEffect(() => {
    const boardEl = boardRef.current;
    if (!boardEl || activePowerUpTool) return;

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
  }, [onMove, minSwipeDistance, activePowerUpTool]);

  const gapPercent = gridSize === 6 ? 2 : 2.5;
  const totalCells = gridSize * gridSize;
  const boardRadiusClass = getBoardShapeClass(tileShape);
  const cellRadiusClass = getTileShapeClass(tileShape, gridSize);
  const wallSet = new Set(blockedCells.map((w) => `${w.row},${w.col}`));

  const hintMeta = hintDirection ? HINT_META[hintDirection] : null;
  const isFever = comboStreak >= 2;

  return (
    <div className="w-full relative select-none">
      {/* Power-Up Target Banner */}
      {activePowerUpTool && (
        <div
          className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shadow-sm"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
        >
          {activePowerUpTool === 'hammer' ? (
            <>
              <Hammer size={13} strokeWidth={1.75} />
              <span>Tap tile to smash or thaw</span>
            </>
          ) : (
            <>
              <ArrowLeftRight size={13} strokeWidth={1.75} />
              <span>
                {swapFirstTileId ? 'Tap second tile to swap' : 'Tap first tile to swap'}
              </span>
            </>
          )}
          {onCancelPowerUp && (
            <button
              type="button"
              onClick={onCancelPowerUp}
              className="w-6 h-6 inline-flex items-center justify-center rounded opacity-80 hover:opacity-100 cursor-pointer"
              aria-label="Cancel power-up"
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {/* Freeze Spawn Active Chip */}
      {!activePowerUpTool && freezeActive && (
        <div className="surface-card absolute -top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap text-sky-600 dark:text-sky-400">
          <ShieldCheck size={13} strokeWidth={1.75} />
          <span>Spawn shield active</span>
        </div>
      )}

      {/* Combo Fever Streak Indicator */}
      {!activePowerUpTool && !freezeActive && isFever && (
        <div
          className="surface-card absolute -top-3 right-3 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums whitespace-nowrap"
          style={{ color: 'var(--accent)' }}
        >
          <Flame size={12} strokeWidth={1.75} />
          <span>{comboStreak >= 5 ? 'Combo 5× max' : `Combo ${comboStreak}×`}</span>
        </div>
      )}

      {/* Suggested Hint Chip */}
      {!activePowerUpTool && !freezeActive && hintDirection && hintMeta && (
        <button
          type="button"
          onClick={() => onMove(hintDirection)}
          className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium shadow-sm cursor-pointer transition-opacity hover:opacity-90"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
          title="Click to make suggested move"
        >
          <hintMeta.Icon size={13} strokeWidth={1.75} />
          <span>Hint: {hintMeta.label}</span>
        </button>
      )}

      {/* Recessed Game Board Tray (touch-none scoped here so below-board scroll still works) */}
      <div
        ref={boardRef}
        className={`w-full aspect-square relative touch-none ${boardRadiusClass} p-[3%] transition-[border-color] duration-150 ${
          comboStreak >= 3 ? 'ring-2 ring-[var(--accent)]/60' : ''
        }`}
        style={{
          backgroundColor: 'var(--board-bg)',
          border: '1px solid var(--border-hairline)',
          boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.12)',
        }}
      >
        {/* Background Grid Cells & Stone Wall Blocks */}
        <div
          className="w-full h-full grid"
          style={{
            gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
            gap: `${gapPercent}%`,
          }}
        >
          {Array.from({ length: totalCells }).map((_, index) => {
            const row = Math.floor(index / gridSize);
            const col = index % gridSize;
            const isWall = wallSet.has(`${row},${col}`);
            return isWall ? (
              <div
                key={`wall-cell-${gridSize}-${index}`}
                title="Stone wall — tiles cannot pass through"
                className={`w-full h-full ${cellRadiusClass} flex items-center justify-center`}
                style={{
                  backgroundColor: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(68, 64, 60, 0.82)',
                  color: isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(231, 229, 228, 0.75)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <BrickWall size={gridSize === 6 ? 15 : 20} strokeWidth={1.6} />
              </div>
            ) : (
              <div
                key={`bg-cell-${gridSize}-${index}`}
                className={`w-full h-full ${cellRadiusClass}`}
                style={{ backgroundColor: 'var(--cell-bg)' }}
              />
            );
          })}
        </div>

        {/* Dynamic Interactive Tiles Layer */}
        <div
          className={`absolute inset-[3%] ${
            activePowerUpTool ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {tiles.map((tile) => (
            <TileView
              key={tile.id}
              tile={tile}
              isDark={isDark}
              gridSize={gridSize}
              spawnMode={spawnMode}
              themeId={themeId}
              highContrast={highContrast}
              ambientGlow={ambientGlow}
              tileShape={tileShape}
              tileFont={tileFont}
              tileSkin={tileSkin}
              animationsEnabled={animationsEnabled}
              isTargeting={Boolean(activePowerUpTool)}
              isSwapSelected={swapFirstTileId === tile.id}
              onTileClick={onTileClick}
            />
          ))}
        </div>
      </div>

      {/* Optional On-Screen Tactile D-Pad */}
      {showDPad && (
        <div
          aria-label="On-screen directional pad"
          className="mt-3 mx-auto w-48 sm:w-40 grid grid-cols-3 gap-2"
        >
          <div />
          <button
            type="button"
            onClick={() => onMove('UP')}
            aria-label="Move Up"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowUp size={20} strokeWidth={1.6} />
          </button>
          <div />
          <button
            type="button"
            onClick={() => onMove('LEFT')}
            aria-label="Move Left"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft size={20} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => onMove('DOWN')}
            aria-label="Move Down"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowDown size={20} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => onMove('RIGHT')}
            aria-label="Move Right"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowRight size={20} strokeWidth={1.6} />
          </button>
        </div>
      )}
    </div>
  );
};
