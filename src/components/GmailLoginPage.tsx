import React, { useState, useEffect } from 'react';
import { Mail, User, Trophy, ArrowRight, Sun, Moon, Sparkles, ShieldCheck, Settings } from 'lucide-react';
import type { GridSize } from '../types/game';
import type { AuthUser, LeaderboardEntry, UserBestScores } from '../types/auth';
import { fetchLeaderboard, loginWithGmail } from '../utils/api';

interface GmailLoginPageProps {
  isDarkTheme: boolean;
  ambientGlowEnabled?: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onLoginSuccess: (user: AuthUser, bestScores: UserBestScores) => void;
  onPlayAsGuest: () => void;
}

export const GmailLoginPage: React.FC<GmailLoginPageProps> = ({
  isDarkTheme,
  ambientGlowEnabled = true,
  onToggleTheme,
  onOpenSettings,
  onLoginSuccess,
  onPlayAsGuest,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [previewGrid, setPreviewGrid] = useState<GridSize>(4);
  const [boardState, setBoardState] = useState<{
    loadedGrid: GridSize | null;
    entries: LeaderboardEntry[];
    offline: boolean;
  }>({
    loadedGrid: null,
    entries: [],
    offline: false,
  });

  useEffect(() => {
    let cancelled = false;
    fetchLeaderboard(previewGrid).then((res) => {
      if (cancelled) return;
      setBoardState({
        loadedGrid: previewGrid,
        entries: res.leaderboard || [],
        offline: Boolean(res.offline),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [previewGrid]);

  const loadingBoard = boardState.loadedGrid !== previewGrid;
  const leaderboard = boardState.entries;
  const dbOffline = boardState.offline;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = email.trim().toLowerCase();
    const gmailRegex = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@gmail\.com$/;
    if (!gmailRegex.test(normalized) || normalized.includes('..')) {
      setError('Please enter a valid Gmail address (e.g., player@gmail.com).');
      return;
    }

    const effectiveName = displayName.trim() || normalized.split('@')[0].slice(0, 32);
    if (effectiveName.length < 2 || effectiveName.length > 40) {
      setError('Display name must be between 2 and 40 characters.');
      return;
    }

    setIsSubmitting(true);
    const result = await loginWithGmail(normalized, effectiveName);
    setIsSubmitting(false);

    if (!result.ok || !result.user) {
      setError(result.error || 'Could not sign in. You can still play as Guest.');
      return;
    }

    onLoginSuccess(
      result.user,
      result.bestScores || { best4: 0, biggest4: 2, best6: 0, biggest6: 2 }
    );
  };

  return (
    <div
      className="relative min-h-screen flex flex-col items-center justify-between p-4 sm:p-6 transition-colors duration-300"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Ambient Glow */}
      {ambientGlowEnabled && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div
            className="absolute -top-32 left-1/2 -translate-x-1/2 w-[640px] h-[320px] rounded-full blur-3xl transition-colors duration-300"
            style={{ background: 'var(--ambient-glow)' }}
          />
        </div>
      )}

      {/* Top Bar */}
      <div className="relative z-10 w-full max-w-[780px] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-3xl font-black tracking-tight bg-gradient-to-br from-amber-500 to-orange-500 bg-clip-text text-transparent">
            2048
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 uppercase tracking-wider">
            Highscores Edition
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs transition cursor-pointer"
            aria-label="Toggle theme"
            title={isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDarkTheme ? (
              <Sun size={16} className="text-amber-400" />
            ) : (
              <Moon size={16} className="text-stone-600" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/85 hover:bg-stone-100 dark:bg-slate-800/90 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700/70 shadow-xs text-xs font-bold transition cursor-pointer"
            aria-label="Open Settings & Themes"
            title="Settings & 18 Themes"
          >
            <Settings size={15} />
            <span className="hidden sm:inline">Themes &amp; Settings</span>
          </button>
        </div>
      </div>

      {/* Main Content: Login Form + Live Highscores */}
      <main className="relative z-10 w-full max-w-[780px] my-6 grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        {/* Gmail Login Card */}
        <section className="rounded-3xl p-6 sm:p-7 bg-white/90 dark:bg-slate-900/90 border border-stone-200/90 dark:border-slate-800 shadow-xl backdrop-blur-md flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-md shadow-amber-500/25 mb-4">
              <Mail size={24} />
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-stone-800 dark:text-slate-100 mb-1.5">
              Sign in with Gmail
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 mb-5">
              Enter your Gmail to sync your 4×4 and 6×6 highscores to the leaderboard.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="gmail-input"
                  className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400 mb-1.5"
                >
                  Gmail Address
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-slate-500"
                  />
                  <input
                    id="gmail-input"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@gmail.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/80 border border-stone-200 dark:border-slate-700 text-sm text-stone-800 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="name-input"
                  className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400 mb-1.5"
                >
                  Player Name <span className="font-normal normal-case">(optional)</span>
                </label>
                <div className="relative">
                  <User
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-slate-500"
                  />
                  <input
                    id="name-input"
                    type="text"
                    maxLength={40}
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Shown on leaderboard"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/80 border border-stone-200 dark:border-slate-700 text-sm text-stone-800 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-[0.99] shadow-md shadow-amber-500/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Sparkles size={16} />
                <span>{isSubmitting ? 'Signing in...' : 'Sign In & Play'}</span>
                <ArrowRight size={16} />
              </button>
            </form>
          </div>

          <div className="mt-5 pt-4 border-t border-stone-200/70 dark:border-slate-800 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onPlayAsGuest}
              className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold text-stone-600 dark:text-slate-300 bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Continue as Guest (Save Locally)
            </button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-stone-400 dark:text-slate-500">
              <ShieldCheck size={13} />
              Your Gmail is kept private and never shown on the leaderboard.
            </p>
          </div>
        </section>

        {/* Live Highscores Leaderboard Preview */}
        <section className="rounded-3xl p-6 sm:p-7 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-xl backdrop-blur-md flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Trophy size={18} />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-stone-800 dark:text-slate-100 leading-tight">
                  Highscores
                </h2>
                <p className="text-[11px] text-stone-400 dark:text-slate-500">
                  Top Gmail Players
                </p>
              </div>
            </div>

            <div className="inline-flex p-0.5 rounded-lg bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700">
              {([4, 6] as GridSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPreviewGrid(size)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    previewGrid === size
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                  }`}
                >
                  {size}×{size}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-2">
            {loadingBoard ? (
              <div className="flex-1 flex items-center justify-center text-xs text-stone-400 dark:text-slate-500 py-8">
                Loading highscores...
              </div>
            ) : dbOffline ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/60 dark:border-slate-700/50">
                <p className="text-xs font-semibold text-stone-600 dark:text-slate-300 mb-1">
                  Database Leaderboard Offline
                </p>
                <p className="text-[11px] text-stone-400 dark:text-slate-500">
                  Configure MySQL environment variables to enable live global highscores, or continue as Guest.
                </p>
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/60 dark:border-slate-700/50">
                <p className="text-xs font-semibold text-stone-600 dark:text-slate-300 mb-1">
                  No {previewGrid}×{previewGrid} scores yet!
                </p>
                <p className="text-[11px] text-stone-400 dark:text-slate-500">
                  Sign in with your Gmail to claim the #1 spot.
                </p>
              </div>
            ) : (
              leaderboard.slice(0, 6).map((entry) => (
                <div
                  key={`${entry.rank}-${entry.displayName}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50/90 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/50"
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
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-stone-800 dark:text-slate-100 truncate">
                        {entry.displayName}
                      </p>
                      <p className="text-[10px] text-stone-400 dark:text-slate-500">
                        {entry.moves} moves
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-xs font-black tabular-nums text-amber-600 dark:text-amber-400">
                      {entry.bestScore.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-semibold text-stone-400 dark:text-slate-500">
                      Max {entry.biggestTile}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      <div aria-hidden="true" />
    </div>
  );
};
