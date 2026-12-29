import React from 'react';
import { Check, Search } from 'lucide-react';
import type { ThemeId } from '../../types/settings';
import { THEMES } from '../../utils/themes';
import { getTileStyle } from '../../utils/tileColors';

export type ThemeFilter = 'all' | 'light' | 'dark';

const PREVIEW_VALUES = [2, 8, 64, 2048] as const;

interface ThemesTabProps {
  selectedThemeId: ThemeId;
  themeFilter: ThemeFilter;
  themeSearch: string;
  previewTileRadius: string;
  previewFontClass: string;
  lightCount: number;
  darkCount: number;
  onChangeFilter: (filter: ThemeFilter) => void;
  onChangeSearch: (query: string) => void;
  onSelectTheme: (themeId: ThemeId) => void;
}

export const ThemesTab: React.FC<ThemesTabProps> = ({
  selectedThemeId,
  themeFilter,
  themeSearch,
  previewTileRadius,
  previewFontClass,
  lightCount,
  darkCount,
  onChangeFilter,
  onChangeSearch,
  onSelectTheme,
}) => {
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

  return (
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
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search themes"
              aria-label="Search themes"
              className="surface-raised w-full sm:w-44 h-10 sm:h-9 pl-8 pr-2.5 rounded-lg text-base sm:text-xs focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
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
                  onClick={() => onChangeFilter(item.id)}
                  className="px-2.5 h-8 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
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
            const isSelected = selectedThemeId === theme.id;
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
                  boxShadow: isSelected ? 'var(--shadow-colored)' : undefined,
                }}
              >
                <div
                  className="w-full rounded-lg p-2"
                  style={{
                    backgroundColor: theme.pageBg,
                    border: '1px solid var(--border-hairline)',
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
                          className={`h-7 ${previewTileRadius} ${previewFontClass} flex items-center justify-center text-[11px] font-bold slashed-zero-nums`}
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
                      <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {theme.isDark ? 'Dark' : 'Light'}
                      </span>
                    </div>
                    <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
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
  );
};
