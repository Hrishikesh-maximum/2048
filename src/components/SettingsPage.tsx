import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Palette,
  Sliders,
  AlertTriangle,
  Eye,
  RotateCcw,
  Check,
  Sun,
  Moon,
  BarChart3,
  Trophy,
  HelpCircle,
  Shuffle,
  Database,
} from 'lucide-react';
import { useScrolledPast, useSwipeBack, useSwipeTabs } from '../hooks/useUiGestures';
import type { AuthUser, UserBestScores } from '../types/auth';
import type {
  AppSettings,
  ThemeDefinition,
  ThemeId,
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
import { ThemesTab, type ThemeFilter } from './settings/ThemesTab';
import { GameplayTab } from './settings/GameplayTab';
import { VisualsTab } from './settings/VisualsTab';
import { DataTab } from './settings/DataTab';

interface SettingsPageProps {
  settings: AppSettings;
  activeTheme: ThemeDefinition;
  user?: AuthUser | null;
  googleOAuthEnabled?: boolean;
  backLabel?: string;
  showGameShortcuts?: boolean;
  onClose: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onToggleLightDark: () => void;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onResetSettings: () => void;
  onClearLocalScores?: () => void;
  onExportBackup?: () => void;
  onImportBackup?: (
    rawJson: string
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onOpenLogin?: () => void;
  onAccountUpdated?: (user: AuthUser, bestScores?: UserBestScores) => void;
  onAccountDeleted?: () => void;
  onOpenStats?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenHowToPlay?: () => void;
}

type SettingsTab = 'themes' | 'gameplay' | 'visuals' | 'data';

const SETTINGS_TABS: readonly SettingsTab[] = ['themes', 'gameplay', 'visuals', 'data'];

const MINI_BOARD_VALUES = [
  2, 8, 64, 512, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144,
] as const;

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  activeTheme,
  user,
  googleOAuthEnabled = false,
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
  onAccountUpdated,
  onAccountDeleted,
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
  const isScrolled = useScrolledPast(16);

  const selectSettingsTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    setConfirmResetSettings(false);
    setConfirmClearData(false);
  };

  const tabSwipeHandlers = useSwipeTabs({
    tabs: SETTINGS_TABS,
    activeTab,
    onSelectTab: selectSettingsTab,
  });

  useSwipeBack({
    enabled: true,
    onBack: onClose,
    hasPreviousTab: activeTab !== 'themes',
  });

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
      const result = await onImportBackup(text);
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
    setStatusMessage(
      user
        ? 'Local device boards cleared (cloud scores & badges stay saved on your account)'
        : 'Local boards and best scores cleared'
    );
    setTimeout(() => setStatusMessage(null), 3000);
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
      className="relative min-h-dvh flex flex-col items-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6 transition-colors duration-200 overflow-x-clip"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      <div className="relative z-10 w-full max-w-[840px] flex flex-col gap-4 my-auto">
        {/* Sticky Top Header Pill (shrinks cleanly on scroll; buttons on one line) */}
        <header
          className={`surface-pill sticky top-2 z-30 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl transition-[padding,box-shadow] duration-200 ${
            isScrolled ? 'px-3.5 py-2' : 'px-4 py-3'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="icon-btn-group inline-flex items-center gap-1.5 h-9 px-3 rounded-full font-medium text-xs sm:text-sm whitespace-nowrap shrink-0 hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                boxShadow: 'var(--shadow-colored)',
              }}
            >
              <ArrowLeft size={15} strokeWidth={1.75} className="icon-nudge-left" />
              <span>{backLabel}</span>
            </button>

            <div className="min-w-0">
              <h1
                className={`font-semibold tracking-tight leading-tight transition-[font-size] duration-200 truncate ${
                  isScrolled ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                Settings &amp; Themes
              </h1>
              {!isScrolled && (
                <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                  Active theme: <span style={{ color: 'var(--text-secondary)' }}>{activeTheme.name}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRandomTheme}
              className="surface-raised icon-btn-group inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium whitespace-nowrap hover:opacity-85 transition-opacity cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
              title="Pick a random theme from 18 themes"
            >
              <Shuffle size={14} strokeWidth={1.6} className="icon-spin" style={{ color: 'var(--text-muted)' }} />
              <span className="hidden sm:inline">Surprise me</span>
            </button>

            <button
              type="button"
              onClick={onToggleLightDark}
              className="surface-raised icon-btn-group inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium whitespace-nowrap hover:opacity-85 transition-opacity cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
              title={activeTheme.isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
            >
              {activeTheme.isDark ? (
                <>
                  <Sun size={14} strokeWidth={1.6} className="icon-spin" style={{ color: 'var(--accent)' }} />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon size={14} strokeWidth={1.6} className="icon-pop" style={{ color: 'var(--accent)' }} />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetSettings}
              className={`icon-btn-group inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium whitespace-nowrap transition-opacity cursor-pointer ${
                confirmResetSettings
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'surface-raised hover:opacity-85'
              }`}
              style={confirmResetSettings ? { boxShadow: 'var(--shadow-accent)' } : { color: 'var(--text-secondary)' }}
              title="Reset preferences to default values"
            >
              <RotateCcw
                size={14}
                strokeWidth={1.6}
                className="icon-nudge-left"
                style={confirmResetSettings ? undefined : { color: 'var(--text-muted)' }}
              />
              <span>{confirmResetSettings ? 'Confirm Reset?' : 'Reset'}</span>
            </button>
          </div>
        </header>

        {/* Live Theme & Tile Preview (soft theme gradient + colored shadows) */}
        <section
          aria-label="Live theme preview"
          className={`surface-soft-gradient rounded-2xl p-4 sm:p-5 ${
            activeTab === 'themes' ? 'block' : 'hidden sm:block'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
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
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenStats && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStats();
                    }}
                    className="surface-raised icon-btn-group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <BarChart3 size={13} strokeWidth={1.6} className="icon-pop" style={{ color: 'var(--text-muted)' }} />
                    <span>Stats</span>
                  </button>
                )}
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLeaderboard();
                    }}
                    className="surface-raised icon-btn-group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Trophy size={13} strokeWidth={1.6} className="icon-pop" style={{ color: 'var(--text-muted)' }} />
                    <span>Scores</span>
                  </button>
                )}
                {onOpenHowToPlay && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHowToPlay();
                    }}
                    className="surface-raised icon-btn-group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <HelpCircle size={13} strokeWidth={1.6} className="icon-pop" style={{ color: 'var(--text-muted)' }} />
                    <span>Guide</span>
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
              boxShadow: 'var(--card-shadow)',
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
                  className={`h-10 sm:h-11 ${previewTileRadius} ${previewFontClass} ${labelSize} flex flex-col items-center justify-center font-bold slashed-zero-nums select-none`}
                  style={{
                    background: style.background,
                    color: style.color,
                    border: style.border,
                    boxShadow: val >= 2048 ? style.boxShadow : undefined,
                  }}
                >
                  <span className="leading-none">{display.main}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Navigation Tabs (tap or swipe left/right between sections) */}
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
                onClick={() => selectSettingsTab(id)}
                className="icon-btn-group flex items-center justify-center gap-1.5 h-10 sm:h-9 px-3 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
                style={
                  isActive
                    ? {
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-page)',
                        boxShadow: 'var(--shadow-colored)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Icon size={15} strokeWidth={1.6} className="icon-pop shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Toast */}
        {statusMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-tab-panel"
          >
            <Check size={14} strokeWidth={1.75} />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-center gap-2 animate-tab-panel"
          >
            <AlertTriangle size={14} strokeWidth={1.75} />
            <span>{errorMessage}</span>
          </div>
        )}

        <div key={activeTab} className="animate-tab-panel" {...tabSwipeHandlers}>
          {activeTab === 'themes' && (
            <ThemesTab
              selectedThemeId={settings.themeId}
              themeFilter={themeFilter}
              themeSearch={themeSearch}
              previewTileRadius={previewTileRadius}
              previewFontClass={previewFontClass}
              lightCount={lightCount}
              darkCount={darkCount}
              onChangeFilter={setThemeFilter}
              onChangeSearch={setThemeSearch}
              onSelectTheme={onSelectTheme}
            />
          )}

          {activeTab === 'gameplay' && (
            <GameplayTab settings={settings} onUpdateSetting={onUpdateSetting} />
          )}

          {activeTab === 'visuals' && (
            <VisualsTab
              settings={settings}
              activeTheme={activeTheme}
              supportsVibration={supportsVibration}
              onUpdateSetting={onUpdateSetting}
              onTestSound={handleTestSound}
            />
          )}

          {activeTab === 'data' && (
            <DataTab
              settings={settings}
              user={user}
              googleOAuthEnabled={googleOAuthEnabled}
              confirmClearData={confirmClearData}
              onCloseSettings={onClose}
              onOpenLogin={onOpenLogin}
              onAccountUpdated={onAccountUpdated}
              onAccountDeleted={onAccountDeleted}
              onStatusMessage={(msg) => {
                setStatusMessage(msg);
                setTimeout(() => setStatusMessage(null), 3000);
              }}
              onErrorMessage={setErrorMessage}
              onExportBackup={onExportBackup ? handleExport : undefined}
              onImportFile={handleImportFile}
              hasImportBackup={Boolean(onImportBackup)}
              onClearScores={handleClearScores}
              hasClearLocalScores={Boolean(onClearLocalScores)}
              onCancelClear={() => setConfirmClearData(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
};
