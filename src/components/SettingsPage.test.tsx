import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';
import { DEFAULT_SETTINGS, useSettings } from '../hooks/useSettings';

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
  user,
  googleOAuthEnabled,
  onAccountUpdated,
  onClose,
  onExportBackup,
  onClearLocalScores,
}: {
  user?: { id: number; email: string; displayName: string; hasPassword?: boolean; hasGoogleLinked?: boolean } | null;
  googleOAuthEnabled?: boolean;
  onAccountUpdated?: (user: { id: number; email: string; displayName: string; hasPassword?: boolean; hasGoogleLinked?: boolean }) => void;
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
      user={user}
      googleOAuthEnabled={googleOAuthEnabled}
      onAccountUpdated={onAccountUpdated}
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
    expect(container.textContent).toContain('Random theme');
    expect(container.textContent).not.toContain('Surprise me');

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
    expect(container.textContent).toContain('AI Move Hints (H Key)');
    expect(container.textContent).not.toContain('Smart AI Hints');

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

    expect(
      container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]').length
    ).toBe(14);

    const monoBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Mono'
    );
    act(() => {
      monoBtn!.click();
    });

    const oliveBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')).find(
      (b) => b.textContent?.includes('Olive') && b.textContent?.includes('Yawns & naps')
    );
    expect(oliveBtn).toBeTruthy();
    act(() => {
      oliveBtn!.click();
    });
    expect(oliveBtn?.getAttribute('aria-pressed')).toBe('true');

    const companionSwitch = switches().find((s) =>
      s.textContent?.includes('Show Animal Companion')
    );
    expect(companionSwitch?.getAttribute('aria-checked')).toBe('true');
    act(() => {
      companionSwitch!.click();
    });
    expect(companionSwitch?.getAttribute('aria-checked')).toBe('false');

    const saved = JSON.parse(memoryStorage.getItem('2048_settings') || '{}');
    expect(saved.autoContinue2048).toBe(true);
    expect(saved.tileFont).toBe('mono');
    expect(saved.companionCharacter).toBe('olive');
    expect(saved.companionEnabled).toBe(false);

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

  it('supports in-place Google linking prompt and attaching an account password while signed in', async () => {
    const onAccountUpdated = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          user: {
            id: 42,
            email: 'player@gmail.com',
            displayName: 'PlayerOne',
            hasPassword: true,
            hasGoogleLinked: false,
          },
          bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    act(() => {
      root!.render(
        <SettingsTestHarness
          user={{
            id: 42,
            email: 'player@gmail.com',
            displayName: 'PlayerOne',
            hasPassword: false,
            hasGoogleLinked: false,
          }}
          googleOAuthEnabled={true}
          onAccountUpdated={onAccountUpdated}
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });

    const dataTab = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Data & Shortcuts'))!;
    act(() => {
      dataTab.click();
    });

    expect(container.textContent).toContain('Link Google account');
    const setPwBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Set account password')
    )!;
    expect(setPwBtn).toBeDefined();

    act(() => {
      setPwBtn.click();
    });
    const pwInput = container.querySelector<HTMLInputElement>('#settings-account-password')!;
    expect(pwInput).not.toBeNull();

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(pwInput, 'strong-account-pw-2048');
      pwInput.dispatchEvent(new Event('input', { bubbles: true }));
      pwInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({
      email: 'player@gmail.com',
      mode: 'signup',
      password: 'strong-account-pw-2048',
    });
    expect(onAccountUpdated).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Password attached to your account');
  });

  it('shows security card when user.hasPassword is true, disables Cancel while saving, and ignores delayed completion after sign-out or account switch', async () => {
    const onAccountUpdated = vi.fn();
    let resolveAttach!: (res: Response) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveAttach = resolve;
        })
    );
    vi.stubGlobal('fetch', fetchMock);

    // Password-only user (no OAuth/Google link) still sees security card with Password enabled
    act(() => {
      root!.render(
        <SettingsTestHarness
          user={{
            id: 7,
            email: 'pwonly@acme-corp.io',
            displayName: 'PwOnly',
            hasPassword: true,
            hasGoogleLinked: false,
          }}
          googleOAuthEnabled={false}
          onAccountUpdated={onAccountUpdated}
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });
    const dataTabBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Data & Shortcuts'))!;
    act(() => {
      dataTabBtn.click();
    });
    expect(container.textContent).toContain('Password enabled');

    // Switch to Account A without password, open password setup, verify Cancel disabled during save & stale completion rejected after switch to B
    const accountA = {
      id: 101,
      email: 'accounta@gmail.com',
      displayName: 'AccountA',
      hasPassword: false,
      hasGoogleLinked: false,
    };
    const accountB = {
      id: 202,
      email: 'accountb@gmail.com',
      displayName: 'AccountB',
      hasPassword: true,
      hasGoogleLinked: false,
    };

    act(() => {
      root!.render(
        <SettingsTestHarness
          user={accountA}
          googleOAuthEnabled={false}
          onAccountUpdated={onAccountUpdated}
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });

    const toggleBtn = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) =>
          b.textContent?.includes('Set account password') ||
          b.textContent?.includes('Cancel password setup')
      )!;
    act(() => {
      toggleBtn().click();
    });
    const cancelBeforeSubmit = toggleBtn();
    expect(cancelBeforeSubmit.textContent).toContain('Cancel password setup');
    expect(cancelBeforeSubmit.disabled).toBe(false);

    const pwInput = container.querySelector<HTMLInputElement>('#settings-account-password')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(pwInput, 'account-a-pass-2048');
      pwInput.dispatchEvent(new Event('input', { bubbles: true }));
      pwInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(toggleBtn().disabled).toBe(true);

    // Switch user to Account B before Account A's request completes -> resolving delayed response must NOT trigger onAccountUpdated
    act(() => {
      root!.render(
        <SettingsTestHarness
          user={accountB}
          googleOAuthEnabled={false}
          onAccountUpdated={onAccountUpdated}
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });
    await act(async () => {
      resolveAttach(
        new Response(
          JSON.stringify({
            ok: true,
            user: { ...accountA, hasPassword: true },
            bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onAccountUpdated).not.toHaveBeenCalled();

    // Direct useCloudSync guard: updateAccountState ignores updates after signOutUser or account mismatch while accepting active user updates
    const { useCloudSync } = await import('../hooks/useCloudSync');
    let latestSync: ReturnType<typeof useCloudSync> | null = null;
    const stableMergeBest = vi.fn();
    const stableMergeStats = vi.fn();
    const stableApplyProfile = vi.fn();
    const stableStats = {
      4: { gamesPlayed: 0, wins2048: 0, bestScore: 0, biggestTile: 2, fastestWinSeconds: null, totalScore: 0, totalMoves: 0 },
      5: { gamesPlayed: 0, wins2048: 0, bestScore: 0, biggestTile: 2, fastestWinSeconds: null, totalScore: 0, totalMoves: 0 },
      6: { gamesPlayed: 0, wins2048: 0, bestScore: 0, biggestTile: 2, fastestWinSeconds: null, totalScore: 0, totalMoves: 0 },
    };
    const stableSettings = DEFAULT_SETTINGS;
    const fetchSessionSpy = vi.fn().mockResolvedValue({ ok: true, user: accountA });
    const logoutSpy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/me')) {
          return new Response(JSON.stringify(await fetchSessionSpy()), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/api/auth/logout')) {
          await logoutSpy();
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: false, leaderboard: [] }), { status: 200 });
      })
    );

    function SyncHarness({ onSync }: { onSync: (val: ReturnType<typeof useCloudSync>) => void }) {
      const syncState = useCloudSync({
        settings: stableSettings,
        unlockedAchievements: {},
        stats: stableStats,
        bestScore: 0,
        bestReplay: null,
        gridSize: 4,
        leaderboardGridSize: 4,
        activeLeaderboardMode: 'progressive',
        dailyDate: '2026-12-27',
        supportsCloudLeaderboard: true,
        gameScore: 0,
        gameTiles: [],
        gameMoves: 0,
        gameElapsedSeconds: 0,
        isDaily: false,
        mergeRemoteBestScores: stableMergeBest,
        mergeRemoteStats: stableMergeStats,
        applyCloudProfile: stableApplyProfile,
      });
      useEffect(() => {
        onSync(syncState);
      }, [syncState, onSync]);
      return null;
    }

    const captureSync = (val: ReturnType<typeof useCloudSync>) => {
      latestSync = val;
    };

    await act(async () => {
      root!.render(<SyncHarness onSync={captureSync} />);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latestSync!.user?.id).toBe(101);

    // Valid update for active Account A works
    act(() => {
      latestSync!.updateAccountState({ ...accountA, hasPassword: true });
    });
    expect(latestSync!.user?.hasPassword).toBe(true);

    // Mismatched update for Account B cannot replace Account A
    act(() => {
      latestSync!.updateAccountState(accountB);
    });
    expect(latestSync!.user?.id).toBe(101);

    // Sign out then attempt stale Account A update -> stays signed out (null)
    await act(async () => {
      await latestSync!.signOutUser();
    });
    expect(latestSync!.user).toBeNull();
    act(() => {
      latestSync!.updateAccountState({ ...accountA, hasPassword: true });
    });
    expect(latestSync!.user).toBeNull();
  });

  it('supports swiping horizontally between Settings tabs and swiping right to go back', () => {
    const onClose = vi.fn();
    act(() => {
      root!.render(
        <SettingsTestHarness
          onClose={onClose}
          onExportBackup={vi.fn()}
          onClearLocalScores={vi.fn()}
        />
      );
    });

    const fireSwipe = (target: EventTarget, startX: number, endX: number) => {
      const startEvt = new Event('touchstart', { bubbles: true });
      Object.defineProperty(startEvt, 'touches', {
        value: [{ clientX: startX, clientY: 200 }],
      });
      const endEvt = new Event('touchend', { bubbles: true });
      Object.defineProperty(endEvt, 'changedTouches', {
        value: [{ clientX: endX, clientY: 205 }],
      });
      act(() => {
        target.dispatchEvent(startEvt);
        target.dispatchEvent(endEvt);
      });
    };

    const panel = container.querySelector('.animate-tab-panel')!;
    // Swipe left from Themes -> opens Gameplay tab
    fireSwipe(panel, 280, 120);
    expect(container.textContent).toContain('Gameplay & Control Preferences');

    // Left-edge swipe right anywhere -> navigates back via onClose
    fireSwipe(window, 16, 160);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('edits player display name via PATCH /api/profile in Data & Shortcuts tab', async () => {
    const onAccountUpdated = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          user: {
            id: 42,
            email: 'player@gmail.com',
            displayName: 'GrandMaster',
            hasPassword: true,
            hasGoogleLinked: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    act(() => {
      root!.render(
        <SettingsTestHarness
          user={{
            id: 42,
            email: 'player@gmail.com',
            displayName: 'PlayerOne',
            hasPassword: true,
            hasGoogleLinked: false,
          }}
          onAccountUpdated={onAccountUpdated}
          onClose={() => undefined}
          onExportBackup={() => undefined}
          onClearLocalScores={() => undefined}
        />
      );
    });

    const dataTabBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes('Data & Shortcuts'))!;
    act(() => {
      dataTabBtn.click();
    });

    const editNameBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Edit player name')
    )!;
    expect(editNameBtn).toBeDefined();

    act(() => {
      editNameBtn.click();
    });

    const nameInput = container.querySelector<HTMLInputElement>('#settings-player-name')!;
    expect(nameInput).not.toBeNull();
    expect(nameInput.value).toBe('PlayerOne');

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(nameInput, 'A');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      nameInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Player name must be between 2 and 40 characters.');

    await act(async () => {
      setter.call(nameInput, '  GrandMaster  ');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      nameInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/profile');
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('PATCH');
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({
      displayName: 'GrandMaster',
    });
    expect(onAccountUpdated).toHaveBeenCalledWith({
      id: 42,
      email: 'player@gmail.com',
      displayName: 'GrandMaster',
      hasPassword: true,
      hasGoogleLinked: false,
    });
    expect(container.textContent).toContain('Player name updated');
  });
});
