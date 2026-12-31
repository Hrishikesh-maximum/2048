import { useState, useEffect, useCallback } from 'react';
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
import {
  applyThemeToDocument,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getThemeById,
  normalizeThemeId,
} from '../utils/themes';
import { isValidCompanionId } from '../utils/companions';

const STORAGE_KEY_SETTINGS = '2048_settings';
const LEGACY_KEY_THEME = '2048_theme';
const LEGACY_KEY_SOUND = '2048_sound_enabled';
const STORAGE_KEY_LAST_LIGHT = '2048_last_light_theme';
const STORAGE_KEY_LAST_DARK = '2048_last_dark_theme';

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: DEFAULT_DARK_THEME_ID,
  soundEnabled: true,
  soundVolume: 80,
  hapticsEnabled: true,
  animationsEnabled: true,
  animationSpeed: 'normal',
  confettiEnabled: true,
  ambientGlowEnabled: true,
  confirmRestart: true,
  autoContinue2048: false,
  hintsEnabled: true,
  wasdEnabled: true,
  showTimer: true,
  showScorePopups: true,
  showBiggestBlockCard: true,
  showHighscoresCard: true,
  showKeyboardHint: true,
  showDPad: false,
  highContrastTiles: false,
  tileShape: 'rounded',
  tileFont: 'sans',
  tileSkin: 'numbers',
  autoPlaySpeed: 'normal',
  swipeSensitivity: 'medium',
  companionEnabled: true,
  companionCharacter: 'barnaby',
};

function isValidSwipeSensitivity(val: unknown): val is SwipeSensitivity {
  return val === 'low' || val === 'medium' || val === 'high';
}

function isValidAnimationSpeed(val: unknown): val is AnimationSpeed {
  return val === 'fast' || val === 'normal' || val === 'smooth';
}

function isValidTileShape(val: unknown): val is TileShape {
  return val === 'rounded' || val === 'sharp' || val === 'pill';
}

function isValidTileFont(val: unknown): val is TileFont {
  return val === 'sans' || val === 'mono' || val === 'serif';
}

function isValidTileSkin(val: unknown): val is TileSkin {
  return val === 'numbers' || val === 'exponents' || val === 'elements' || val === 'cosmic';
}

function isValidAutoPlaySpeed(val: unknown): val is AutoPlaySpeed {
  return val === 'normal' || val === 'fast' || val === 'turbo';
}

function clampVolume(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(100, Math.max(10, Math.round(val)));
}

function getSystemPrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function sanitizeSettings(raw: unknown, fallback: AppSettings): AppSettings {
  if (!raw || typeof raw !== 'object') return fallback;
  const parsed = raw as Record<string, unknown>;
  const prefersDark = fallback.themeId === DEFAULT_DARK_THEME_ID;

  const bool = (key: keyof AppSettings): boolean =>
    typeof parsed[key] === 'boolean' ? (parsed[key] as boolean) : (fallback[key] as boolean);

  return {
    themeId: normalizeThemeId(parsed.themeId, prefersDark),
    soundEnabled: bool('soundEnabled'),
    soundVolume: clampVolume(parsed.soundVolume, fallback.soundVolume),
    hapticsEnabled: bool('hapticsEnabled'),
    animationsEnabled: bool('animationsEnabled'),
    animationSpeed: isValidAnimationSpeed(parsed.animationSpeed)
      ? parsed.animationSpeed
      : fallback.animationSpeed,
    confettiEnabled: bool('confettiEnabled'),
    ambientGlowEnabled: bool('ambientGlowEnabled'),
    confirmRestart: bool('confirmRestart'),
    autoContinue2048: bool('autoContinue2048'),
    hintsEnabled: bool('hintsEnabled'),
    wasdEnabled: bool('wasdEnabled'),
    showTimer: bool('showTimer'),
    showScorePopups: bool('showScorePopups'),
    showBiggestBlockCard: bool('showBiggestBlockCard'),
    showHighscoresCard: bool('showHighscoresCard'),
    showKeyboardHint: bool('showKeyboardHint'),
    showDPad: bool('showDPad'),
    highContrastTiles: bool('highContrastTiles'),
    tileShape: isValidTileShape(parsed.tileShape) ? parsed.tileShape : fallback.tileShape,
    tileFont: isValidTileFont(parsed.tileFont) ? parsed.tileFont : fallback.tileFont,
    tileSkin: isValidTileSkin(parsed.tileSkin) ? parsed.tileSkin : fallback.tileSkin,
    autoPlaySpeed: isValidAutoPlaySpeed(parsed.autoPlaySpeed)
      ? parsed.autoPlaySpeed
      : fallback.autoPlaySpeed,
    swipeSensitivity: isValidSwipeSensitivity(parsed.swipeSensitivity)
      ? parsed.swipeSensitivity
      : fallback.swipeSensitivity,
    companionEnabled: bool('companionEnabled'),
    companionCharacter: isValidCompanionId(parsed.companionCharacter)
      ? parsed.companionCharacter
      : fallback.companionCharacter,
  };
}

function loadInitialSettings(): AppSettings {
  const prefersDark = getSystemPrefersDark();
  const base: AppSettings = {
    ...DEFAULT_SETTINGS,
    themeId: prefersDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID,
  };

  try {
    const rawSettings = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings);
      return sanitizeSettings(parsed, base);
    }

    // Migrate legacy theme / sound keys when 2048_settings does not yet exist
    const legacyTheme = localStorage.getItem(LEGACY_KEY_THEME);
    if (legacyTheme !== null) {
      base.themeId = normalizeThemeId(legacyTheme, prefersDark);
    }
    const legacySound = localStorage.getItem(LEGACY_KEY_SOUND);
    if (legacySound !== null) {
      base.soundEnabled = legacySound === 'true';
    }
  } catch {
    // Ignore storage read errors
  }

  return base;
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);

  const activeTheme: ThemeDefinition = getThemeById(settings.themeId);

  useEffect(() => {
    applyThemeToDocument(activeTheme);

    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.toggle('reduce-motion', !settings.animationsEnabled);
      const slideMs =
        !settings.animationsEnabled
          ? 0
          : settings.animationSpeed === 'fast'
          ? 80
          : settings.animationSpeed === 'smooth'
          ? 230
          : 150;
      root.style.setProperty('--tile-slide-duration', `${slideMs}ms`);
    }

    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
      localStorage.setItem(LEGACY_KEY_THEME, settings.themeId);
      localStorage.setItem(LEGACY_KEY_SOUND, settings.soundEnabled.toString());
      if (activeTheme.isDark) {
        localStorage.setItem(STORAGE_KEY_LAST_DARK, activeTheme.id);
      } else {
        localStorage.setItem(STORAGE_KEY_LAST_LIGHT, activeTheme.id);
      }
    } catch {
      // Ignore storage write errors
    }
  }, [settings, activeTheme]);

  const updateSetting = useCallback(
    <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      setSettings((prev) => ({
        ...prev,
        [key]: value,
      }));
    },
    []
  );

  const setThemeId = useCallback((themeId: ThemeId) => {
    setSettings((prev) => ({
      ...prev,
      themeId: normalizeThemeId(themeId),
    }));
  }, []);

  const toggleLightDark = useCallback(() => {
    setSettings((prev) => {
      const current = getThemeById(prev.themeId);
      let nextThemeId: ThemeId;
      try {
        if (current.isDark) {
          const savedLight = localStorage.getItem(STORAGE_KEY_LAST_LIGHT);
          nextThemeId = normalizeThemeId(savedLight, false);
          if (getThemeById(nextThemeId).isDark) nextThemeId = DEFAULT_LIGHT_THEME_ID;
        } else {
          const savedDark = localStorage.getItem(STORAGE_KEY_LAST_DARK);
          nextThemeId = normalizeThemeId(savedDark, true);
          if (!getThemeById(nextThemeId).isDark) nextThemeId = DEFAULT_DARK_THEME_ID;
        }
      } catch {
        nextThemeId = current.isDark ? DEFAULT_LIGHT_THEME_ID : DEFAULT_DARK_THEME_ID;
      }
      return {
        ...prev,
        themeId: nextThemeId,
      };
    });
  }, []);

  const toggleSound = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      soundEnabled: !prev.soundEnabled,
    }));
  }, []);

  const resetSettings = useCallback(() => {
    const prefersDark = getSystemPrefersDark();
    setSettings({
      ...DEFAULT_SETTINGS,
      themeId: prefersDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID,
    });
  }, []);

  const applySettingsSnapshot = useCallback((raw: unknown) => {
    setSettings((prev) => sanitizeSettings(raw, prev));
  }, []);

  return {
    settings,
    activeTheme,
    updateSetting,
    applySettingsSnapshot,
    setThemeId,
    toggleLightDark,
    toggleSound,
    resetSettings,
  };
}
