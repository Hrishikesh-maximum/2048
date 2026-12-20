import React from 'react';
import {
  RotateCcw,
  Plus,
  HelpCircle,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  RefreshCw,
  Trophy,
  Lightbulb,
  BarChart3,
  Settings,
  Bot,
  Award,
  Swords,
  Hammer,
  ArrowLeftRight,
  Snowflake,
  Square,
  Film,
} from 'lucide-react';
import type { ActivePowerUpTool, PowerUpCharges, SpawnMode } from '../types/game';

interface ControlsProps {
  onNewGame: () => void;
  onRestartClick: () => void;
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
  onOpenStats: () => void;
  onOpenAchievements: () => void;
  achievementCount: number;
  onChallengeFriend: () => void;
  onOpenHowToPlay: () => void;
  onOpenLeaderboard: () => void;
  onOpenSettings: () => void;
  onOpenReplay: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isDarkTheme: boolean;
  themeName: string;
  onToggleTheme: () => void;
  powerUps: PowerUpCharges;
  freezeActive: boolean;
  activePowerUpTool: ActivePowerUpTool;
  onActivatePowerUp: (type: 'hammer' | 'swap' | 'freeze') => void;
}

export const Controls: React.FC<ControlsProps> = ({
  onNewGame,
  onRestartClick,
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
  onOpenStats,
  onOpenAchievements,
  achievementCount,
  onChallengeFriend,
  onOpenHowToPlay,
  onOpenLeaderboard,
  onOpenSettings,
  onOpenReplay,
  soundEnabled,
  onToggleSound,
  isDarkTheme,
  themeName,
  onToggleTheme,
  powerUps,
  freezeActive,
  activePowerUpTool,
  onActivatePowerUp,
}) => {
  const autoPlayBlocked = isDaily || isDuel;

  return (
    <div className="w-full mb-3 space-y-2">
      {/* Row 1: Play Actions (left) + Assist & Duel (right) */}
      <div className="w-full flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onNewGame}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg font-medium text-xs sm:text-sm hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-page)',
            }}
            title="Start a new game"
          >
            <Plus size={15} strokeWidth={1.75} />
            <span>New</span>
          </button>

          <button
            type="button"
            onClick={onRestartClick}
            className="surface-card inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Restart with confirmation"
            aria-label="Restart game"
          >
            <RefreshCw size={15} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={`surface-card inline-flex items-center gap-1 h-9 px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 ${
              canUndo
                ? 'hover:bg-[var(--surface-raised)] active:scale-[0.98] cursor-pointer'
                : 'opacity-45 cursor-not-allowed'
            }`}
            style={{ color: canUndo ? 'var(--text-primary)' : 'var(--text-muted)' }}
            title={
              isDaily || isDuel
                ? 'Undo is disabled in Daily & Duel challenges'
                : canUndo
                ? `Undo last move (${undoCount} available · Ctrl+Z)`
                : 'No moves to undo'
            }
          >
            <RotateCcw size={14} strokeWidth={1.6} />
            <span className="hidden sm:inline">Undo</span>
            {canUndo && (
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {undoCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {hintsEnabled && (
            <button
              type="button"
              onClick={onHint}
              className="surface-card inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              title="Suggest best move (H)"
              aria-label="Hint"
            >
              <Lightbulb size={15} strokeWidth={1.6} />
            </button>
          )}

          {hintsEnabled && (
            <button
              type="button"
              onClick={onToggleAutoPlay}
              disabled={autoPlayBlocked}
              className={`surface-card inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 ${
                autoPlayBlocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-[var(--surface-raised)] active:scale-[0.98] cursor-pointer'
              }`}
              style={
                isAutoPlaying && !autoPlayBlocked
                  ? {
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }
                  : { color: 'var(--text-primary)' }
              }
              title={
                autoPlayBlocked
                  ? 'AI Auto-Play is disabled in Daily & Duel Challenges'
                  : isAutoPlaying
                  ? 'Stop AI Auto-Pilot'
                  : 'Start AI Auto-Pilot Solver (Space)'
              }
            >
              {isAutoPlaying ? (
                <Square size={13} strokeWidth={1.75} />
              ) : (
                <Bot size={15} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
              )}
              <span>{isAutoPlaying ? 'Stop' : 'AI'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onChallengeFriend}
            className="surface-card inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] text-xs font-medium transition-colors duration-150 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
            title="Challenge Friend (Seeded Ghost Duel)"
            aria-label="Challenge Friend"
          >
            <Swords size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <span className="hidden sm:inline">Duel</span>
          </button>
        </div>
      </div>

      {/* Row 2: Full-Width Utility Bar aligned with board edges */}
      <div className="w-full grid grid-cols-8 gap-1.5">
        <button
          type="button"
          onClick={onOpenAchievements}
          className="surface-card relative inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title={`Achievements (${achievementCount}/12)`}
          aria-label="Achievements"
        >
          <Award size={15} strokeWidth={1.6} />
          {achievementCount > 0 && (
            <span
              className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenStats}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title="Your Stats"
          aria-label="Your Stats"
        >
          <BarChart3 size={15} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title="Global Highscores"
          aria-label="Global Highscores"
        >
          <Trophy size={15} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={onOpenReplay}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title="Run Replay & Mistake Review (R)"
          aria-label="Run Replay & Mistake Review"
        >
          <Film size={15} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: soundEnabled ? 'var(--text-secondary)' : '#e5484d' }}
          title={soundEnabled ? 'Mute sound (M)' : 'Enable sound (M)'}
          aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
        >
          {soundEnabled ? (
            <Volume2 size={15} strokeWidth={1.6} />
          ) : (
            <VolumeX size={15} strokeWidth={1.6} />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title={`${themeName} — Switch to ${isDarkTheme ? 'Light' : 'Dark'} Mode (T)`}
          aria-label="Toggle theme"
        >
          {isDarkTheme ? (
            <Sun size={15} strokeWidth={1.6} />
          ) : (
            <Moon size={15} strokeWidth={1.6} />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title="Settings & 18 Themes"
          aria-label="Open Settings"
        >
          <Settings size={15} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={onOpenHowToPlay}
          className="surface-card inline-flex items-center justify-center h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          title="How to play"
          aria-label="How to play"
        >
          <HelpCircle size={15} strokeWidth={1.6} />
        </button>
      </div>

      {/* Tactical Arcade Power-Ups Strip */}
      {spawnMode === 'arcade' && (
        <div className="surface-raised grid grid-cols-3 gap-1.5 p-1 rounded-xl">
          <button
            type="button"
            disabled={powerUps.hammer <= 0}
            onClick={() => onActivatePowerUp('hammer')}
            className={`flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.hammer <= 0 ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'hammer'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Hammer (1): Smash a tile or thaw frozen ice"
          >
            <Hammer size={13} strokeWidth={1.6} />
            <span>Hammer ({powerUps.hammer})</span>
          </button>

          <button
            type="button"
            disabled={powerUps.swap <= 0}
            onClick={() => onActivatePowerUp('swap')}
            className={`flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.swap <= 0 ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              activePowerUpTool === 'swap'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
            }
            title="Swap (2): Trade any two tiles on the board"
          >
            <ArrowLeftRight size={13} strokeWidth={1.6} />
            <span>Swap ({powerUps.swap})</span>
          </button>

          <button
            type="button"
            disabled={powerUps.freeze <= 0 || freezeActive}
            onClick={() => onActivatePowerUp('freeze')}
            className={`flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors duration-150 ${
              powerUps.freeze <= 0 && !freezeActive
                ? 'opacity-40 cursor-not-allowed'
                : freezeActive
                ? 'cursor-default text-sky-600 dark:text-sky-400'
                : 'cursor-pointer'
            }`}
            style={{ backgroundColor: 'var(--surface-card)', color: freezeActive ? undefined : 'var(--text-primary)' }}
            title="Freeze Spawns (3): Your next move won't spawn a new tile"
          >
            <Snowflake size={13} strokeWidth={1.6} />
            <span>{freezeActive ? 'Shield on' : `Freeze (${powerUps.freeze})`}</span>
          </button>
        </div>
      )}
    </div>
  );
};
