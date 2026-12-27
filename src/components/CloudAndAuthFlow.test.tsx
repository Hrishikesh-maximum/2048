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

async function waitForLazyMount(check: () => unknown): Promise<void> {
  for (let i = 0; i < 40 && !check(); i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
      await vi.dynamicImportSettled();
      await Promise.resolve();
    });
  }
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(check()).toBeTruthy();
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
    await waitForLazyMount(() => container.querySelector('#gmail-input'));
    const gmailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const passwordInput = container.querySelector<HTMLInputElement>('#password-input')!;
    const form = gmailInput.closest('form')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(gmailInput, 'classic@gmail.com');
      gmailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(passwordInput, 'classic-pass-123');
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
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

  it('provides Log In and Sign Up email/password tabs with visibility toggle and renders Continue with Google alongside when OAuth is enabled', async () => {
    const onGoogleOAuthStart = vi.fn();
    const onLoginSuccess = vi.fn();
    const loginFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/scores')) {
        return new Response(JSON.stringify({ ok: true, leaderboard: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          user: { id: 88, email: "o'connor@acme-corp.io", displayName: 'OConnor' },
          bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', loginFetch);

    // Explicit googleOAuthEnabled={false} hides Google OAuth button while showing Log In / Sign Up tabs
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'env-client-id.apps.googleusercontent.com');
    await act(async () => {
      root!.render(
        <GmailLoginPage
          isDarkTheme={true}
          themeId="midnight-slate"
          googleOAuthEnabled={false}
          onToggleTheme={() => undefined}
          onOpenSettings={() => undefined}
          onLoginSuccess={onLoginSuccess}
          onPlayAsGuest={() => undefined}
        />
      );
      await Promise.resolve();
    });
    expect(
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).some((b) =>
        b.textContent?.includes('Continue with Google')
      )
    ).toBe(false);
    expect(container.querySelector('#gmail-input')).not.toBeNull();
    expect(container.querySelector('#password-input')).not.toBeNull();

    // Exposes Legacy Gmail handle (no password) fallback when OAuth is disabled and submits without password/mode
    const legacyBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Legacy Gmail handle (no password)')
    )!;
    expect(legacyBtn).toBeDefined();
    act(() => {
      legacyBtn.click();
    });
    expect(container.querySelector('#password-input')).toBeNull();
    expect(container.querySelector('#name-input')).not.toBeNull();

    const setter0 = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const legacyEmailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    await act(async () => {
      setter0.call(legacyEmailInput, 'oldhandle@gmail.com');
      legacyEmailInput.dispatchEvent(new Event('input', { bubbles: true }));
      legacyEmailInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    const legacyFetchCall = loginFetch.mock.calls.find(
      ([url, init]) =>
        String(url).includes('/api/auth/login') &&
        String((init as RequestInit | undefined)?.body).includes('oldhandle@gmail.com')
    );
    expect(legacyFetchCall).toBeDefined();
    expect(JSON.parse(String((legacyFetchCall![1] as RequestInit).body))).toEqual({
      email: 'oldhandle@gmail.com',
      displayName: 'oldhandle',
    });

    const backBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Back to password log in')
    )!;
    act(() => {
      backBtn.click();
    });
    expect(container.querySelector('#password-input')).not.toBeNull();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');

    // When Google OAuth 2.0 is active, BOTH Continue with Google and Log In / Sign Up tabs appear
    await act(async () => {
      root!.render(
        <GmailLoginPage
          isDarkTheme={true}
          themeId="midnight-slate"
          googleOAuthEnabled={true}
          initialError="Google sign-in was cancelled. You can retry or continue as Guest."
          onGoogleOAuthStart={onGoogleOAuthStart}
          onToggleTheme={() => undefined}
          onOpenSettings={() => undefined}
          onLoginSuccess={onLoginSuccess}
          onPlayAsGuest={() => undefined}
        />
      );
      await Promise.resolve();
    });

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Google sign-in was cancelled.'
    );

    // Editing any input clears active error alert while updating field state
    const setterEdit = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      const emailEl = container.querySelector<HTMLInputElement>('#gmail-input')!;
      setterEdit.call(emailEl, 'player@acme-corp.io');
      emailEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#gmail-input')?.value).toBe('player@acme-corp.io');

    const googleBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Continue with Google')
    )!;
    expect(googleBtn).toBeDefined();
    expect(
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).some((b) =>
        b.textContent?.includes('Legacy Gmail handle (no password)')
      )
    ).toBe(false);
    act(() => {
      googleBtn.click();
    });
    expect(onGoogleOAuthStart).toHaveBeenCalledTimes(1);

    // Switch to Sign Up tab -> shows Player name (#name-input) alongside #gmail-input and #password-input
    const signUpTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
      (b) => b.textContent?.includes('Sign Up')
    )!;
    act(() => {
      signUpTab.click();
    });
    expect(container.querySelector('#name-input')).not.toBeNull();

    // Validation error from short password is cleared immediately when editing #password-input or #name-input
    await act(async () => {
      const pwEl = container.querySelector<HTMLInputElement>('#password-input')!;
      setterEdit.call(pwEl, 'short');
      pwEl.dispatchEvent(new Event('input', { bubbles: true }));
      pwEl.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('between 8 and 128');
    act(() => {
      const pwEl = container.querySelector<HTMLInputElement>('#password-input')!;
      setterEdit.call(pwEl, 'short-fixed');
      pwEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#password-input')?.value).toBe('short-fixed');

    await act(async () => {
      const pwEl = container.querySelector<HTMLInputElement>('#password-input')!;
      const nameEl = container.querySelector<HTMLInputElement>('#name-input')!;
      setterEdit.call(pwEl, 'valid-pass-2048');
      pwEl.dispatchEvent(new Event('input', { bubbles: true }));
      setterEdit.call(nameEl, 'X');
      nameEl.dispatchEvent(new Event('input', { bubbles: true }));
      nameEl.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('2 and 40');
    act(() => {
      const nameEl = container.querySelector<HTMLInputElement>('#name-input')!;
      setterEdit.call(nameEl, 'Xy');
      nameEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#name-input')?.value).toBe('Xy');

    // Toggle password visibility safely
    const pwInput = container.querySelector<HTMLInputElement>('#password-input')!;
    const togglePwBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Show password"]')!;
    expect(pwInput.type).toBe('password');
    act(() => {
      togglePwBtn.click();
    });
    expect(pwInput.type).toBe('text');

    // Submit Sign Up form with custom domain email
    const emailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const nameInput = container.querySelector<HTMLInputElement>('#name-input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(emailInput, "o'connor@acme-corp.io");
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(nameInput, 'OConnor');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(pwInput, 'my-secret-2048');
      pwInput.dispatchEvent(new Event('input', { bubbles: true }));
      emailInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const signupFetchCall = loginFetch.mock.calls.find(
      ([url, init]) =>
        String(url).includes('/api/auth/login') &&
        String((init as RequestInit | undefined)?.body).includes("o'connor@acme-corp.io")
    );
    expect(signupFetchCall).toBeDefined();
    expect(JSON.parse(String((signupFetchCall![1] as RequestInit).body))).toEqual({
      email: "o'connor@acme-corp.io",
      displayName: 'OConnor',
      mode: 'signup',
      password: 'my-secret-2048',
    });
    expect(onLoginSuccess).toHaveBeenCalledTimes(2);

    // Single-character email local part falls back empty displayName to valid 'Player'
    await act(async () => {
      setter.call(emailInput, 'a@acme-corp.io');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(nameInput, '');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(pwInput, 'my-secret-2048');
      pwInput.dispatchEvent(new Event('input', { bubbles: true }));
      emailInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    const shortLocalCall = loginFetch.mock.calls.find(
      ([url, init]) =>
        String(url).includes('/api/auth/login') &&
        String((init as RequestInit | undefined)?.body).includes('a@acme-corp.io')
    );
    expect(shortLocalCall).toBeDefined();
    expect(JSON.parse(String((shortLocalCall![1] as RequestInit).body))).toEqual({
      email: 'a@acme-corp.io',
      displayName: 'Player',
      mode: 'signup',
      password: 'my-secret-2048',
    });

    // Pending password submission keeps Google button label as 'Continue with Google' while Redirect button shows 'Redirecting to Google' only on click
    let resolvePendingAuth!: (value: Response) => void;
    loginFetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolvePendingAuth = resolve;
        })
    );
    await act(async () => {
      setter.call(emailInput, 'busy@acme-corp.io');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(pwInput, 'my-secret-2048');
      pwInput.dispatchEvent(new Event('input', { bubbles: true }));
      emailInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    const submitBtn = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toContain('Creating account');
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain('Continue with Google');
    expect(googleBtn.textContent).not.toContain('Redirecting to Google');

    await act(async () => {
      resolvePendingAuth(
        new Response(
          JSON.stringify({
            ok: true,
            user: { id: 89, email: 'busy@acme-corp.io', displayName: 'busy' },
            bestScores: { best4: 0, biggest4: 2, best6: 0, biggest6: 2 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    act(() => {
      googleBtn.click();
    });
    expect(googleBtn.textContent).toContain('Redirecting to Google');

    // App rejects inherited prototype keys like ?authError=__proto__ cleanly using oauth_failed fallback
    try {
      window.history.replaceState({}, '', '/?authError=__proto__&seed=NOVA-1234');
      vi.doMock('../utils/api', () => ({
        fetchSession: vi.fn().mockResolvedValue({
          ok: true,
          user: null,
          oauthProviders: { google: true },
        }),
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
      act(() => {
        root!.render(<App />);
      });
      await waitForLazyMount(() => container.querySelector('[role="alert"]'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      expect(window.location.search).toBe('?seed=NOVA-1234');
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'Google sign-in could not be completed. Please try again.'
      );
      expect(
        Array.from(container.querySelectorAll<HTMLButtonElement>('button')).some((b) =>
          b.textContent?.includes('Continue with Google')
        )
      ).toBe(true);
    } finally {
      window.history.replaceState({}, '', '/');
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
    await waitForLazyMount(() => container.querySelector('#gmail-input'));
    const gmailInput = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const passwordInputA = container.querySelector<HTMLInputElement>('#password-input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(gmailInput, 'usera@gmail.com');
      gmailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(passwordInputA, 'usera-pass-123');
      passwordInputA.dispatchEvent(new Event('input', { bubbles: true }));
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
    await waitForLazyMount(() => container.querySelector('#gmail-input'));
    const gmailInput2 = container.querySelector<HTMLInputElement>('#gmail-input')!;
    const passwordInputB = container.querySelector<HTMLInputElement>('#password-input')!;
    await act(async () => {
      setter.call(gmailInput2, 'userb@gmail.com');
      gmailInput2.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(passwordInputB, 'userb-pass-123');
      passwordInputB.dispatchEvent(new Event('input', { bubbles: true }));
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

  it('waits for delayed lazy GmailLoginPage import on a fresh module cache', async () => {
    vi.resetModules();
    const { GmailLoginPage: ActualLoginPage } = await import('./GmailLoginPage');
    vi.doMock('./GmailLoginPage', async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { GmailLoginPage: ActualLoginPage };
    });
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

    try {
      const { default: App } = await import('../App');
      await act(async () => {
        root!.render(<App />);
        await Promise.resolve();
      });

      const signInBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent?.includes('Sign in')
      )!;
      act(() => {
        signInBtn.click();
      });
      // Fake timers hold the 40 ms mock factory pending until the clock advances
      expect(container.querySelector('#gmail-input')).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      await waitForLazyMount(() => container.querySelector('#gmail-input'));
      expect(container.querySelector('#gmail-input')).not.toBeNull();
    } finally {
      vi.doUnmock('./GmailLoginPage');
    }
  });
});
