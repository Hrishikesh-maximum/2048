import React, { useEffect, useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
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
  googleOAuthEnabled?: boolean;
  initialError?: string | null;
  onGoogleOAuthStart?: () => void;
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

function isValidEmailClient(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return false;
  const atIdx = email.indexOf('@');
  if (atIdx <= 0 || atIdx !== email.lastIndexOf('@')) return false;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  if (
    local.length === 0 ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9._+'-]+$/.test(local)
  ) {
    return false;
  }
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain);
}

function isValidGmailClient(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return false;
  return /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@gmail\.com$/.test(email) && !email.includes('..');
}

export const GmailLoginPage: React.FC<GmailLoginPageProps> = ({
  isDarkTheme,
  themeId,
  googleOAuthEnabled,
  initialError = null,
  onGoogleOAuthStart,
  onToggleTheme,
  onOpenSettings,
  onLoginSuccess,
  onPlayAsGuest,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'legacy'>('login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingMethod, setSubmittingMethod] = useState<'google' | 'password' | 'legacy' | null>(
    null
  );
  const isSubmitting = submittingMethod !== null;
  const [error, setError] = useState<string | null>(null);
  const [dismissedInitialError, setDismissedInitialError] = useState<string | null>(null);

  const [previewPreset, setPreviewPreset] = useState<PreviewPreset>('progressive');
  const [previewGrid, setPreviewGrid] = useState<GridSize>(4);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [dbOffline, setDbOffline] = useState(false);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
  const isGoogleOAuthActive = googleOAuthEnabled ?? Boolean(googleClientId);
  const effectiveMode: 'login' | 'signup' | 'legacy' =
    isGoogleOAuthActive && authMode === 'legacy' ? 'login' : authMode;
  const displayError =
    error ?? (initialError && dismissedInitialError !== initialError ? initialError : null);

  const clearErrors = () => {
    setError(null);
    setDismissedInitialError(initialError ?? null);
  };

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

  const handleGoogleOAuth = () => {
    clearErrors();
    setSubmittingMethod('google');
    if (onGoogleOAuthStart) {
      onGoogleOAuthStart();
      return;
    }
    window.location.assign('/api/auth/google');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();

    const normalized = email.trim().toLowerCase();
    const prefix = normalized.split('@')[0].slice(0, 32);

    if (effectiveMode === 'legacy') {
      if (!isValidGmailClient(normalized)) {
        setError('Please enter a valid Gmail address (e.g., player@gmail.com).');
        return;
      }
      const effectiveName = displayName.trim() || (prefix.length >= 2 ? prefix : 'Player');
      if (effectiveName.length < 2 || effectiveName.length > 40) {
        setError('Display name must be between 2 and 40 characters.');
        return;
      }

      setSubmittingMethod('legacy');
      const result = await loginWithGmail(normalized, effectiveName);
      setSubmittingMethod(null);

      if (!result.ok || !result.user) {
        setError(result.error || 'Could not sign in. You can continue playing locally as Guest.');
        return;
      }

      onLoginSuccess(
        result.user,
        result.bestScores || { best4: 0, biggest4: 2, best6: 0, biggest6: 2 }
      );
      return;
    }

    if (!isValidEmailClient(normalized)) {
      setError('Enter a valid email address (for example you@example.com).');
      return;
    }

    if (effectiveMode === 'signup') {
      if (password.trim().length === 0 || password.length < 8 || password.length > 128) {
        setError('Password must be between 8 and 128 characters.');
        return;
      }
      const effectiveName = displayName.trim() || (prefix.length >= 2 ? prefix : 'Player');
      if (effectiveName.length < 2 || effectiveName.length > 40) {
        setError('Display name must be between 2 and 40 characters.');
        return;
      }

      setSubmittingMethod('password');
      const result = await loginWithGmail(normalized, effectiveName, undefined, {
        mode: 'signup',
        password,
      });
      setSubmittingMethod(null);

      if (!result.ok || !result.user) {
        setError(result.error || 'Could not create account. Please try again.');
        return;
      }

      onLoginSuccess(
        result.user,
        result.bestScores || { best4: 0, biggest4: 2, best6: 0, biggest6: 2 }
      );
      return;
    }

    if (password.trim().length === 0 || password.length > 128) {
      setError('Enter your password.');
      return;
    }

    setSubmittingMethod('password');
    const result = await loginWithGmail(normalized, undefined, undefined, {
      mode: 'login',
      password,
    });
    setSubmittingMethod(null);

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
              {authMode === 'signup' ? 'Create an account' : 'Sign in'}
            </h1>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {isGoogleOAuthActive
                ? 'Continue with Google or log in / sign up with your email and password.'
                : 'Log in or create an account to save global highscores, badges, and preferences.'}
            </p>
          </div>

          {isGoogleOAuthActive && (
            <>
              <button
                type="button"
                onClick={handleGoogleOAuth}
                disabled={isSubmitting}
                className="surface-raised w-full min-h-11 px-4 py-2.5 rounded-lg font-medium text-sm hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                style={{ color: 'var(--text-primary)' }}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  className="shrink-0"
                >
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.82 6.86 8.66 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-2 3.72-4.94 3.72-8.69z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.95 14.55c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09L1.29 7.53C.47 9.16 0 11 0 12.46s.47 3.3 1.29 4.93l3.66-2.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.7-2.87c-1.08.72-2.45 1.16-4.23 1.16-3.34 0-6.18-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"
                  />
                </svg>
                <span>
                  {submittingMethod === 'google' ? 'Redirecting to Google' : 'Continue with Google'}
                </span>
              </button>

              <div className="my-4 flex items-center gap-3">
                <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border-hairline)' }} />
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  or use email &amp; password
                </span>
                <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border-hairline)' }} />
              </div>
            </>
          )}

          {/* Normal Log In / Sign Up Tabs */}
          <div
            role="tablist"
            aria-label="Account sign-in mode"
            className="surface-raised grid grid-cols-2 gap-1 p-1 rounded-xl mb-4"
          >
            {[
              { id: 'login' as const, label: 'Log In' },
              { id: 'signup' as const, label: 'Sign Up' },
            ].map(({ id, label }) => {
              const active = effectiveMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setAuthMode(id);
                    clearErrors();
                  }}
                  className="h-10 sm:h-9 rounded-lg text-xs sm:text-sm font-medium transition-colors duration-150 cursor-pointer"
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

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {effectiveMode === 'legacy' && (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                For older passwordless <span className="font-medium">@gmail.com</span> handles without a password or Google link.
              </p>
            )}

            <div>
              <label
                htmlFor="gmail-input"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {effectiveMode === 'legacy' ? 'Gmail handle' : 'Email address'}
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
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearErrors();
                  }}
                  placeholder={effectiveMode === 'legacy' ? 'player@gmail.com' : 'you@example.com'}
                  className="surface-subtle w-full h-11 sm:h-10 pl-9 pr-3 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            {(effectiveMode === 'signup' || effectiveMode === 'legacy') && (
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
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      clearErrors();
                    }}
                    placeholder="Leaderboard display name"
                    className="surface-subtle w-full h-11 sm:h-10 pl-9 pr-3 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  Shown on public leaderboards (2–40 chars). Defaults to your email prefix.
                </p>
              </div>
            )}

            {effectiveMode !== 'legacy' && (
              <div>
                <label
                  htmlFor="password-input"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    strokeWidth={1.6}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={effectiveMode === 'signup' ? 8 : 1}
                    maxLength={128}
                    autoComplete={effectiveMode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearErrors();
                    }}
                    placeholder={
                      effectiveMode === 'signup' ? 'At least 8 characters' : 'Enter your password'
                    }
                    className="surface-subtle w-full h-11 sm:h-10 pl-9 pr-11 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-md hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showPassword ? <EyeOff size={15} strokeWidth={1.6} /> : <Eye size={15} strokeWidth={1.6} />}
                  </button>
                </div>
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-600 dark:text-red-400"
              >
                {displayError}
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
              <span>
                {submittingMethod === 'password'
                  ? effectiveMode === 'signup'
                    ? 'Creating account'
                    : 'Logging in'
                  : submittingMethod === 'legacy'
                  ? 'Signing in'
                  : effectiveMode === 'signup'
                  ? 'Create account'
                  : effectiveMode === 'legacy'
                  ? 'Continue with Gmail handle'
                  : 'Log in and play'}
              </span>
              <ArrowRight size={15} strokeWidth={1.75} />
            </button>

            {!isGoogleOAuthActive && effectiveMode === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('legacy');
                  clearErrors();
                }}
                className="w-full min-h-11 sm:min-h-9 px-2 text-xs font-medium underline underline-offset-2 hover:opacity-80 transition-opacity cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Legacy Gmail handle (no password)
              </button>
            )}

            {effectiveMode === 'legacy' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  clearErrors();
                }}
                className="w-full min-h-11 sm:min-h-9 px-2 text-xs font-medium underline underline-offset-2 hover:opacity-80 transition-opacity cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Back to password log in
              </button>
            )}
          </form>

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
            <span>Your email stays private and never appears on public boards</span>
          </p>
        </section>
      </main>

      <div aria-hidden="true" />
    </div>
  );
};
