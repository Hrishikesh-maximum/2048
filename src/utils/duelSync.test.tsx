import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchDuelRoomSnapshot,
  getDuelPlayerId,
  readLocalDuelRoom,
  requestQuickMatchRoom,
  syncDuelRoom,
} from './duelSync';

describe('Live 2-Player Duel Lobby Wait, Hardening & Dual Scoreboard', () => {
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
      await vi.dynamicImportSettled();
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
        playerSecret: 'sec_maya_remote_99999',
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
    const postMoveScoreboard =
      container.querySelector('[data-testid="duel-scoreboard"]')?.textContent ?? '';
    expect(postMoveScoreboard).toMatch(/[12]m · Live/);

    // Fair-play guard: Hint and New Game buttons remain locked during active Duel matches
    const hintBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label')?.includes('Hint') || b.textContent?.trim() === 'Hint'
    );
    const newBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'New'
    );
    expect(hintBtn?.disabled).toBe(true);
    expect(newBtn?.disabled).toBe(true);
  });

  it('rotates copied sessionStorage playerId when claimed by another live tab and survives restricted localStorage getters', async () => {
    const id1 = getDuelPlayerId();
    expect(id1).toMatch(/^dp_[A-Za-z0-9_-]+$/);

    // Simulate page reload in the same tab -> lease cleared on pagehide so ID reuses cleanly
    window.dispatchEvent(new Event('pagehide'));
    const modAfterReload = await import('./duelSync');
    expect(modAfterReload.getDuelPlayerId()).toBe(id1);

    // Simulate window.open cloning sessionStorage while tab 1 holds an active live lease
    localStorage.setItem(
      `2048_duel_id_lease_v1_${id1}`,
      JSON.stringify({ instance: 'live_other_window_xyz', ts: Date.now() })
    );
    vi.resetModules();
    const freshTabMod = await import('./duelSync');
    const id2 = freshTabMod.getDuelPlayerId();
    expect(id2).not.toBe(id1);

    // Restricted window.localStorage throwing SecurityError must not crash sync or fetch
    const originalDesc = Object.getOwnPropertyDescriptor(window, 'localStorage');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        room: {
          seed: 'SEC-7777',
          gridSize: 4,
          spawnMode: 'progressive',
          status: 'waiting',
          version: 1,
          createdAt: 1000,
          updatedAt: 1000,
          players: [],
        },
      }),
    } as Response);

    try {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Blocked by policy', 'SecurityError');
        },
      });

      expect(freshTabMod.readLocalDuelRoom('SEC-7777')).toBeNull();
      const syncRes = await freshTabMod.syncDuelRoom({
        seed: 'SEC-7777',
        playerId: id2,
        playerSecret: 'sec_restricted_12345',
        playerName: 'SecTest',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 0,
        biggestTile: 2,
        moves: 0,
        finished: false,
        action: 'join',
      });
      expect(syncRes.ok).toBe(true);
      expect(syncRes.remoteAck).toBe(true);
      const snap = await freshTabMod.fetchDuelRoomSnapshot('SEC-7777');
      expect(snap?.seed).toBe('SEC-7777');
    } finally {
      fetchMock.mockRestore();
      if (originalDesc) {
        Object.defineProperty(window, 'localStorage', originalDesc);
      }
    }
  });

  it('corrects local mirror on 409 full rejection, keeps board locked on polls, and freezes Blitz timer during wait', async () => {
    const now = Date.now();
    const serverFullRoom = {
      seed: 'FULL-5555',
      gridSize: 4 as const,
      spawnMode: 'blitz' as const,
      status: 'active' as const,
      version: 4,
      createdAt: now - 1000,
      startedAt: now - 900,
      updatedAt: now,
      players: [
        { id: 'real_p1', name: 'P1', score: 120, biggestTile: 32, moves: 6, finished: false, lastSeen: now },
        { id: 'real_p2', name: 'P2', score: 90, biggestTile: 16, moves: 5, finished: false, lastSeen: now },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('duel=1') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ ok: false, full: true, error: 'Room is full.', room: serverFullRoom }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('duel=FULL-5555')) {
        return new Response(JSON.stringify({ ok: true, room: serverFullRoom }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, user: null, leaderboard: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      // Direct syncDuelRoom overwrites optimistic mirror with authoritative full room
      const fullRes = await syncDuelRoom({
        seed: 'FULL-5555',
        playerId: 'local_intruder_p3',
        playerSecret: 'sec_intruder_33333',
        playerName: 'Intruder',
        gridSize: 4,
        spawnMode: 'blitz',
        score: 0,
        biggestTile: 2,
        moves: 0,
        finished: false,
        action: 'join',
      });
      expect(fullRes.ok).toBe(false);
      expect(fullRes.full).toBe(true);
      expect(readLocalDuelRoom('FULL-5555')?.players.map((p) => p.id)).toEqual(['real_p1', 'real_p2']);

      // And stale fetch snapshot cannot roll back newer version
      const polled = await fetchDuelRoomSnapshot('FULL-5555');
      expect(polled?.players).toHaveLength(2);
    } finally {
      fetchMock.mockRestore();
    }

    // Blitz duel waiting in lobby must not tick down timer before 2nd player joins
    vi.useFakeTimers();
    try {
      window.history.replaceState({}, '', '/?seed=BLITZ-WAIT1&grid=4&mode=blitz&by=Host');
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
      await vi.dynamicImportSettled();

      expect(container.querySelector('[data-testid="duel-waiting-overlay"]')).not.toBeNull();
      expect(container.textContent).toContain('2:00');

      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(container.textContent).toContain('2:00');
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports idempotent local/remote Duel rematch rounds and Quick Match pairing', async () => {
    await syncDuelRoom({
      seed: 'REM-2026',
      playerId: 'p1_rem',
      playerSecret: 'sec_p1_rematch_12345',
      playerName: 'P1',
      gridSize: 4,
      spawnMode: 'progressive',
      score: 1200,
      biggestTile: 128,
      moves: 40,
      finished: true,
      seq: 10,
      action: 'sync',
    });
    await syncDuelRoom({
      seed: 'REM-2026',
      playerId: 'p2_rem',
      playerSecret: 'sec_p2_rematch_67890',
      playerName: 'P2',
      gridSize: 4,
      spawnMode: 'progressive',
      score: 800,
      biggestTile: 64,
      moves: 35,
      finished: true,
      seq: 10,
      action: 'sync',
    });

    // Request rematch via local fallback -> advances to Round 2, grants P1 1 win, resets scores
    const fetchFail = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      const rem1 = await syncDuelRoom({
        seed: 'REM-2026',
        playerId: 'p1_rem',
        playerSecret: 'sec_p1_rematch_12345',
        playerName: 'P1',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 0,
        biggestTile: 2,
        moves: 0,
        finished: false,
        action: 'rematch',
        expectedRound: 1,
      });
      expect(rem1.ok).toBe(true);
      expect(rem1.room?.round).toBe(2);
      expect(rem1.room?.roundSeed).toBe('REM-2026-R2');
      expect(rem1.room?.players.find((p: { id: string; wins?: number }) => p.id === 'p1_rem')?.wins).toBe(1);
      expect(
        rem1.room?.players.every((p: { score: number; finished: boolean }) => p.score === 0 && !p.finished)
      ).toBe(true);

      // Quick Match returns the paired server room cleanly when online
      fetchFail.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            room: {
              seed: 'QM-8822',
              round: 1,
              roundSeed: 'QM-8822',
              gridSize: 4,
              spawnMode: 'progressive',
              status: 'active',
              version: 2,
              createdAt: 1000,
              updatedAt: 1001,
              players: [
                { id: 'host_qm', name: 'Host', score: 0, biggestTile: 2, moves: 0, finished: false, lastSeen: 1000 },
                { id: 'me_qm', name: 'Me', score: 0, biggestTile: 2, moves: 0, finished: false, lastSeen: 1001 },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const qmRes = await requestQuickMatchRoom({
        playerId: 'me_qm',
        playerSecret: 'sec_me_qm_123456',
        playerName: 'Me',
        gridSize: 4,
        spawnMode: 'progressive',
      });
      expect(qmRes.ok).toBe(true);
      expect(qmRes.room?.seed).toBe('QM-8822');
      expect(qmRes.room?.status).toBe('active');
    } finally {
      fetchFail.mockRestore();
    }
  });

  it('discards stale Round 1 sync/leave updates when room is in Round 2', async () => {
    const fetchFail = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      await syncDuelRoom({
        seed: 'STALE-100',
        playerId: 'p1_st',
        playerSecret: 'sec_p1_stale_12345',
        playerName: 'P1',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 500,
        biggestTile: 64,
        moves: 20,
        finished: true,
        expectedRound: 1,
        action: 'sync',
      });
      await syncDuelRoom({
        seed: 'STALE-100',
        playerId: 'p2_st',
        playerSecret: 'sec_p2_stale_67890',
        playerName: 'P2',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 300,
        biggestTile: 32,
        moves: 15,
        finished: true,
        expectedRound: 1,
        action: 'sync',
      });
      const rematchRes = await syncDuelRoom({
        seed: 'STALE-100',
        playerId: 'p1_st',
        playerSecret: 'sec_p1_stale_12345',
        playerName: 'P1',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 500,
        biggestTile: 64,
        moves: 20,
        finished: true,
        expectedRound: 1,
        action: 'rematch',
      });
      expect(rematchRes.ok).toBe(true);
      expect(rematchRes.room?.round).toBe(2);

      const staleSync = await syncDuelRoom({
        seed: 'STALE-100',
        playerId: 'p1_st',
        playerSecret: 'sec_p1_stale_12345',
        playerName: 'P1',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 999,
        biggestTile: 128,
        moves: 30,
        finished: true,
        expectedRound: 1,
        action: 'sync',
      });
      expect(staleSync.ok).toBe(false);
      expect(staleSync.staleRound).toBe(true);
      expect(staleSync.room?.round).toBe(2);
      expect(staleSync.room?.players.find((p) => p.id === 'p1_st')?.score).toBe(0);

      const staleLeave = await syncDuelRoom({
        seed: 'STALE-100',
        playerId: 'p2_st',
        playerSecret: 'sec_p2_stale_67890',
        playerName: 'P2',
        gridSize: 4,
        spawnMode: 'progressive',
        score: 300,
        biggestTile: 32,
        moves: 15,
        finished: true,
        expectedRound: 1,
        action: 'leave',
      });
      expect(staleLeave.ok).toBe(false);
      expect(staleLeave.staleRound).toBe(true);
      expect(staleLeave.room?.status).toBe('active');
      expect(staleLeave.room?.players.find((p) => p.id === 'p2_st')?.left).toBeUndefined();
    } finally {
      fetchFail.mockRestore();
    }
  });

  it('disambiguates duel storage keys by seed+round while preserving legacy Round 1 fallback', async () => {
    const { getStateKey, loadGameState } = await import('./gameStorage');
    const keyR1Collision = getStateKey(4, 'progressive', 'duel', '', {
      seed: 'FOO-R2',
      round: 1,
      roundSeed: 'FOO-R2',
      targetScore: 0,
      gridSize: 4,
      spawnMode: 'progressive',
    });
    const keyR2 = getStateKey(4, 'progressive', 'duel', '', {
      seed: 'FOO',
      round: 2,
      roundSeed: 'FOO-R2',
      targetScore: 0,
      gridSize: 4,
      spawnMode: 'progressive',
    });
    expect(keyR1Collision).toBe('2048_duel_state_FOO-R2__r1');
    expect(keyR2).toBe('2048_duel_state_FOO__r2');
    expect(keyR1Collision).not.toBe(keyR2);

    localStorage.setItem(
      '2048_duel_state_LEG-100',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 16, row: 0, col: 0 },
          { id: 't2', value: 4, row: 0, col: 1 },
        ],
        score: 128,
        moves: 9,
      })
    );
    const loaded = loadGameState(4, 'progressive', 'duel', {
      seed: 'LEG-100',
      round: 1,
      roundSeed: 'LEG-100',
      targetScore: 0,
      gridSize: 4,
      spawnMode: 'progressive',
    });
    expect(loaded.score).toBe(128);
    expect(loaded.moves).toBe(9);
  });

  it('requires remoteAck on online rematch in useDuelRoom', async () => {
    const { useDuelRoom } = await import('../hooks/useDuelRoom');
    const now = Date.now();
    const finishedRoom = {
      seed: 'REM-ACK1',
      round: 1,
      roundSeed: 'REM-ACK1',
      gridSize: 4 as const,
      spawnMode: 'progressive' as const,
      status: 'finished' as const,
      version: 3,
      createdAt: now - 1000,
      updatedAt: now,
      players: [
        { id: getDuelPlayerId(), name: 'P1', score: 200, biggestTile: 32, moves: 10, finished: true, lastSeen: now },
        { id: 'opp_ack_2', name: 'P2', score: 150, biggestTile: 16, moves: 9, finished: true, lastSeen: now },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('duel=1') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}')) as { action?: string };
        if (body.action === 'rematch') {
          return new Response(JSON.stringify({ ok: false, error: 'Server busy' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true, room: finishedRoom }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, room: finishedRoom }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const onDuelRematchStarted = vi.fn();
    const onErrorToast = vi.fn();
    let latestHook: ReturnType<typeof useDuelRoom> | null = null;

    function Harness() {
      const res = useDuelRoom({
        playMode: 'duel',
        duel: {
          seed: 'REM-ACK1',
          round: 1,
          roundSeed: 'REM-ACK1',
          targetScore: 0,
          gridSize: 4,
          spawnMode: 'progressive',
        },
        playerName: 'P1',
        score: 200,
        biggestTile: 32,
        moves: 10,
        isGameEnded: true,
        onDuelRematchStarted,
        onErrorToast,
      });
      latestHook = res;
      return null;
    }

    try {
      await act(async () => {
        root!.render(<Harness />);
        await Promise.resolve();
        await Promise.resolve();
      });
      const ok = await act(async () => latestHook!.triggerDuelRematch());
      expect(ok).toBe(false);
      expect(onDuelRematchStarted).not.toHaveBeenCalled();
      expect(onErrorToast).toHaveBeenCalled();
    } finally {
      fetchMock.mockRestore();
    }
  });
});
