import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Palette,
  Sliders,
  Volume2,
  Vibrate,
  Layers,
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
  Bot,
  Atom,
  Upload,
  Gamepad2,
} from 'lucide-react';
import type { AuthUser } from '../types/auth';
import type {
  AnimationSpeed,
  AppSettings,
  AutoPlaySpeed,
  SwipeSensitivity,
  ThemeDefinition,
  ThemeId,
  TileFont,
  TileShape,
  TileSkin,
} from '../types/settings';
import { THEMES } from '../utils/themes';
import {
  getBoardShapeClass,
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { formatTileDisplay } from '../utils/tileSkins';
import { soundManager } from '../utils/audio';
import { MAX_BACKUP_SERIALIZED_CHARS } from '../utils/backup';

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
  onImportBackup?: (rawJson: string) => { ok: boolean; message: string };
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
}

const SettingToggleRow: React.FC<ToggleRowProps> = ({
  icon,
  title,
  description,
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="surface-subtle w-full flex items-center justify-between gap-3 p-3.5 rounded-xl hover:bg-[var(--surface-raised)] transition-colors duration-150 text-left cursor-pointer"
  >
    <div className="flex items-start gap-3 min-w-0">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
        style={{
          backgroundColor: 'var(--surface-raised)',
          color: 'var(--text-secondary)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          {title}
        </p>
        <p className="text-xs leading-snug mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      </div>
    </div>

    <span
      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150"
      style={{
        backgroundColor: checked ? 'var(--text-primary)' : 'var(--surface-raised)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
        style={{
          backgroundColor: checked ? 'var(--bg-page)' : 'var(--text-muted)',
        }}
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
}

function SettingSegmentedRow<T extends string>({
  icon,
  title,
  description,
  value,
  options,
  onChange,
}: SegmentedRowProps<T>) {
  return (
    <div className="surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl">
      <div className="flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {icon}
        </div>
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {title}
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {description}
          </p>
        </div>
      </div>

      <div className="surface-raised inline-flex p-0.5 rounded-lg self-end sm:self-center shrink-0">
        {options.map((option) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              className="px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer"
              style={
                selected
                  ? {
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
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
  onImportBackup,
  onOpenLogin,
  onOpenStats,
  onOpenLeaderboard,
  onOpenHowToPlay,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('themes');
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all');
  const [themeSearch, setThemeSearch] = useState('');
  const [confirmResetSettings, setConfirmResetSettings] = useState(false);
  const [confirmClearData, setConfirmClearData] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supportsVibration =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  useEffect(() => {
    if (!confirmResetSettings) return;
    const id = setTimeout(() => setConfirmResetSettings(false), 4000);
    return () => clearTimeout(id);
  }, [confirmResetSettings]);

  useEffect(() => {
    if (!confirmClearData) return;
    const id = setTimeout(() => setConfirmClearData(false), 4000);
    return () => clearTimeout(id);
  }, [confirmClearData]);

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
    setErrorMessage(null);
    onExportBackup?.();
    setStatusMessage('Backup JSON downloaded');
    setTimeout(() => setStatusMessage(null), 2500);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;
    setErrorMessage(null);
    if (file.size > MAX_BACKUP_SERIALIZED_CHARS) {
      setErrorMessage('Backup file exceeds 512 KB size limit.');
      return;
    }
    try {
      const text = await file.text();
      const result = onImportBackup(text);
      if (result.ok) {
        setStatusMessage(result.message);
        setTimeout(() => setStatusMessage(null), 3500);
      } else {
        setErrorMessage(result.message);
      }
    } catch {
      setErrorMessage('Failed to read the selected backup file.');
    }
  };

  const handleClearScores = () => {
    if (!confirmClearData) {
      setConfirmClearData(true);
      return;
    }
    onClearLocalScores?.();
    setConfirmClearData(false);
    setStatusMessage('Local boards and best scores cleared');
    setTimeout(() => setStatusMessage(null), 2500);
  };

  const handleResetSettings = () => {
    if (!confirmResetSettings) {
      setConfirmResetSettings(true);
      return;
    }
    onResetSettings();
    setConfirmResetSettings(false);
    setStatusMessage('Preferences restored to defaults');
    setTimeout(() => setStatusMessage(null), 2500);
  };

  const previewBoardRadius = getBoardShapeClass(settings.tileShape);
  const previewTileRadius = getTileShapeClass(settings.tileShape, 4);
  const previewFontClass = getTileFontClass(settings.tileFont);

  return (
    <div
      className="relative min-h-dvh flex flex-col items-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6 transition-colors duration-200 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      <div className="relative z-10 w-full max-w-[840px] flex flex-col gap-4 my-auto">
        {/* Top Header Bar */}
        <header className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg font-medium text-xs sm:text-sm hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              <ArrowLeft size={15} strokeWidth={1.75} />
              <span>{backLabel}</span>
            </button>

            <div>
              <h1
                className="text-lg sm:text-xl font-semibold tracking-tight leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Settings &amp; Themes
              </h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Active theme: <span style={{ color: 'var(--text-secondary)' }}>{activeTheme.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRandomTheme}
              className="surface-raised inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
              title="Pick a random theme from 18 themes"
            >
              <Shuffle size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
              <span className="hidden sm:inline">Surprise me</span>
            </button>

            <button
              type="button"
              onClick={onToggleLightDark}
              className="surface-raised inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
              title={activeTheme.isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
            >
              {activeTheme.isDark ? (
                <>
                  <Sun size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetSettings}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium transition-opacity cursor-pointer ${
                confirmResetSettings
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'surface-raised hover:opacity-85'
              }`}
              style={confirmResetSettings ? undefined : { color: 'var(--text-secondary)' }}
              title="Reset preferences to default values"
            >
              <RotateCcw
                size={14}
                strokeWidth={1.6}
                style={confirmResetSettings ? undefined : { color: 'var(--text-muted)' }}
              />
              <span>{confirmResetSettings ? 'Confirm Reset?' : 'Reset'}</span>
            </button>
          </div>
        </header>

        {/* Live Theme & Tile Preview (shown on Themes tab on mobile, always on sm+ desktop) */}
        <section
          aria-label="Live theme preview"
          className={`surface-card rounded-2xl p-4 sm:p-5 ${
            activeTab === 'themes' ? 'block' : 'hidden sm:block'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Live preview</span>
                <span>·</span>
                <span>{activeTheme.isDark ? 'Dark palette' : 'Light palette'}</span>
              </div>
              <h2 className="text-base font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {activeTheme.name}{' '}
                <span className="font-normal text-sm" style={{ color: 'var(--text-secondary)' }}>
                  — {activeTheme.tagline}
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
                    className="surface-raised inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <BarChart3 size={13} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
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
                    className="surface-raised inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Trophy size={13} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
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
                    className="surface-raised inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <HelpCircle size={13} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
                    Guide
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            className={`grid grid-cols-4 sm:grid-cols-6 gap-2 p-2.5 ${previewBoardRadius} transition-colors duration-200`}
            style={{
              backgroundColor: activeTheme.boardBg,
              border: '1px solid var(--border-hairline)',
              boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.1)',
            }}
          >
            {MINI_BOARD_VALUES.map((val) => {
              const style = getTileStyle(
                val,
                activeTheme.isDark,
                4,
                activeTheme.id,
                settings.highContrastTiles
              );
              const display = formatTileDisplay(val, settings.tileSkin, 'progressive');
              const labelSize =
                display.main.length >= 6 || val >= 100000
                  ? 'text-[11px]'
                  : display.main.length === 5 || val >= 10000
                  ? 'text-xs'
                  : 'text-xs sm:text-sm';
              return (
                <div
                  key={val}
                  className={`h-10 sm:h-11 ${previewTileRadius} ${previewFontClass} ${labelSize} flex flex-col items-center justify-center font-bold tabular-nums select-none`}
                  style={{
                    background: style.background,
                    color: style.color,
                    border: style.border,
                  }}
                >
                  <span className="leading-none">{display.main}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="surface-raised grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl"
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
                onClick={() => {
                  setActiveTab(id);
                  setConfirmResetSettings(false);
                  setConfirmClearData(false);
                }}
                className="flex items-center justify-center gap-1.5 h-10 sm:h-9 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors duration-150 cursor-pointer"
                style={
                  isActive
                    ? {
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-page)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Icon size={15} strokeWidth={1.6} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Toast */}
        {statusMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
          >
            <Check size={14} strokeWidth={1.75} />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertTriangle size={14} strokeWidth={1.75} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* TAB 1: THEMES */}
        {activeTab === 'themes' && (
          <section className="surface-card rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Choose board theme
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {THEMES.length} curated themes ({lightCount} light, {darkCount} dark)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search
                    size={14}
                    strokeWidth={1.6}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="search"
                    value={themeSearch}
                    onChange={(e) => setThemeSearch(e.target.value)}
                    placeholder="Search themes"
                    aria-label="Search themes"
                    className="surface-raised w-full sm:w-44 h-10 sm:h-9 pl-8 pr-2.5 rounded-lg text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>

                <div className="surface-raised inline-flex p-0.5 rounded-lg">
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
                        className="px-2.5 h-8 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer"
                        style={
                          selected
                            ? {
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-page)',
                              }
                            : { color: 'var(--text-secondary)' }
                        }
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {filteredThemes.length === 0 ? (
              <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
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
                      className="flex flex-col gap-2.5 p-3 rounded-xl text-left transition-colors duration-150 cursor-pointer"
                      style={{
                        backgroundColor: isSelected
                          ? 'var(--surface-raised)'
                          : 'var(--surface-subtle)',
                        border: isSelected
                          ? `1px solid ${theme.accentFrom}`
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      <div
                        className="w-full rounded-lg p-2"
                        style={{
                          backgroundColor: theme.pageBg,
                          border: '1px solid rgba(128,128,128,0.16)',
                        }}
                      >
                        <div
                          className="grid grid-cols-4 gap-1.5 p-1.5 rounded-md"
                          style={{ backgroundColor: theme.boardBg }}
                        >
                          {PREVIEW_VALUES.map((val) => {
                            const swatch = getTileStyle(val, theme.isDark, 4, theme.id);
                            return (
                              <span
                                key={val}
                                className={`h-7 ${previewTileRadius} ${previewFontClass} flex items-center justify-center text-[11px] font-bold tabular-nums`}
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
                          <div className="flex items-center gap-2">
                            <span
                              className="text-sm font-medium truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {theme.name}
                            </span>
                            <span
                              className="text-xs shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {theme.isDark ? 'Dark' : 'Light'}
                            </span>
                          </div>
                          <p
                            className="text-xs truncate mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {theme.tagline}
                          </p>
                        </div>

                        {isSelected && (
                          <span
                            className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: theme.accentFrom,
                              color: theme.isDark ? '#0f1115' : '#ffffff',
                            }}
                          >
                            <Check size={12} strokeWidth={2.25} />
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
          <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="mb-2">
              <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Gameplay &amp; Control Preferences
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Customize move speed, swipe thresholds, endless play, hints, and confirmations.
              </p>
            </div>

            <SettingToggleRow
              icon={<FastForward size={15} strokeWidth={1.6} />}
              title="Auto-Continue Past 2048"
              description="Play the 2048 victory fanfare without pausing gameplay with the Victory modal."
              checked={settings.autoContinue2048}
              onChange={(val) => onUpdateSetting('autoContinue2048', val)}
            />

            <SettingToggleRow
              icon={<AlertTriangle size={15} strokeWidth={1.6} />}
              title="Confirm Before Restart"
              description="Ask for confirmation before resetting an active board with score or moves."
              checked={settings.confirmRestart}
              onChange={(val) => onUpdateSetting('confirmRestart', val)}
            />

            <SettingToggleRow
              icon={<Lightbulb size={15} strokeWidth={1.6} />}
              title="Smart AI Hints (H Key)"
              description="Show the Hint button and enable pressing H for Expectimax best-move suggestions."
              checked={settings.hintsEnabled}
              onChange={(val) => onUpdateSetting('hintsEnabled', val)}
            />

            <SettingToggleRow
              icon={<Keyboard size={15} strokeWidth={1.6} />}
              title="WASD Keyboard Controls"
              description="Move tiles using W / A / S / D keys in addition to Arrow keys."
              checked={settings.wasdEnabled}
              onChange={(val) => onUpdateSetting('wasdEnabled', val)}
            />

            <SettingToggleRow
              icon={<Layers size={15} strokeWidth={1.6} />}
              title="Tile Slide & Merge Animations"
              description="Enable smooth sliding transitions, spawn transitions, and merge animations."
              checked={settings.animationsEnabled}
              onChange={(val) => onUpdateSetting('animationsEnabled', val)}
            />

            <SettingToggleRow
              icon={<PartyPopper size={15} strokeWidth={1.6} />}
              title="2048 Confetti Celebration"
              description="Launch confetti particles across the screen when reaching 2048."
              checked={settings.confettiEnabled}
              onChange={(val) => onUpdateSetting('confettiEnabled', val)}
            />

            <SettingSegmentedRow<AnimationSpeed>
              icon={<Gauge size={15} strokeWidth={1.6} />}
              title="Tile Animation Speed"
              description="Adjust slide transition cadence and move cooldown."
              value={settings.animationSpeed}
              options={[
                { id: 'fast', label: 'Snappy' },
                { id: 'normal', label: 'Normal' },
                { id: 'smooth', label: 'Smooth' },
              ]}
              onChange={(val) => onUpdateSetting('animationSpeed', val)}
            />

            <SettingSegmentedRow<AutoPlaySpeed>
              icon={<Bot size={15} strokeWidth={1.6} />}
              title="AI Auto-Pilot Speed"
              description="Control how quickly the Expectimax solver makes moves when AI Play is active."
              value={settings.autoPlaySpeed}
              options={[
                { id: 'normal', label: 'Normal' },
                { id: 'fast', label: 'Fast' },
                { id: 'turbo', label: 'Turbo' },
              ]}
              onChange={(val) => onUpdateSetting('autoPlaySpeed', val)}
            />

            <SettingSegmentedRow<SwipeSensitivity>
              icon={<Hand size={15} strokeWidth={1.6} />}
              title="Touch Swipe Sensitivity"
              description="Distance needed on touchscreens to trigger a swipe move."
              value={settings.swipeSensitivity}
              options={[
                { id: 'low', label: 'Low' },
                { id: 'medium', label: 'Medium' },
                { id: 'high', label: 'High' },
              ]}
              onChange={(val) => onUpdateSetting('swipeSensitivity', val)}
            />
          </section>
        )}

        {/* TAB 3: VISUALS & AUDIO */}
        {activeTab === 'visuals' && (
          <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="mb-2">
              <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Visual Style, Audio &amp; Layout
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Tune sound, tile legibility, shapes, and visible board cards.
              </p>
            </div>

            <p className="text-[11px] font-semibold uppercase tracking-wide pt-1" style={{ color: 'var(--text-muted)' }}>
              Audio &amp; Feedback
            </p>

            <SettingToggleRow
              icon={<Volume2 size={15} strokeWidth={1.6} />}
              title="Sound Effects"
              description="Play synthesized tile slide whooshes, merge chimes, and victory fanfare."
              checked={settings.soundEnabled}
              onChange={(val) => onUpdateSetting('soundEnabled', val)}
            />

            {/* Master Volume Slider + Test Button */}
            <div className="surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl">
              <div className="flex items-start gap-3">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    backgroundColor: 'var(--surface-raised)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <Volume2 size={15} strokeWidth={1.6} />
                </div>
                <div>
                  <p className="text-sm font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    Master Sound Volume ({settings.soundVolume}%)
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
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
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                  }}
                >
                  <Play size={12} strokeWidth={1.75} />
                  Test
                </button>
              </div>
            </div>

            <SettingToggleRow
              icon={<Vibrate size={15} strokeWidth={1.6} />}
              title="Haptic Vibration"
              description={
                supportsVibration
                  ? 'Subtle mobile vibration feedback on merges, milestones, and game over.'
                  : 'Unavailable in this browser (unsupported on iOS Safari / desktop browsers).'
              }
              checked={settings.hapticsEnabled}
              onChange={(val) => onUpdateSetting('hapticsEnabled', val)}
            />

            <p className="text-[11px] font-semibold uppercase tracking-wide pt-3" style={{ color: 'var(--text-muted)' }}>
              Tile Appearance
            </p>

            <SettingSegmentedRow<TileSkin>
              icon={<Atom size={15} strokeWidth={1.6} />}
              title="Tile Label Skin"
              description="Display classic numbers, 2ⁿ exponents, periodic elements, or cosmic ranks."
              value={settings.tileSkin}
              options={[
                { id: 'numbers', label: 'Numbers' },
                { id: 'exponents', label: '2ⁿ' },
                { id: 'elements', label: 'Elements' },
                { id: 'cosmic', label: 'Cosmic' },
              ]}
              onChange={(val) => onUpdateSetting('tileSkin', val)}
            />

            <SettingSegmentedRow<TileShape>
              icon={<Square size={15} strokeWidth={1.6} />}
              title="Tile Corner Shape"
              description="Choose sharp corners, rounded corners, or soft pill shapes."
              value={settings.tileShape}
              options={[
                { id: 'sharp', label: 'Sharp' },
                { id: 'rounded', label: 'Rounded' },
                { id: 'pill', label: 'Pill' },
              ]}
              onChange={(val) => onUpdateSetting('tileShape', val)}
            />

            <SettingSegmentedRow<TileFont>
              icon={<Type size={15} strokeWidth={1.6} />}
              title="Tile Typography"
              description="Switch tile numbers between Sans, Mono, or Serif."
              value={settings.tileFont}
              options={[
                { id: 'sans', label: 'Sans' },
                { id: 'mono', label: 'Mono' },
                { id: 'serif', label: 'Serif' },
              ]}
              onChange={(val) => onUpdateSetting('tileFont', val)}
            />

            <SettingToggleRow
              icon={<Eye size={15} strokeWidth={1.6} />}
              title="High-Contrast Tiles & Text"
              description="Enforce WCAG-accessible text contrast and sharp outlines across every theme."
              checked={settings.highContrastTiles}
              onChange={(val) => onUpdateSetting('highContrastTiles', val)}
            />

            <p className="text-[11px] font-semibold uppercase tracking-wide pt-3" style={{ color: 'var(--text-muted)' }}>
              Board &amp; HUD Cards
            </p>

            <SettingToggleRow
              icon={<SunMedium size={15} strokeWidth={1.6} />}
              title="Ambient Glow Aura"
              description="Show a subtle milestone glow around 2048 and higher tiles on the board."
              checked={settings.ambientGlowEnabled}
              onChange={(val) => onUpdateSetting('ambientGlowEnabled', val)}
            />

            <SettingToggleRow
              icon={<Crown size={15} strokeWidth={1.6} />}
              title="Biggest Block Side Card"
              description="Show peak tile showcase, goal progress bar, and live spawning pool."
              checked={settings.showBiggestBlockCard}
              onChange={(val) => onUpdateSetting('showBiggestBlockCard', val)}
            />

            <SettingToggleRow
              icon={<Trophy size={15} strokeWidth={1.6} />}
              title="Top Highscores Side Card"
              description="Show live Top-3 leaderboard next to the board."
              checked={settings.showHighscoresCard}
              onChange={(val) => onUpdateSetting('showHighscoresCard', val)}
            />

            <SettingToggleRow
              icon={<Clock size={15} strokeWidth={1.6} />}
              title="Game Timer (MM:SS)"
              description="Display elapsed game time in the stats bar above the board."
              checked={settings.showTimer}
              onChange={(val) => onUpdateSetting('showTimer', val)}
            />

            <SettingToggleRow
              icon={<Zap size={15} strokeWidth={1.6} />}
              title="Floating Score Popups"
              description="Show animated +points indicators above the Score card on merges."
              checked={settings.showScorePopups}
              onChange={(val) => onUpdateSetting('showScorePopups', val)}
            />

            <SettingToggleRow
              icon={<Keyboard size={15} strokeWidth={1.6} />}
              title="Footer Controls Tip"
              description="Show the swipe and keyboard shortcut keycaps alongside the board."
              checked={settings.showKeyboardHint}
              onChange={(val) => onUpdateSetting('showKeyboardHint', val)}
            />

            <SettingToggleRow
              icon={<Gamepad2 size={15} strokeWidth={1.6} />}
              title="On-Screen D-Pad Controls"
              description="Display clickable directional arrow buttons below the board for mouse or touch."
              checked={settings.showDPad}
              onChange={(val) => onUpdateSetting('showDPad', val)}
            />
          </section>
        )}

        {/* TAB 4: DATA & SHORTCUTS */}
        {activeTab === 'data' && (
          <section className="space-y-4">
            {/* Account & Sync Card */}
            <div className="surface-card rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--surface-raised)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <Mail size={16} strokeWidth={1.6} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {user ? `Signed in as ${user.displayName}` : 'Playing in Guest Mode'}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {user
                        ? `Syncing highscores and stats (${user.email})`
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
                    className="h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }}
                  >
                    {user ? 'Switch Account / Sign Out' : 'Sign in with Gmail'}
                  </button>
                )}
              </div>
            </div>

            {/* Keyboard Shortcuts Cheat Sheet */}
            <div className="surface-card rounded-2xl p-4 sm:p-5">
              <h3 className="text-base font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
                Keyboard Shortcuts
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { keys: '↑ ↓ ← →', action: 'Slide tiles (all directions)' },
                  {
                    keys: 'W A S D',
                    action: settings.wasdEnabled
                      ? 'Alternate movement keys'
                      : 'Disabled in Gameplay settings',
                  },
                  {
                    keys: 'H',
                    action: settings.hintsEnabled
                      ? 'Suggest best next move (Hint)'
                      : 'Disabled in Gameplay settings',
                  },
                  { keys: 'Shift+Space / Space', action: 'Start AI Auto-Pilot · Space stops' },
                  { keys: '1 / 2 / 3', action: 'Arcade Power-Ups (Hammer / Swap / Freeze)' },
                  { keys: 'R', action: 'Open Run Replay & Mistake Review' },
                  { keys: 'M / T', action: 'Mute sound (M) · Light/Dark theme (T)' },
                  { keys: 'Ctrl + Z / Esc', action: 'Undo move · Close open modal / Settings' },
                ].map((item) => (
                  <div
                    key={item.keys}
                    className="surface-subtle flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl"
                  >
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {item.action}
                    </span>
                    <kbd className="keycap shrink-0">{item.keys}</kbd>
                  </div>
                ))}
              </div>
            </div>

            {/* Backup & Reset Local Data */}
            <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Local Data Management
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Export your local best scores, stats, and preferences or clear saved browser data.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {onExportBackup && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="surface-raised inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Download size={14} strokeWidth={1.6} />
                    <span>Export Backup JSON</span>
                  </button>
                )}

                {onImportBackup && (
                  <label
                    className="surface-raised inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Upload size={14} strokeWidth={1.6} />
                    <span>Import Backup JSON</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportFile}
                      className="sr-only"
                    />
                  </label>
                )}

                {onClearLocalScores && (
                  <button
                    type="button"
                    onClick={handleClearScores}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      confirmClearData
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/25'
                    }`}
                  >
                    <Trash2 size={14} strokeWidth={1.6} />
                    <span>
                      {confirmClearData
                        ? 'Click Again to Confirm Clear'
                        : 'Clear Local Scores & Boards'}
                    </span>
                  </button>
                )}

                {confirmClearData && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearData(false)}
                    className="h-9 px-3 rounded-lg text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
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
