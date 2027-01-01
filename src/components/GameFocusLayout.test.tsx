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

async function waitForLazyCondition(check: () => unknown): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => {
        await vi.dynamicImportSettled();
        await Promise.resolve();
      });
      expect(check()).toBeTruthy();
    },
    { timeout: 2000, interval: 10 }
  );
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
    vi.doUnmock('./LeaderboardModal');
    vi.doUnmock('../utils/replayAndAnalysis');
    vi.doUnmock('../hooks/useGame');
    vi.doUnmock('../hooks/useDuelRoom');
    vi.doUnmock('../utils/oauthErrors');
    vi.doUnmock('../utils/share');
    vi.doUnmock('canvas-confetti');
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
    expect(dialog?.textContent).toContain('3x');
    expect(dialog?.textContent).toContain('Blitz');
    expect(dialog?.textContent).toContain('Maze');
    expect(dialog?.textContent).toContain('Walls');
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

  it('keeps Controls to essential play buttons and shows Arcade power-ups only when active', async () => {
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

    // Stop AI button uses var(--accent-contrast) instead of hardcoded #ffffff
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
          isAutoPlaying={true}
          onToggleAutoPlay={noop}
          powerUps={{ hammer: 1, swap: 1, freeze: 1 }}
          freezeActive={false}
          activePowerUpTool={null}
          onActivatePowerUp={noop}
        />
      );
    });
    const stopAiBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Stop AI')
    )!;
    expect(stopAiBtn.style.color).toBe('var(--accent-contrast)');

    // MoreMenu accent dot renders ONLY when isAutoPlaying is true (not for unlockedBadgeCount)
    const { MoreMenu } = await import('./MoreMenu');
    act(() => {
      root!.render(
        <MoreMenu
          isOpen={false}
          onOpenChange={noop}
          isDarkTheme={true}
          hintsEnabled={true}
          isAutoPlaying={false}
          autoPlayBlocked={false}
          unlockedBadgeCount={12}
          onOpenReplay={noop}
          onToggleAutoPlay={noop}
          onOpenStats={noop}
          onOpenAchievements={noop}
          onChallengeFriend={noop}
          onToggleLightDark={noop}
          onOpenHowToPlay={noop}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="More options"] span.rounded-full')
    ).toBeNull();
    act(() => {
      root!.render(
        <MoreMenu
          isOpen={false}
          onOpenChange={noop}
          isDarkTheme={true}
          hintsEnabled={true}
          isAutoPlaying={true}
          autoPlayBlocked={false}
          unlockedBadgeCount={0}
          onOpenReplay={noop}
          onToggleAutoPlay={noop}
          onOpenStats={noop}
          onOpenAchievements={noop}
          onChallengeFriend={noop}
          onToggleLightDark={noop}
          onOpenHowToPlay={noop}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="More options"] span.rounded-full')
    ).not.toBeNull();

    // TileView targeting uses ring highlight without infinite pulse or hover scale shrink
    const { TileView } = await import('./TileView');
    act(() => {
      root!.render(
        <TileView
          tile={{ id: 't1', value: 16, row: 0, col: 0 }}
          isDark={true}
          gridSize={4}
          isTargeting={true}
          isSwapSelected={false}
          onTileClick={noop}
        />
      );
    });
    const targetBtn = container.querySelector<HTMLElement>('[role="button"]')!;
    expect(targetBtn.className).toContain('cursor-pointer');
    expect(targetBtn.className).toContain('hover:ring-2');
    expect(targetBtn.className).not.toContain('animate-tile-collapse');
    expect(targetBtn.className).not.toContain('hover:scale-[0.94]');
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
    expect(moreBtn.querySelector('span.rounded-full')).toBeNull();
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
    await waitForLazyCondition(() => container.textContent?.includes('Player Statistics'));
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
    await waitForLazyCondition(() => container.textContent?.includes('Run Replay & AI Review'));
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

  it('traps Tab focus inside dialogs, restores focus on close, and guards Space AI auto-pilot', async () => {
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

    // Plain Space without Shift does not start AI Auto-Pilot
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(container.textContent).not.toContain('Stop AI');

    // Opening Replay dialog via shortcut focuses dialog and traps Tab inside
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    await waitForLazyCondition(() => container.querySelector<HTMLDivElement>('[role="dialog"]'));
    const dialog = container.querySelector<HTMLDivElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(document.activeElement).toBe(dialog);

    const dialogFocusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')
    );
    expect(dialogFocusables.length).toBeGreaterThan(1);

    // Shift+Tab from dialog root wraps to last focusable element inside modal
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
      );
    });
    expect(document.activeElement).toBe(dialogFocusables[dialogFocusables.length - 1]);

    // Closing dialog dismisses cleanly
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Opening and closing full-screen Settings restores focus back to Open Settings trigger
    const settingsBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Settings"]'
    )!;
    act(() => {
      settingsBtn.focus();
      settingsBtn.click();
    });
    await waitForLazyCondition(() =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Back to Game')
      )
    );
    const backBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Back to Game')
    );
    expect(backBtn).toBeDefined();
    act(() => {
      backBtn!.click();
    });
    expect(document.activeElement).toBe(
      container.querySelector<HTMLButtonElement>('button[aria-label="Open Settings"]')
    );
  });

  it('clears pointerStartRef when activePowerUpTool engages while preserving drags across ordinary rebinds, avoids inline 285px subtraction, and keeps status badges non-overlapping', async () => {
    const { Board } = await import('./Board');
    const makePointerEvent = (
      type: string,
      opts: { pointerId: number; clientX: number; clientY: number; button?: number; pointerType?: string }
    ) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      return Object.assign(ev, {
        pointerId: opts.pointerId,
        clientX: opts.clientX,
        clientY: opts.clientY,
        button: opts.button ?? 0,
        pointerType: opts.pointerType ?? 'mouse',
      });
    };

    const onMove1 = vi.fn();
    const onMove2 = vi.fn();
    const onMove3 = vi.fn();
    const baseTiles = [{ id: 't1', value: 2, row: 0, col: 0 }];

    act(() => {
      root!.render(
        <Board
          tiles={baseTiles}
          isDark={false}
          gridSize={4}
          hintDirection={null}
          onMove={onMove1}
          comboStreak={4}
          showDPad={true}
          activePowerUpTool={null}
        />
      );
    });

    const stage = container.querySelector<HTMLDivElement>('.board-stage-with-dpad');
    expect(stage).not.toBeNull();
    expect(stage!.style.maxWidth).toBe('');

    const boardTray = container.querySelector<HTMLDivElement>('[class*="aspect-square"]')!;
    act(() => {
      boardTray.dispatchEvent(
        makePointerEvent('pointerdown', { pointerId: 1, clientX: 15, clientY: 15 })
      );
    });

    // Rebinding onMove while tracking remains enabled preserves active drag
    act(() => {
      root!.render(
        <Board
          tiles={baseTiles}
          isDark={false}
          gridSize={4}
          hintDirection={null}
          onMove={onMove2}
          comboStreak={4}
          showDPad={true}
          activePowerUpTool={null}
        />
      );
    });
    act(() => {
      window.dispatchEvent(
        makePointerEvent('pointerup', { pointerId: 1, clientX: 120, clientY: 15 })
      );
    });
    expect(onMove2).toHaveBeenCalledWith('RIGHT');

    // Enabling activePowerUpTool cancels/clears pointerStartRef so stale coords cannot fire later
    act(() => {
      boardTray.dispatchEvent(
        makePointerEvent('pointerdown', { pointerId: 2, clientX: 15, clientY: 15 })
      );
    });
    act(() => {
      root!.render(
        <Board
          tiles={baseTiles}
          isDark={false}
          gridSize={4}
          hintDirection={null}
          onMove={onMove3}
          comboStreak={4}
          showDPad={true}
          activePowerUpTool="hammer"
          onCancelPowerUp={() => undefined}
        />
      );
    });

    // Status strip keeps armed power-up badge shrinkable next to Combo badge without whitespace-nowrap collisions
    const hammerText = Array.from(container.querySelectorAll('span')).find((el) =>
      el.textContent?.includes('Tap tile to smash')
    );
    expect(hammerText).toBeDefined();
    expect(hammerText!.className).toContain('truncate');
    expect(hammerText!.parentElement!.className).not.toContain('whitespace-nowrap');
    expect(container.textContent).toContain('Combo 4×');

    act(() => {
      root!.render(
        <Board
          tiles={baseTiles}
          isDark={false}
          gridSize={4}
          hintDirection={null}
          onMove={onMove3}
          comboStreak={4}
          showDPad={true}
          activePowerUpTool={null}
        />
      );
    });
    act(() => {
      window.dispatchEvent(
        makePointerEvent('pointerup', { pointerId: 2, clientX: 150, clientY: 15 })
      );
    });
    expect(onMove3).not.toHaveBeenCalled();
  });

  it('skips controls hidden by ancestor wrappers in Header focus trap', () => {
    const styleEl = document.createElement('style');
    styleEl.textContent = '.sm\\:hidden { display: none !important; }';
    container.appendChild(styleEl);

    const mountNode = document.createElement('div');
    container.appendChild(mountNode);
    const localRoot = createRoot(mountNode);

    act(() => {
      localRoot.render(
        <Header
          score={0}
          bestScore={0}
          scorePopups={[]}
          gridSize={4}
          spawnMode="progressive"
          playMode="standard"
          dailyDate="2026-12-21"
          duel={null}
          onChangeGridSize={() => undefined}
          onChangeSpawnMode={() => undefined}
          onToggleDaily={() => undefined}
          onChallengeFriend={() => undefined}
        />
      );
    });

    const trigger = mountNode.querySelector<HTMLButtonElement>(
      'button[aria-label="Choose board size and game mode"]'
    )!;
    act(() => {
      trigger.click();
    });

    const dialog = mountNode.querySelector<HTMLDivElement>(
      '[aria-label="Board size and mode selector"]'
    )!;
    const hiddenMobileClose = dialog.querySelector<HTMLButtonElement>(
      'button[aria-label="Close board selector"]'
    )!;
    expect(hiddenMobileClose).not.toBeNull();

    const firstVisibleBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('4×4')
    )!;
    const challengeBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Friend Duel')
    )!;

    act(() => {
      challengeBtn.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(firstVisibleBtn);

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
      );
    });
    expect(document.activeElement).toBe(challengeBtn);

    act(() => {
      localRoot.unmount();
    });
  });

  it('clears inspectedMistake on Space playback, isolates stacked dialog Tab traps, and enforces >=44px mobile hit areas on Victory/GameOver sign-in buttons', async () => {
    vi.doMock('../utils/replayAndAnalysis', async () => {
      const actual = await vi.importActual<typeof import('../utils/replayAndAnalysis')>(
        '../utils/replayAndAnalysis'
      );
      return {
        ...actual,
        analyzeTopMistakes: () => [
          {
            moveNumber: 1,
            playedDir: 'DOWN' as const,
            bestDir: 'LEFT' as const,
            evalDelta: 25,
            scoreBefore: 0,
            tilesBefore: [],
          },
        ],
      };
    });

    const { VictoryModal, GameOverModal } = await import('./Modals');
    const { ReplayAndMistakesModal } = await import('./ReplayAndMistakesModal');
    const { getThemeById } = await import('../utils/themes');
    const React = await import('react');

    const Harness: React.FC = () => {
      const [replayOpen, setReplayOpen] = React.useState(false);
      return (
        <>
          <VictoryModal
            isOpen={true}
            score={2048}
            biggestTile={2048}
            moves={120}
            timer={90}
            gridSize={4}
            spawnMode="progressive"
            playMode="standard"
            isLoggedIn={false}
            onContinue={() => undefined}
            onNewGame={() => undefined}
            onOpenReplay={() => setReplayOpen(true)}
            onOpenLogin={() => undefined}
          />
          <GameOverModal
            isOpen={false}
            score={1024}
            bestScore={2048}
            biggestTile={1024}
            moves={80}
            timer={60}
            gridSize={4}
            spawnMode="progressive"
            playMode="standard"
            isLoggedIn={false}
            canUndo={false}
            onUndo={() => undefined}
            onNewGame={() => undefined}
            onOpenLogin={() => undefined}
          />
          <ReplayAndMistakesModal
            isOpen={replayOpen}
            onClose={() => setReplayOpen(false)}
            initialTiles={[
              { v: 2, r: 0, c: 0 },
              { v: 2, r: 0, c: 1 },
            ]}
            replayEvents={[{ kind: 'move', dir: 'DOWN', scoreAfter: 0 }]}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={getThemeById('classic-light')}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        </>
      );
    };

    act(() => {
      root!.render(<Harness />);
    });

    const victorySignInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign in to save score globally')
    )!;
    expect(victorySignInBtn.className).toContain('min-h-11');

    const replayTrigger = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Watch Replay & Review Mistakes')
    )!;
    act(() => {
      replayTrigger.click();
    });

    const dialogs = container.querySelectorAll<HTMLDivElement>('[role="dialog"]');
    expect(dialogs.length).toBe(2);
    const replayDialog = dialogs[1];
    expect(document.activeElement).toBe(replayDialog);

    // Tab inside topmost Replay modal stays inside Replay modal instead of fighting Victory modal's trap
    const replayFocusables = Array.from(
      replayDialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')
    );
    const lastReplayFocusable = replayFocusables[replayFocusables.length - 1];
    act(() => {
      lastReplayFocusable.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(replayFocusables[0]);

    // Switch to Mistake Review tab and click Inspect
    const mistakeTabBtn = Array.from(replayDialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Mistake Review')
    )!;
    act(() => {
      mistakeTabBtn.click();
    });
    const inspectBtn = Array.from(replayDialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Inspect')
    )!;
    act(() => {
      inspectBtn.click();
    });
    expect(replayDialog.textContent).toContain('AI preferred LEFT');

    // Space toggles playback cleanly AND clears inspectedMistake banner
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(replayDialog.textContent).not.toContain('AI preferred LEFT');
    expect(replayDialog.textContent).toContain('Pause');

    // Closing Replay removes top stack entry so VictoryModal can still focus/handle Tab
    act(() => {
      replayDialog.querySelector<HTMLButtonElement>('button[aria-label="Close modal"]')!.click();
    });
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(1);

    // Also confirm GameOverModal sign-in button uses min-h-11
    act(() => {
      root!.render(
        <GameOverModal
          isOpen={true}
          score={1024}
          bestScore={2048}
          biggestTile={1024}
          moves={80}
          timer={60}
          gridSize={4}
          spawnMode="progressive"
          playMode="standard"
          isLoggedIn={false}
          canUndo={false}
          onUndo={() => undefined}
          onNewGame={() => undefined}
          onOpenLogin={() => undefined}
        />
      );
    });
    const gameOverSignInBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Sign in to save score globally'))!;
    expect(gameOverSignInBtn.className).toContain('min-h-11');
  });

  it('gives ModalSuspenseFallback dialog focus containment & restoration and enforces >=44px mobile hit targets on rail toggle', async () => {
    let resolveLeaderboardModule!: () => void;
    const leaderboardPromise = new Promise<{ LeaderboardModal: React.FC<{ isOpen: boolean; onClose: () => void }> }>(
      (resolve) => {
        resolveLeaderboardModule = () =>
          resolve({
            LeaderboardModal: ({ onClose }) => (
              <div role="dialog" aria-modal="true" aria-label="Global Highscores Modal" tabIndex={-1}>
                <button type="button" onClick={onClose}>
                  Close Highscores
                </button>
              </div>
            ),
          });
      }
    );

    vi.doMock('./LeaderboardModal', () => leaderboardPromise);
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

    // Mobile side-rail toggle has >= 44px mobile touch height
    const railToggle = container.querySelector<HTMLButtonElement>('aside button[aria-expanded]');
    expect(railToggle).not.toBeNull();
    expect(railToggle!.className).toContain('min-h-11');

    // Focus and open Leaderboard while lazy chunk is suspended
    const leaderboardBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Global Highscores"]'
    )!;
    act(() => {
      leaderboardBtn.focus();
      leaderboardBtn.click();
    });

    const loadingDialog = container.querySelector<HTMLDivElement>(
      '[role="dialog"][aria-label="Loading Global Highscores"]'
    );
    expect(loadingDialog).not.toBeNull();
    expect(loadingDialog!.querySelector('[role="status"]')?.textContent).toContain(
      'Loading Global Highscores'
    );
    expect(document.activeElement).toBe(loadingDialog);

    // Tab wraps within the loading dialog
    const loadingCloseBtn = loadingDialog!.querySelector<HTMLButtonElement>(
      'button[aria-label="Close"]'
    )!;
    expect(loadingCloseBtn.className).toContain('min-w-11');
    expect(loadingCloseBtn.className).toContain('min-h-11');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(loadingCloseBtn);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(loadingCloseBtn);

    // Escape closes suspended dialog and restores focus back to Leaderboard trigger
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(
      container.querySelector('[role="dialog"][aria-label="Loading Global Highscores"]')
    ).toBeNull();
    expect(document.activeElement).toBe(leaderboardBtn);

    // Opening again and resolving module cleanly swaps fallback for loaded Leaderboard dialog
    act(() => {
      leaderboardBtn.click();
    });
    expect(
      container.querySelector('[role="dialog"][aria-label="Loading Global Highscores"]')
    ).not.toBeNull();

    await act(async () => {
      resolveLeaderboardModule();
      await leaderboardPromise;
      await Promise.resolve();
    });
    expect(
      container.querySelector('[role="dialog"][aria-label="Global Highscores Modal"]')
    ).not.toBeNull();
  });

  it('hides mismatched StatsModal bestReplay fallback unless both gridSize and spawnMode match', async () => {
    const { StatsModal } = await import('./StatsModal');
    const emptyStats = {
      gamesPlayed: 1,
      wins2048: 0,
      bestScore: 5000,
      biggestTile: 512,
      fastestWinSeconds: null,
      totalScore: 5000,
      totalMoves: 100,
    };
    const blitz6Replay = {
      score: 12000,
      biggestTile: 1024,
      moves: 300,
      timerSeconds: 90,
      gridSize: 6 as const,
      spawnMode: 'blitz' as const,
      initialTiles: [{ v: 2, r: 0, c: 0 }],
      replayEvents: [{ kind: 'move' as const, dir: 'LEFT' as const, scoreAfter: 4 }],
      recordedAt: '2026-12-20T00:00:00.000Z',
    };

    // 5x5 classic filter with 6x6 blitz global replay must hide banner completely
    act(() => {
      root!.render(
        <StatsModal
          isOpen={true}
          onClose={() => undefined}
          stats={{ 4: emptyStats, 5: emptyStats, 6: emptyStats }}
          modeStats={{}}
          initialGridSize={5}
          initialSpawnMode="classic"
          bestReplay={blitz6Replay}
          onWatchBestReplay={() => undefined}
        />
      );
    });
    expect(container.textContent).not.toContain('Watch');
    expect(container.textContent).not.toContain('Hall of Fame');

    const classicModeBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Classic'
    )!;
    const blitzModeBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Blitz'
    )!;
    expect(classicModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(blitzModeBtn.getAttribute('aria-pressed')).toBe('false');
    const grid5Btn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === '5×5 Board'
    )!;
    const grid4Btn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === '4×4 Board'
    )!;
    expect(grid5Btn.getAttribute('aria-pressed')).toBe('true');
    expect(grid4Btn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('button[aria-label="Close stats"]')?.className).toContain('min-h-11');

    // Switch to matching 6x6 blitz -> shows Best Blitz Run banner
    act(() => {
      root!.unmount();
    });
    root = createRoot(container);
    act(() => {
      root!.render(
        <StatsModal
          isOpen={true}
          onClose={() => undefined}
          stats={{ 4: emptyStats, 5: emptyStats, 6: emptyStats }}
          modeStats={{}}
          initialGridSize={6}
          initialSpawnMode="blitz"
          bestReplay={blitz6Replay}
          onWatchBestReplay={() => undefined}
        />
      );
    });
    expect(container.textContent).toContain('Best Blitz Run');
    expect(container.textContent).toContain('Watch');

    // All-modes view shows global Hall of Fame banner
    act(() => {
      root!.unmount();
    });
    root = createRoot(container);
    act(() => {
      root!.render(
        <StatsModal
          isOpen={true}
          onClose={() => undefined}
          stats={{ 4: emptyStats, 5: emptyStats, 6: emptyStats }}
          modeStats={{}}
          initialGridSize={4}
          initialSpawnMode="all"
          bestReplay={blitz6Replay}
          onWatchBestReplay={() => undefined}
        />
      );
    });
    expect(container.textContent).toContain('Best Run Hall of Fame');
  });

  it('keeps pending ReplayAndMistakesModal analysis across omitted blockedCells rerenders and invalidates cache when equal-length replay content changes', async () => {
    vi.stubGlobal('Worker', class MockWorker {});
    const pendingSignals: AbortSignal[] = [];
    let resolveFirst!: (val: unknown[]) => void;
    const analyzeTopMistakesAsync = vi
      .fn()
      .mockImplementationOnce(
        (
          _initial: unknown,
          _events: unknown,
          _grid: unknown,
          _mode: unknown,
          _topN: unknown,
          _blocked: unknown,
          signal: AbortSignal
        ) => {
          pendingSignals.push(signal);
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
      )
      .mockImplementationOnce(async () => [
        {
          moveNumber: 1,
          playedDir: 'RIGHT' as const,
          bestDir: 'UP' as const,
          evalDelta: 42,
          scoreBefore: 8,
          tilesBefore: [],
        },
      ]);

    vi.doMock('../utils/aiWorkerClient', () => ({
      getBestMoveHintAsync: vi.fn(),
      analyzeTopMistakesAsync,
    }));

    try {
      const { ReplayAndMistakesModal } = await import('./ReplayAndMistakesModal');
      const { getThemeById } = await import('../utils/themes');
      const theme = getThemeById('classic-light');
      const initialTiles = [{ v: 2, r: 0, c: 0 }, { v: 2, r: 0, c: 1 }];
      const eventsA = [{ kind: 'move' as const, dir: 'DOWN' as const, scoreAfter: 4 }];
      const eventsB = [{ kind: 'move' as const, dir: 'RIGHT' as const, scoreAfter: 8 }];

      // Initial mount on Mistakes tab with omitted blockedCells
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            initialTab="mistakes"
            onClose={() => undefined}
            initialTiles={initialTiles}
            replayEvents={eventsA}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });
      expect(analyzeTopMistakesAsync).toHaveBeenCalledTimes(1);
      expect(pendingSignals[0]?.aborted).toBe(false);

      // Rerender with omitted blockedCells while analysis is still pending -> must NOT abort or restart
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            initialTab="mistakes"
            customTitle="Rerendered"
            onClose={() => undefined}
            initialTiles={initialTiles}
            replayEvents={eventsA}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });
      expect(pendingSignals[0]?.aborted).toBe(false);
      expect(analyzeTopMistakesAsync).toHaveBeenCalledTimes(1);

      // Resolve first analysis
      await act(async () => {
        resolveFirst([
          {
            moveNumber: 1,
            playedDir: 'DOWN',
            bestDir: 'LEFT',
            evalDelta: 15,
            scoreBefore: 0,
            tilesBefore: [],
          },
        ]);
        await Promise.resolve();
      });
      expect(container.textContent).toContain('AI preferred LEFT');

      // Rerender again with unchanged inputs -> cache stays valid (still 1 call)
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            initialTab="mistakes"
            onClose={() => undefined}
            initialTiles={initialTiles}
            replayEvents={eventsA}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });
      expect(analyzeTopMistakesAsync).toHaveBeenCalledTimes(1);

      // Rerender with DIFFERENT replayEvents array of identical length (1) -> triggers fresh analysis!
      await act(async () => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            initialTab="mistakes"
            onClose={() => undefined}
            initialTiles={initialTiles}
            replayEvents={eventsB}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
        await Promise.resolve();
      });
      expect(analyzeTopMistakesAsync).toHaveBeenCalledTimes(2);
      expect(container.textContent).toContain('AI preferred UP');
      const tablist = container.querySelector('[role="tablist"]')!;
      expect(tablist).not.toBeNull();
      const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      expect(tabs).toHaveLength(2);
      const [replayTab, mistakeTab] = tabs;
      expect(mistakeTab.getAttribute('aria-selected')).toBe('true');
      expect(mistakeTab.tabIndex).toBe(0);
      expect(replayTab.tabIndex).toBe(-1);
      expect(container.querySelector('#replay-panel-mistakes[role="tabpanel"]')).not.toBeNull();

      // ArrowLeft from Mistake Review tab moves focus/selection to Match Replay panel without changing frame 0
      act(() => {
        mistakeTab.focus();
        tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      });
      expect(replayTab.getAttribute('aria-selected')).toBe('true');
      expect(container.querySelector('#replay-panel-replay[role="tabpanel"]')).not.toBeNull();
      expect(container.textContent).toContain('Move 0 / 1');

      // ArrowRight on Match Replay tab switches back to Mistake Review without advancing frame to 1
      act(() => {
        replayTab.focus();
        tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      });
      expect(mistakeTab.getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(mistakeTab);
      expect(container.querySelector('button[aria-label="Close modal"]')?.className).toContain(
        'min-h-11'
      );
    } finally {
      vi.doUnmock('../utils/aiWorkerClient');
    }
  });

  it('supports push-over drawer toggle with close button, skeleton loader fallbacks, and hold-for-shortcut hints', async () => {
    vi.useFakeTimers();
    try {
      const { ModalSuspenseFallback } = await import('./SuspenseOverlays');
      const { Controls } = await import('./Controls');
      const { useHoldShortcut } = await import('../hooks/useHoldShortcut');

      // 1. ModalSuspenseFallback renders accessible role="status" + shimmer skeleton rows
      act(() => {
        root!.render(<ModalSuspenseFallback onClose={() => undefined} label="Loading Highscores" />);
      });
      const skDialog = container.querySelector('[role="dialog"][aria-label="Loading Highscores"]')!;
      expect(skDialog.querySelector('[role="status"]')?.textContent).toBe('Loading Highscores');
      expect(skDialog.querySelectorAll('.skeleton-shimmer').length).toBeGreaterThanOrEqual(4);

      // 2. Controls hold-for-shortcut long press peeks shortcut without firing New Game click
      const onNewGame = vi.fn();
      function HoldHarness() {
        const { showShortcutBadges, heldControl, setHeldControl } = useHoldShortcut(true);
        return (
          <Controls
            moves={0}
            timer={0}
            onNewGame={onNewGame}
            onUndo={() => undefined}
            canUndo={true}
            undoCount={1}
            isDaily={false}
            isDuel={false}
            spawnMode="progressive"
            hintsEnabled={true}
            onHint={() => undefined}
            isAutoPlaying={false}
            onToggleAutoPlay={() => undefined}
            powerUps={{ hammer: 0, swap: 0, freeze: 0 }}
            freezeActive={false}
            activePowerUpTool={null}
            onActivatePowerUp={() => undefined}
            showShortcutBadges={showShortcutBadges}
            heldControl={heldControl}
            onHoldShortcutPreview={setHeldControl}
          />
        );
      }

      act(() => {
        root!.render(<HoldHarness />);
      });
      const undoBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent?.includes('Undo')
      )!;
      act(() => {
        undoBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        vi.advanceTimersByTime(450);
      });
      expect(container.textContent).toContain('Undo last move');
      expect(container.textContent).toContain('Ctrl+Z');
      act(() => {
        undoBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        undoBtn.click();
      });
      expect(onNewGame).not.toHaveBeenCalled();

      // Holding Alt reveals shortcut badges on buttons until released
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }));
      });
      expect(container.textContent).toContain('^Z');
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
      });
      expect(container.textContent).not.toContain('^Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stacks ReplayAndMistakesModal above GameOverModal when opened from Try Again in App', async () => {
    const deadlockTiles = [
      2, 4, 8, 16,
      32, 64, 128, 256,
      512, 16, 8, 4,
      2, 4, 16, 32,
    ].map((value, idx) => ({
      id: `t-${idx}`,
      value,
      row: Math.floor(idx / 4),
      col: idx % 4,
      isNew: false,
      isMerged: false,
    }));

    localStorage.setItem(
      '2048_game_state_4',
      JSON.stringify({
        gridSize: 4,
        spawnMode: 'progressive',
        playMode: 'standard',
        tiles: deadlockTiles,
        score: 512,
        moves: 40,
        elapsedSeconds: 35,
        hasWon: false,
        wonAcknowledged: false,
        isGameOver: true,
        previousState: null,
        initialTiles: [
          { v: 2, r: 0, c: 0 },
          { v: 2, r: 0, c: 1 },
        ],
        initialScore: 0,
        truncatedMoves: 0,
        replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 4 }],
      })
    );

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
    });

    await waitForLazyCondition(() =>
      Array.from(container.querySelectorAll('[role="dialog"]')).some((d) =>
        d.textContent?.includes('Try Again')
      )
    );

    const openReplayBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Run Replay & Mistake Review')
    )!;
    expect(openReplayBtn).toBeTruthy();

    act(() => {
      openReplayBtn.click();
    });

    // Even before the lazy Replay module finishes loading, its Suspense fallback sits above GameOver (z-[60] > z-50)
    const dialogsDuringOpen = Array.from(container.querySelectorAll<HTMLDivElement>('[role="dialog"]'));
    expect(dialogsDuringOpen.length).toBe(2);
    expect(dialogsDuringOpen[0].textContent).toContain('Try Again');
    expect(dialogsDuringOpen[0].parentElement?.className).toContain('z-50');
    expect(dialogsDuringOpen[1].parentElement?.className).toContain('z-[60]');

    await waitForLazyCondition(() =>
      Array.from(container.querySelectorAll('[role="dialog"]')).some((d) =>
        d.textContent?.includes('Mistake Review')
      )
    );

    const dialogsLoaded = Array.from(container.querySelectorAll<HTMLDivElement>('[role="dialog"]'));
    expect(dialogsLoaded.length).toBe(2);
    const gameOverDialog = dialogsLoaded[0];
    const replayDialog = dialogsLoaded[1];
    expect(gameOverDialog.textContent).toContain('Try Again');
    expect(replayDialog.textContent).toContain('Mistake Review');
    expect(replayDialog.parentElement?.className).toContain('z-[60]');
    expect(gameOverDialog.compareDocumentPosition(replayDialog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(replayDialog);

    // Closing Replay returns cleanly to the GameOver dialog
    act(() => {
      replayDialog.querySelector<HTMLButtonElement>('button[aria-label="Close modal"]')!.click();
    });
    const remainingDialogs = Array.from(container.querySelectorAll<HTMLDivElement>('[role="dialog"]'));
    expect(remainingDialogs.length).toBe(1);
    expect(remainingDialogs[0].textContent).toContain('Try Again');
  });

  it('stacks game controls and Header mode options above the game board', async () => {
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
    });

    const controlsShell = container.querySelector('.game-main-controls')!;
    const boardShell = container.querySelector('.game-main-board')!;
    expect(controlsShell.className).toContain('z-20');
    expect(boardShell.className).toContain('z-10');

    const modeBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Choose board size and game mode"]'
    )!;
    act(() => {
      modeBtn.click();
    });

    expect(controlsShell.className).toContain('z-40');
    expect(
      container.querySelector('[role="dialog"][aria-label="Board size and mode selector"]')
    ).not.toBeNull();

    // Opening mobile Peak/Highscores drawer closes mode menu & elevates rail above nav (z-30) and controls (z-20)
    const railAside = container.querySelector('aside.game-main-rail')!;
    const railBtn = railAside.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(railAside.className).toContain('z-10');
    act(() => {
      railBtn.click();
    });
    expect(railAside.className).toContain('z-40 md:z-10');
    expect(controlsShell.className).toContain('z-20');
  });

  it('renders a large animal companion perched on top of the board without an inline close button', async () => {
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
    });

    const companionEl = container.querySelector('[data-testid="board-companion"]');
    expect(companionEl).not.toBeNull();
    expect(companionEl?.textContent).toContain('Barnaby');
    expect(companionEl?.textContent).not.toContain('Twists head');

    const petBtn = companionEl?.querySelector<HTMLButtonElement>(
      'button[aria-label="Pet Barnaby (Owl)"]'
    );
    expect(petBtn).not.toBeNull();
    const spriteHost = petBtn?.querySelector<HTMLElement>('[data-pet-id="barnaby"]');
    expect(Number.parseInt(spriteHost?.style.width || '0', 10)).toBeGreaterThanOrEqual(80);
    const spriteSheet = spriteHost?.querySelector<HTMLElement>('.pet-sprite-sheet');
    expect(spriteSheet?.style.backgroundImage).toContain('/pets/barnaby.png');
    expect(
      companionEl?.querySelector('button[aria-label="Close Barnaby companion"]')
    ).toBeNull();
  });

  it('renders Practice Drill launcher in Header & App and keeps Practice runs off cloud leaderboards', async () => {
    const onStartPracticeDrill = vi.fn();

    act(() => {
      root!.render(
        <Header
          score={1200}
          bestScore={4096}
          scorePopups={[]}
          gridSize={4}
          spawnMode="progressive"
          playMode="standard"
          dailyDate="2026-12-21"
          duel={null}
          isPractice={true}
          onChangeGridSize={() => undefined}
          onChangeSpawnMode={() => undefined}
          onStartPracticeDrill={onStartPracticeDrill}
          onToggleDaily={() => undefined}
          onChallengeFriend={() => undefined}
        />
      );
    });

    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Choose board size and game mode"]'
    )!;
    expect(trigger.textContent).toContain('Practice');
    expect(container.textContent).toContain('Practice drill');

    act(() => {
      trigger.click();
    });
    const dialog = container.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('Practice drills');
    expect(dialog.textContent).toContain('Corner 1024');
    expect(dialog.textContent).toContain('Escape Tight');
    expect(dialog.textContent).toContain('Fib 987');

    const cornerBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Corner 1024')
    )!;
    act(() => {
      cornerBtn.click();
    });
    expect(onStartPracticeDrill).toHaveBeenCalledWith('corner-1024');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Wire through App: launching a practice drill invokes startPracticeDrill and disables cloud score sync
    vi.useFakeTimers();
    try {
      const submitHighscore = vi.fn().mockResolvedValue({ ok: true });
      const startPracticeDrillMock = vi.fn().mockResolvedValue(undefined);
      const React = await import('react');

      vi.doMock('../utils/api', () => ({
        fetchSession: vi.fn().mockResolvedValue({
          ok: true,
          user: { id: 7, email: 'pro@example.com', displayName: 'Pro', authProvider: 'local' },
          oauthProviders: { google: false },
        }),
        loginWithGmail: vi.fn(),
        logoutSession: vi.fn().mockResolvedValue(undefined),
        fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
        submitHighscore,
        fetchPlayerStats: vi.fn().mockResolvedValue({ ok: true, stats: {} }),
        syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
        fetchCloudProfile: vi.fn().mockResolvedValue({ ok: true, profile: null }),
        syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
      }));

      vi.doMock('../hooks/useGame', async () => {
        const actual = await vi.importActual<typeof import('../hooks/useGame')>('../hooks/useGame');
        return {
          ...actual,
          useGame: (opts: Parameters<typeof actual.useGame>[0]) => {
            const base = actual.useGame(opts);
            const [practiceActive, setPracticeActive] = React.useState(false);
            return {
              ...base,
              gameState: practiceActive
                ? { ...base.gameState, isPractice: true, score: 640, moves: 12 }
                : base.gameState,
              startPracticeDrill: async (id: 'corner-1024' | 'escape-tight' | 'fibonacci-987') => {
                setPracticeActive(true);
                await startPracticeDrillMock(id);
              },
            };
          },
        };
      });

      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await Promise.resolve();
        await Promise.resolve();
      });

      const appModeTrigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Choose board size and game mode"]'
      )!;
      act(() => {
        appModeTrigger.click();
      });
      const fibBtn = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')
      ).find((b) => b.textContent?.includes('Fib 987'))!;
      await act(async () => {
        fibBtn.click();
        await Promise.resolve();
      });

      expect(startPracticeDrillMock).toHaveBeenCalledWith('fibonacci-987');
      expect(container.textContent).toContain('Practice drill');
      expect(container.textContent).toContain('Practice runs stay private');

      await act(async () => {
        vi.advanceTimersByTime(1000);
        await Promise.resolve();
      });
      expect(submitHighscore).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows accessible PWA update toast on game2048:sw-update and posts SKIP_WAITING on Refresh or dismisses cleanly', async () => {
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
    });

    const postMessage = vi.fn();
    const mockWorker = { postMessage } as unknown as ServiceWorker;

    const findSwToast = () =>
      Array.from(container.querySelectorAll<HTMLElement>('[role="status"]')).find((el) =>
        el.textContent?.includes('New update ready')
      ) ?? null;

    act(() => {
      window.dispatchEvent(new CustomEvent('game2048:sw-update', { detail: mockWorker }));
    });

    const statusToast = findSwToast();
    expect(statusToast).not.toBeNull();
    expect(statusToast?.textContent).toContain('New update ready');
    const refreshBtn = Array.from(statusToast!.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Refresh'
    )!;
    expect(refreshBtn).toBeTruthy();

    act(() => {
      refreshBtn.click();
    });
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(findSwToast()).toBeNull();

    // Dispatch again and dismiss without triggering SKIP_WAITING
    const postMessage2 = vi.fn();
    const mockWorker2 = { postMessage: postMessage2 } as unknown as ServiceWorker;
    act(() => {
      window.dispatchEvent(new CustomEvent('game2048:sw-update', { detail: mockWorker2 }));
    });
    const statusToast2 = findSwToast();
    expect(statusToast2).not.toBeNull();
    const dismissBtn = statusToast2!.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss notification"]'
    )!;
    expect(dismissBtn).not.toBeNull();
    act(() => {
      dismissBtn.click();
    });
    expect(postMessage2).not.toHaveBeenCalled();
    expect(findSwToast()).toBeNull();
  });

  it('triggers Duel opponent milestone toast on >=128 progression and resets across rounds in App', async () => {
    let mockOppTile = 64;
    let mockRound = 1;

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

    vi.doMock('../hooks/useDuelRoom', () => ({
      useDuelRoom: () => ({
        duelPlayerId: 'p1',
        duelRoom: {
          seed: 'NOVA-1234',
          round: mockRound,
          roundSeed: mockRound === 1 ? 'NOVA-1234' : 'NOVA-1234-R2',
          gridSize: 4,
          spawnMode: 'progressive',
          status: 'active',
          createdAt: 1,
          updatedAt: 1,
          players: [
            {
              id: 'p1',
              name: 'You',
              score: 500,
              biggestTile: 64,
              moves: 10,
              finished: false,
              lastSeen: Date.now(),
            },
            {
              id: 'p2',
              name: 'Rival',
              score: 620,
              biggestTile: mockOppTile,
              moves: 12,
              finished: false,
              lastSeen: Date.now(),
            },
          ],
        },
        isDuelWaiting: false,
        duelRoomError: null,
        mePlayer: null,
        opponentPlayer: null,
        leaveActiveDuelRoom: vi.fn().mockResolvedValue(undefined),
        triggerDuelRematch: vi.fn().mockResolvedValue(true),
        findQuickMatch: vi.fn().mockResolvedValue(null),
      }),
    }));

    window.history.replaceState({}, '', '/?seed=NOVA-1234&grid=4&mode=progressive');
    try {
      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await Promise.resolve();
      });
      const getDuelToastBtn = () =>
        Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[aria-label="Dismiss notification"]')
        ).find((btn) => btn.parentElement?.textContent?.includes('Rival just forged 128'));

      expect(getDuelToastBtn()).toBeUndefined();

      mockOppTile = 128;
      await act(async () => {
        root!.render(<App />);
      });
      const dismissDuelBtn = getDuelToastBtn();
      expect(dismissDuelBtn).toBeDefined();
      expect(dismissDuelBtn!.parentElement?.textContent).not.toContain('!');

      act(() => {
        dismissDuelBtn!.click();
      });
      expect(getDuelToastBtn()).toBeUndefined();

      // Round 2 resets tracking so 128 triggers again cleanly
      mockRound = 2;
      mockOppTile = 2;
      await act(async () => {
        root!.render(<App />);
      });
      mockOppTile = 128;
      await act(async () => {
        root!.render(<App />);
      });
      expect(getDuelToastBtn()).toBeDefined();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('excludes isPractice from cloud leaderboard uploads when winning corner-1024 drill (2048)', async () => {
    vi.useFakeTimers();
    try {
      const submitHighscore = vi.fn().mockResolvedValue({ ok: true });

      vi.doMock('canvas-confetti', () => ({
        default: Object.assign(vi.fn(), { create: () => vi.fn() }),
      }));

      vi.doMock('../utils/api', () => ({
        fetchSession: vi.fn().mockResolvedValue({
          ok: true,
          user: { id: 7, email: 'pro@example.com', displayName: 'Pro', authProvider: 'local' },
          oauthProviders: { google: false },
        }),
        loginWithGmail: vi.fn(),
        logoutSession: vi.fn().mockResolvedValue(undefined),
        fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
        submitHighscore,
        fetchPlayerStats: vi.fn().mockResolvedValue({ ok: true, stats: {} }),
        syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
        fetchCloudProfile: vi.fn().mockResolvedValue({ ok: true, profile: null }),
        syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
      }));

      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await vi.dynamicImportSettled();
        await Promise.resolve();
        await Promise.resolve();
      });

      const modeTrigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Choose board size and game mode"]'
      )!;
      act(() => {
        modeTrigger.click();
      });

      const cornerBtn = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')
      ).find((b) => b.textContent?.includes('Corner 1024'))!;
      expect(cornerBtn).toBeDefined();

      await act(async () => {
        cornerBtn.click();
        await vi.dynamicImportSettled();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(container.textContent).toContain('Practice drill');
      expect(container.textContent).not.toContain('Reached 2048');

      // corner-1024 deterministic win sequence: UP (128+128->256), LEFT, LEFT, LEFT (1024+1024->2048)
      for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
        act(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        });
        await act(async () => {
          vi.advanceTimersByTime(150);
          await Promise.resolve();
        });
      }

      await act(async () => {
        await vi.dynamicImportSettled();
        await Promise.resolve();
      });

      expect(container.textContent).toContain('Reached 2048');

      await act(async () => {
        vi.advanceTimersByTime(3000);
        await Promise.resolve();
      });

      expect(submitHighscore).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back on OAuth error dynamic import rejection and prevents slow import from restoring error after dismissal', async () => {
    vi.doMock('../utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({ ok: true, user: null, oauthProviders: { google: false } }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({ ok: false }),
      syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
    }));

    // 1. Dynamic import rejection sets safe fallback error message
    let rejectOAuth!: (err: Error) => void;
    const rejectingOAuthPromise = new Promise<typeof import('../utils/oauthErrors')>((_, reject) => {
      rejectOAuth = reject;
    });
    vi.doMock('../utils/oauthErrors', () => rejectingOAuthPromise);

    const waitForDomCondition = async <T,>(check: () => T | null | undefined): Promise<T> => {
      let matched: T | null | undefined = null;
      await vi.waitFor(
        async () => {
          await act(async () => {
            await Promise.resolve();
          });
          matched = check();
          expect(matched).toBeTruthy();
        },
        { timeout: 2000, interval: 10 }
      );
      return matched!;
    };

    window.history.replaceState({}, '', '/?authError=access_denied');
    try {
      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await Promise.resolve();
      });
      await waitForDomCondition(() => container.querySelector('#gmail-input'));

      await act(async () => {
        rejectOAuth(new Error('ChunkLoadError'));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(container.textContent).toContain('Google sign-in could not be completed. Please try again.');

      // 2. Slow dynamic import resolving after Play as Guest dismissal must not restore oauthLoginError
      act(() => {
        root!.unmount();
      });
      vi.resetModules();
      root = createRoot(container);

      vi.doMock('../utils/api', () => ({
        fetchSession: vi.fn().mockResolvedValue({ ok: true, user: null, oauthProviders: { google: false } }),
        loginWithGmail: vi.fn(),
        logoutSession: vi.fn().mockResolvedValue(undefined),
        fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
        submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
        fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
        syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
        fetchCloudProfile: vi.fn().mockResolvedValue({ ok: false }),
        syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
      }));

      let resolveSlowOAuth!: (mod: typeof import('../utils/oauthErrors')) => void;
      const slowOAuthPromise = new Promise<typeof import('../utils/oauthErrors')>((resolve) => {
        resolveSlowOAuth = resolve;
      });
      vi.doMock('../utils/oauthErrors', () => slowOAuthPromise);

      window.history.replaceState({}, '', '/?authError=access_denied');
      const { default: AppSecond } = await import('../App');
      await act(async () => {
        root!.render(<AppSecond />);
        await Promise.resolve();
      });

      const guestBtn = await waitForDomCondition(() =>
        Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
          b.textContent?.includes('Continue as Guest')
        )
      );

      act(() => {
        guestBtn.click();
      });
      expect(container.querySelector('#gmail-input')).toBeNull();

      await act(async () => {
        resolveSlowOAuth({
          parseOAuthQueryError: () => 'Google sign-in was cancelled. You can retry or continue as Guest.',
        });
        await Promise.resolve();
        await Promise.resolve();
      });

      const signInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent?.trim() === 'Sign in'
      )!;
      act(() => {
        signInBtn.click();
      });
      await waitForDomCondition(() => container.querySelector('#gmail-input'));
      expect(container.textContent).not.toContain('Google sign-in was cancelled');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('handles share helper dynamic import failure in Duel challenge and copy link without throwing', async () => {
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

    vi.doMock('../hooks/useDuelRoom', () => ({
      useDuelRoom: () => ({
        duelPlayerId: 'p1',
        duelRoom: null,
        isDuelWaiting: false,
        duelRoomError: null,
        mePlayer: null,
        opponentPlayer: null,
        leaveActiveDuelRoom: vi.fn().mockResolvedValue(undefined),
        triggerDuelRematch: vi.fn().mockResolvedValue(true),
        findQuickMatch: vi.fn().mockResolvedValue(null),
      }),
    }));

    vi.doMock('../utils/share', () => Promise.reject(new Error('ChunkLoadError')));

    try {
      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await Promise.resolve();
      });

      const modeTrigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Choose board size and game mode"]'
      )!;
      act(() => {
        modeTrigger.click();
      });

      const friendDuelBtn = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')
      ).find((b) => b.textContent?.includes('Friend Duel'))!;
      await act(async () => {
        friendDuelBtn.click();
        await Promise.resolve();
        await Promise.resolve();
      });

      // Duel room & seed message preserved on share import failure
      expect(container.textContent).toContain('Duel room ready (');
      expect(container.textContent).toContain('waiting for opponent to join');

      // Copy current duel link fallback toast executes cleanly
      const copyDuelBtn = container.querySelector<HTMLButtonElement>(
        'button[title="Copy Duel invite link"]'
      )!;
      expect(copyDuelBtn).not.toBeNull();
      await act(async () => {
        copyDuelBtn.click();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(container.textContent).toContain('Share seed ');
      expect(container.textContent).toContain('with your friend to start the duel');
      expect(copyDuelBtn.textContent).toContain('Invite');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});
