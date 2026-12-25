import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GmailLoginPage } from './GmailLoginPage';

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

describe('Cloud Best-Replay Ownership, Classic Sync & Gmail Handle Notice', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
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
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.resetModules();
  });

  it('does not upload a local bestReplay owned by another user account (ownerUserId mismatch)', async () => {
    localStorage.setItem(
      '2048_best_replay',
      JSON.stringify({
        ownerUserId: 101,
        score: 9200,
        biggestTile: 1024,
        moves: 210,
        timerSeconds: 180,
        gridSize: 4,
        spawnMode: 'progressive',
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 9200 }],
        recordedAt: '2026-12-20T00:00:00.000Z',
      })
    );

    const submitHighscore = vi.fn().mockResolvedValue({ ok: true });
    const syncCloudProfile = vi.fn().mockResolvedValue({ ok: true });
    vi.doMock('../utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: {
          id: 202,
          email: 'second@gmail.com',
          displayName: 'SecondPlayer',
          bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
        },
      }),
      loginWithGmail: vi.fn(),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore,
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({
        ok: true,
        profile: {},
      }),
      syncCloudProfile,
    }));

    const { default: App } = await import('../App');

    await act(async () => {
      root!.render(<App />);
      await vi.advanceTimersByTimeAsync(1500);
    });

    const uploadedOtherReplayScore = submitHighscore.mock.calls.some(
      ([payload]) => payload?.score === 9200
    );
    expect(uploadedOtherReplayScore).toBe(false);
  });

  it('reconciles a Classic bestReplay only once per record for its owner account', async () => {
    localStorage.setItem('2048_spawn_mode', 'classic');
    localStorage.setItem(
      '2048_best_replay',
      JSON.stringify({
        ownerUserId: 202,
        score: 4800,
        biggestTile: 512,
        moves: 130,
        timerSeconds: 95,
        gridSize: 4,
        spawnMode: 'classic',
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move', dir: 'RIGHT', scoreAfter: 4800 }],
        recordedAt: '2026-12-20T01:00:00.000Z',
      })
    );

    const classicUser = {
      id: 202,
      email: 'classic@gmail.com',
      displayName: 'ClassicAce',
      bestScores: { best4: 4800, biggest4: 512, best6: 0, biggest6: 2 },
    };
    const submitHighscore = vi.fn().mockResolvedValue({ ok: true });
    const syncCloudProfile = vi.fn().mockResolvedValue({ ok: true });
    vi.doMock('../utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: classicUser,
      }),
      loginWithGmail: vi.fn().mockResolvedValue({
        ok: true,
        user: classicUser,
        bestScores: classicUser.bestScores,
      }),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore,
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({
        ok: true,
        profile: {},
      }),
      syncCloudProfile,
    }));

    const { default: App } = await import('../App');

    await act(async () => {
      root!.render(<App />);
      await vi.advanceTimersByTimeAsync(1500);
    });

    // Sign out and sign back in with the same account; Classic bestReplay must not duplicate-upload
    const signOutBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign out')
    )!;
    await act(async () => {
      signOutBtn.click();
      await vi.advanceTimersByTimeAsync(50);
    });
    const signInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Sign in')
    )!;
    act(() => {
      signInBtn.click();
    });
    const gmailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const form = gmailInput.closest('form')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(gmailInput, 'classic@gmail.com');
      gmailInput.dispatchEvent(new Event('input', { bubbles: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(1500);
    });

    const replayUploads = submitHighscore.mock.calls.filter(
      ([payload]) => payload?.score === 4800 && payload?.mode === 'classic'
    );
    expect(replayUploads).toHaveLength(1);
    expect(replayUploads[0][0]).toEqual({
      gridSize: 4,
      mode: 'classic',
      score: 4800,
      biggestTile: 512,
      moves: 130,
    });
  });

  it('displays the permanent-handle lock notice directly under #name-input in zero-OAuth mode', async () => {
    await act(async () => {
      root!.render(
        <GmailLoginPage
          isDarkTheme={true}
          themeId="midnight-slate"
          onToggleTheme={() => undefined}
          onOpenSettings={() => undefined}
          onLoginSuccess={() => undefined}
          onPlayAsGuest={() => undefined}
        />
      );
      await Promise.resolve();
    });

    const nameInput = container.querySelector<HTMLInputElement>('#name-input');
    expect(nameInput).not.toBeNull();
    const fieldGroup = nameInput!.closest('.space-y-4');
    expect(fieldGroup?.textContent).toContain(
      'First sign-in sets your permanent handle for this Gmail; returning sign-ins keep it unchanged.'
    );
  });

  it('waits for existing GIS script load, omits empty displayName, and survives theme changes during pending OAuth login', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'oauth-client-id.apps.googleusercontent.com');

    const existingScript = document.createElement('script');
    existingScript.src = 'https://accounts.google.com/gsi/client';
    document.head.appendChild(existingScript);

    let capturedCallback: ((resp: { credential?: string }) => void) | undefined;
    const renderButton = vi.fn();
    let resolveLoginFetch!: (res: Response) => void;
    const loginFetchPromise = new Promise<Response>((resolve) => {
      resolveLoginFetch = resolve;
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/scores')) {
        return Promise.resolve(
          new Response(JSON.stringify({ ok: true, leaderboard: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
      return loginFetchPromise;
    });
    vi.stubGlobal('fetch', fetchMock);

    const onLoginSuccess = vi.fn();
    const { GmailLoginPage: OAuthLoginPage } = await import('./GmailLoginPage');

    try {
      await act(async () => {
        root!.render(
          <OAuthLoginPage
            isDarkTheme={true}
            themeId="midnight-slate"
            onToggleTheme={() => undefined}
            onOpenSettings={() => undefined}
            onLoginSuccess={onLoginSuccess}
            onPlayAsGuest={() => undefined}
          />
        );
        await Promise.resolve();
      });

      expect(renderButton).not.toHaveBeenCalled();

      (window as unknown as { google?: unknown }).google = {
        accounts: {
          id: {
            initialize: (cfg: { callback: (resp: { credential?: string }) => void }) => {
              capturedCallback = cfg.callback;
            },
            renderButton,
          },
        },
      };

      await act(async () => {
        existingScript.dispatchEvent(new Event('load'));
        await Promise.resolve();
      });

      expect(renderButton).toHaveBeenCalled();
      expect(capturedCallback).toBeDefined();

      // Trigger Google sign-in callback, toggle theme while request is in flight, then resolve
      act(() => {
        capturedCallback!({ credential: 'google-id-token-123' });
      });

      const loginCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/auth/login'));
      expect(loginCall).toBeDefined();
      const sentBody = JSON.parse(String((loginCall![1] as RequestInit).body));
      expect(sentBody).toEqual({ email: '', idToken: 'google-id-token-123' });
      expect(Object.hasOwn(sentBody, 'displayName')).toBe(false);

      await act(async () => {
        root!.render(
          <OAuthLoginPage
            isDarkTheme={false}
            themeId="classic-light"
            onToggleTheme={() => undefined}
            onOpenSettings={() => undefined}
            onLoginSuccess={onLoginSuccess}
            onPlayAsGuest={() => undefined}
          />
        );
        await Promise.resolve();
      });

      await act(async () => {
        resolveLoginFetch(
          new Response(
            JSON.stringify({
              ok: true,
              user: { id: 777, email: 'oauth@gmail.com', displayName: 'GooglePro' },
              bestScores: { best4: 100, biggest4: 16, best6: 0, biggest6: 2 },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onLoginSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ id: 777, displayName: 'GooglePro' }),
        { best4: 100, biggest4: 16, best6: 0, biggest6: 2 }
      );
    } finally {
      existingScript.remove();
      delete (window as unknown as { google?: unknown }).google;
    }
  });

  it('retries failed bestReplay reconciliation on subsequent login and prevents user B from claiming user A run ownership', async () => {
    localStorage.setItem(
      '2048_best_replay',
      JSON.stringify({
        ownerUserId: 303,
        score: 6400,
        biggestTile: 512,
        moves: 180,
        timerSeconds: 120,
        gridSize: 4,
        spawnMode: 'progressive',
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 6400 }],
        recordedAt: '2026-12-20T02:00:00.000Z',
      })
    );

    const userA = {
      id: 303,
      email: 'usera@gmail.com',
      displayName: 'UserA',
      bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
    };
    const userB = {
      id: 404,
      email: 'userb@gmail.com',
      displayName: 'UserB',
      bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
    };

    const submitHighscore = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, offline: true })
      .mockResolvedValue({ ok: true });
    let activeLoginUser = userA;

    vi.doMock('../utils/api', () => ({
      fetchSession: vi.fn().mockResolvedValue({
        ok: true,
        user: userA,
        bestScores: userA.bestScores,
      }),
      loginWithGmail: vi.fn().mockImplementation(async () => ({
        ok: true,
        user: activeLoginUser,
        bestScores: activeLoginUser.bestScores,
      })),
      logoutSession: vi.fn().mockResolvedValue(undefined),
      fetchLeaderboard: vi.fn().mockResolvedValue({ ok: true, leaderboard: [] }),
      submitHighscore,
      fetchPlayerStats: vi.fn().mockResolvedValue({ ok: false }),
      syncPlayerStats: vi.fn().mockResolvedValue({ ok: true }),
      fetchCloudProfile: vi.fn().mockResolvedValue({ ok: true, profile: {} }),
      syncCloudProfile: vi.fn().mockResolvedValue({ ok: true }),
    }));

    const { default: App } = await import('../App');

    // Initial login fails submitHighscore -> must allow retry on next login
    await act(async () => {
      root!.render(<App />);
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(submitHighscore.mock.calls.filter(([p]) => p?.score === 6400)).toHaveLength(1);

    // Sign out and sign back in as User A -> retry succeeds
    const signOutBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign out')
    )!;
    await act(async () => {
      signOutBtn.click();
      await vi.advanceTimersByTimeAsync(50);
    });
    const signInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign in')
    )!;
    act(() => {
      signInBtn.click();
    });
    const gmailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(gmailInput, 'usera@gmail.com');
      gmailInput.dispatchEvent(new Event('input', { bubbles: true }));
      gmailInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(submitHighscore.mock.calls.filter(([p]) => p?.score === 6400)).toHaveLength(2);

    // Play 1 move as User A (try Left then Right so a random 2-tile spawn is guaranteed to move)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    activeLoginUser = userB;
    const signOutBtn2 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign out')
    )!;
    await act(async () => {
      signOutBtn2.click();
      await vi.advanceTimersByTimeAsync(50);
    });
    const signInBtn2 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Sign in')
    )!;
    act(() => {
      signInBtn2.click();
    });
    const gmailInput2 = container.querySelector<HTMLInputElement>('#gmail-input')!;
    await act(async () => {
      setter.call(gmailInput2, 'userb@gmail.com');
      gmailInput2.dispatchEvent(new Event('input', { bubbles: true }));
      gmailInput2.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await vi.advanceTimersByTimeAsync(1500);
    });

    // Make moves on User A's active run while signed in as User B; User A's saved run/bestReplay must NOT switch ownerUserId to 404
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    const savedStateRaw = localStorage.getItem('2048_game_state_4');
    const savedState = savedStateRaw ? JSON.parse(savedStateRaw) : null;
    expect(savedState?.ownerUserId).toBe(303);
    const savedReplayRaw = localStorage.getItem('2048_best_replay');
    const savedReplay = savedReplayRaw ? JSON.parse(savedReplayRaw) : null;
    expect(savedReplay?.ownerUserId).toBe(303);
  });
});
