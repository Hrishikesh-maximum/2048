import React, { useEffect, useState } from 'react';
import { Trophy, X, Crown, Mail } from 'lucide-react';
import type { GridSize } from '../types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode } from '../types/auth';
import { fetchLeaderboard } from '../utils/api';
import { getTodayDateKey } from '../utils/gameLogic';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialGridSize: GridSize;
  initialMode: LeaderboardMode;
  user: AuthUser | null;
  onOpenLogin: () => void;
}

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

  const dailyDate = getTodayDateKey();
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

  if (!isOpen) return null;

  const loading = boardState.loadedKey !== currentKey;
  const entries = boardState.entries;
  const offline = boardState.offline;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-stone-200 dark:border-slate-800 animate-modal-card max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-stone-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Trophy size={18} />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-stone-800 dark:text-slate-100 leading-tight">
                Global Highscores
              </h3>
              <p className="text-[11px] text-stone-400 dark:text-slate-500">
                {selectedMode === 'daily'
                  ? `Daily Challenge • ${dailyDate}`
                  : `${selectedMode === 'classic' ? 'Classic' : 'Progressive'} • ${effectiveGrid}×${effectiveGrid}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close highscores"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700 mb-2.5">
          {(['progressive', 'classic', 'daily'] as LeaderboardMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSelectedMode(mode)}
              className={`py-1 rounded-lg text-xs font-bold capitalize transition cursor-pointer ${
                selectedMode === mode
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {/* Grid Tabs (hidden in Daily mode since Daily is 4x4) */}
        <div className="flex items-center justify-between gap-2 mb-3">
          {selectedMode !== 'daily' ? (
            <div className="inline-flex p-0.5 rounded-lg bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700">
              {([4, 6] as GridSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedGrid(size)}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    selectedGrid === size
                      ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-300 shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                  }`}
                >
                  {size}×{size} Board
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[11px] font-semibold text-stone-500 dark:text-slate-400">
              Today&apos;s Seeded 4×4 Board
            </span>
          )}

          {!user && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLogin();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition cursor-pointer"
            >
              <Mail size={12} />
              Sign In
            </button>
          )}
        </div>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {loading ? (
            <div className="py-10 text-center text-xs text-stone-400 dark:text-slate-500">
              Loading leaderboard...
            </div>
          ) : offline ? (
            <div className="py-8 px-4 text-center rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/60 dark:border-slate-700/50">
              <p className="text-xs font-semibold text-stone-600 dark:text-slate-300 mb-1">
                Leaderboard unavailable right now
              </p>
              <p className="text-[11px] text-stone-400 dark:text-slate-500">
                Your scores are still safely stored locally on this device.
              </p>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-400 dark:text-slate-500">
              No scores recorded for this mode yet. Be the first!
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={`${entry.rank}-${entry.displayName}`}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                  entry.isCurrentUser
                    ? 'bg-amber-500/10 border-amber-500/40'
                    : 'bg-stone-50 dark:bg-slate-800/55 border-stone-200/60 dark:border-slate-700/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                      entry.rank === 1
                        ? 'bg-amber-400/25 text-amber-600 dark:text-amber-300'
                        : entry.rank === 2
                        ? 'bg-stone-300/40 text-stone-600 dark:text-slate-300'
                        : entry.rank === 3
                        ? 'bg-orange-400/20 text-orange-600 dark:text-orange-300'
                        : 'bg-stone-200/70 dark:bg-slate-700 text-stone-500 dark:text-slate-400'
                    }`}
                  >
                    {entry.rank === 1 ? <Crown size={12} /> : entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-800 dark:text-slate-100 truncate">
                      {entry.displayName}{' '}
                      {entry.isCurrentUser && (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          (You)
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] text-stone-400 dark:text-slate-500 truncate">
                      {entry.moves} moves
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-black tabular-nums text-amber-600 dark:text-amber-400">
                    {entry.bestScore.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-semibold text-stone-400 dark:text-slate-500">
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
