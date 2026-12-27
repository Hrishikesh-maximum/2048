import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudProfileData } from './utils/api';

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

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function waitForLazyMount(check: () => unknown): Promise<void> {
  for (let i = 0; i < 40 && !check(); i++) {
    await act(async () => {
      await vi.dynamicImportSettled();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(10);
    });
  }
  expect(check()).toBeTruthy();
}

describe('App Cloud Profile Hydration Gate', () => {
  let cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    for (const fn of cleanups) fn();
    cleanups = [];
    vi.doUnmock('./utils/api');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetModules();
  });

  it('blocks syncCloudProfile on initial session restore until fetchCloudProfile finishes hydrating', async () => {
    const profileDeferred = createDeferred<{ ok: boolean; profile?: CloudProfileData | null }>();
    const syncCloudProfile = vi.fn().mockResolvedValue({ ok: true });

    vi.doMock('./utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: {
          id: 42,
          displayName: 'HydrationTester',
          maskedEmail: 'h***@gmail.com',
        },
        bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
      }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn(() => profileDeferred.promise),
      syncCloudProfile,
    }));

    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });

    await act(async () => {
      root.render(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Advance well past the 1500ms upload debounce while fetchCloudProfile is still unresolved
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(syncCloudProfile).not.toHaveBeenCalled();

    // Now resolve fetchCloudProfile with cloud settings & achievements
    await act(async () => {
      profileDeferred.resolve({
        ok: true,
        profile: {
          settings: { themeId: 'dracula-velvet', soundEnabled: false },
          achievements: { 'purist-2048': '2026-12-20T01:00:00Z' },
          extraBests: {},
        },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(1600);
    });

    expect(syncCloudProfile).toHaveBeenCalledTimes(1);
    expect(syncCloudProfile.mock.calls[0][0].settings).toEqual(
      expect.objectContaining({
        themeId: 'dracula-velvet',
        soundEnabled: false,
      })
    );
  });

  it('blocks syncCloudProfile after Gmail login until fetchCloudProfile finishes hydrating', async () => {
    const profileDeferred = createDeferred<{ ok: boolean; profile?: CloudProfileData | null }>();
    const syncCloudProfile = vi.fn().mockResolvedValue({ ok: true });

    vi.doMock('./utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({ ok: true, user: null }),
      loginWithGmail: vi.fn().mockResolvedValue({
        ok: true,
        user: {
          id: 99,
          displayName: 'ManualLogin',
          maskedEmail: 'm***@gmail.com',
        },
        bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
      }),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn(() => profileDeferred.promise),
      syncCloudProfile,
    }));

    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });

    await act(async () => {
      root.render(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    // App lands directly on the playable board without an upfront login wall
    expect(container.querySelector('#gmail-input')).toBeNull();
    const signInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Sign in'
    )!;
    expect(signInBtn).toBeDefined();

    act(() => {
      signInBtn.click();
    });
    await waitForLazyMount(() => container.querySelector('#gmail-input'));

    const emailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const passwordInput = container.querySelector<HTMLInputElement>('#password-input')!;
    const form = emailInput.closest('form')!;

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(emailInput, 'player@gmail.com');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(passwordInput, 'player-pass-123');
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    // Debounce elapses while fetchCloudProfile is still in flight -> must NOT overwrite cloud profile
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(syncCloudProfile).not.toHaveBeenCalled();

    // Complete hydration with stored cloud preferences
    await act(async () => {
      profileDeferred.resolve({
        ok: true,
        profile: {
          settings: { themeId: 'cyberpunk-neon', hintsEnabled: false },
          achievements: {},
          extraBests: {},
        },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(1600);
    });

    expect(syncCloudProfile).toHaveBeenCalledTimes(1);
    expect(syncCloudProfile.mock.calls[0][0].settings).toEqual(
      expect.objectContaining({
        themeId: 'cyberpunk-neon',
        hintsEnabled: false,
      })
    );
  });

  it('does not submit stale guest bestScore paired with active move count=1 on live sync', async () => {
    localStorage.setItem('2048_best_score_4', '25000');
    const submitHighscore = vi.fn().mockResolvedValue({ ok: true });
    const syncCloudProfile = vi.fn().mockResolvedValue({ ok: true });

    vi.doMock('./utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: {
          id: 55,
          displayName: 'CoherentSync',
          maskedEmail: 'c***@gmail.com',
        },
        bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
      }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore,
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({ ok: true, profile: null }),
      syncCloudProfile,
    }));

    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });

    await act(async () => {
      root.render(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Trigger one arrow move and advance past move + sync debounce timers
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    for (const [payload] of submitHighscore.mock.calls) {
      expect(payload.score).not.toBe(25000);
    }
  });

  it('retries transient fetchPlayerStats failures, merges remote stats, and enables subsequent syncPlayerStats', async () => {
    const fetchPlayerStats = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, offline: true })
      .mockResolvedValueOnce({
        ok: true,
        stats: {
          4: {
            gamesPlayed: 5,
            wins2048: 2,
            fastestWinSeconds: 95,
            totalScore: 22000,
            totalMoves: 800,
            bestScore: 14000,
            biggestTile: 2048,
          },
          5: { gamesPlayed: 0, wins2048: 0, fastestWinSeconds: null, totalScore: 0, totalMoves: 0, bestScore: 0, biggestTile: 2 },
          6: { gamesPlayed: 0, wins2048: 0, fastestWinSeconds: null, totalScore: 0, totalMoves: 0, bestScore: 0, biggestTile: 2 },
        },
      });
    const syncPlayerStats = vi.fn().mockResolvedValue({ ok: true });

    vi.doMock('./utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: {
          id: 77,
          displayName: 'RetryStatsUser',
          maskedEmail: 'r***@gmail.com',
        },
        bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
      }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore: vi.fn().mockResolvedValue({ ok: true }),
      fetchPlayerStats,
      syncPlayerStats,
      fetchCloudProfile: vi.fn().mockResolvedValue({ ok: true, profile: null }),
      syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
    }));

    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });

    await act(async () => {
      root.render(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    // First attempt failed -> retry timer fires at 2000ms and hydrates + opens sync gate
    expect(syncPlayerStats).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(fetchPlayerStats).toHaveBeenCalledTimes(2);

    // Debounced stats sync runs at +1000ms with merged remote stats intact
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    expect(syncPlayerStats).toHaveBeenCalled();
    expect(syncPlayerStats.mock.calls[0][1].gamesPlayed).toBe(5);
  });
});
