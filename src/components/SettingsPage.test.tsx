import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';
import { useSettings } from '../hooks/useSettings';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function SettingsTestHarness({
  onClose,
  onExportBackup,
  onClearLocalScores,
}: {
  onClose: () => void;
  onExportBackup: () => void;
  onClearLocalScores: () => void;
}) {
  const { settings, activeTheme, setThemeId, toggleLightDark, updateSetting, resetSettings } =
    useSettings();

  return (
    <SettingsPage
      settings={settings}
      activeTheme={activeTheme}
      onClose={onClose}
      onSelectTheme={setThemeId}
      onToggleLightDark={toggleLightDark}
      onUpdateSetting={updateSetting}
      onResetSettings={resetSettings}
      onExportBackup={onExportBackup}
      onClearLocalScores={onClearLocalScores}
    />
  );
}

describe('SettingsPage UI & 18 Themes Integration', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;
  let memoryStorage: Storage;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    memoryStorage = createMemoryStorage();
    vi.stubGlobal('localStorage', memoryStorage);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
    vi.unstubAllGlobals();
  });

  it('renders all 18 themes, filters Light/Dark cleanly, and switches CSS variables & classes', () => {
    act(() => {
      root!.render(
        <SettingsTestHarness
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });

    const themeButtons = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));

    expect(themeButtons().length).toBe(18);

    const lightFilter = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Light (8)')
    );
    expect(lightFilter).toBeDefined();

    act(() => {
      lightFilter!.click();
    });
    expect(themeButtons().length).toBe(8);

    const sakuraBtn = themeButtons().find((b) => b.textContent?.includes('Sakura Blossom'));
    expect(sakuraBtn).toBeDefined();

    act(() => {
      sakuraBtn!.click();
    });

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--bg-page')).toBe('#fff5f7');
    expect(container.textContent).toContain('Active theme: Sakura Blossom');

    const darkFilter = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Dark (10)')
    );
    act(() => {
      darkFilter!.click();
    });
    expect(themeButtons().length).toBe(10);

    const cyberBtn = themeButtons().find((b) => b.textContent?.includes('Cyberpunk Neon'));
    act(() => {
      cyberBtn!.click();
    });

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--bg-page')).toBe('#070312');
    expect(container.textContent).toContain('Active theme: Cyberpunk Neon');
  });

  it('toggles Gameplay, Visuals & Audio, and Data & Shortcuts controls cleanly', () => {
    const onExportBackup = vi.fn();
    const onClearLocalScores = vi.fn();

    act(() => {
      root!.render(
        <SettingsTestHarness
          onClose={() => undefined}
          onExportBackup={onExportBackup}
          onClearLocalScores={onClearLocalScores}
        />
      );
    });

    const gameplayTab = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Gameplay'));
    act(() => {
      gameplayTab!.click();
    });

    const switches = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button[role="switch"]'));
    const autoContinueSwitch = switches().find((s) =>
      s.textContent?.includes('Auto-Continue Past 2048')
    );
    expect(autoContinueSwitch?.getAttribute('aria-checked')).toBe('false');

    act(() => {
      autoContinueSwitch!.click();
    });
    expect(autoContinueSwitch?.getAttribute('aria-checked')).toBe('true');

    const visualsTab = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Visuals & Audio'));
    act(() => {
      visualsTab!.click();
    });

    const monoBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Mono'
    );
    act(() => {
      monoBtn!.click();
    });

    const saved = JSON.parse(memoryStorage.getItem('2048_settings') || '{}');
    expect(saved.autoContinue2048).toBe(true);
    expect(saved.tileFont).toBe('mono');

    const dataTab = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Data & Shortcuts'));
    act(() => {
      dataTab!.click();
    });
    expect(container.textContent).toContain('Keyboard Shortcuts');
    expect(container.textContent).toContain('Export Backup JSON');

    const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Export Backup JSON')
    );
    act(() => {
      exportBtn!.click();
    });
    expect(onExportBackup).toHaveBeenCalledTimes(1);

    const clearBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Local Scores & Boards')
    );
    act(() => {
      clearBtn!.click();
    });
    expect(onClearLocalScores).toHaveBeenCalledTimes(0);
    expect(clearBtn?.textContent).toContain('Click Again to Confirm Clear');

    act(() => {
      clearBtn!.click();
    });
    expect(onClearLocalScores).toHaveBeenCalledTimes(1);
  });

  it('requires two-step confirmation before resetting preferences', () => {
    act(() => {
      root!.render(
        <SettingsTestHarness
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });

    const activeThemeLabel = Array.from(container.querySelectorAll('p')).find((p) =>
      p.textContent?.startsWith('Active theme:')
    )!;
    const initialActiveTheme = activeThemeLabel.textContent!;
    const initialPressedTheme = container
      .querySelector<HTMLButtonElement>('button[aria-pressed="true"]')!
      .textContent!;

    const cyberBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')
    ).find((b) => b.textContent?.includes('Cyberpunk Neon'))!;
    act(() => {
      cyberBtn.click();
    });
    expect(container.textContent).toContain('Active theme: Cyberpunk Neon');

    const resetBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Reset'
    )!;
    act(() => {
      resetBtn.click();
    });
    // First click only arms confirmation without resetting theme
    expect(resetBtn.textContent).toContain('Confirm Reset?');
    expect(container.textContent).toContain('Active theme: Cyberpunk Neon');

    act(() => {
      resetBtn.click();
    });
    expect(activeThemeLabel.textContent).toBe(initialActiveTheme);
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.textContent
    ).toBe(initialPressedTheme);
    expect(container.textContent).toContain('Preferences restored to defaults');
  });
});
