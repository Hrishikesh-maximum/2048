import React from 'react';
import { Trophy, Clock, Footprints, Calendar, Sparkles, Layers } from 'lucide-react';
import type { GridSize, PlayMode, ScorePopup, SpawnMode } from '../types/game';

interface HeaderProps {
  score: number;
  bestScore: number;
  moves: number;
  timer: number;
  scorePopups: ScorePopup[];
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  dailyDate: string;
  showTimer?: boolean;
  showScorePopups?: boolean;
  onChangeGridSize: (size: GridSize) => void;
  onChangeSpawnMode: (mode: SpawnMode) => void;
  onToggleDaily: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  score,
  bestScore,
  moves,
  timer,
  scorePopups,
  gridSize,
  spawnMode,
  playMode,
  dailyDate,
  showTimer = true,
  showScorePopups = true,
  onChangeGridSize,
  onChangeSpawnMode,
  onToggleDaily,
}) => {
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isNewBest = score > 0 && score >= bestScore;
  const isDaily = playMode === 'daily';

  return (
    <header className="w-full mb-3">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        {/* Logo and Tagline */}
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight bg-gradient-to-br from-amber-500 via-amber-500 to-orange-500 dark:from-amber-300 dark:via-amber-400 dark:to-orange-400 bg-clip-text text-transparent drop-shadow-sm select-none">
              2048
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 border border-amber-500/25 uppercase tracking-wider">
              {isDaily ? 'Daily' : spawnMode === 'classic' ? 'Classic' : 'Modern'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 font-medium mt-0.5">
            {isDaily ? (
              <span>
                Daily Seed • <span className="font-bold text-amber-600 dark:text-amber-400">{dailyDate}</span>
              </span>
            ) : (
              <>
                Join the tiles, reach{' '}
                <span className="font-bold text-amber-600 dark:text-amber-400">2048</span>!
              </>
            )}
          </p>
        </div>

        {/* Score Boxes */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Current Score */}
          <div className="relative flex flex-col items-center justify-center min-w-[76px] sm:min-w-[88px] px-3 py-1.5 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-stone-200/90 dark:border-slate-800 shadow-sm backdrop-blur-sm">
            <span className="text-[10px] font-bold tracking-wider text-stone-400 dark:text-slate-400 uppercase">
              SCORE
            </span>
            <span className="text-lg sm:text-xl font-extrabold tabular-nums text-stone-800 dark:text-slate-100">
              {score.toLocaleString()}
            </span>

            {showScorePopups &&
              scorePopups.map((popup) => (
                <span
                  key={popup.id}
                  className="absolute -top-3 right-2 text-sm sm:text-base font-extrabold text-amber-600 dark:text-amber-400 pointer-events-none animate-score-float"
                >
                  +{popup.value}
                </span>
              ))}
          </div>

          {/* Best Score */}
          <div
            className={`relative flex flex-col items-center justify-center min-w-[76px] sm:min-w-[88px] px-3 py-1.5 rounded-2xl border shadow-sm backdrop-blur-sm transition-colors duration-200 ${
              isNewBest
                ? 'bg-amber-50/95 dark:bg-amber-950/35 border-amber-400/70 dark:border-amber-500/50'
                : 'bg-white/90 dark:bg-slate-900/90 border-stone-200/90 dark:border-slate-800'
            }`}
            title={`Best score for current mode`}
          >
            <span className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-amber-600 dark:text-amber-400 uppercase">
              <Trophy size={11} className="inline" /> BEST
            </span>
            <span className="text-lg sm:text-xl font-extrabold tabular-nums text-stone-800 dark:text-slate-100">
              {bestScore.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Stats Bar (Moves, Grid Size Toggle, & Timer) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/75 dark:bg-slate-900/75 border border-stone-200/80 dark:border-slate-800 text-xs sm:text-sm font-medium text-stone-600 dark:text-slate-300 shadow-xs backdrop-blur-sm mb-2">
        <div className="flex items-center gap-1.5">
          <Footprints size={15} className="text-stone-400 dark:text-slate-500" />
          <span className="hidden sm:inline text-stone-500 dark:text-slate-400">Moves:</span>
          <span className="font-bold tabular-nums text-stone-800 dark:text-slate-100">{moves}</span>
        </div>

        {/* Grid Size Selector (4x4 / 6x6) */}
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-stone-200/75 dark:bg-slate-800/90 border border-stone-300/60 dark:border-slate-700/70"
          role="group"
          aria-label="Board size"
        >
          {([4, 6] as GridSize[]).map((size) => {
            const isActive = gridSize === size && !isDaily;
            const disabled = isDaily && size === 6;
            return (
              <button
                key={size}
                type="button"
                disabled={disabled}
                onClick={() => onChangeGridSize(size)}
                className={`px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold transition-all duration-150 ${
                  disabled
                    ? 'opacity-40 cursor-not-allowed text-stone-400 dark:text-slate-600'
                    : isActive
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm cursor-pointer'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 cursor-pointer'
                }`}
                aria-pressed={isActive}
                title={disabled ? 'Daily Challenge uses 4×4' : `Switch to ${size}×${size} grid`}
              >
                {size}×{size}
              </button>
            );
          })}
        </div>

        {showTimer ? (
          <div className="flex items-center gap-1.5">
            <Clock size={15} className="text-stone-400 dark:text-slate-500" />
            <span className="hidden sm:inline text-stone-500 dark:text-slate-400">Time:</span>
            <span className="font-mono font-bold tabular-nums text-stone-800 dark:text-slate-100">
              {formatTime(timer)}
            </span>
          </div>
        ) : (
          <span className="text-[11px] font-semibold text-stone-400 dark:text-slate-500">
            Zen Mode
          </span>
        )}
      </div>

      {/* Mode Selector Strip (Progressive / Classic / Daily Challenge) */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-200/70 dark:bg-slate-900/80 border border-stone-200/80 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onChangeSpawnMode('progressive')}
          className={`flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
            !isDaily && spawnMode === 'progressive'
              ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs'
              : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
          }`}
          title="Unlock higher spawn tiles as you progress (128→+8, 256→+16...)"
        >
          <Sparkles size={12} />
          <span>Progressive</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSpawnMode('classic')}
          className={`flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
            !isDaily && spawnMode === 'classic'
              ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs'
              : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
          }`}
          title="Classic 2048 rules: only 2 and 4 tiles spawn"
        >
          <Layers size={12} />
          <span>Classic</span>
        </button>

        <button
          type="button"
          onClick={onToggleDaily}
          className={`flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
            isDaily
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
              : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
          }`}
          title="Play today's seeded Daily Challenge board"
        >
          <Calendar size={12} />
          <span>Daily</span>
        </button>
      </div>
    </header>
  );
};
