import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  Trophy,
  ArrowRight,
  User,
  ShieldCheck,
  Sun,
  Moon,
  Settings,
  BrickWall,
} from 'lucide-react';
import type { GridSize, SpawnMode } from '../types/game';
import type { AuthUser, LeaderboardEntry, UserBestScores } from '../types/auth';
import type { ThemeId } from '../types/settings';
import { fetchLeaderboard, loginWithGmail } from '../utils/api';
import { getTileStyle } from '../utils/tileColors';

interface GmailLoginPageProps {
  isDarkTheme: boolean;
  themeId?: ThemeId;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onLoginSuccess: (user: AuthUser, bestScores: UserBestScores) => void;
  onPlayAsGuest: () => void;
}

type PreviewPreset = 'progressive' | 'fibonacci' | 'maze';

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

export const GmailLoginPage: React.FC<GmailLoginPageProps> = ({
  isDarkTheme,
  themeId,
  onToggleTheme,
  onOpenSettings,
  onLoginSuccess,
  onPlayAsGuest,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewPreset, setPreviewPreset] = useState<PreviewPreset>('progressive');
  const [previewGrid, setPreviewGrid] = useState<GridSize>(4);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [dbOffline, setDbOffline] = useState(false);

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
  const isMountedRef = useRef(true);
  const displayNameRef = useRef(displayName);
  const onLoginSuccessRef = useRef(onLoginSuccess);

  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  useEffect(() => {
    onLoginSuccessRef.current = onLoginSuccess;
  }, [onLoginSuccess]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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

  useEffect(() => {
    if (!googleClientId) return;
    let buttonRenderCancelled = false;

    const getGoogleId = () =>
      (
        window as unknown as {
          google?: {
            accounts?: {
              id?: {
                initialize: (cfg: {
                  client_id: string;
                  callback: (resp: { credential?: string }) => void;
                }) => void;
                renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
              };
            };
          };
        }
      ).google?.accounts?.id;

    const initGoogleButton = () => {
      if (buttonRenderCancelled || !googleBtnRef.current) return false;
      const googleId = getGoogleId();
      if (!googleId) return false;

      googleId.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          if (!credential || !isMountedRef.current) return;
          setError(null);
          setIsSubmitting(true);
          const trimmedName = displayNameRef.current.trim();
          const result = await loginWithGmail('', trimmedName || undefined, credential);
          if (!isMountedRef.current) return;
          setIsSubmitting(false);
          if (!result.ok || !result.user) {
            setError(result.error || 'Google verification failed. You can continue playing as Guest.');
            return;
          }
          onLoginSuccessRef.current(
            result.user,
            result.bestScores || { best4: 0, biggest4: 2, best6: 0, biggest6: 2 }
          );
        },
      });
      googleBtnRef.current.innerHTML = '';
      googleId.renderButton(googleBtnRef.current, {
        theme: isDarkTheme ? 'filled_black' : 'outline',
        size: 'large',
        width: 320,
      });
      return true;
    };

    if (initGoogleButton()) {
      return () => {
        buttonRenderCancelled = true;
      };
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    const script = existing ?? document.createElement('script');

    const handleLoad = () => {
      if (!buttonRenderCancelled) {
        initGoogleButton();
      }
    };

    const handleError = () => {
      if (!buttonRenderCancelled && isMountedRef.current) {
        setError('Google Sign-In failed to load. Please check your connection and try again.');
      }
    };

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else {
      initGoogleButton();
    }

    return () => {
      buttonRenderCancelled = true;
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
  }, [googleClientId, isDarkTheme]);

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

  const brandTileStyle = getTileStyle(2048, isDarkTheme, 4, themeId);
  const activeShowcase = SHOWCASE_PRESETS[previewPreset];

  return (
    <div
      className="relative min-h-dvh flex flex-col items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6 transition-colors duration-200 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Clean Header Strip */}
      <header className="w-full max-w-[920px] flex items-center justify-between h-11">
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-lg font-bold text-[11px] tabular-nums inline-flex items-center justify-center select-none shrink-0"
            style={{
              background: brandTileStyle.background,
              color: brandTileStyle.color,
            }}
          >
            2048
          </span>
          <div className="flex items-baseline gap-2">
            <span
              className="text-lg font-bold tracking-tight leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              2048
            </span>
            <span className="hidden sm:inline text-xs" style={{ color: 'var(--text-muted)' }}>
              Tactile puzzle · 18 themes
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className="surface-card inline-flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-lg hover:bg-[var(--surface-raised)] transition-colors duration-150 cursor-pointer"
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
            className="surface-card inline-flex items-center gap-2 h-10 sm:h-9 px-3 rounded-lg hover:bg-[var(--surface-raised)] text-xs font-medium transition-colors duration-150 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
            aria-label="Open Settings & Themes"
            title="Settings & 18 Themes"
          >
            <Settings size={15} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* Main Two-Column Stage: Left Showcase & Ranks | Right Sign-In Gate */}
      <main className="w-full max-w-[920px] my-2 md:my-auto py-3 md:py-4 grid grid-cols-1 md:grid-cols-[1.08fr_0.92fr] gap-5 md:gap-6 items-start md:items-center">
        {/* Left Column (desktop): Tactile Game Preview + Live Highscores */}
        <div className="order-2 md:order-1 flex flex-col gap-4">
          {/* Interactive Board Craft Showcase */}
          <section className="surface-card rounded-2xl p-5">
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
                    className="text-xs leading-relaxed mt-2"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Play 4×4, 5×5, and 6×6 grids across Modern, Classic, Fibonacci, Arcade, Blitz, Maze, and Daily seeds.
                  </p>
                </div>

                {/* Mode Board Preview Tabs */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(['progressive', 'fibonacci', 'maze'] as PreviewPreset[]).map((key) => {
                    const active = previewPreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPreviewPreset(key)}
                        className="h-9 sm:h-7 px-3 sm:px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-page)',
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

              {/* Miniature Recessed 4x4 Showcase Tray */}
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
                    digits >= 4 ? 'text-[10px]' : digits === 3 ? 'text-[11px]' : 'text-xs';

                  return (
                    <div
                      key={`${previewPreset}-${idx}-${cell}`}
                      className={`rounded-md font-bold tabular-nums flex items-center justify-center ${fontSizeClass}`}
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

          {/* Live Highscores Card with Color-Matched Peak Tile Chips */}
          <section className="surface-card rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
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
                {([4, 6] as GridSize[]).map((size) => {
                  const active = previewGrid === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setPreviewGrid(size)}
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
                <div
                  className="py-5 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Loading highscores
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
                    Sign in with Gmail and finish a game to claim the top rank.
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
                          className="w-6 text-center font-mono text-xs font-semibold tabular-nums shrink-0"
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
                          <p
                            className="text-[11px] tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {entry.moves} moves
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className="text-xs font-mono font-semibold tabular-nums"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {entry.bestScore.toLocaleString()}
                        </span>
                        <span
                          className="min-w-[38px] h-6 px-1.5 rounded-md text-[11px] font-bold tabular-nums inline-flex items-center justify-center"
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

        {/* Right Column (mobile first): Sign-In Card */}
        <section className="order-1 md:order-2 surface-card rounded-2xl p-5 sm:p-7 flex flex-col">
          <div className="mb-4 sm:mb-5">
            <h1
              className="text-xl sm:text-2xl font-semibold tracking-tight leading-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              Sign in with Gmail
            </h1>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {googleClientId
                ? 'Verify your Google account to sync scores, badges, and preferences.'
                : 'Nickname & profile sync across devices — enter your Gmail handle to save scores to the leaderboard.'}
            </p>
          </div>

          {googleClientId ? (
            <div className="space-y-3 mb-4">
              <div ref={googleBtnRef} className="flex justify-center min-h-11" />
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}
            </div>
          ) : (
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
                    className="surface-subtle w-full h-11 sm:h-10 pl-9 pr-3 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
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
                    className="surface-subtle w-full h-11 sm:h-10 pl-9 pr-3 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  First sign-in sets your permanent handle for this Gmail; returning sign-ins keep it unchanged.
                </p>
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
                className="w-full h-11 sm:h-10 px-4 rounded-lg font-medium text-sm hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                }}
              >
                <span>{isSubmitting ? 'Signing in' : 'Sign in and play'}</span>
                <ArrowRight size={15} strokeWidth={1.75} />
              </button>
            </form>
          )}

          <div className="my-4 flex items-center gap-3">
            <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border-hairline)' }} />
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              or play without an account
            </span>
            <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border-hairline)' }} />
          </div>

          <button
            type="button"
            onClick={onPlayAsGuest}
            className="surface-raised w-full h-11 sm:h-10 px-4 rounded-lg text-sm font-medium hover:opacity-85 active:scale-[0.98] transition-opacity duration-150 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            Continue as Guest
          </button>

          <p
            className="mt-4 flex items-center justify-center gap-1.5 text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <ShieldCheck size={14} strokeWidth={1.6} className="shrink-0" />
            <span>Your Gmail stays private and never appears on public boards</span>
          </p>
        </section>
      </main>

      <div aria-hidden="true" />
    </div>
  );
};
