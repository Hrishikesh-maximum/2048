import React, { useRef, useEffect, useState } from 'react';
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
  Swords,
  Copy,
  Check,
  LogOut,
} from 'lucide-react';
import type {
  ActivePowerUpTool,
  Direction,
  GridCell,
  GridSize,
  SpawnMode,
  Tile,
} from '../types/game';
import type {
  CompanionId,
  SwipeSensitivity,
  ThemeId,
  TileFont,
  TileShape,
  TileSkin,
} from '../types/settings';
import type { CompanionReaction } from '../utils/companions';
import { getBoardShapeClass, getTileShapeClass } from '../utils/tileColors';
import { BoardCompanion } from './BoardCompanion';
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
  boardAnnouncement?: string;
  companionEnabled?: boolean;
  companionCharacter?: CompanionId;
  companionReaction?: CompanionReaction | null;
  moves?: number;
  duelWaiting?: {
    seed: string;
    yourName: string;
    challengerName?: string;
    gridSize: GridSize;
    spawnMode: SpawnMode;
    targetScore?: number;
    error?: string | null;
    onCopyLink: () => Promise<boolean> | void;
    onExitDuel: () => void;
  } | null;
}

const HINT_META: Record<Direction, { label: string; Icon: React.FC<{ size?: number; strokeWidth?: number; className?: string }> }> = {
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
  boardAnnouncement = '',
  companionEnabled = false,
  companionCharacter = 'barnaby',
  companionReaction = null,
  moves = 0,
  duelWaiting = null,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const minSwipeDistance = SWIPE_THRESHOLD_PX[swipeSensitivity];
  const [duelLinkCopied, setDuelLinkCopied] = useState(false);

  const handleCopyWaitingLink = async () => {
    const ok = await duelWaiting?.onCopyLink();
    if (ok !== false) {
      setDuelLinkCopied(true);
      setTimeout(() => setDuelLinkCopied(false), 2000);
    }
  };

  useEffect(() => {
    if (activePowerUpTool || duelWaiting) {
      touchStartRef.current = null;
      pointerStartRef.current = null;
    }
  }, [activePowerUpTool, duelWaiting]);

  useEffect(() => {
    const boardEl = boardRef.current;
    if (!boardEl || activePowerUpTool || duelWaiting) return;

    const commitSwipe = (deltaX: number, deltaY: number) => {
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        if (Math.abs(deltaX) > minSwipeDistance) {
          onMove(deltaX > 0 ? 'RIGHT' : 'LEFT');
        }
      } else if (Math.abs(deltaY) > minSwipeDistance) {
        onMove(deltaY > 0 ? 'DOWN' : 'UP');
      }
    };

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
      commitSwipe(deltaX, deltaY);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      pointerStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const start = pointerStartRef.current;
      if (!start || start.id !== e.pointerId || e.pointerType === 'touch') return;
      pointerStartRef.current = null;
      commitSwipe(e.clientX - start.x, e.clientY - start.y);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (pointerStartRef.current?.id === e.pointerId) {
        pointerStartRef.current = null;
      }
    };

    boardEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    boardEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    boardEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    boardEl.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      boardEl.removeEventListener('touchstart', handleTouchStart);
      boardEl.removeEventListener('touchmove', handleTouchMove);
      boardEl.removeEventListener('touchend', handleTouchEnd);
      boardEl.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [onMove, minSwipeDistance, activePowerUpTool, duelWaiting]);

  const gapPercent = gridSize === 6 ? 2 : 2.5;
  const totalCells = gridSize * gridSize;
  const boardRadiusClass = getBoardShapeClass(tileShape);
  const cellRadiusClass = getTileShapeClass(tileShape, gridSize);
  const wallSet = new Set(blockedCells.map((w) => `${w.row},${w.col}`));

  const hintMeta = hintDirection ? HINT_META[hintDirection] : null;
  const isFever = comboStreak >= 2;

  return (
    <div
      className={[
        'board-stage relative select-none',
        showDPad ? 'board-stage-with-dpad' : '',
        companionEnabled ? 'board-stage-with-companion' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="board-tray-shell w-full min-w-0">
        {boardAnnouncement && (
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {boardAnnouncement}
          </div>
        )}
        {/* Dedicated Fixed-Height Status Strip Above Board (zero overlap, zero vertical layout shift) */}
        <div className="min-h-7 mb-1.5 flex items-center justify-between gap-1.5">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-hidden">
            {activePowerUpTool ? (
              <div
                className="inline-flex items-center gap-1.5 max-w-full min-w-0 pl-2.5 pr-1 py-1 rounded-full text-xs font-medium"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                  boxShadow: 'var(--shadow-colored)',
                }}
                title={
                  activePowerUpTool === 'hammer'
                    ? 'Tap tile to smash or thaw'
                    : swapFirstTileId
                      ? 'Tap second tile to swap'
                      : 'Tap first tile to swap'
                }
              >
                {activePowerUpTool === 'hammer' ? (
                  <>
                    <Hammer size={13} strokeWidth={1.75} className="shrink-0" />
                    <span className="truncate">Tap tile to smash</span>
                  </>
                ) : (
                  <>
                    <ArrowLeftRight size={13} strokeWidth={1.75} className="shrink-0" />
                    <span className="truncate">
                      {swapFirstTileId ? 'Tap 2nd tile to swap' : 'Tap 1st tile to swap'}
                    </span>
                  </>
                )}
                {onCancelPowerUp && (
                  <button
                    type="button"
                    onClick={onCancelPowerUp}
                    className="w-8 h-8 sm:w-5 sm:h-5 -my-1 shrink-0 inline-flex items-center justify-center rounded-full opacity-85 hover:opacity-100 cursor-pointer"
                    aria-label="Cancel power-up"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            ) : freezeActive ? (
              <div
                className="surface-pill inline-flex items-center gap-1.5 max-w-full min-w-0 px-2.5 py-1 rounded-full text-xs font-medium text-sky-600 dark:text-sky-400"
                title="Spawn shield active"
              >
                <ShieldCheck size={13} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">Spawn shield active</span>
              </div>
            ) : hintDirection && hintMeta ? (
              <button
                type="button"
                onClick={() => onMove(hintDirection)}
                className="inline-flex items-center gap-1.5 max-w-full min-w-0 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                  boxShadow: 'var(--shadow-colored)',
                }}
                title="Click to make suggested move"
              >
                <hintMeta.Icon size={13} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">Hint: {hintMeta.label}</span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center justify-end shrink-0">
            {isFever && (
              <div
                className="surface-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium slashed-zero-nums whitespace-nowrap"
                style={{ color: 'var(--accent)' }}
              >
                <Flame size={12} strokeWidth={1.75} className="shrink-0" />
                <span>{comboStreak >= 5 ? 'Combo 5× max' : `Combo ${comboStreak}×`}</span>
              </div>
            )}
          </div>
        </div>

        {/* Animal Companion seated physically on top of the game board rim */}
        {companionEnabled && (
          <BoardCompanion
            companionId={companionCharacter}
            reaction={companionReaction}
            moves={moves}
            animationsEnabled={animationsEnabled}
          />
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
          boxShadow: comboStreak >= 2 ? 'var(--shadow-colored)' : 'var(--card-shadow)',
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

        {/* Live 2-Player Duel Lobby Wait Overlay (locks board until both players join) */}
        {duelWaiting && (
          <div
            role="region"
            aria-label="Duel Lobby"
            data-testid="duel-waiting-overlay"
            className="absolute inset-0 z-30 flex items-center justify-center p-3 sm:p-5 backdrop-blur-[6px]"
            style={{
              borderRadius: 'inherit',
              backgroundColor: isDark ? 'rgba(15, 23, 42, 0.84)' : 'rgba(248, 250, 252, 0.88)',
            }}
          >
            <div
              className="surface-card w-full max-w-[330px] rounded-2xl p-4 sm:p-5 border text-center space-y-3"
              style={{
                borderColor: 'var(--border-hairline)',
                boxShadow: 'var(--card-shadow)',
              }}
            >
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className="w-10 h-10 rounded-xl inline-flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  <Swords size={20} strokeWidth={1.75} />
                </span>
                <h2
                  className="text-base sm:text-lg font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {duelWaiting.error ? 'Duel Room Full' : 'Waiting for Opponent'}
                </h2>
                <p
                  className="text-xs leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {duelWaiting.error
                    ? duelWaiting.error
                    : 'Share the link below. The match starts automatically once both players join.'}
                </p>
              </div>

              <div className="space-y-1.5 text-left">
                <div
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <span
                    className="font-semibold truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {duelWaiting.yourName || 'You'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Joined
                  </span>
                </div>

                <div
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <span
                    className="truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {duelWaiting.challengerName
                      ? `Waiting for ${duelWaiting.challengerName}…`
                      : 'Waiting for 2nd player…'}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 font-medium shrink-0"
                    style={{ color: 'var(--accent)' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                    Pending
                  </span>
                </div>
              </div>

              <div
                className="text-[11px] font-medium slashed-zero-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                Seed {duelWaiting.seed} · {duelWaiting.gridSize}×{duelWaiting.gridSize}{' '}
                {duelWaiting.spawnMode}
                {duelWaiting.targetScore && duelWaiting.targetScore > 0
                  ? ` · Target ${duelWaiting.targetScore.toLocaleString()}`
                  : ''}
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                {!duelWaiting.error && (
                  <button
                    type="button"
                    onClick={() => void handleCopyWaitingLink()}
                    className="flex-1 h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90 active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }}
                  >
                    {duelLinkCopied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{duelLinkCopied ? 'Link Copied' : 'Copy Invite Link'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={duelWaiting.onExitDuel}
                  className="surface-raised h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <LogOut size={13} />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      </div>

      {/* Optional On-Screen Tactile D-Pad */}
      {showDPad && (
        <div
          aria-label="On-screen directional pad"
          className="board-dpad mt-3 mx-auto w-48 sm:w-40 grid grid-cols-3 gap-2"
        >
          <div />
          <button
            type="button"
            disabled={Boolean(duelWaiting)}
            onClick={() => onMove('UP')}
            aria-label="Move Up"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer disabled:opacity-45"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowUp size={20} strokeWidth={1.6} />
          </button>
          <div />
          <button
            type="button"
            disabled={Boolean(duelWaiting)}
            onClick={() => onMove('LEFT')}
            aria-label="Move Left"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer disabled:opacity-45"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft size={20} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            disabled={Boolean(duelWaiting)}
            onClick={() => onMove('DOWN')}
            aria-label="Move Down"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer disabled:opacity-45"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowDown size={20} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            disabled={Boolean(duelWaiting)}
            onClick={() => onMove('RIGHT')}
            aria-label="Move Right"
            className="surface-card h-12 sm:h-10 rounded-xl sm:rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.97] transition-colors duration-150 flex items-center justify-center cursor-pointer disabled:opacity-45"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowRight size={20} strokeWidth={1.6} />
          </button>
        </div>
      )}
    </div>
  );
};
