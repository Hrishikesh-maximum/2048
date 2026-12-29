import React from 'react';
import { BrickWall, Trophy } from 'lucide-react';
import type { GridSize, SpawnMode } from '../types/game';
import type { LeaderboardEntry } from '../types/auth';
import type { ThemeId } from '../types/settings';
import { getTileStyle } from '../utils/tileColors';
import { SkeletonLeaderboardRows } from './Skeleton';

export type PreviewPreset = 'progressive' | 'fibonacci' | 'maze';

const SHOWCASE_PRESETS: Record<
  PreviewPreset,
  {
    label: string;
    spawnMode: SpawnMode;
    cells: Array<number | 'wall' | null>;
  }
> = {
  progressive: {
    label: 'Modern',
    spawnMode: 'progressive',
    cells: [
      2048, 1024, 512, 256,
      16, 32, 64, 128,
      8, 4, 2, null,
      4, 2, null, null,
    ],
  },
  fibonacci: {
    label: 'Fibonacci',
    spawnMode: 'fibonacci',
    cells: [
      2584, 1597, 987, 610,
      55, 89, 144, 377,
      34, 21, 13, 8,
      5, 3, 2, 1,
    ],
  },
  maze: {
    label: 'Maze',
    spawnMode: 'maze',
    cells: [
      1024, 512, 256, 64,
      16, 'wall', 32, 16,
      8, 4, 'wall', 8,
      2, null, 4, 2,
    ],
  },
};

interface AuthShowcasePanelProps {
  previewPreset: PreviewPreset;
  onChangePreset: (preset: PreviewPreset) => void;
  previewGrid: GridSize;
  onChangeGrid: (size: GridSize) => void;
  leaderboard: LeaderboardEntry[];
  loadingBoard: boolean;
  dbOffline: boolean;
  isDarkTheme: boolean;
  themeId?: ThemeId;
}

export const AuthShowcasePanel: React.FC<AuthShowcasePanelProps> = ({
  previewPreset,
  onChangePreset,
  previewGrid,
  onChangeGrid,
  leaderboard,
  loadingBoard,
  dbOffline,
  isDarkTheme,
  themeId,
}) => {
  const activeShowcase = SHOWCASE_PRESETS[previewPreset];

  return (
    <div className="order-2 md:order-1 flex flex-col gap-4">
      <section className="surface-soft-gradient rounded-2xl p-5">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_184px] gap-5 items-center">
          <div className="flex flex-col justify-between gap-3">
            <div>
              <h2
                className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                Slide tiles, build runs, beat the board
              </h2>
              <p
                className="text-xs leading-relaxed mt-2 max-w-[44ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Play 4×4, 5×5, and 6×6 grids across Modern, Classic, Fibonacci, Arcade, Blitz, Maze, and Daily seeds.
              </p>
              <blockquote
                className="hang-quote text-xs leading-relaxed mt-2.5 italic"
                style={{ color: 'var(--text-muted)' }}
              >
                “Keep your highest block anchored in a corner and build chains cleanly into it.”
              </blockquote>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {(['progressive', 'fibonacci', 'maze'] as PreviewPreset[]).map((key) => {
                const active = previewPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangePreset(key)}
                    className="h-9 sm:h-7 px-3 sm:px-2.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--text-primary)',
                            color: 'var(--bg-page)',
                            boxShadow: 'var(--shadow-colored)',
                          }
                        : {
                            backgroundColor: 'var(--surface-raised)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {SHOWCASE_PRESETS[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            aria-label={`${activeShowcase.label} mode board preview`}
            className="w-[184px] h-[184px] mx-auto sm:mx-0 shrink-0 rounded-2xl p-2 grid grid-cols-4 grid-rows-4 gap-1.5 select-none overflow-hidden"
            style={{
              backgroundColor: 'var(--board-bg)',
              border: '1px solid var(--border-hairline)',
              boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.14)',
            }}
          >
            {activeShowcase.cells.map((cell, idx) => {
              if (cell === null) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="rounded-md"
                    style={{ backgroundColor: 'var(--cell-bg)' }}
                  />
                );
              }
              if (cell === 'wall') {
                return (
                  <div
                    key={`wall-${idx}`}
                    className="rounded-md flex items-center justify-center"
                    style={{
                      backgroundColor: isDarkTheme
                        ? 'rgba(15, 23, 42, 0.85)'
                        : 'rgba(68, 64, 60, 0.82)',
                      color: isDarkTheme
                        ? 'rgba(148, 163, 184, 0.7)'
                        : 'rgba(231, 229, 228, 0.75)',
                    }}
                  >
                    <BrickWall size={13} strokeWidth={1.6} />
                  </div>
                );
              }

              const swatch = getTileStyle(
                cell,
                isDarkTheme,
                4,
                themeId,
                false,
                activeShowcase.spawnMode === 'fibonacci' ? 'fibonacci' : 'progressive'
              );
              const digits = String(cell).length;
              const fontSizeClass =
                digits >= 4 ? 'text-[11px] tracking-tight' : 'text-xs';

              return (
                <div
                  key={`${previewPreset}-${idx}-${cell}`}
                  className={`rounded-md font-bold slashed-zero-nums flex items-center justify-center ${fontSizeClass}`}
                  style={{
                    background: swatch.background,
                    color: swatch.color,
                  }}
                >
                  {cell}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="surface-card rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Trophy size={16} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
            <div>
              <h2
                className="text-sm font-semibold leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Live highscores
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Top {previewGrid}×{previewGrid} signed-in runs
              </p>
            </div>
          </div>

          <div className="surface-raised inline-flex p-0.5 rounded-lg">
            {([4, 5, 6] as GridSize[]).map((size) => {
              const active = previewGrid === size;
              return (
                <button
                  key={size}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeGrid(size)}
                  className="px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-page)',
                        }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  {size}×{size}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {loadingBoard ? (
            <div>
              <span role="status" className="sr-only">
                Loading highscores
              </span>
              <SkeletonLeaderboardRows rows={4} />
            </div>
          ) : dbOffline ? (
            <div className="surface-subtle rounded-xl p-3.5 text-left space-y-1">
              <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                Leaderboard offline
              </p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Play as Guest to save scores, replays, and achievements locally in this browser.
              </p>
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="surface-subtle rounded-xl p-3.5 text-left space-y-1">
              <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                No {previewGrid}×{previewGrid} scores recorded yet
              </p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Sign in and finish a game to claim the top rank.
              </p>
            </div>
          ) : (
            leaderboard.slice(0, 4).map((entry) => {
              const peakStyle = getTileStyle(entry.biggestTile, isDarkTheme, 4, themeId);
              return (
                <div
                  key={`${entry.rank}-${entry.displayName}`}
                  className="surface-subtle flex items-center justify-between gap-3 h-11 px-3 rounded-xl"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-6 text-center font-mono text-xs font-semibold slashed-zero-nums shrink-0"
                      style={{
                        color: entry.rank === 1 ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      #{entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-xs font-semibold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {entry.displayName}
                      </p>
                      <p className="text-[11px] slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                        {entry.moves} moves
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className="text-xs font-mono font-semibold slashed-zero-nums"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {entry.bestScore.toLocaleString()}
                    </span>
                    <span
                      className="min-w-[38px] h-6 px-1.5 rounded-md text-[11px] font-bold slashed-zero-nums inline-flex items-center justify-center"
                      style={{
                        background: peakStyle.background,
                        color: peakStyle.color,
                      }}
                      title={`Peak tile ${entry.biggestTile}`}
                    >
                      {entry.biggestTile}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
