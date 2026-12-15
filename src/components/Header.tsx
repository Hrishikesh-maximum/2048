import React from 'react';
import { Trophy, Clock, Footprints } from 'lucide-react';
import type { GridSize, ScorePopup } from '../types/game';

interface HeaderProps {
  score: number;
  bestScore: number;
  moves: number;
  timer: number;
  scorePopups: ScorePopup[];
  gridSize: GridSize;
  onChangeGridSize: (size: GridSize) => void;
}

export const Header: React.FC<HeaderProps> = ({
  score,
  bestScore,
  moves,
  timer,
  scorePopups,
  gridSize,
  onChangeGridSize,
}) => {
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isNewBest = score > 0 && score >= bestScore;

  return (
    <header className="w-full mb-3.5">
      <div className="flex items-center justify-between gap-3 mb-3">
        {/* Logo and Tagline */}
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight bg-gradient-to-br from-amber-500 via-amber-500 to-orange-500 dark:from-amber-300 dark:via-amber-400 dark:to-orange-400 bg-clip-text text-transparent drop-shadow-sm select-none">
              2048
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 border border-amber-500/25 uppercase tracking-wider">
              Modern
            </span>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 font-medium mt-0.5">
            Join the tiles, reach <span className="font-bold text-amber-600 dark:text-amber-400">2048</span>!
          </p>
        </div>

        {/* Score Boxes */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Current Score */}
          <div className="relative flex flex-col items-center justify-center min-w-[78px] sm:min-w-[92px] px-3 py-1.5 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-stone-200/90 dark:border-slate-800 shadow-sm backdrop-blur-sm">
            <span className="text-[10px] font-bold tracking-wider text-stone-400 dark:text-slate-400 uppercase">
              SCORE
            </span>
            <span className="text-lg sm:text-xl font-extrabold tabular-nums text-stone-800 dark:text-slate-100">
              {score.toLocaleString()}
            </span>

            {/* Floating Popups */}
            {scorePopups.map((popup) => (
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
            className={`relative flex flex-col items-center justify-center min-w-[78px] sm:min-w-[92px] px-3 py-1.5 rounded-2xl border shadow-sm backdrop-blur-sm transition-colors duration-200 ${
              isNewBest
                ? 'bg-amber-50/95 dark:bg-amber-950/35 border-amber-400/70 dark:border-amber-500/50'
                : 'bg-white/90 dark:bg-slate-900/90 border-stone-200/90 dark:border-slate-800'
            }`}
            title={`Best score on ${gridSize}×${gridSize}`}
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
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/75 dark:bg-slate-900/75 border border-stone-200/80 dark:border-slate-800 text-xs sm:text-sm font-medium text-stone-600 dark:text-slate-300 shadow-xs backdrop-blur-sm">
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
            const isActive = gridSize === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() => onChangeGridSize(size)}
                className={`px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                }`}
                aria-pressed={isActive}
                title={`Switch to ${size}×${size} grid`}
              >
                {size}×{size}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <Clock size={15} className="text-stone-400 dark:text-slate-500" />
          <span className="hidden sm:inline text-stone-500 dark:text-slate-400">Time:</span>
          <span className="font-mono font-bold tabular-nums text-stone-800 dark:text-slate-100">
            {formatTime(timer)}
          </span>
        </div>
      </div>
    </header>
  );
};
