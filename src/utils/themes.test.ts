import { describe, it, expect } from 'vitest';
import {
  THEMES,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getThemeById,
  normalizeThemeId,
} from './themes';
import {
  getBoardShapeClass,
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from './tileColors';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../hooks/useSettings';

describe('Themes & Settings Utilities', () => {
  it('provides at least 15 distinct curated light and dark themes', () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(15);
    const ids = new Set(THEMES.map((t) => t.id));
    expect(ids.size).toBe(THEMES.length);

    const lightCount = THEMES.filter((t) => !t.isDark).length;
    const darkCount = THEMES.filter((t) => t.isDark).length;
    expect(lightCount).toBeGreaterThanOrEqual(5);
    expect(darkCount).toBeGreaterThanOrEqual(5);
  });

  it('produces complete tile styles and high-contrast borders across every theme', () => {
    const sampleValues = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384];

    for (const theme of THEMES) {
      for (const value of sampleValues) {
        const style = getTileStyle(value, theme.isDark, 4, theme.id, false);
        expect(style.background).toBeTruthy();
        expect(style.color).toBeTruthy();
        expect(style.border).toBeUndefined();

        const contrastStyle = getTileStyle(value, theme.isDark, 4, theme.id, true);
        expect(contrastStyle.border).toBeTruthy();
      }
      const winTile = getTileStyle(2048, theme.isDark, 4, theme.id);
      expect(winTile.isGoldenGlow).toBe(true);

      const post8192 = [
        4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576, 2097152,
      ];
      const post8192Backgrounds = post8192.map(
        (v) => getTileStyle(v, theme.isDark, 4, theme.id).background
      );
      expect(new Set(post8192Backgrounds).size).toBe(post8192.length);
    }
  });

  it('normalizes legacy and invalid theme IDs safely', () => {
    expect(normalizeThemeId('light', true)).toBe(DEFAULT_LIGHT_THEME_ID);
    expect(normalizeThemeId('dark', false)).toBe(DEFAULT_DARK_THEME_ID);
    expect(normalizeThemeId('cyberpunk-neon', false)).toBe('cyberpunk-neon');
    expect(normalizeThemeId('nonexistent-theme', true)).toBe(DEFAULT_DARK_THEME_ID);
    expect(normalizeThemeId(null, false)).toBe(DEFAULT_LIGHT_THEME_ID);
    expect(getThemeById('sakura-blossom').name).toBe('Sakura Blossom');
  });

  it('maps board shapes and tile typography variants cleanly', () => {
    expect(getBoardShapeClass('sharp')).toBe('rounded-md');
    expect(getBoardShapeClass('rounded')).toBe('rounded-2xl');
    expect(getBoardShapeClass('pill')).toBe('rounded-3xl');

    expect(getTileShapeClass('sharp', 4)).toBe('rounded-sm');
    expect(getTileShapeClass('pill', 6)).toBe('rounded-2xl');

    expect(getTileFontClass('sans')).toBe('font-sans');
    expect(getTileFontClass('mono')).toBe('font-mono');
    expect(getTileFontClass('serif')).toBe('font-serif');
  });

  it('sanitizes persisted settings and clamps out-of-range values', () => {
    const cleaned = sanitizeSettings(
      {
        themeId: 'retro-terminal',
        soundVolume: 999,
        swipeSensitivity: 'high',
        tileShape: 'pill',
        tileFont: 'mono',
        animationSpeed: 'fast',
        autoContinue2048: true,
        showTimer: 'not-a-bool',
      },
      DEFAULT_SETTINGS
    );

    expect(cleaned.themeId).toBe('retro-terminal');
    expect(cleaned.soundVolume).toBe(100);
    expect(cleaned.swipeSensitivity).toBe('high');
    expect(cleaned.tileShape).toBe('pill');
    expect(cleaned.tileFont).toBe('mono');
    expect(cleaned.animationSpeed).toBe('fast');
    expect(cleaned.autoContinue2048).toBe(true);
    expect(cleaned.showTimer).toBe(DEFAULT_SETTINGS.showTimer);
  });
});
