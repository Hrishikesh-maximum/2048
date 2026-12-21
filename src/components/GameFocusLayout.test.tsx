import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';
import { Controls } from './Controls';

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

describe('Game-Focused Header, Controls & Menu Accessibility', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    vi.resetModules();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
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
    vi.doUnmock('../utils/api');
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('collapses 4x4/5x5/6x6 and all 7 modes + Duel into a single Header selector popover', () => {
    const onChangeGridSize = vi.fn();
    const onChangeSpawnMode = vi.fn();
    const onToggleDaily = vi.fn();
    const onChallengeFriend = vi.fn();

    act(() => {
      root!.render(
        <Header
          score={128}
          bestScore={2048}
          scorePopups={[]}
          gridSize={4}
          spawnMode="progressive"
          playMode="standard"
          dailyDate="2026-12-21"
          duel={null}
          onChangeGridSize={onChangeGridSize}
          onChangeSpawnMode={onChangeSpawnMode}
          onToggleDaily={onToggleDaily}
          onChallengeFriend={onChallengeFriend}
        />
      );
    });

    // Only one selector trigger button sits in the closed header
    expect(container.querySelectorAll('button')).toHaveLength(1);
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Choose board size and game mode"]'
    )!;
    expect(trigger.textContent).toContain('4×4');
    expect(trigger.textContent).toContain('Modern');

    // Open unified selector popover
    act(() => {
      trigger.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('4×4');
    expect(dialog?.textContent).toContain('5×5');
    expect(dialog?.textContent).toContain('6×6');
    expect(dialog?.textContent).toContain('Fibonacci');
    expect(dialog?.textContent).toContain('Arcade');
    expect(dialog?.textContent).toContain('Blitz');
    expect(dialog?.textContent).toContain('Maze');
    expect(dialog?.textContent).toContain('Daily');
    expect(dialog?.textContent).toContain('Friend Duel');

    // Select 6x6 and verify callback + popover closes & restores focus to mode trigger
    const size6Btn = Array.from(dialog!.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === '6×6'
    )!;
    act(() => {
      size6Btn.click();
    });
    expect(onChangeGridSize).toHaveBeenCalledWith(6);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Reopen and switch to Arcade -> restores focus
    act(() => {
      trigger.click();
    });
    const arcadeBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')
    ).find((b) => b.textContent?.includes('Arcade'))!;
    act(() => {
      arcadeBtn.click();
    });
    expect(onChangeSpawnMode).toHaveBeenCalledWith('arcade');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Reopen and dismiss via Escape -> restores focus
    act(() => {
      trigger.click();
    });
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps Controls to essential play buttons and shows Arcade power-ups only when active', () => {
    const noop = () => undefined;

    act(() => {
      root!.render(
        <Controls
          moves={14}
          timer={84}
          onNewGame={noop}
          onUndo={noop}
          canUndo={true}
          undoCount={2}
          isDaily={false}
          isDuel={false}
          spawnMode="progressive"
          hintsEnabled={true}
          onHint={noop}
          isAutoPlaying={false}
          onToggleAutoPlay={noop}
          powerUps={{ hammer: 1, swap: 1, freeze: 1 }}
          freezeActive={false}
          activePowerUpTool={null}
          onActivatePowerUp={noop}
        />
      );
    });

    // Strictly Hint, Undo, and New directly above the board
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons).toHaveLength(3);
    expect(container.textContent).toContain('14');
    expect(container.textContent).toContain('01:24');

    // Switch to Arcade mode -> tactical power-up bar renders
    act(() => {
      root!.render(
        <Controls
          moves={14}
          timer={84}
          onNewGame={noop}
          onUndo={noop}
          canUndo={true}
          undoCount={2}
          isDaily={false}
          isDuel={false}
          spawnMode="arcade"
          hintsEnabled={true}
          onHint={noop}
          isAutoPlaying={false}
          onToggleAutoPlay={noop}
          powerUps={{ hammer: 2, swap: 1, freeze: 1 }}
          freezeActive={false}
          activePowerUpTool={null}
          onActivatePowerUp={noop}
        />
      );
    });
    expect(container.querySelectorAll('button')).toHaveLength(6);
    expect(container.textContent).toContain('Hammer (2)');
  });

  it('keeps Stats, Achievements, Replay, AI, Duel, Light/Dark & Help organized inside the More menu in App', async () => {
    sessionStorage.setItem('2048_guest_mode', 'true');

    vi.doMock('../utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({ ok: true, user: null }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({ ok: false }),
      syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
    }));

    const { default: App } = await import('../App');

    await act(async () => {
      root!.render(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    const moreBtn = container.querySelector<HTMLButtonElement>('button[aria-label="More options"]')!;
    expect(moreBtn).not.toBeNull();
    expect(container.querySelector('[role="menu"]')).toBeNull();

    // Open More menu and confirm all secondary tools are present and clickable
    act(() => {
      moreBtn.click();
    });

    const menu = container.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Run Replay & Mistakes');
    expect(menu?.textContent).toContain('AI Auto-Pilot');
    expect(menu?.textContent).toContain('Player Statistics');
    expect(menu?.textContent).toContain('Achievements');
    expect(menu?.textContent).toContain('Challenge Friend (Duel)');
    expect(menu?.textContent).toContain('How to Play');

    // Open Player Statistics from the More menu -> moves focus to the dialog (not back to More button)
    const statsMenuItem = Array.from(menu!.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Player Statistics')
    )!;
    act(() => {
      statsMenuItem.click();
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(container.textContent).toContain('Player Statistics');
    const statsDialog = container.querySelector<HTMLDivElement>('[role="dialog"]');
    expect(statsDialog).not.toBeNull();
    expect(document.activeElement).toBe(statsDialog);

    // Close dialog via Escape -> restores gameplay shortcuts; test ArrowDown/ArrowUp & shortcut blocking
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Open More menu -> first item focused, ArrowDown/ArrowUp moves among items, gameplay keys ('r', 'h') ignored
    act(() => {
      moreBtn.click();
    });
    const activeMenu = container.querySelector<HTMLDivElement>('[role="menu"]')!;
    const menuItems = Array.from(
      activeMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
    );
    expect(document.activeElement).toBe(menuItems[0]);

    act(() => {
      activeMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(menuItems[1]);

    act(() => {
      activeMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    });
    expect(document.activeElement).toBe(menuItems[0]);

    // Press 'r' (Replay shortcut) while More menu is open -> must NOT open Replay dialog
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Dismiss More menu via Escape -> focus restores to More button, and 'r' shortcut works again
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(moreBtn);

    // Open Header Mode selector -> pressing 'r' must also be ignored while open
    const modeTrigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Choose board size and game mode"]'
    )!;
    act(() => {
      modeTrigger.click();
    });
    expect(container.querySelector('[aria-label="Board size and mode selector"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    expect(container.textContent).not.toContain('Run Replay & AI Review');

    // Close Mode selector -> restores focus to trigger & restores 'r' Replay shortcut
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.activeElement).toBe(modeTrigger);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    expect(container.textContent).toContain('Run Replay & AI Review');
  });

  it('renders interactive mode board previews with aria-pressed and peak-tile badges on GmailLoginPage', async () => {
    vi.doMock('../utils/api', () => ({
      fetchLeaderboard: vi.fn().mockResolvedValue({
        ok: true,
        leaderboard: [
          { rank: 1, displayName: 'Destroyer', bestScore: 42860, biggestTile: 2048, moves: 912 },
          { rank: 2, displayName: 'Kaito', bestScore: 31400, biggestTile: 1024, moves: 720 },
        ],
      }),
      loginWithGmail: vi.fn(),
    }));

    const { GmailLoginPage } = await import('./GmailLoginPage');

    await act(async () => {
      root!.render(
        <GmailLoginPage
          isDarkTheme={false}
          themeId="classic-light"
          onToggleTheme={() => undefined}
          onOpenSettings={() => undefined}
          onLoginSuccess={() => undefined}
          onPlayAsGuest={() => undefined}
        />
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('#gmail-input')).not.toBeNull();
    expect(container.querySelector('[aria-label="Modern mode board preview"]')).not.toBeNull();
    expect(container.textContent).toContain('Destroyer');
    expect(container.textContent).toContain('42,860');

    const modernTab = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Modern'
    )!;
    const fibTab = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Fibonacci'
    )!;
    const mazeTab = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Maze'
    )!;

    expect(modernTab.getAttribute('aria-pressed')).toBe('true');
    expect(fibTab.getAttribute('aria-pressed')).toBe('false');
    expect(mazeTab.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      fibTab.click();
    });
    expect(modernTab.getAttribute('aria-pressed')).toBe('false');
    expect(fibTab.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[aria-label="Fibonacci mode board preview"]')).not.toBeNull();
    expect(container.textContent).toContain('2584');
  });
});
