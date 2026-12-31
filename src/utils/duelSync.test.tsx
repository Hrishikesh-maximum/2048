import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncDuelRoom, readLocalDuelRoom } from './duelSync';

describe('Live 2-Player Duel Lobby Wait & Dual Scoreboard', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;
  let originalUrl = '';

  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    originalUrl = window.location.href;
    window.history.replaceState({}, '', '/?seed=NOVA-8888&grid=4&mode=progressive&by=Maya');
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
    window.history.replaceState({}, '', originalUrl);
    vi.doUnmock('../utils/api');
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('locks Duel board until 2nd player joins, then displays live scores for both players and allows moves', async () => {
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

    // Waiting lobby locks board before 2nd player joins
    const waitingLobby = container.querySelector('[data-testid="duel-waiting-overlay"]');
    expect(waitingLobby).not.toBeNull();
    expect(waitingLobby?.textContent).toContain('Waiting for Opponent');

    const scoreboard = container.querySelector('[data-testid="duel-scoreboard"]');
    expect(scoreboard).not.toBeNull();
    expect(scoreboard?.textContent).toContain('Waiting 1/2');
    expect(scoreboard?.textContent).toContain('Player 1');

    // Keyboard swipe attempts cannot advance moves while waiting
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(container.querySelector('[data-testid="duel-scoreboard"]')?.textContent).toContain('0m · Ready');

    // Simulate 2nd player ("Maya") joining the same room with live score telemetry
    await act(async () => {
      await syncDuelRoom({
        seed: 'NOVA-8888',
        playerId: 'opp_maya_remote_99',
        playerName: 'Maya',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 640,
        biggestTile: 64,
        moves: 18,
        finished: false,
        action: 'join',
      });
      const updated = readLocalDuelRoom('NOVA-8888');
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: '2048_duel_room_v1_NOVA-8888',
          newValue: JSON.stringify(updated),
        })
      );
      await Promise.resolve();
    });

    // Once both players joined: waiting overlay clears & both players' live scores appear side by side
    expect(container.querySelector('[data-testid="duel-waiting-overlay"]')).toBeNull();
    const liveBoard = container.querySelector('[data-testid="duel-scoreboard"]');
    expect(liveBoard?.textContent).toContain('Player 1');
    expect(liveBoard?.textContent).toContain('Maya');
    expect(liveBoard?.textContent).toContain('640');
    expect(liveBoard?.textContent).toContain('Tile 64');
    expect(liveBoard?.textContent).toContain('18m');

    // Board now accepts moves normally after both joined
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(container.querySelector('[data-testid="duel-scoreboard"]')?.textContent).toContain('1m');
  });
});
