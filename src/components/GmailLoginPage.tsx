import React, { useEffect, useState } from 'react';
import {
  Mail,
  Trophy,
  ArrowRight,
  User,
  ShieldCheck,
  Sun,
  Moon,
  Settings,
} from 'lucide-react';
import type { GridSize } from '../types/game';
import type { AuthUser, LeaderboardEntry, UserBestScores } from '../types/auth';
import { fetchLeaderboard, loginWithGmail } from '../utils/api';

interface GmailLoginPageProps {
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onLoginSuccess: (user: AuthUser, bestScores: UserBestScores) => void;
  onPlayAsGuest: () => void;
}

export const GmailLoginPage: React.FC<GmailLoginPageProps> = ({
  isDarkTheme,
  onToggleTheme,
  onOpenSettings,
  onLoginSuccess,
  onPlayAsGuest,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewGrid, setPreviewGrid] = useState<GridSize>(4);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [dbOffline, setDbOffline] = useState(false);

  useEffect(() => {
    let active = true;
    fetchLeaderboard(previewGrid).then((res) => {
      if (!active) return;
      setLeaderboard(res.leaderboard || []);
      setDbOffline(Boolean(res.offline));
      setLoadingBoard(false);
    });
    return () => {
      active = false;
    };
  }, [previewGrid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = email.trim().toLowerCase();
    const gmailRegex = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@gmail\.com$/;
    if (!gmailRegex.test(normalized) || normalized.includes('..')) {
      setError('Enter a valid Gmail address (for example player@gmail.com).');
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
      setError(result.error || 'Could not sign in. You can continue playing locally as Guest.');
      return;
    }

    onLoginSuccess(
      result.user,
      result.bestScores || { best4: 0, biggest4: 2, best6: 0, biggest6: 2 }
    );
  };

  return (
    <div
      className="relative min-h-screen flex flex-col items-center justify-between p-4 sm:p-6 transition-colors duration-200"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Top Bar */}
      <header className="w-full max-w-[820px] flex items-center justify-between h-12">
        <div className="flex items-baseline gap-2.5">
          <span
            className="text-2xl font-semibold tracking-tight leading-none"
            style={{ color: 'var(--text-primary)' }}
          >
            2048
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Leaderboard &amp; cloud profile
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="surface-card inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] transition-colors duration-150 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Toggle theme"
            title={isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDarkTheme ? (
              <Sun size={15} strokeWidth={1.6} />
            ) : (
              <Moon size={15} strokeWidth={1.6} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="surface-card inline-flex items-center gap-2 h-9 px-3 rounded-lg hover:bg-[var(--surface-raised)] active:scale-[0.98] text-xs font-medium transition-colors duration-150 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
            aria-label="Open Settings & Themes"
            title="Settings & 18 Themes"
          >
            <Settings size={15} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* Main Content: Login Card + Leaderboard Card */}
      <main className="w-full max-w-[820px] my-6 grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-6 items-start">
        {/* Gmail Login Card */}
        <section className="surface-card rounded-2xl p-6 sm:p-7 flex flex-col">
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Mail size={18} strokeWidth={1.6} />
            </div>
            <div>
              <h1
                className="text-xl sm:text-2xl font-semibold tracking-tight leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Sign in with Gmail
              </h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Sync scores, badges, and settings across devices
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="gmail-input"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Gmail address
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  strokeWidth={1.6}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  id="gmail-input"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@gmail.com"
                  className="surface-raised w-full h-10 pl-9 pr-3 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="name-input"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Player name <span style={{ color: 'var(--text-muted)' }}>(optional)</span>
              </label>
              <div className="relative">
                <User
                  size={15}
                  strokeWidth={1.6}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  id="name-input"
                  type="text"
                  maxLength={40}
                  autoComplete="nickname"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Leaderboard display name"
                  className="surface-raised w-full h-10 pl-9 pr-3 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-600 dark:text-red-400"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 px-4 rounded-lg font-medium text-sm hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              <span>{isSubmitting ? 'Signing in' : 'Sign in and play'}</span>
              <ArrowRight size={15} strokeWidth={1.75} />
            </button>
          </form>

          <div
            className="mt-5 pt-4 flex flex-col gap-3"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={onPlayAsGuest}
              className="surface-raised w-full h-10 px-4 rounded-lg text-xs sm:text-sm font-medium hover:opacity-85 active:scale-[0.98] transition-opacity duration-150 cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              Continue as Guest
            </button>
            <p
              className="flex items-center justify-center gap-1.5 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <ShieldCheck size={14} strokeWidth={1.6} className="shrink-0" />
              <span>Your Gmail stays private and never appears on public boards</span>
            </p>
          </div>
        </section>

        {/* Live Highscores Leaderboard Card */}
        <section className="surface-card rounded-2xl p-6 sm:p-7 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Trophy size={16} strokeWidth={1.6} />
              </div>
              <div>
                <h2
                  className="text-base font-semibold leading-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Highscores
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Top signed-in players
                </p>
              </div>
            </div>

            <div className="surface-raised inline-flex p-0.5 rounded-lg">
              {([4, 6] as GridSize[]).map((size) => {
                const active = previewGrid === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setPreviewGrid(size)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer"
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
              <div
                className="py-6 text-center text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                Loading highscores
              </div>
            ) : dbOffline ? (
              <div className="surface-subtle rounded-xl p-4 text-left space-y-1.5">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  Leaderboard offline
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  MySQL environment variables are not configured on this server. Play as Guest to save highscores and replays locally.
                </p>
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="surface-subtle rounded-xl p-4 text-left space-y-1.5">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  No {previewGrid}×{previewGrid} scores recorded yet
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Sign in with Gmail and finish a game to claim the first rank.
                </p>
              </div>
            ) : (
              leaderboard.slice(0, 6).map((entry) => (
                <div
                  key={`${entry.rank}-${entry.displayName}`}
                  className="surface-subtle flex items-center justify-between gap-2 h-11 px-3 rounded-xl"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-6 h-6 rounded-md font-mono text-xs font-semibold tabular-nums flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        color: entry.rank === 1 ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-xs font-medium truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {entry.displayName}
                      </p>
                      <p
                        className="text-[11px] tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {entry.moves} moves
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className="text-xs font-mono font-semibold tabular-nums"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {entry.bestScore.toLocaleString()}
                    </p>
                    <p
                      className="text-[11px] tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Max {entry.biggestTile}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div
            className="pt-3 flex items-center justify-between text-xs"
            style={{
              borderTop: '1px solid var(--border-hairline)',
              color: 'var(--text-muted)',
            }}
          >
            <span>4×4, 5×5 &amp; 6×6 boards</span>
            <span className="font-mono tabular-nums">7 modes</span>
          </div>
        </section>
      </main>

      <div aria-hidden="true" />
    </div>
  );
};
