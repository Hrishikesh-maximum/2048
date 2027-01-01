import React, { useEffect, useRef, useState } from 'react';
import { Trophy, X, Crown, Mail, ChevronDown, ChevronUp, Medal } from 'lucide-react';
import type { GridSize } from '../types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode } from '../types/auth';
import { fetchLeaderboard } from '../utils/api';
import { getTodayDateKey } from '../utils/gameLogic';
import { useDialogA11y } from '../utils/dialogA11y';
import { useScrolledPast, useSwipeBack, useSwipeTabs } from '../hooks/useUiGestures';
import { SkeletonLeaderboardRows } from './Skeleton';

function getYesterdayUtcDateKey(todayUtc: string): string {
  const todayMs = Date.parse(`${todayUtc}T00:00:00Z`);
  if (!Number.isFinite(todayMs)) {
    return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  }
  return new Date(todayMs - 86_400_000).toISOString().slice(0, 10);
}

function formatDuration(secs: number): string {
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialGridSize: GridSize;
  initialMode: LeaderboardMode;
  user: AuthUser | null;
  onOpenLogin: () => void;
}

const MODE_TABS: Array<{ id: LeaderboardMode; label: string }> = [
  { id: 'progressive', label: 'Modern' },
  { id: 'classic', label: 'Classic' },
  { id: 'daily', label: 'Daily' },
  { id: 'fibonacci', label: 'Fibonacci' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'maze', label: 'Maze' },
];

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  initialGridSize,
  initialMode,
  user,
  onOpenLogin,
}) => {
  const [selectedGrid, setSelectedGrid] = useState<GridSize>(initialGridSize);
  const [selectedMode, setSelectedMode] = useState<LeaderboardMode>(initialMode);
  const [boardState, setBoardState] = useState<{
    loadedKey: string | null;
    entries: LeaderboardEntry[];
    offline: boolean;
  }>({
    loadedKey: null,
    entries: [],
    offline: false,
  });
  const [yesterdayExpanded, setYesterdayExpanded] = useState(false);
  const [yesterdayState, setYesterdayState] = useState<{
    loadedDate: string | null;
    entries: LeaderboardEntry[];
    offline: boolean;
  }>({
    loadedDate: null,
    entries: [],
    offline: false,
  });
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isScrolled = useScrolledPast(10, listRef);

  useDialogA11y(isOpen, dialogRef);

  const gridSwipeHandlers = useSwipeTabs({
    tabs: ['4', '5', '6'] as const,
    activeTab: String(selectedGrid) as '4' | '5' | '6',
    onSelectTab: (next) => setSelectedGrid(Number(next) as GridSize),
    enabled: isOpen && selectedMode !== 'daily',
  });

  useSwipeBack({
    enabled: isOpen,
    onBack: onClose,
    hasPreviousTab: selectedMode !== 'daily' && selectedGrid !== 4,
    containerRef: dialogRef,
  });

  const dailyDate = getTodayDateKey();
  const yesterdayUtc = getYesterdayUtcDateKey(dailyDate);
  const effectiveGrid: GridSize = selectedMode === 'daily' ? 4 : selectedGrid;
  const currentKey = `${effectiveGrid}:${selectedMode}:${selectedMode === 'daily' ? dailyDate : ''}`;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchLeaderboard(effectiveGrid, selectedMode, dailyDate).then((res) => {
      if (cancelled) return;
      setBoardState({
        loadedKey: currentKey,
        entries: res.leaderboard || [],
        offline: Boolean(res.offline),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, effectiveGrid, selectedMode, dailyDate, currentKey]);

  useEffect(() => {
    if (!isOpen || selectedMode !== 'daily' || !yesterdayExpanded) return;
    if (yesterdayState.loadedDate === yesterdayUtc) return;
    let cancelled = false;
    fetchLeaderboard(4, 'daily', yesterdayUtc).then((res) => {
      if (cancelled) return;
      setYesterdayState({
        loadedDate: yesterdayUtc,
        entries: (res.leaderboard || []).slice(0, 3),
        offline: Boolean(res.offline) || !res.ok,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedMode, yesterdayExpanded, yesterdayUtc, yesterdayState.loadedDate]);

  if (!isOpen) return null;

  const loading = boardState.loadedKey !== currentKey;
  const entries = boardState.entries;
  const offline = boardState.offline;
  const yesterdayLoading = yesterdayExpanded && yesterdayState.loadedDate !== yesterdayUtc;

  const handleToggleYesterday = () => {
    const next = !yesterdayExpanded;
    setYesterdayExpanded(next);
    if (next && yesterdayState.offline) {
      setYesterdayState({ loadedDate: null, entries: [], offline: false });
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-modal-backdrop"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-md rounded-2xl p-4 sm:p-6 animate-modal-card max-h-[88dvh] flex flex-col"
        style={{ boxShadow: 'var(--modal-shadow)' }}
      >
        <div
          className={`flex items-center justify-between transition-[color,opacity] duration-200 ${
            isScrolled ? 'pb-2 mb-2' : 'pb-3 mb-3'
          }`}
          style={{ borderBottom: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Trophy size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-base font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                Global Highscores
              </h3>
              {!isScrolled && (
                <p className="text-xs slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                  {selectedMode === 'daily'
                    ? `Daily challenge · ${dailyDate}`
                    : `${MODE_TABS.find((t) => t.id === selectedMode)?.label ?? selectedMode} · ${effectiveGrid}×${effectiveGrid}`}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-9 sm:h-9 min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close highscores"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="surface-raised flex flex-wrap gap-1 p-1 rounded-lg mb-3">
          {MODE_TABS.map(({ id, label }) => {
            const active = selectedMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedMode(id)}
                className="flex-1 min-w-[72px] min-h-11 sm:min-h-0 py-1.5 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-page)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Grid Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          {selectedMode !== 'daily' ? (
            <div className="surface-raised inline-flex p-1 rounded-lg max-w-full">
              {([4, 5, 6] as GridSize[]).map((size) => {
                const active = selectedGrid === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedGrid(size)}
                    className="px-2 sm:px-3 min-h-11 sm:min-h-0 py-1 rounded-md text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors cursor-pointer"
                    style={
                      active
                        ? { backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    {size}×{size} Board
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs font-medium slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
              Seeded 4×4 daily board
            </span>
          )}

          {!user && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLogin();
              }}
              className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-0 sm:h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 transition-opacity cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Mail size={14} strokeWidth={1.5} />
              <span>Sign In</span>
            </button>
          )}
        </div>

        {/* Entries List (swipe left/right to change board size) */}
        <div
          ref={listRef}
          {...gridSwipeHandlers}
          className="flex-1 overflow-y-auto space-y-2 pr-1"
        >
          {selectedMode === 'daily' && (
            <section
              aria-label="Yesterday's Daily Podium"
              className="surface-subtle rounded-xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={yesterdayExpanded}
                aria-controls="yesterday-daily-podium"
                onClick={handleToggleYesterday}
                className="w-full min-h-11 sm:min-h-9 px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Medal size={14} strokeWidth={1.5} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
                  <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    Yesterday&apos;s Top 3
                  </span>
                  <span
                    className="text-xs font-mono slashed-zero-nums shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {yesterdayUtc}
                  </span>
                </span>
                <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {yesterdayExpanded ? <ChevronUp size={16} strokeWidth={1.5} /> : <ChevronDown size={16} strokeWidth={1.5} />}
                </span>
              </button>

              {yesterdayExpanded && (
                <div
                  id="yesterday-daily-podium"
                  className="px-3 pb-3 pt-2 space-y-2 animate-tab-panel"
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  {yesterdayLoading ? (
                    <div className="animate-fade-together">
                      <span role="status" className="sr-only">
                        Loading yesterday&apos;s top 3
                      </span>
                      <SkeletonLeaderboardRows rows={3} />
                    </div>
                  ) : yesterdayState.offline ? (
                    <div className="py-2 text-center space-y-1">
                      <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                        Yesterday&apos;s podium unavailable right now
                      </p>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Check your connection to view archived Daily results
                      </p>
                    </div>
                  ) : yesterdayState.entries.length === 0 ? (
                    <p className="py-2 text-center text-xs slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                      No scores recorded for {yesterdayUtc} yet
                    </p>
                  ) : (
                    yesterdayState.entries.slice(0, 3).map((entry) => (
                      <div
                        key={`yesterday-${entry.rank}-${entry.displayName}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg"
                        style={{
                          background: entry.isCurrentUser ? 'var(--soft-gradient)' : 'var(--surface-raised)',
                          border: entry.isCurrentUser
                            ? '1px solid var(--accent)'
                            : '1px solid var(--border-hairline)',
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-6 rounded-md font-mono text-xs font-semibold slashed-zero-nums flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--surface-card)',
                              color: entry.rank === 1 ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            {entry.rank === 1 ? (
                              <>
                                <Crown size={14} strokeWidth={1.5} aria-hidden="true" />
                                <span className="sr-only">1</span>
                              </>
                            ) : (
                              entry.rank
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                              {entry.displayName}{' '}
                              {entry.isCurrentUser && (
                                <span className="text-xs" style={{ color: 'var(--accent)' }}>
                                  (You)
                                </span>
                              )}
                            </p>
                            <p className="text-xs slashed-zero-nums truncate" style={{ color: 'var(--text-muted)' }}>
                              {entry.moves.toLocaleString()} moves · Tile {entry.biggestTile}
                            </p>
                          </div>
                        </div>

                        <span
                          className="text-xs font-mono font-semibold slashed-zero-nums shrink-0"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {entry.bestScore.toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}

          {loading ? (
            <div className="animate-fade-together">
              <span role="status" className="sr-only">
                Loading leaderboard
              </span>
              <SkeletonLeaderboardRows rows={5} />
            </div>
          ) : offline ? (
            <div className="surface-subtle py-6 px-4 text-center rounded-xl space-y-1">
              <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                Leaderboard unavailable right now
              </p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Your scores remain saved locally on this device
              </p>
            </div>
          ) : entries.length === 0 ? (
            <div className="surface-subtle py-6 px-4 text-center rounded-xl text-xs" style={{ color: 'var(--text-muted)' }}>
              No scores recorded for this mode yet
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={`${entry.rank}-${entry.displayName}`}
                className="flex items-center justify-between gap-2 px-3 py-3 rounded-xl animate-tab-panel"
                style={{
                  background: entry.isCurrentUser ? 'var(--soft-gradient)' : 'var(--surface-subtle)',
                  border: entry.isCurrentUser
                    ? '1px solid var(--accent)'
                    : '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-6 h-6 rounded-md font-mono text-xs font-semibold slashed-zero-nums flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--surface-raised)',
                      color: entry.rank === 1 ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {entry.rank === 1 ? <Crown size={14} strokeWidth={1.5} /> : entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {entry.displayName}{' '}
                      {entry.isCurrentUser && (
                        <span className="text-xs" style={{ color: 'var(--accent)' }}>
                          (You)
                        </span>
                      )}
                    </p>
                    <p className="text-xs slashed-zero-nums truncate" style={{ color: 'var(--text-muted)' }}>
                      {entry.moves.toLocaleString()} moves
                      {selectedMode === 'blitz' && typeof entry.durationSeconds === 'number'
                        ? ` · ${formatDuration(entry.durationSeconds)}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-mono font-semibold slashed-zero-nums" style={{ color: 'var(--text-primary)' }}>
                    {entry.bestScore.toLocaleString()}
                  </p>
                  <p className="text-xs slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                    Tile {entry.biggestTile}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
