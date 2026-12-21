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
      ? 'Daily top'
      : mode === 'classic'
      ? `Classic ${gridSize}×${gridSize}`
      : `Top ${gridSize}×${gridSize}`;

  return (
    <section
      aria-label="Top highscores"
      className="surface-card w-full rounded-2xl p-3.5"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5">
          <Trophy size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="inline-flex items-center gap-0.5 text-xs font-medium hover:underline cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>View all</span>
          <ChevronRight size={13} strokeWidth={1.6} />
        </button>
      </div>

      {offline ? (
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Offline — scores stay saved locally in your browser.
        </p>
      ) : entries.length === 0 ? (
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          No cloud scores recorded for this board yet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {entries.slice(0, 3).map((entry) => (
            <div
              key={`${entry.rank}-${entry.displayName}`}
              className="flex items-center justify-between gap-2 h-8 px-2.5 rounded-lg text-xs"
              style={{
                backgroundColor: entry.isCurrentUser
                  ? 'var(--surface-raised)'
                  : 'var(--surface-subtle)',
                border: entry.isCurrentUser
                  ? '1px solid var(--accent)'
                  : '1px solid var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="truncate font-medium">
                <span
                  className="font-mono mr-1.5 tabular-nums"
                  style={{ color: entry.rank === 1 ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  #{entry.rank}
                </span>
                {entry.displayName}
              </span>
              <span className="font-mono font-semibold tabular-nums shrink-0">
                {entry.bestScore.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
