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
}) => {
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isBlitz = spawnMode === 'blitz';
  const isBlitzDanger = isBlitz && timer <= 15 && timer > 0;
  const autoPlayBlocked = isDaily || isDuel;

  return (
    <div className="w-full mb-2.5 space-y-2">
      {/* Compact Inline Telemetry + Core Play Actions Bar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* Quiet Inline Moves & Timer */}
        <div
          className="flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm min-w-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <div className="flex items-center gap-1.5" title="Moves played">
            <Footprints size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {moves}
            </span>
            <span className="hidden sm:inline text-xs" style={{ color: 'var(--text-muted)' }}>
              {moves === 1 ? 'move' : 'moves'}
            </span>
          </div>

          {(showTimer || isBlitz) && (
            <div className="relative flex items-center gap-1.5" title={isBlitz ? 'Time left' : 'Elapsed time'}>
              <Clock
                size={14}
                strokeWidth={1.6}
                style={{
                  color: isBlitzDanger ? '#e5484d' : 'var(--text-muted)',
                }}
              />
              <span
                className="font-mono text-xs sm:text-sm font-medium tabular-nums"
                style={{
                  color: isBlitzDanger ? '#e5484d' : 'var(--text-primary)',
                }}
              >
                {formatTime(timer)}
              </span>
              {blitzBonusSec !== null && (
                <span className="absolute -top-4 right-0 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 animate-score-float pointer-events-none">
                  +{blitzBonusSec}s
                </span>
              )}
            </div>
          )}
        </div>

        {/* Minimal Play Action Buttons (Undo, Hint/Stop AI, New Game) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hintsEnabled && isAutoPlaying && !autoPlayBlocked && (
            <button
              type="button"
              onClick={onToggleAutoPlay}
              className="inline-flex items-center gap-1.5 h-10 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
              }}
              title="Stop AI Auto-Pilot Solver (Space)"
            >
              <Square size={12} strokeWidth={1.75} />
              <span>Stop AI</span>
            </button>
          )}

          {hintsEnabled && (!isAutoPlaying || autoPlayBlocked) && (
            <button
              type="button"
              onClick={onHint}
              className="surface-card inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              title="Hint (H)"
              aria-label="Hint"
            >
              <Lightbulb size={16} strokeWidth={1.6} />
            </button>
          )}

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={`surface-card inline-flex items-center gap-1 h-10 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 ${
              canUndo
                ? 'hover:bg-[var(--surface-raised)] active:scale-[0.98] cursor-pointer'
                : 'opacity-40 cursor-not-allowed'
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
            <RotateCcw size={14} strokeWidth={1.6} />
            <span>Undo</span>
            {canUndo && (
              <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {undoCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onNewGame}
            className="inline-flex items-center gap-1 h-10 sm:h-8 px-3.5 sm:px-3 rounded-lg font-medium text-xs hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-page)',
            }}
            title="Start a new game"
          >
            <Plus size={14} strokeWidth={1.8} />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Tactical Arcade Power-Ups Strip (only shown in Arcade mode) */}
      {spawnMode === 'arcade' && (
        <div className="surface-raised grid grid-cols-3 gap-1 sm:gap-1.5 p-1 rounded-xl">
          <button
            type="button"
            disabled={powerUps.hammer <= 0}
            onClick={() => onActivatePowerUp('hammer')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.hammer <= 0 ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'hammer'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Hammer (1): Smash a tile or thaw frozen ice"
          >
            <Hammer size={12} strokeWidth={1.6} className="shrink-0" />
            <span className="truncate">Hammer ({powerUps.hammer})</span>
          </button>

          <button
            type="button"
            disabled={powerUps.swap <= 0}
            onClick={() => onActivatePowerUp('swap')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.swap <= 0 ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'swap'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Swap (2): Trade any two tiles on the board"
          >
            <ArrowLeftRight size={12} strokeWidth={1.6} className="shrink-0" />
            <span className="truncate">Swap ({powerUps.swap})</span>
          </button>

          <button
            type="button"
            disabled={powerUps.freeze <= 0 || freezeActive}
            onClick={() => onActivatePowerUp('freeze')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 h-10 sm:h-8 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.freeze <= 0 && !freezeActive
                ? 'opacity-40 cursor-not-allowed'
                : freezeActive
                ? 'cursor-default text-sky-600 dark:text-sky-400'
                : 'cursor-pointer'
            }`}
            style={{
              backgroundColor: 'var(--surface-card)',
              color: freezeActive ? undefined : 'var(--text-primary)',
            }}
            title="Freeze Spawns (3): Your next move won't spawn a new tile"
          >
            <Snowflake size={12} strokeWidth={1.6} className="shrink-0" />
            <span className="truncate">{freezeActive ? 'Shield on' : `Freeze (${powerUps.freeze})`}</span>
          </button>
        </div>
      )}
    </div>
  );
};
