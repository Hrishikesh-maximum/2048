import React, { useState } from 'react';
import { BarChart3, X, Trophy, Clock, Crown, Gamepad2, Share2, Check } from 'lucide-react';
import type { GridSize, PlayerStatsMap } from '../types/game';
import { copyShareSummary } from '../utils/share';

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: PlayerStatsMap;
  initialGridSize: GridSize;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  isOpen,
  onClose,
  stats,
  initialGridSize,
}) => {
  const [selectedGrid, setSelectedGrid] = useState<GridSize>(initialGridSize);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const current = stats[selectedGrid];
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
        : 'https://2048-game-soulbeast.vercel.app';
    const text = [
      `📊 My 2048 Stats (${selectedGrid}×${selectedGrid})`,
      `🏆 Best Score: ${current.bestScore.toLocaleString()} | Peak Tile: ${current.biggestTile}`,
      `🎮 Games: ${current.gamesPlayed} | 2048 Wins: ${current.wins2048} (${winRate}%)`,
      `⏱️ Fastest 2048: ${formatDuration(current.fastestWinSeconds)}`,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-stone-200 dark:border-slate-800 animate-modal-card"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <BarChart3 size={18} />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-stone-800 dark:text-slate-100 leading-tight">
                Player Statistics
              </h3>
              <p className="text-[11px] text-stone-400 dark:text-slate-500">
                Lifetime performance across boards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close stats"
          >
            <X size={18} />
          </button>
        </div>

        {/* Grid Tabs */}
        <div className="inline-flex p-0.5 rounded-lg bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700 mb-4">
          {([4, 6] as GridSize[]).map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => setSelectedGrid(size)}
              className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                selectedGrid === size
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
              }`}
            >
              {size}×{size} Board
            </button>
          ))}
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase">
              <Trophy size={11} /> Best Score
            </span>
            <span className="block text-xl font-black text-stone-800 dark:text-slate-100 mt-0.5">
              {current.bestScore.toLocaleString()}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase">
              <Crown size={11} /> Peak Block
            </span>
            <span className="block text-xl font-black text-stone-800 dark:text-slate-100 mt-0.5">
              {current.biggestTile}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="flex items-center gap-1 text-[10px] font-bold text-stone-400 uppercase">
              <Gamepad2 size={11} /> Games Played
            </span>
            <span className="block text-lg font-black text-stone-800 dark:text-slate-100 mt-0.5">
              {current.gamesPlayed}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="text-[10px] font-bold text-stone-400 uppercase block">
              2048 Wins ({winRate}%)
            </span>
            <span className="block text-lg font-black text-stone-800 dark:text-slate-100 mt-0.5">
              {current.wins2048}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="flex items-center gap-1 text-[10px] font-bold text-stone-400 uppercase">
              <Clock size={11} /> Fastest 2048
            </span>
            <span className="block text-lg font-black font-mono text-stone-800 dark:text-slate-100 mt-0.5">
              {formatDuration(current.fastestWinSeconds)}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60">
            <span className="text-[10px] font-bold text-stone-400 uppercase block">
              Avg Score
            </span>
            <span className="block text-lg font-black text-stone-800 dark:text-slate-100 mt-0.5">
              {avgScore.toLocaleString()}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleShareStats}
          className="w-full py-2.5 px-4 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-md active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
        >
          {copied ? <Check size={16} /> : <Share2 size={16} />}
          <span>{copied ? 'Stats Copied to Clipboard!' : 'Share My Stats'}</span>
        </button>
      </div>
    </div>
  );
};
