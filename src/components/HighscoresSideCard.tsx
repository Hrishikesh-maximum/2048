import React from 'react';
import { Trophy, ChevronRight } from 'lucide-react';
import type { GridSize } from '../types/game';
import type { LeaderboardEntry, LeaderboardMode } from '../types/auth';

interface HighscoresSideCardProps {
  entries: LeaderboardEntry[];
  gridSize: GridSize;
  mode: LeaderboardMode;
  offline: boolean;
  isLocalOnlyMode?: boolean;
  activeModeLabel?: string;
  onOpenLeaderboard: () => void;
}

const MODE_TITLES: Record<LeaderboardMode, string> = {
  progressive: 'Modern',
  classic: 'Classic',
  daily: 'Daily top',
  fibonacci: 'Fibonacci',
  arcade: 'Arcade',
  blitz: 'Blitz',
  maze: 'Maze',
};

export const HighscoresSideCard: React.FC<HighscoresSideCardProps> = ({
  entries,
  gridSize,
  mode,
  offline,
  isLocalOnlyMode = false,
  activeModeLabel,
  onOpenLeaderboard,
}) => {
  const title = mode === 'daily' ? 'Daily top' : `${MODE_TITLES[mode] ?? 'Modern'} ${gridSize}×${gridSize}`;

  return (
    <section
      aria-label="Top highscores"
      className="surface-card w-full rounded-2xl p-3.5"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Trophy size={14} strokeWidth={1.6} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
          <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="inline-flex items-center gap-0.5 min-h-10 sm:min-h-0 px-2 -mr-2 sm:px-0 sm:mr-0 text-xs font-medium hover:underline cursor-pointer shrink-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>View all</span>
          <ChevronRight size={13} strokeWidth={1.6} />
        </button>
      </div>

      {isLocalOnlyMode && activeModeLabel && (
        <p className="text-[11px] mb-2 leading-snug" style={{ color: 'var(--text-muted)' }}>
          {activeModeLabel} runs stay private · Standard modes sync to global ranks.
        </p>
      )}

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
