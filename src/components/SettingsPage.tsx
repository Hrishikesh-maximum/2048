import React, { useState } from 'react';
import {
  ArrowLeft,
  Palette,
  Sliders,
  Volume2,
  Vibrate,
  Sparkles,
  Lightbulb,
  AlertTriangle,
  Clock,
  Crown,
  Trophy,
  Eye,
  RotateCcw,
  Check,
  Sun,
  Moon,
  BarChart3,
  HelpCircle,
  Hand,
  Zap,
  Keyboard,
  Search,
  Shuffle,
  Download,
  Trash2,
  Database,
  Play,
  Type,
  Square,
  PartyPopper,
  SunMedium,
  FastForward,
  Gauge,
  Mail,
} from 'lucide-react';
import type { AuthUser } from '../types/auth';
import type {
  AnimationSpeed,
  AppSettings,
  SwipeSensitivity,
  ThemeDefinition,
  ThemeId,
  TileFont,
  TileShape,
} from '../types/settings';
import { THEMES } from '../utils/themes';
import {
  getBoardShapeClass,
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { soundManager } from '../utils/audio';

interface SettingsPageProps {
  settings: AppSettings;
  activeTheme: ThemeDefinition;
  user?: AuthUser | null;
  backLabel?: string;
  showGameShortcuts?: boolean;
  onClose: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onToggleLightDark: () => void;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onResetSettings: () => void;
  onClearLocalScores?: () => void;
  onExportBackup?: () => void;
  onOpenLogin?: () => void;
  onOpenStats?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenHowToPlay?: () => void;
}

type SettingsTab = 'themes' | 'gameplay' | 'visuals' | 'data';
type ThemeFilter = 'all' | 'light' | 'dark';

const PREVIEW_VALUES = [2, 8, 64, 2048] as const;
const MINI_BOARD_VALUES = [
  2, 8, 64, 512, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144,
] as const;

interface ToggleRowProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accentFrom: string;
  accentTo: string;
}

const SettingToggleRow: React.FC<ToggleRowProps> = ({
  icon,
  title,
  description,
  checked,
  onChange,
  accentFrom,
  accentTo,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-slate-900/75 hover:bg-white dark:hover:bg-slate-800/85 border border-stone-200/80 dark:border-slate-800 transition text-left cursor-pointer"
  >
    <div className="flex items-start gap-3 min-w-0">
      <div className="p-2 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300 shrink-0 mt-0.5">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-bold text-stone-800 dark:text-slate-100">{title}</p>
        <p className="text-xs text-stone-500 dark:text-slate-400 leading-snug mt-0.5">
          {description}
        </p>
      </div>
    </div>

    <span
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
        checked ? '' : 'bg-stone-300 dark:bg-slate-700'
      }`}
      style={
        checked
          ? { backgroundImage: `linear-gradient(135deg, ${accentFrom}, ${accentTo})` }
          : undefined
      }
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </span>
  </button>
);

interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedRowProps<T extends string> {
  icon: React.ReactNode;
  title: string;
  description: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  accentStyle: React.CSSProperties;
}

function SettingSegmentedRow<T extends string>({
  icon,
  title,
  description,
  value,
  options,
  onChange,
  accentStyle,
}: SegmentedRowProps<T>) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-slate-900/75 border border-stone-200/80 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300 shrink-0 mt-0.5">
          {icon}
        </div>
        <div>
          <p className="text-sm font-bold text-stone-800 dark:text-slate-100">{title}</p>
          <p className="text-xs text-stone-500 dark:text-slate-400">{description}</p>
        </div>
      </div>

      <div className="inline-flex p-0.5 rounded-xl bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700 self-end sm:self-center shrink-0">
        {options.map((option) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                selected
                  ? 'text-white shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100'
              }`}
              style={selected ? accentStyle : undefined}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  activeTheme,
  user,
  backLabel = 'Back to Game',
  showGameShortcuts = true,
  onClose,
  onSelectTheme,
  onToggleLightDark,
  onUpdateSetting,
  onResetSettings,
  onClearLocalScores,
  onExportBackup,
  onOpenLogin,
  onOpenStats,
  onOpenLeaderboard,
  onOpenHowToPlay,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('themes');
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all');
  const [themeSearch, setThemeSearch] = useState('');
  const [confirmClearData, setConfirmClearData] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const normalizedSearch = themeSearch.trim().toLowerCase();
  const filteredThemes = THEMES.filter((theme) => {
    if (themeFilter === 'light' && theme.isDark) return false;
    if (themeFilter === 'dark' && !theme.isDark) return false;
    if (!normalizedSearch) return true;
    return (
      theme.name.toLowerCase().includes(normalizedSearch) ||
      theme.tagline.toLowerCase().includes(normalizedSearch) ||
      theme.id.toLowerCase().includes(normalizedSearch)
    );
  });

  const lightCount = THEMES.filter((t) => !t.isDark).length;
  const darkCount = THEMES.filter((t) => t.isDark).length;

  const accentStyle: React.CSSProperties = {
    backgroundImage: `linear-gradient(135deg, ${activeTheme.accentFrom}, ${activeTheme.accentTo})`,
  };

  const handleRandomTheme = () => {
    const others = THEMES.filter((t) => t.id !== settings.themeId);
    const pick = others[Math.floor(Math.random() * others.length)] ?? THEMES[0];
    onSelectTheme(pick.id);
    soundManager.playClick();
  };

  const handleTestSound = () => {
    soundManager.setMuted(false);
    soundManager.setVolume(settings.soundVolume);
    soundManager.playMerge(128);
    if (!settings.soundEnabled) {
      soundManager.setMuted(true);
    }
  };

  const handleExport = () => {
    onExportBackup?.();
    setStatusMessage('Backup JSON downloaded.');
    setTimeout(() => setStatusMessage(null), 2500);
  };

  const handleClearScores = () => {
    if (!confirmClearData) {
      setConfirmClearData(true);
      return;
    }
    onClearLocalScores?.();
    setConfirmClearData(false);
    setStatusMessage('Local boards & best scores cleared.');
    setTimeout(() => setStatusMessage(null), 2500);
  };

  const previewBoardRadius = getBoardShapeClass(settings.tileShape);
  const previewTileRadius = getTileShapeClass(settings.tileShape, 4);
  const previewFontClass = getTileFontClass(settings.tileFont);

  return (
    <div
      className="relative min-h-screen flex flex-col items-center p-4 sm:p-6 transition-colors duration-300 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Ambient Theme Glow */}
      {settings.ambientGlowEnabled && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div
            className="absolute -top-32 left-1/2 -translate-x-1/2 w-[680px] h-[340px] rounded-full blur-3xl transition-colors duration-300"
            style={{ background: 'var(--ambient-glow)' }}
          />
        </div>
      )}

      <div className="relative z-10 w-full max-w-[840px] flex flex-col gap-4 my-auto">
        {/* Top Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-md backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs sm:text-sm text-white shadow-sm hover:opacity-95 active:scale-95 transition cursor-pointer"
              style={accentStyle}
            >
              <ArrowLeft size={15} />
              <span>{backLabel}</span>
            </button>

            <div>
              <h1 className="text-lg sm:text-xl font-black text-stone-800 dark:text-slate-100 leading-tight">
                Settings &amp; Themes
              </h1>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Active theme: <span className="font-bold">{activeTheme.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRandomTheme}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/80 dark:border-slate-700 transition cursor-pointer"
              title="Pick a random theme from 18 themes"
            >
              <Shuffle size={13} />
              <span className="hidden sm:inline">Surprise Me</span>
            </button>

            <button
              type="button"
              onClick={onToggleLightDark}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200/80 dark:border-slate-700 transition cursor-pointer"
              title={activeTheme.isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
            >
              {activeTheme.isDark ? (
                <>
                  <Sun size={14} className="text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon size={14} className="text-indigo-500" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onResetSettings();
                setStatusMessage('All settings restored to defaults.');
                setTimeout(() => setStatusMessage(null), 2500);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-600 dark:text-slate-300 border border-stone-200/80 dark:border-slate-700 transition cursor-pointer"
              title="Reset preferences to default values"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </header>

        {/* Live Theme & Tile Preview Banner */}
        <section
          aria-label="Live theme preview"
          className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-stone-400 dark:text-slate-400">
                  Live Preview
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300">
                  {activeTheme.isDark ? 'Dark Theme' : 'Light Theme'}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-stone-800 dark:text-slate-100">
                {activeTheme.name} —{' '}
                <span className="font-semibold text-stone-500 dark:text-slate-400 text-sm">
                  {activeTheme.tagline}
                </span>
              </h2>
            </div>

            {showGameShortcuts && (
              <div className="flex items-center gap-1.5">
                {onOpenStats && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStats();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    <BarChart3 size={12} />
                    Stats
                  </button>
                )}
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLeaderboard();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    <Trophy size={12} />
                    Scores
                  </button>
                )}
                {onOpenHowToPlay && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHowToPlay();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    <HelpCircle size={12} />
                    Guide
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            className={`grid grid-cols-4 sm:grid-cols-6 gap-2 p-2.5 ${previewBoardRadius} shadow-inner transition-all duration-300`}
            style={{ backgroundColor: activeTheme.boardBg }}
          >
            {MINI_BOARD_VALUES.map((val) => {
              const style = getTileStyle(
                val,
                activeTheme.isDark,
                4,
                activeTheme.id,
                settings.highContrastTiles
              );
              const labelSize =
                val >= 100000
                  ? 'text-[10px] sm:text-xs tracking-tighter'
                  : val >= 10000
                  ? 'text-[11px] sm:text-xs tracking-tight'
                  : 'text-xs sm:text-sm';
              return (
                <div
                  key={val}
                  className={`h-10 sm:h-11 ${previewTileRadius} ${previewFontClass} ${labelSize} flex items-center justify-center font-black select-none transition-all duration-150`}
                  style={{
                    background: style.background,
                    color: style.color,
                    boxShadow: style.boxShadow,
                    border: style.border,
                  }}
                >
                  {val}
                </div>
              );
            })}
          </div>
        </section>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-stone-200/90 dark:border-slate-800 shadow-sm"
        >
          {[
            { id: 'themes' as const, label: `Themes (${THEMES.length})`, Icon: Palette },
            { id: 'gameplay' as const, label: 'Gameplay', Icon: Sliders },
            { id: 'visuals' as const, label: 'Visuals & Audio', Icon: Eye },
            { id: 'data' as const, label: 'Data & Shortcuts', Icon: Database },
          ].map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(id)}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  isActive
                    ? 'text-white shadow-sm'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-stone-100/70 dark:hover:bg-slate-800/70'
                }`}
                style={isActive ? accentStyle : undefined}
              >
                <Icon size={15} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Toast */}
        {statusMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
          >
            <Check size={14} />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* TAB 1: THEMES */}
        {activeTab === 'themes' && (
          <section className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-extrabold text-stone-800 dark:text-slate-100">
                  Choose Your Board Theme
                </h3>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {THEMES.length} curated themes ({lightCount} Light, {darkCount} Dark) — applies instantaneously.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-slate-500"
                  />
                  <input
                    type="search"
                    value={themeSearch}
                    onChange={(e) => setThemeSearch(e.target.value)}
                    placeholder="Search themes..."
                    aria-label="Search themes"
                    className="w-full sm:w-40 pl-8 pr-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200/80 dark:border-slate-700 text-xs font-medium text-stone-800 dark:text-slate-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                <div className="inline-flex p-0.5 rounded-xl bg-stone-200/75 dark:bg-slate-800 border border-stone-300/60 dark:border-slate-700">
                  {(
                    [
                      { id: 'all', label: `All (${THEMES.length})` },
                      { id: 'light', label: `Light (${lightCount})` },
                      { id: 'dark', label: `Dark (${darkCount})` },
                    ] as const
                  ).map((item) => {
                    const selected = themeFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setThemeFilter(item.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          selected
                            ? 'text-white shadow-xs'
                            : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100'
                        }`}
                        style={selected ? accentStyle : undefined}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {filteredThemes.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500 dark:text-slate-400">
                No themes matched &ldquo;{themeSearch}&rdquo;. Try another keyword.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredThemes.map((theme) => {
                  const isSelected = settings.themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectTheme(theme.id)}
                      aria-pressed={isSelected}
                      className={`group relative flex flex-col gap-2.5 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-stone-50 dark:bg-slate-800/90 shadow-md scale-[1.01]'
                          : 'bg-white/70 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-800/80 border-stone-200/90 dark:border-slate-800'
                      }`}
                      style={
                        isSelected
                          ? {
                              borderColor: theme.accentFrom,
                              boxShadow: `0 0 0 2px ${theme.accentFrom}44`,
                            }
                          : undefined
                      }
                    >
                      <div
                        className="w-full rounded-xl p-2 border border-black/10 dark:border-white/10"
                        style={{ backgroundColor: theme.pageBg }}
                      >
                        <div
                          className="grid grid-cols-4 gap-1.5 p-1.5 rounded-lg"
                          style={{ backgroundColor: theme.boardBg }}
                        >
                          {PREVIEW_VALUES.map((val) => {
                            const swatch = getTileStyle(val, theme.isDark, 4, theme.id);
                            return (
                              <span
                                key={val}
                                className={`h-7 ${previewTileRadius} ${previewFontClass} flex items-center justify-center text-[10px] font-black`}
                                style={{
                                  background: swatch.background,
                                  color: swatch.color,
                                }}
                              >
                                {val}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-extrabold text-stone-800 dark:text-slate-100 truncate">
                              {theme.name}
                            </span>
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full ${
                                theme.isDark
                                  ? 'bg-slate-800 text-slate-300 dark:bg-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {theme.isDark ? 'Dark' : 'Light'}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate mt-0.5">
                            {theme.tagline}
                          </p>
                        </div>

                        {isSelected && (
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white shrink-0 shadow-sm"
                            style={{
                              backgroundImage: `linear-gradient(135deg, ${theme.accentFrom}, ${theme.accentTo})`,
                            }}
                          >
                            <Check size={13} />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: GAMEPLAY */}
        {activeTab === 'gameplay' && (
          <section className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md space-y-2.5">
            <div className="mb-2">
              <h3 className="text-base font-extrabold text-stone-800 dark:text-slate-100">
                Gameplay &amp; Control Preferences
              </h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Customize move speed, swipe thresholds, endless play, hints, and confirmations.
              </p>
            </div>

            <SettingToggleRow
              icon={<FastForward size={16} />}
              title="Auto-Continue Past 2048"
              description="Play the 2048 victory fanfare without pausing gameplay with the Victory modal."
              checked={settings.autoContinue2048}
              onChange={(val) => onUpdateSetting('autoContinue2048', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<AlertTriangle size={16} />}
              title="Confirm Before Restart"
              description="Ask for confirmation before resetting an active board with score or moves."
              checked={settings.confirmRestart}
              onChange={(val) => onUpdateSetting('confirmRestart', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Lightbulb size={16} />}
              title="Smart AI Hints (H Key)"
              description="Show the Hint button and enable pressing H for Expectimax best-move suggestions."
              checked={settings.hintsEnabled}
              onChange={(val) => onUpdateSetting('hintsEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Keyboard size={16} />}
              title="WASD Keyboard Controls"
              description="Move tiles using W / A / S / D keys in addition to Arrow keys."
              checked={settings.wasdEnabled}
              onChange={(val) => onUpdateSetting('wasdEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Sparkles size={16} />}
              title="Tile Slide &amp; Merge Animations"
              description="Enable smooth sliding transitions, spawn bounce, and merge pop animations."
              checked={settings.animationsEnabled}
              onChange={(val) => onUpdateSetting('animationsEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<PartyPopper size={16} />}
              title="2048 Confetti Celebration"
              description="Launch colorful confetti particles across the screen when reaching 2048."
              checked={settings.confettiEnabled}
              onChange={(val) => onUpdateSetting('confettiEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingSegmentedRow<AnimationSpeed>
              icon={<Gauge size={16} />}
              title="Tile Animation Speed"
              description="Adjust slide transition cadence and move cooldown."
              value={settings.animationSpeed}
              options={[
                { id: 'fast', label: 'Snappy' },
                { id: 'normal', label: 'Normal' },
                { id: 'smooth', label: 'Smooth' },
              ]}
              onChange={(val) => onUpdateSetting('animationSpeed', val)}
              accentStyle={accentStyle}
            />

            <SettingSegmentedRow<SwipeSensitivity>
              icon={<Hand size={16} />}
              title="Touch Swipe Sensitivity"
              description="Distance needed on touchscreens to trigger a swipe move."
              value={settings.swipeSensitivity}
              options={[
                { id: 'low', label: 'Low' },
                { id: 'medium', label: 'Medium' },
                { id: 'high', label: 'High' },
              ]}
              onChange={(val) => onUpdateSetting('swipeSensitivity', val)}
              accentStyle={accentStyle}
            />
          </section>
        )}

        {/* TAB 3: VISUALS & AUDIO */}
        {activeTab === 'visuals' && (
          <section className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md space-y-2.5">
            <div className="mb-2">
              <h3 className="text-base font-extrabold text-stone-800 dark:text-slate-100">
                Visual Style, Audio &amp; Layout
              </h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Tune audio volume, board geometry, typography, contrast, and visible cards.
              </p>
            </div>

            <SettingToggleRow
              icon={<Volume2 size={16} />}
              title="Sound Effects"
              description="Play synthesized tile slide whooshes, merge chimes, and victory fanfare."
              checked={settings.soundEnabled}
              onChange={(val) => onUpdateSetting('soundEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            {/* Master Volume Slider + Test Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-slate-900/75 border border-stone-200/80 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300 shrink-0 mt-0.5">
                  <Volume2 size={16} />
                </div>
                <div>
                  <p className="text-sm font-bold text-stone-800 dark:text-slate-100">
                    Master Sound Volume ({settings.soundVolume}%)
                  </p>
                  <p className="text-xs text-stone-500 dark:text-slate-400">
                    Scale synthesized sound loudness from subtle (10%) to full (100%).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-end sm:self-center">
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={settings.soundVolume}
                  onChange={(e) => onUpdateSetting('soundVolume', Number(e.target.value))}
                  aria-label="Master sound volume"
                  className="w-28 sm:w-32 cursor-pointer"
                  style={{ accentColor: activeTheme.accentFrom }}
                />
                <button
                  type="button"
                  onClick={handleTestSound}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer"
                  style={accentStyle}
                >
                  <Play size={12} />
                  Test
                </button>
              </div>
            </div>

            <SettingToggleRow
              icon={<Vibrate size={16} />}
              title="Haptic Vibration"
              description="Subtle mobile vibration feedback on merges, milestones, and game over."
              checked={settings.hapticsEnabled}
              onChange={(val) => onUpdateSetting('hapticsEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingSegmentedRow<TileShape>
              icon={<Square size={16} />}
              title="Tile Corner Shape"
              description="Choose sharp minimalist corners, classic rounded, or soft pill shapes."
              value={settings.tileShape}
              options={[
                { id: 'sharp', label: 'Sharp' },
                { id: 'rounded', label: 'Rounded' },
                { id: 'pill', label: 'Pill' },
              ]}
              onChange={(val) => onUpdateSetting('tileShape', val)}
              accentStyle={accentStyle}
            />

            <SettingSegmentedRow<TileFont>
              icon={<Type size={16} />}
              title="Tile Typography"
              description="Switch tile numbers between modern Sans, arcade Mono, or classic Serif."
              value={settings.tileFont}
              options={[
                { id: 'sans', label: 'Sans' },
                { id: 'mono', label: 'Mono' },
                { id: 'serif', label: 'Serif' },
              ]}
              onChange={(val) => onUpdateSetting('tileFont', val)}
              accentStyle={accentStyle}
            />

            <SettingToggleRow
              icon={<Eye size={16} />}
              title="High-Contrast Tile Borders"
              description="Add sharp contrast outlines around tiles for crisp readability across every theme."
              checked={settings.highContrastTiles}
              onChange={(val) => onUpdateSetting('highContrastTiles', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<SunMedium size={16} />}
              title="Ambient Glow Aura"
              description="Display the subtle radial theme glow behind the game board."
              checked={settings.ambientGlowEnabled}
              onChange={(val) => onUpdateSetting('ambientGlowEnabled', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Crown size={16} />}
              title="Biggest Block Side Card"
              description="Show peak tile showcase, 2048 progress bar, and live spawning pool."
              checked={settings.showBiggestBlockCard}
              onChange={(val) => onUpdateSetting('showBiggestBlockCard', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Trophy size={16} />}
              title="Top Highscores Side Card"
              description="Show live Top-3 leaderboard next to the board."
              checked={settings.showHighscoresCard}
              onChange={(val) => onUpdateSetting('showHighscoresCard', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Clock size={16} />}
              title="Game Timer (MM:SS)"
              description="Display elapsed game time in the stats bar above the board."
              checked={settings.showTimer}
              onChange={(val) => onUpdateSetting('showTimer', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Zap size={16} />}
              title="Floating Score Popups"
              description="Show animated +points badges above the Score card on merges."
              checked={settings.showScorePopups}
              onChange={(val) => onUpdateSetting('showScorePopups', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />

            <SettingToggleRow
              icon={<Keyboard size={16} />}
              title="Footer Controls Tip"
              description="Show the swipe & keyboard shortcut reminder beneath the board."
              checked={settings.showKeyboardHint}
              onChange={(val) => onUpdateSetting('showKeyboardHint', val)}
              accentFrom={activeTheme.accentFrom}
              accentTo={activeTheme.accentTo}
            />
          </section>
        )}

        {/* TAB 4: DATA & SHORTCUTS */}
        {activeTab === 'data' && (
          <section className="space-y-4">
            {/* Account & Sync Card */}
            <div className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-200">
                    <Mail size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-stone-800 dark:text-slate-100">
                      {user ? `Signed in as ${user.displayName}` : 'Playing in Guest Mode'}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-slate-400">
                      {user
                        ? `Syncing highscores & stats (${user.email})`
                        : 'Sign in with Gmail to save scores on the global MySQL leaderboard.'}
                    </p>
                  </div>
                </div>

                {onOpenLogin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLogin();
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 transition cursor-pointer"
                    style={accentStyle}
                  >
                    {user ? 'Switch Account / Sign Out' : 'Sign in with Gmail'}
                  </button>
                )}
              </div>
            </div>

            {/* Keyboard Shortcuts Cheat Sheet */}
            <div className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md">
              <h3 className="text-base font-extrabold text-stone-800 dark:text-slate-100 mb-3">
                Keyboard Shortcuts
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { keys: '↑ ↓ ← →', action: 'Slide tiles (all directions)' },
                  { keys: 'W A S D', action: settings.wasdEnabled ? 'Alternate movement keys' : 'Disabled in Gameplay settings' },
                  { keys: 'H', action: settings.hintsEnabled ? 'Suggest best next move (Hint)' : 'Disabled in Gameplay settings' },
                  { keys: 'Ctrl + Z / ⌘ + Z', action: 'Undo last move (Standard mode)' },
                  { keys: 'Esc', action: 'Close Settings or open modals' },
                ].map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/70 dark:border-slate-700/60"
                  >
                    <span className="text-stone-600 dark:text-slate-300 font-medium">
                      {item.action}
                    </span>
                    <kbd className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 font-mono text-[11px] font-bold text-stone-800 dark:text-slate-200 shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>

            {/* Backup & Reset Local Data */}
            <div className="rounded-3xl p-4 sm:p-5 bg-white/85 dark:bg-slate-900/85 border border-stone-200/90 dark:border-slate-800 shadow-lg backdrop-blur-md space-y-3">
              <div>
                <h3 className="text-base font-extrabold text-stone-800 dark:text-slate-100">
                  Local Data Management
                </h3>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  Export your local best scores, stats, and preferences or clear saved browser data.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {onExportBackup && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-700 dark:text-slate-200 border border-stone-200 dark:border-slate-700 transition cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Export Backup JSON</span>
                  </button>
                )}

                {onClearLocalScores && (
                  <button
                    type="button"
                    onClick={handleClearScores}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      confirmClearData
                        ? 'bg-red-600 hover:bg-red-700 text-white shadow-sm'
                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/25'
                    }`}
                  >
                    <Trash2 size={14} />
                    <span>
                      {confirmClearData ? 'Click Again to Confirm Clear' : 'Clear Local Scores & Boards'}
                    </span>
                  </button>
                )}

                {confirmClearData && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearData(false)}
                    className="px-3 py-2.5 rounded-xl text-xs font-semibold text-stone-500 hover:text-stone-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
