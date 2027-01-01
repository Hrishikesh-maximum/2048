import React from 'react';
import {
  RotateCcw,
  Plus,
  Lightbulb,
  Hammer,
  ArrowLeftRight,
  Snowflake,
  Square,
  Clock,
  Footprints,
} from 'lucide-react';
import type { ActivePowerUpTool, PowerUpCharges, SpawnMode } from '../types/game';
import { useHoldActionButton, type ShortcutPreview } from '../hooks/useHoldShortcut';

interface ControlsProps {
  moves: number;
  timer: number;
  blitzBonusSec?: number | null;
  showTimer?: boolean;
  onNewGame: () => void;
  onUndo: () => void;
  canUndo: boolean;
  undoCount: number;
  isDaily: boolean;
  isDuel: boolean;
  spawnMode: SpawnMode;
  hintsEnabled: boolean;
  onHint: () => void;
  isAutoPlaying: boolean;
  onToggleAutoPlay: () => void;
  powerUps: PowerUpCharges;
  freezeActive: boolean;
  activePowerUpTool: ActivePowerUpTool;
  onActivatePowerUp: (type: 'hammer' | 'swap' | 'freeze') => void;
  showShortcutBadges?: boolean;
  heldControl?: ShortcutPreview | null;
  onHoldShortcutPreview?: (preview: ShortcutPreview | null) => void;
}

export const Controls: React.FC<ControlsProps> = ({
  moves,
  timer,
  blitzBonusSec = null,
  showTimer = true,
  onNewGame,
  onUndo,
  canUndo,
  undoCount,
  isDaily,
  isDuel,
  spawnMode,
  hintsEnabled,
  onHint,
  isAutoPlaying,
  onToggleAutoPlay,
  powerUps,
  freezeActive,
  activePowerUpTool,
  onActivatePowerUp,
  showShortcutBadges = false,
  heldControl = null,
  onHoldShortcutPreview,
}) => {
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isBlitz = spawnMode === 'blitz';
  const isBlitzDanger = isBlitz && timer <= 15 && timer > 0;
  const autoPlayBlocked = isDaily || isDuel;

  const stopAiHold = useHoldActionButton(
    { keys: 'Space', label: 'Stop AI Auto-Pilot' },
    onToggleAutoPlay,
    onHoldShortcutPreview
  );
  const hintHold = useHoldActionButton(
    { keys: isDuel ? 'Locked' : 'H', label: isDuel ? 'AI Hints disabled in Duel' : 'Suggest best move' },
    onHint,
    onHoldShortcutPreview,
    isDuel
  );
  const undoHold = useHoldActionButton(
    { keys: 'Ctrl+Z', label: isDaily || isDuel ? 'Disabled in challenge' : 'Undo last move' },
    onUndo,
    onHoldShortcutPreview,
    !canUndo
  );
  const newGameHold = useHoldActionButton(
    { keys: isDuel ? 'Duel' : 'Esc / N', label: isDuel ? 'Restarts blocked in fair Duel' : 'Start a fresh board' },
    onNewGame,
    onHoldShortcutPreview,
    isDuel
  );
  const hammerHold = useHoldActionButton(
    { keys: '1', label: 'Hammer tile or thaw ice' },
    () => onActivatePowerUp('hammer'),
    onHoldShortcutPreview,
    powerUps.hammer <= 0
  );
  const swapHold = useHoldActionButton(
    { keys: '2', label: 'Swap any two tiles' },
    () => onActivatePowerUp('swap'),
    onHoldShortcutPreview,
    powerUps.swap <= 0
  );
  const freezeHold = useHoldActionButton(
    { keys: '3', label: 'Freeze next tile spawn' },
    () => onActivatePowerUp('freeze'),
    onHoldShortcutPreview,
    powerUps.freeze <= 0 || freezeActive
  );

  return (
    <div className="w-full mb-2.5 space-y-2">
      {/* Compact Inline Telemetry + Core Play Actions Bar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* Quiet Inline Moves & Timer */}
        <div
          className="flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm min-w-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <div className="flex items-center gap-1.5 whitespace-nowrap" title="Moves played">
            <Footprints size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <span className="font-semibold slashed-zero-nums" style={{ color: 'var(--text-primary)' }}>
              {moves}
            </span>
            <span className="hidden sm:inline text-xs" style={{ color: 'var(--text-muted)' }}>
              {moves === 1 ? 'move' : 'moves'}
            </span>
          </div>

          {(showTimer || isBlitz) && (
            <div className="relative flex items-center gap-1.5 whitespace-nowrap" title={isBlitz ? 'Time left' : 'Elapsed time'}>
              <Clock
                size={14}
                strokeWidth={1.6}
                style={{
                  color: isBlitzDanger ? '#e5484d' : 'var(--text-muted)',
                }}
              />
              <span
                className="font-mono text-xs sm:text-sm font-medium slashed-zero-nums"
                style={{
                  color: isBlitzDanger ? '#e5484d' : 'var(--text-primary)',
                }}
              >
                {formatTime(timer)}
              </span>
              {blitzBonusSec !== null && (
                <span className="absolute -top-4 right-0 text-xs font-semibold slashed-zero-nums text-emerald-600 dark:text-emerald-400 animate-score-float pointer-events-none">
                  +{blitzBonusSec}s
                </span>
              )}
            </div>
          )}
        </div>

        {/* Minimal Play Action Buttons (Hold any control or press ? / Alt for shortcuts) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hintsEnabled && isAutoPlaying && !autoPlayBlocked && (
            <button
              type="button"
              {...stopAiHold}
              className="icon-btn-group inline-flex items-center gap-1.5 h-10 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
                boxShadow: 'var(--shadow-accent)',
              }}
              title="Stop AI Auto-Pilot Solver (Space)"
            >
              <Square size={12} strokeWidth={1.75} className="icon-pop" />
              <span>Stop AI</span>
              {showShortcutBadges && <kbd className="keycap ml-0.5">Space</kbd>}
            </button>
          )}

          {hintsEnabled && (!isAutoPlaying || autoPlayBlocked) && (
            <button
              type="button"
              {...hintHold}
              disabled={isDuel}
              className={`surface-card icon-btn-group inline-flex items-center justify-center gap-1 min-w-10 h-10 sm:min-w-8 sm:h-8 px-2 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isDuel
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-[var(--surface-raised)] active:scale-[0.98] cursor-pointer'
              }`}
              style={{ color: 'var(--text-secondary)' }}
              title={
                isDuel
                  ? 'AI Hints are disabled in Duel matches'
                  : 'Hint (H · hold to peek shortcut)'
              }
              aria-label="Hint"
            >
              <Lightbulb size={16} strokeWidth={1.6} className="icon-pop" />
              {showShortcutBadges && !isDuel && <kbd className="keycap">H</kbd>}
            </button>
          )}

          <button
            type="button"
            {...undoHold}
            disabled={!canUndo}
            className={`surface-card icon-btn-group inline-flex items-center gap-1 h-10 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
              canUndo
                ? 'hover:bg-[var(--surface-raised)] active:scale-[0.98] cursor-pointer'
                : 'opacity-45 cursor-not-allowed'
            }`}
            style={{ color: canUndo ? 'var(--text-primary)' : 'var(--text-muted)' }}
            title={
              isDaily || isDuel
                ? 'Undo is disabled in Daily & Duel challenges'
                : canUndo
                ? `Undo last move (${undoCount} left · Ctrl+Z)`
                : 'No moves to undo'
            }
          >
            <RotateCcw size={14} strokeWidth={1.6} className="icon-nudge-left" />
            <span>Undo</span>
            {canUndo && (
              <span className="font-mono text-[11px] slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                {undoCount}
              </span>
            )}
            {showShortcutBadges && canUndo && <kbd className="keycap ml-0.5">^Z</kbd>}
          </button>

          <button
            type="button"
            {...newGameHold}
            disabled={isDuel}
            className={`icon-btn-group inline-flex items-center gap-1 h-10 sm:h-8 px-3.5 sm:px-3 rounded-lg font-medium text-xs whitespace-nowrap shrink-0 transition-[opacity,transform] duration-150 ${
              isDuel
                ? 'opacity-45 cursor-not-allowed'
                : 'hover:opacity-90 active:scale-[0.98] cursor-pointer'
            }`}
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-page)',
              boxShadow: 'var(--shadow-colored)',
            }}
            title={
              isDuel
                ? 'Restarts disabled during fair Duel matches'
                : 'Start a new game'
            }
          >
            <Plus size={14} strokeWidth={1.8} className="icon-spin" />
            <span>New</span>
          </button>
        </div>
      </div>

      {heldControl && (
        <div
          role="status"
          className="surface-soft-gradient px-3 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 animate-tab-panel"
          style={{ color: 'var(--text-primary)' }}
        >
          <span className="font-medium truncate">{heldControl.label}</span>
          <kbd className="keycap shrink-0">{heldControl.keys}</kbd>
        </div>
      )}

      {/* Tactical Arcade Power-Ups Strip (only shown in Arcade mode) */}
      {spawnMode === 'arcade' && (
        <div className="surface-raised grid grid-cols-3 gap-1 sm:gap-1.5 p-1 rounded-xl">
          <button
            type="button"
            {...hammerHold}
            disabled={powerUps.hammer <= 0}
            className={`icon-btn-group min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 ${
              powerUps.hammer <= 0 ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'hammer'
                ? {
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                    boxShadow: 'var(--shadow-colored)',
                  }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Hammer (1): Smash a tile or thaw frozen ice"
          >
            <Hammer size={12} strokeWidth={1.6} className="icon-pop shrink-0" />
            <span className="truncate">Hammer ({powerUps.hammer})</span>
            {showShortcutBadges && <kbd className="keycap">1</kbd>}
          </button>

          <button
            type="button"
            {...swapHold}
            disabled={powerUps.swap <= 0}
            className={`icon-btn-group min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 ${
              powerUps.swap <= 0 ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'swap'
                ? {
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                    boxShadow: 'var(--shadow-colored)',
                  }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Swap (2): Trade any two tiles on the board"
          >
            <ArrowLeftRight size={12} strokeWidth={1.6} className="icon-pop shrink-0" />
            <span className="truncate">Swap ({powerUps.swap})</span>
            {showShortcutBadges && <kbd className="keycap">2</kbd>}
          </button>

          <button
            type="button"
            {...freezeHold}
            disabled={powerUps.freeze <= 0 || freezeActive}
            className={`icon-btn-group min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 ${
              powerUps.freeze <= 0 && !freezeActive
                ? 'opacity-45 cursor-not-allowed'
                : freezeActive
                ? 'cursor-default text-sky-600 dark:text-sky-400'
                : 'cursor-pointer'
            }`}
            style={{
              backgroundColor: 'var(--surface-card)',
              color: freezeActive ? undefined : 'var(--text-primary)',
              boxShadow: freezeActive ? 'var(--shadow-colored)' : undefined,
            }}
            title="Freeze Spawns (3): Your next move won't spawn a new tile"
          >
            <Snowflake size={12} strokeWidth={1.6} className="icon-spin shrink-0" />
            <span className="truncate">{freezeActive ? 'Shield on' : `Freeze (${powerUps.freeze})`}</span>
            {showShortcutBadges && !freezeActive && <kbd className="keycap">3</kbd>}
          </button>
        </div>
      )}
    </div>
  );
};
