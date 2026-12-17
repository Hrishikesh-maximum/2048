import React from 'react';
import {
  RotateCcw,
  Sparkles,
  HelpCircle,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  RefreshCw,
  Trophy,
  Lightbulb,
  BarChart3,
} from 'lucide-react';

interface ControlsProps {
  onNewGame: () => void;
  onRestartClick: () => void;
  onUndo: () => void;
  canUndo: boolean;
  undoCount: number;
  isDaily: boolean;
  onHint: () => void;
  onOpenStats: () => void;
  onOpenHowToPlay: () => void;
  onOpenLeaderboard: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Controls: React.FC<ControlsProps> = ({
  onNewGame,
  onRestartClick,
  onUndo,
  canUndo,
  undoCount,
  isDaily,
  onHint,
  onOpenStats,
  onOpenHowToPlay,
  onOpenLeaderboard,
  soundEnabled,
  onToggleSound,
  theme,
  onToggleTheme,
}) => {
  return (
    <div className="w-full mb-3 flex flex-wrap items-center justify-between gap-2">
      {/* Primary Action Buttons */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onNewGame}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-amber-500/20 hover:shadow-lg transition-all duration-150 cursor-pointer"
          title="Start a new game"
        >
          <Sparkles size={14} />
          <span>New</span>
        </button>

        <button
          onClick={onRestartClick}
          className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 active:scale-95 text-stone-700 dark:text-slate-200 font-semibold text-xs sm:text-sm border border-stone-200/90 dark:border-slate-700/70 shadow-xs transition-all duration-150 cursor-pointer"
          title="Restart with confirmation"
        >
          <RefreshCw size={14} />
          <span className="hidden sm:inline">Restart</span>
        </button>

        <button
          onClick={onUndo}
          disabled={!canUndo}
          className={`flex items-center gap-1 px-2.5 py-2 rounded-xl font-semibold text-xs sm:text-sm border transition-all duration-150 ${
            canUndo
              ? 'bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 active:scale-95 text-stone-700 dark:text-slate-200 border-stone-200/90 dark:border-slate-700/70 shadow-xs cursor-pointer'
              : 'bg-stone-200/50 dark:bg-slate-900/50 text-stone-400 dark:text-slate-600 border-transparent cursor-not-allowed opacity-60'
          }`}
          title={
            isDaily
              ? 'Undo is disabled in Daily Challenge'
              : canUndo
              ? `Undo last move (${undoCount} available • Ctrl+Z)`
              : 'No moves to undo'
          }
        >
          <RotateCcw size={14} />
          <span>Undo</span>
          {canUndo && (
            <span className="text-[10px] font-bold px-1.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
              {undoCount}
            </span>
          )}
        </button>

        <button
          onClick={onHint}
          className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/85 hover:bg-amber-50 dark:bg-slate-800/90 dark:hover:bg-slate-700 active:scale-95 text-amber-600 dark:text-amber-400 font-semibold text-xs sm:text-sm border border-stone-200/90 dark:border-slate-700/70 shadow-xs transition-all duration-150 cursor-pointer"
          title="Suggest best move (H)"
        >
          <Lightbulb size={14} />
          <span className="hidden sm:inline">Hint</span>
        </button>
      </div>

      {/* Auxiliary Icon Buttons */}
      <div className="flex items-center gap-1">
        <button
          onClick={onOpenStats}
          className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs active:scale-95 transition-all cursor-pointer"
          title="Your Stats"
          aria-label="Your Stats"
        >
          <BarChart3 size={16} />
        </button>

        <button
          onClick={onOpenLeaderboard}
          className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 border border-stone-200/90 dark:border-slate-700/70 shadow-xs active:scale-95 transition-all cursor-pointer"
          title="Global Highscores"
          aria-label="Global Highscores"
        >
          <Trophy size={16} />
        </button>

        <button
          onClick={onToggleSound}
          className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs active:scale-95 transition-all cursor-pointer"
          title={soundEnabled ? 'Mute sound' : 'Enable sound'}
          aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
        >
          {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} className="text-red-500" />}
        </button>

        <button
          onClick={onToggleTheme}
          className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs active:scale-95 transition-all cursor-pointer"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? (
            <Sun size={16} className="text-amber-400" />
          ) : (
            <Moon size={16} className="text-stone-600" />
          )}
        </button>

        <button
          onClick={onOpenHowToPlay}
          className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs active:scale-95 transition-all cursor-pointer"
          title="How to play"
          aria-label="How to play"
        >
          <HelpCircle size={16} />
        </button>
      </div>
    </div>
  );
};
