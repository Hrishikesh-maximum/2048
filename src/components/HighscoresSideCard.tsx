import React from 'react';
import { Trophy, ChevronRight } from 'lucide-react';
import type { GridSize } from '../types/game';
import type { LeaderboardEntry, LeaderboardMode } from '../types/auth';

interface HighscoresSideCardProps {
  entries: LeaderboardEntry[];
  gridSize: GridSize;
  mode: LeaderboardMode;
  offline: boolean;
  onOpenLeaderboard: () => void;
}

export const HighscoresSideCard: React.FC<HighscoresSideCardProps> = ({
  entries,
  gridSize,
  mode,
  offline,
  onOpenLeaderboard,
}) => {
  const title =
    mode === 'daily'
      ? 'Daily Top'
      : mode === 'classic'
      ? `Classic ${gridSize}×${gridSize}`
      : `Top ${gridSize}×${gridSize}`;

  return (
    <section
      aria-label="Top highscores"
      className="w-full rounded-2xl p-3 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-md backdrop-blur-md transition-colors duration-300"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5">
          <Trophy size={13} className="text-amber-500 dark:text-amber-400" />
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-700 dark:text-slate-200">
            {title}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
        >
          View All
          <ChevronRight size={11} />
        </button>
      </div>

      {offline ? (
        <p className="text-[11px] text-stone-400 dark:text-slate-500 py-1">
          Offline — playing with local best score.
        </p>
      ) : entries.length === 0 ? (
        <p className="text-[11px] text-stone-400 dark:text-slate-500 py-1">
          No cloud scores yet for this mode.
        </p>
      ) : (
        <div className="space-y-1.5">
          {entries.slice(0, 3).map((entry) => (
            <div
              key={`${entry.rank}-${entry.displayName}`}
              className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[11px] ${
                entry.isCurrentUser
                  ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 font-bold'
                  : 'bg-stone-100/75 dark:bg-slate-800/60 text-stone-700 dark:text-slate-300'
              }`}
            >
              <span className="truncate">
                <span className="font-black mr-1">#{entry.rank}</span>
                {entry.displayName}
              </span>
              <span className="font-extrabold tabular-nums shrink-0">
                {entry.bestScore.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
