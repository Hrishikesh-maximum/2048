import React, { useRef, useState } from 'react';
import { BarChart3, X, Trophy, Clock, Crown, Gamepad2, Share2, Check, Film } from 'lucide-react';
import type { BestReplayRecord, GridSize, ModeStats, PlayerStatsMap, SpawnMode } from '../types/game';
import { createEmptyModeStats } from '../hooks/useStats';
import { loadBestReplay } from '../utils/backup';
import { copyShareSummary } from '../utils/share';
import { useDialogA11y } from '../utils/dialogA11y';
import { useScrolledPast, useSwipeBack, useSwipeTabs } from '../hooks/useUiGestures';

type StatsModeFilter = 'all' | SpawnMode;

const STATS_MODE_FILTERS: Array<{ id: StatsModeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'progressive', label: 'Modern' },
  { id: 'classic', label: 'Classic' },
  { id: 'fibonacci', label: 'Fib' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'maze', label: 'Maze' },
];

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: PlayerStatsMap;
  modeStats?: Record<string, ModeStats>;
  initialGridSize: GridSize;
  initialSpawnMode?: StatsModeFilter;
  bestReplay?: BestReplayRecord | null;
  onWatchBestReplay?: (replay?: BestReplayRecord) => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  isOpen,
  onClose,
  stats,
  modeStats = {},
  initialGridSize,
  initialSpawnMode = 'all',
  bestReplay,
  onWatchBestReplay,
}) => {
  const [selectedGrid, setSelectedGrid] = useState<GridSize>(initialGridSize);
  const [selectedMode, setSelectedMode] = useState<StatsModeFilter>(initialSpawnMode);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isScrolled = useScrolledPast(10, dialogRef);

  useDialogA11y(isOpen, dialogRef);

  const gridSwipeHandlers = useSwipeTabs({
    tabs: ['4', '5', '6'] as const,
    activeTab: String(selectedGrid) as '4' | '5' | '6',
    onSelectTab: (next) => setSelectedGrid(Number(next) as GridSize),
    enabled: isOpen,
  });

  useSwipeBack({
    enabled: isOpen,
    onBack: onClose,
    hasPreviousTab: selectedGrid !== 4,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const current =
    selectedMode === 'all'
      ? stats[selectedGrid] ?? createEmptyModeStats()
      : modeStats[`${selectedGrid}:${selectedMode}`] ?? createEmptyModeStats();
  const matchingGlobalReplay =
    bestReplay &&
    bestReplay.gridSize === selectedGrid &&
    bestReplay.spawnMode === selectedMode
      ? bestReplay
      : null;
  const modeBestReplay =
    selectedMode === 'all'
      ? bestReplay ?? null
      : loadBestReplay(selectedGrid, selectedMode) ?? matchingGlobalReplay;
  const avgScore =
    current.gamesPlayed > 0 ? Math.round(current.totalScore / current.gamesPlayed) : 0;
  const winRate =
    current.gamesPlayed > 0 ? Math.round((current.wins2048 / current.gamesPlayed) * 100) : 0;

  const formatDuration = (secs: number | null): string => {
    if (secs === null) return '—';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleShareStats = async () => {
    const url =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://2048-online-leaderboard.vercel.app';
    const text = [
      `2048 Stats (${selectedGrid}×${selectedGrid})`,
      `Best Score: ${current.bestScore.toLocaleString()} | Peak Tile: ${current.biggestTile}`,
      `Games: ${current.gamesPlayed.toLocaleString()} | 2048 Wins: ${current.wins2048.toLocaleString()} (${winRate}%)`,
      `Fastest 2048: ${formatDuration(current.fastestWinSeconds)}`,
      `Play: ${url}`,
    ].join('\n');

    const ok = await copyShareSummary(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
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
        {...gridSwipeHandlers}
        className="surface-card w-full max-w-md rounded-2xl p-4 sm:p-6 animate-modal-card max-h-[90dvh] overflow-y-auto"
        style={{ boxShadow: 'var(--modal-shadow)' }}
      >
        <div
          className={`sticky top-0 z-10 flex items-center justify-between transition-[color,opacity] duration-200 ${
            isScrolled ? 'pb-2 mb-3' : 'pb-3 mb-4'
          }`}
          style={{
            backgroundColor: 'var(--surface-card)',
            borderBottom: '1px solid var(--border-hairline)',
          }}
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
              <BarChart3 size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-base font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                Player Statistics
              </h3>
              {!isScrolled && (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Lifetime performance across boards
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-9 sm:h-9 min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close stats"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Grid Tabs (4x4, 5x5, 6x6) */}
        <div className="surface-raised inline-flex p-1 rounded-lg mb-4">
          {([4, 5, 6] as GridSize[]).map((size) => {
            const active = selectedGrid === size;
            return (
              <button
                key={size}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedGrid(size)}
                className="px-3 min-h-11 sm:min-h-0 sm:h-7 rounded-md text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 cursor-pointer"
                style={
                  active
                    ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {size}×{size} Board
              </button>
            );
          })}
        </div>

        {/* Mode Breakdown Filter */}
        <div className="surface-raised flex flex-wrap gap-1 p-1 rounded-lg mb-4">
          {STATS_MODE_FILTERS.map(({ id, label }) => {
            const active = selectedMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedMode(id)}
                className="px-3 sm:px-2 min-h-11 sm:min-h-0 sm:h-7 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
                style={
                  active
                    ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="surface-soft-gradient p-3 rounded-xl">
            <span className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
              <Trophy size={14} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} /> Best score
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {current.bestScore.toLocaleString()}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl">
            <span className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Crown size={14} strokeWidth={1.5} /> Peak tile
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {current.biggestTile.toLocaleString()}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl">
            <span className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Gamepad2 size={14} strokeWidth={1.5} /> Games played
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {current.gamesPlayed.toLocaleString()}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl">
            <span className="text-xs block slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
              Wins 2048/2584 ({winRate}%)
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {current.wins2048.toLocaleString()}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl">
            <span className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Clock size={14} strokeWidth={1.5} /> Fastest 2048
            </span>
            <span
              className="block text-xl font-semibold font-mono slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {formatDuration(current.fastestWinSeconds)}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl">
            <span className="text-xs block" style={{ color: 'var(--text-muted)' }}>
              Average score
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {avgScore.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Best Replay Hall of Fame Banner */}
        {modeBestReplay && onWatchBestReplay && (
          <div
            className="surface-soft-gradient mb-4 p-3 rounded-xl flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--accent)' }}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {selectedMode !== 'all' && modeBestReplay.spawnMode === selectedMode
                  ? `Best ${STATS_MODE_FILTERS.find((m) => m.id === selectedMode)?.label ?? selectedMode} Run`
                  : 'Best Run Hall of Fame'}
              </p>
              <p className="text-xs truncate mt-1 slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                {modeBestReplay.score.toLocaleString()} pts · Tile {modeBestReplay.biggestTile} ({modeBestReplay.gridSize}×{modeBestReplay.gridSize} {modeBestReplay.spawnMode})
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onWatchBestReplay(modeBestReplay);
              }}
              className="inline-flex items-center gap-2 min-h-11 sm:min-h-0 h-11 sm:h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              <Film size={14} strokeWidth={1.5} />
              <span>Watch</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleShareStats}
          className="w-full min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg font-medium text-sm whitespace-nowrap hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] flex items-center justify-center gap-2 cursor-pointer"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
        >
          {copied ? <Check size={16} strokeWidth={1.5} /> : <Share2 size={16} strokeWidth={1.5} />}
          <span>{copied ? 'Stats copied' : 'Share my stats'}</span>
        </button>
      </div>
    </div>
  );
};
