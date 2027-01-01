import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from './useGame';
import { soundManager } from '../utils/audio';
import { checkNewAchievements } from '../utils/achievements';
import * as aiWorkerClient from '../utils/aiWorkerClient';
import * as gameLogic from '../utils/gameLogic';
import type { Direction } from '../types/game';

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

type HookResult = ReturnType<typeof useGame>;

function setupHookHarness({
  onWin2048 = vi.fn(),
  onGameOverOrReset = vi.fn(),
  onProgress = vi.fn(),
  onAchievementCheck = vi.fn(),
  onBestReplayCandidate = vi.fn(),
} = {}) {
  const ref: { current: HookResult | null } = { current: null };

  function Harness() {
    ref.current = useGame({
      soundEnabled: false,
      hapticsEnabled: false,
      animationsEnabled: true,
      animationSpeed: 'normal',
      confettiEnabled: false,
      onWin2048,
      onGameOverOrReset,
      onProgress,
      onAchievementCheck,
      onBestReplayCandidate,
    });
    return null;
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(<Harness />);
  });

  return {
    get: () => ref.current!,
    callbacks: {
      onWin2048,
      onGameOverOrReset,
      onProgress,
      onAchievementCheck,
      onBestReplayCandidate,
    },
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('useGame Blitz, Undo, Expiry, Elapsed Time & Power-Up Guards', () => {
  let cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.spyOn(soundManager, 'playMove').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playMerge').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playWin').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playGameOver').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playClick').mockImplementation(() => undefined);
  });

  afterEach(() => {
    for (const fn of cleanups) fn();
    cleanups = [];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reverses Blitz merge bonus on Undo without refunding real time elapsed since the move', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'blitz');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 32, row: 0, col: 0 },
          { id: 't2', value: 32, row: 0, col: 1 },
          { id: 't3', value: 2, row: 3, col: 3 },
        ],
        score: 100,
        moves: 3,
        timer: 50,
        elapsedSeconds: 70,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    expect(h.get().gameState.timer).toBe(50);
    expect(h.get().gameState.elapsedSeconds).toBe(70);

    // 32 + 32 = 64 awards +3s bonus in Blitz
    act(() => {
      h.get().handleMove('LEFT');
    });
    act(() => {
      vi.advanceTimersByTime(120);
    });

    expect(h.get().gameState.score).toBe(164);
    expect(h.get().gameState.moves).toBe(4);
    expect(h.get().gameState.timer).toBe(53);

    // Let 4 real seconds elapse (53 -> 49, elapsedSeconds 70 -> 74)
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(h.get().gameState.timer).toBe(49);
    expect(h.get().gameState.elapsedSeconds).toBe(74);

    // Undo restores board/score and removes ONLY the 3s bonus (49 - 3 = 46), preserving real elapsed seconds (74)
    act(() => {
      h.get().undoLastMove();
    });

    expect(h.get().gameState.score).toBe(100);
    expect(h.get().gameState.moves).toBe(3);
    expect(h.get().gameState.tiles.find((t) => t.id === 't1')?.value).toBe(32);
    expect(h.get().gameState.timer).toBe(46);
    expect(h.get().gameState.elapsedSeconds).toBe(74);
  });

  it('cancels any pending move when Blitz countdown hits zero without reopening or adding bonus time', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'blitz');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem('2048_blitz_best_4', '500');
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 1024, row: 0, col: 0 },
          { id: 't2', value: 1024, row: 0, col: 1 },
        ],
        score: 1000,
        moves: 10,
        timer: 1,
        elapsedSeconds: 119,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    // Start winning/bonus move (110ms delay), then countdown reaches 0 before moveDelay completes
    act(() => {
      vi.advanceTimersByTime(950);
    });
    act(() => {
      h.get().handleMove('LEFT');
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(h.get().gameState.isGameOver).toBe(true);
    expect(h.get().gameState.timeUp).toBe(true);
    expect(h.get().gameState.timer).toBe(0);
    expect(h.get().gameState.score).toBe(1000);
    expect(h.get().gameState.hasWon).toBe(false);
    expect(h.get().blitzBonusSec).toBeNull();
    expect(h.callbacks.onWin2048).not.toHaveBeenCalled();
    expect(h.callbacks.onGameOverOrReset).toHaveBeenCalledTimes(1);
    expect(h.callbacks.onGameOverOrReset).toHaveBeenCalledWith(4, 1000, 1024, 10, 'blitz');
    expect(h.callbacks.onBestReplayCandidate).toHaveBeenCalledTimes(1);
    expect(h.callbacks.onBestReplayCandidate.mock.calls[0][0].timerSeconds).toBe(120);
  });

  it('tracks real elapsed Blitz play time independently of bonus time for wins, achievements, and replays', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'blitz');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 1024, row: 0, col: 0 },
          { id: 't2', value: 1024, row: 0, col: 1 },
        ],
        score: 2000,
        moves: 15,
        timer: 110, // Remaining countdown is high due to prior bonuses, while real elapsedSeconds is 75
        elapsedSeconds: 75,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(h.get().gameState.timer).toBe(105);
    expect(h.get().gameState.elapsedSeconds).toBe(80);

    act(() => {
      h.get().handleMove('LEFT');
    });
    act(() => {
      vi.advanceTimersByTime(120);
    });

    expect(h.get().gameState.hasWon).toBe(true);
    expect(h.callbacks.onWin2048).toHaveBeenCalledWith(4, 80, 4048, 2048, 'blitz');
    expect(h.callbacks.onAchievementCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        timerSeconds: 80,
        spawnMode: 'blitz',
      })
    );
    expect(h.callbacks.onBestReplayCandidate).toHaveBeenCalledWith(
      expect.objectContaining({
        score: 4048,
        timerSeconds: 80,
        spawnMode: 'blitz',
      })
    );
  });

  it('blocks activatePowerUp and handleTileClick while a move is pending and restores interaction once resolved', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'arcade');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_arcade_state_4',
      JSON.stringify({
        tiles: [
          { id: 'a1', value: 2, row: 0, col: 0 },
          { id: 'b2', value: 4, row: 0, col: 3 },
          { id: 'c3', value: 8, row: 1, col: 0 },
        ],
        score: 50,
        moves: 5,
        timer: 10,
        elapsedSeconds: 10,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        powerUps: { hammer: 1, swap: 1, freeze: 1 },
        freezeActive: false,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    // Activate Hammer while idle, start a move (which clears tool and marks move pending)
    act(() => {
      h.get().activatePowerUp('hammer');
    });
    expect(h.get().activePowerUpTool).toBe('hammer');

    act(() => {
      h.get().handleMove('LEFT');
    });
    expect(h.get().activePowerUpTool).toBeNull();

    // While pending (before 110ms elapses), Freeze/Hammer/Swap and handleTileClick are all blocked
    act(() => {
      h.get().activatePowerUp('freeze');
      h.get().activatePowerUp('hammer');
      h.get().activatePowerUp('swap');
      h.get().handleTileClick('c3');
    });
    expect(h.get().gameState.freezeActive).toBe(false);
    expect(h.get().activePowerUpTool).toBeNull();
    expect(h.get().gameState.powerUps).toEqual({ hammer: 1, swap: 1, freeze: 1 });
    expect(h.get().gameState.tiles.find((t) => t.id === 'c3')).toBeDefined();

    // Resolve the pending move
    act(() => {
      vi.advanceTimersByTime(120);
    });

    // Now Freeze, Hammer, Swap & handleTileClick work normally again
    act(() => {
      h.get().activatePowerUp('freeze');
    });
    expect(h.get().gameState.freezeActive).toBe(true);
    expect(h.get().gameState.powerUps.freeze).toBe(0);

    act(() => {
      h.get().activatePowerUp('hammer');
    });
    expect(h.get().activePowerUpTool).toBe('hammer');

    act(() => {
      h.get().handleTileClick('c3');
    });
    expect(h.get().gameState.powerUps.hammer).toBe(0);
    expect(h.get().gameState.tiles.find((t) => t.id === 'c3')).toBeUndefined();
  });

  it('records Blitz expiration once and does not re-record when restoring or switching back to an expired Blitz game', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'blitz');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 64, row: 0, col: 0 },
          { id: 't2', value: 4, row: 0, col: 1 },
        ],
        score: 800,
        moves: 12,
        timer: 1,
        elapsedSeconds: 119,
        isGameOver: false,
        timeUp: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const h1 = setupHookHarness();
    cleanups.push(h1.cleanup);

    // First live expiration triggers completion callbacks exactly once and persists timeUpRecorded
    act(() => {
      vi.advanceTimersByTime(1100);
    });

    expect(h1.get().gameState.timeUp).toBe(true);
    expect(h1.get().gameState.timeUpRecorded).toBe(true);
    expect(h1.callbacks.onGameOverOrReset).toHaveBeenCalledTimes(1);
    expect(h1.callbacks.onBestReplayCandidate).toHaveBeenCalledTimes(1);

    // Switching away to Classic and switching back to the expired Blitz state must not re-record
    act(() => {
      h1.get().changeSpawnMode('classic');
    });
    expect(h1.get().gameState.spawnMode).toBe('classic');
    expect(h1.get().gameState.timeUp).toBe(false);

    act(() => {
      h1.get().changeSpawnMode('blitz');
    });
    expect(h1.get().gameState.timeUp).toBe(true);
    expect(h1.callbacks.onGameOverOrReset).toHaveBeenCalledTimes(1);
    expect(h1.callbacks.onBestReplayCandidate).toHaveBeenCalledTimes(1);

    // Full remount restoring the persisted expired Blitz state must not re-record either
    h1.cleanup();
    const h2 = setupHookHarness();
    cleanups.push(h2.cleanup);
    expect(h2.get().gameState.timeUp).toBe(true);
    expect(h2.callbacks.onGameOverOrReset).not.toHaveBeenCalled();
    expect(h2.callbacks.onBestReplayCandidate).not.toHaveBeenCalled();

    // Restoring a legacy expired Blitz save without timeUpRecorded field also must not re-record
    h2.cleanup();
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [{ id: 'legacy1', value: 128, row: 1, col: 1 }],
        score: 950,
        moves: 20,
        timer: 0,
        elapsedSeconds: 120,
        isGameOver: true,
        timeUp: true,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );
    const h3 = setupHookHarness();
    cleanups.push(h3.cleanup);
    expect(h3.get().gameState.timeUp).toBe(true);
    expect(h3.callbacks.onGameOverOrReset).not.toHaveBeenCalled();

    // Resetting clears timeUp & timeUpRecorded so a brand-new run can expire and record cleanly
    act(() => {
      h3.get().resetGame();
    });
    expect(h3.get().gameState.timeUp).toBe(false);
    expect(h3.get().gameState.timeUpRecorded).toBe(false);
  });

  it('bounds persisted game state JSON within 512 KB when restoring a full-board 6x6 power-up replay', () => {
    localStorage.setItem('2048_grid_size', '6');
    localStorage.setItem('2048_spawn_mode', 'arcade');
    localStorage.setItem('2048_play_mode', 'standard');
    const fullTiles = Array.from({ length: 36 }, (_, idx) => ({
      id: `tile-${idx}`,
      value: 2 ** (1 + (idx % 10)),
      row: Math.floor(idx / 6),
      col: idx % 6,
    }));
    const fullSnapshot = fullTiles.map((t) => ({
      v: t.value,
      r: t.row,
      c: t.col,
      f: 1 as const,
      m: 2 as const,
    }));
    const powerupEvents = Array.from({ length: 1500 }, (_, i) => ({
      kind: 'powerup' as const,
      type: 'swap' as const,
      tilesAfter: fullSnapshot,
      scoreAfter: 10000 + i,
    }));

    localStorage.setItem(
      '2048_arcade_state_6',
      JSON.stringify({
        tiles: fullTiles,
        score: 50000,
        moves: 1500,
        timer: 300,
        elapsedSeconds: 300,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        replayEvents: powerupEvents,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    const persistedRaw = localStorage.getItem('2048_arcade_state_6') || '';
    expect(persistedRaw.length).toBeGreaterThan(0);
    expect(persistedRaw.length).toBeLessThanOrEqual(512 * 1024);
    const parsed = JSON.parse(persistedRaw);
    expect(parsed.replayEvents.length).toBeGreaterThan(100);
    expect(parsed.replayEvents.length).toBeLessThan(1500);
  });

  it('updates displayTiles immediately on frame 1 while queueing one rapid follow-up move', () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_game_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 2, row: 0, col: 3 },
          { id: 't2', value: 4, row: 3, col: 3 },
        ],
        score: 0,
        moves: 0,
        timer: 0,
        elapsedSeconds: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const moveSpy = vi.spyOn(gameLogic, 'moveBoard');
    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    // First LEFT move immediately updates displayTiles at t=0 without waiting 110ms
    act(() => {
      h.get().handleMove('LEFT');
    });
    expect(h.get().displayTiles.find((t) => t.id === 't1')?.col).toBe(0);
    // Game state commits only after moveDelayMs
    expect(h.get().gameState.moves).toBe(0);
    expect(moveSpy.mock.calls.map((c) => c[1])).toEqual(['LEFT']);

    // Rapid queued moves during first transition: UP replaces earlier DOWN
    act(() => {
      h.get().handleMove('DOWN');
      h.get().handleMove('UP');
    });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(h.get().gameState.moves).toBe(1);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(h.get().gameState.moves).toBe(2);
    expect(moveSpy.mock.calls.map((c) => c[1])).toEqual(['LEFT', 'UP']);
    expect(
      h
        .get()
        .gameState.replayEvents.map((e) => (e.kind === 'move' ? e.dir : null))
    ).toEqual(['LEFT', 'UP']);
  });

  it('keeps in-flight Auto-Pilot worker computation alive across 1s timer ticks without aborting on handleMove identity churn', async () => {
    vi.resetModules();
    let postCount = 0;

    class DelayedHintWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      postMessage(payload: { id: number; kind: string }) {
        postCount += 1;
        setTimeout(() => {
          this.onmessage?.({
            data: {
              id: payload.id,
              ok: true,
              candidates: [{ dir: 'LEFT', score: 100 }],
            },
          } as MessageEvent);
        }, 1200);
      }
      terminate() {}
    }

    vi.stubGlobal('Worker', DelayedHintWorker);
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_game_state_4',
      JSON.stringify({
        tiles: [
          { id: 'a1', value: 2, row: 0, col: 0 },
          { id: 'a2', value: 2, row: 0, col: 1 },
        ],
        score: 0,
        moves: 1,
        timer: 5,
        elapsedSeconds: 5,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        replayEvents: [],
        history: [],
      })
    );

    const { useGame: useFreshGame } = await import('./useGame');
    const ref: { current: ReturnType<typeof useFreshGame> | null } = { current: null };

    function FreshHarness() {
      ref.current = useFreshGame({
        soundEnabled: false,
        hapticsEnabled: false,
        animationsEnabled: true,
        animationSpeed: 'normal',
        confettiEnabled: false,
      });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const localRoot = createRoot(host);
    act(() => {
      localRoot.render(<FreshHarness />);
    });
    cleanups.push(() => {
      act(() => {
        localRoot.unmount();
      });
      host.remove();
    });

    act(() => {
      ref.current!.toggleAutoPlay();
    });

    // At 340ms Auto-Pilot starts the worker search
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    expect(postCount).toBe(1);

    // At 1000ms the 1-second timer tick updates gameState & handleMove identity; search must NOT abort
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(ref.current!.gameState.timer).toBe(6);
    expect(postCount).toBe(1);

    // At 1540ms worker resolves LEFT and schedules 120ms move commit -> completes cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(ref.current!.gameState.moves).toBeGreaterThanOrEqual(2);
    expect(ref.current!.gameState.score).toBeGreaterThanOrEqual(4);
  });

  it('disables canUndo on Blitz time-up and restores powerUpMilestoneMax on Arcade Undo', async () => {
    // 1. Blitz expiry clears canUndo & undoCount immediately
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'blitz');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_blitz_state_4',
      JSON.stringify({
        tiles: [
          { id: 'b1', value: 2, row: 0, col: 0 },
          { id: 'b2', value: 2, row: 0, col: 2 },
        ],
        score: 20,
        moves: 3,
        timer: 2,
        elapsedSeconds: 118,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        replayEvents: [],
        history: [
          {
            tiles: [{ id: 'b0', value: 2, row: 0, col: 0 }],
            score: 0,
            moves: 2,
          },
        ],
      })
    );
    const blitzHarness = setupHookHarness();
    cleanups.push(blitzHarness.cleanup);
    expect(blitzHarness.get().canUndo).toBe(true);
    expect(blitzHarness.get().undoCount).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });
    expect(blitzHarness.get().gameState.timeUp).toBe(true);
    expect(blitzHarness.get().canUndo).toBe(false);
    expect(blitzHarness.get().undoCount).toBe(0);

    // 2. Arcade Undo restores powerUpMilestoneMax so re-crossing 128 grants Hammer again
    localStorage.clear();
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'arcade');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_arcade_state_4',
      JSON.stringify({
        tiles: [
          { id: 'a1', value: 64, row: 0, col: 0 },
          { id: 'a2', value: 64, row: 0, col: 1 },
          { id: 'a3', value: 2, row: 3, col: 3 },
        ],
        score: 500,
        moves: 10,
        timer: 30,
        elapsedSeconds: 30,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        powerUps: { hammer: 1, swap: 1, freeze: 1 },
        powerUpMilestoneMax: 64,
        replayEvents: [],
        history: [],
      })
    );
    const arcadeHarness = setupHookHarness();
    cleanups.push(arcadeHarness.cleanup);

    act(() => {
      arcadeHarness.get().handleMove('LEFT');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(arcadeHarness.get().gameState.powerUps.hammer).toBe(2);
    expect(arcadeHarness.get().gameState.powerUpMilestoneMax).toBe(128);

    act(() => {
      arcadeHarness.get().undoLastMove();
    });
    expect(arcadeHarness.get().gameState.powerUps.hammer).toBe(1);
    expect(arcadeHarness.get().gameState.powerUpMilestoneMax).toBe(64);

    act(() => {
      arcadeHarness.get().handleMove('LEFT');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(arcadeHarness.get().gameState.powerUps.hammer).toBe(2);
  });

  it('locks resetGame and requestHint in Duel mode, provides explainable hintReason, and records Daily streak', async () => {
    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    // 1. Standard mode explainable hint sets both direction and tactical reason
    await act(async () => {
      h.get().requestHint();
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(h.get().hintDirection).not.toBeNull();
    expect(h.get().hintReason).toBeTruthy();

    // 2. Duel fair-play locks resetGame and requestHint
    act(() => {
      h.get().startDuel({
        seed: 'LOCK-1111',
        targetScore: 0,
        gridSize: 4,
        spawnMode: 'progressive',
      });
    });
    expect(h.get().playMode).toBe('duel');
    const initialTileIds = h.get().gameState.tiles.map((t) => t.id);

    await act(async () => {
      h.get().requestHint();
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(h.get().hintDirection).toBeNull();
    expect(h.get().hintReason).toBeNull();

    act(() => {
      h.get().resetGame();
    });
    expect(h.get().gameState.tiles.map((t) => t.id)).toEqual(initialTileIds);

    // 3. Committing a Daily mode move increments dailyStreak on first participation
    act(() => {
      h.get().toggleDailyChallenge();
    });
    expect(h.get().playMode).toBe('daily');
    for (const dir of ['LEFT', 'UP', 'RIGHT', 'DOWN'] as const) {
      act(() => {
        h.get().handleMove(dir);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
      if (h.get().gameState.moves > 0) break;
    }
    expect(h.get().gameState.moves).toBeGreaterThanOrEqual(1);
    expect(h.get().dailyStreak).toBeGreaterThanOrEqual(1);
  });

  it('expires broken Daily streaks older than yesterday UTC and prevents older Daily boards from overwriting newer participation', async () => {
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));

    // 1. Streak from 3 days ago (2027-01-07) is expired on mount -> 0
    localStorage.setItem(
      '2048_daily_streak',
      JSON.stringify({ streak: 5, lastDate: '2027-01-07' })
    );
    const expiredHarness = setupHookHarness();
    cleanups.push(expiredHarness.cleanup);
    expect(expiredHarness.get().dailyStreak).toBe(0);

    // 2. Streak from yesterday (2027-01-09) is still active -> preserved
    localStorage.setItem(
      '2048_daily_streak',
      JSON.stringify({ streak: 4, lastDate: '2027-01-09' })
    );
    const activeHarness = setupHookHarness();
    cleanups.push(activeHarness.cleanup);
    expect(activeHarness.get().dailyStreak).toBe(4);

    // 3. Older saved Daily board (2027-01-08) must not overwrite newer participation (2027-01-10)
    localStorage.setItem('2048_play_mode', 'daily');
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem(
      '2048_daily_streak',
      JSON.stringify({ streak: 6, lastDate: '2027-01-10' })
    );
    localStorage.setItem(
      '2048_daily_state_4_progressive',
      JSON.stringify({
        tiles: [
          { id: 'd1', value: 2, row: 0, col: 0 },
          { id: 'd2', value: 2, row: 0, col: 1 },
        ],
        score: 0,
        moves: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
        dailyDate: '2027-01-08',
      })
    );

    const staleBoardHarness = setupHookHarness();
    cleanups.push(staleBoardHarness.cleanup);
    expect(staleBoardHarness.get().dailyStreak).toBe(6);

    act(() => {
      staleBoardHarness.get().handleMove('LEFT');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(staleBoardHarness.get().dailyStreak).toBe(6);
    expect(JSON.parse(localStorage.getItem('2048_daily_streak')!)).toEqual({
      streak: 6,
      lastDate: '2027-01-10',
    });
  });

  it('forwards comboStreak to soundManager.playMerge across rapid consecutive merges', async () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_game_state_4',
      JSON.stringify({
        tiles: [
          { id: 'c1', value: 2, row: 0, col: 0 },
          { id: 'c2', value: 2, row: 0, col: 1 },
          { id: 'c3', value: 8, row: 2, col: 2 },
          { id: 'c4', value: 8, row: 2, col: 3 },
          { id: 'c5', value: 32, row: 3, col: 0 },
          { id: 'c6', value: 32, row: 3, col: 1 },
        ],
        score: 0,
        moves: 0,
        timer: 0,
        elapsedSeconds: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const playMergeSpy = vi.mocked(soundManager.playMerge);
    playMergeSpy.mockClear();

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    // Move 1: LEFT merges 2+2->4, 8+8->16, 32+32->64 (highestMergedTile = 64, streak = 1)
    act(() => {
      h.get().handleMove('LEFT');
    });
    expect(playMergeSpy).toHaveBeenLastCalledWith(64, 1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    // Spawn a second mergeable pair quickly (< 2.5s window) and execute Move 2
    act(() => {
      h.get().undoLastMove();
    });
    // Wait 300ms (< 2.5s) and merge again -> comboStreak advances to 2
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    act(() => {
      h.get().handleMove('LEFT');
    });
    expect(playMergeSpy).toHaveBeenLastCalledWith(64, 2);
    expect(h.get().comboStreak).toBe(2);
  });

  it('passes updated dailyStreak to onAchievementCheck and unlocks daily streak milestones', async () => {
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    localStorage.setItem('2048_play_mode', 'daily');
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem(
      '2048_daily_streak',
      JSON.stringify({ streak: 2, lastDate: '2027-01-09' })
    );
    localStorage.setItem(
      '2048_daily_state_2027-01-10',
      JSON.stringify({
        tiles: [
          { id: 'd1', value: 2, row: 0, col: 0 },
          { id: 'd2', value: 2, row: 0, col: 1 },
        ],
        score: 0,
        moves: 0,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        history: [],
      })
    );

    const h = setupHookHarness();
    cleanups.push(h.cleanup);
    expect(h.get().dailyStreak).toBe(2);

    act(() => {
      h.get().handleMove('LEFT');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(h.get().dailyStreak).toBe(3);
    expect(h.callbacks.onAchievementCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        playMode: 'daily',
        dailyStreak: 3,
      })
    );

    const latestCtx = h.callbacks.onAchievementCheck.mock.calls.at(-1)![0];
    expect(checkNewAchievements({}, latestCtx).map((a) => a.id)).toContain('daily-streak-3');

    expect(
      checkNewAchievements(
        { 'daily-streak-3': '2027-01-10T00:00:00.000Z' },
        { ...latestCtx, dailyStreak: 30 }
      ).map((a) => a.id)
    ).toEqual(expect.arrayContaining(['daily-streak-7', 'daily-streak-30']));
  });

  it('isolates startPracticeDrill runs from bestScore, callbacks, and real localStorage saves', async () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem('2048_best_score_4', '500');
    const originalSavedBoard = JSON.stringify({
      tiles: [
        { id: 'real-1', value: 16, row: 0, col: 0 },
        { id: 'real-2', value: 4, row: 3, col: 3 },
      ],
      score: 120,
      moves: 4,
      timer: 15,
      elapsedSeconds: 15,
      isGameOver: false,
      hasWon: false,
      hasContinued: false,
      history: [],
    });
    localStorage.setItem('2048_game_state_4', originalSavedBoard);

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    const persistedBeforePractice = localStorage.getItem('2048_game_state_4');
    const setItemSpy = vi.spyOn(localStorage, 'setItem');

    await act(async () => {
      await h.get().startPracticeDrill('corner-1024');
    });

    expect(h.get().gameState.isPractice).toBe(true);
    expect(h.get().isPractice).toBe(true);
    expect(h.get().gridSize).toBe(4);
    expect(h.get().spawnMode).toBe('progressive');
    expect(h.get().bestScore).toBe(500);

    // Chain UP -> LEFT -> LEFT -> LEFT to forge 2048 in corner-1024
    for (const dir of ['UP', 'LEFT', 'LEFT', 'LEFT'] as const) {
      act(() => {
        h.get().handleMove(dir);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
    }

    expect(h.get().gameState.hasWon).toBe(true);
    expect(h.get().gameState.score).toBeGreaterThan(15000);
    expect(h.get().bestScore).toBe(500);
    expect(h.callbacks.onWin2048).not.toHaveBeenCalled();
    expect(h.callbacks.onProgress).not.toHaveBeenCalled();
    expect(h.callbacks.onAchievementCheck).not.toHaveBeenCalled();
    expect(h.callbacks.onBestReplayCandidate).not.toHaveBeenCalled();
    expect(h.callbacks.onGameOverOrReset).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('2048_best_score_4')).toBe('500');
    expect(localStorage.getItem('2048_game_state_4')).toBe(persistedBeforePractice);

    // Verify fibonacci-987 drill also reaches 2584 cleanly while isolated
    await act(async () => {
      await h.get().startPracticeDrill('fibonacci-987');
    });
    expect(h.get().spawnMode).toBe('fibonacci');
    expect(h.get().gameState.isPractice).toBe(true);

    for (const dir of ['UP', 'LEFT'] as const) {
      act(() => {
        h.get().handleMove(dir);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
    }
    expect(h.get().gameState.hasWon).toBe(true);
    expect(h.callbacks.onWin2048).not.toHaveBeenCalled();

    // Verify escape-tight drill loads 4x4 classic board and returning to 4x4 Modern restores real saved board
    await act(async () => {
      await h.get().startPracticeDrill('escape-tight');
    });
    expect(h.get().spawnMode).toBe('classic');
    expect(h.get().gameState.isPractice).toBe(true);

    act(() => {
      h.get().changeSpawnMode('progressive');
    });
    expect(h.get().gameState.isPractice).toBeUndefined();
    expect(h.get().gameState.score).toBe(120);
    expect(h.get().gameState.moves).toBe(4);
    expect(h.get().bestScore).toBe(500);
  });

  it('aborts an in-flight requestHint when startPracticeDrill installs a drill so stale hints cannot populate the drill board', async () => {
    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'progressive');
    localStorage.setItem('2048_play_mode', 'standard');

    let resolveHint: ((dir: Direction | null) => void) | undefined;
    let capturedSignal: AbortSignal | undefined;
    const hintSpy = vi
      .spyOn(aiWorkerClient, 'getBestMoveHintAsync')
      .mockImplementationOnce((_tiles, _gridSize, _spawnMode, _blockedCells, signal) => {
        capturedSignal = signal;
        return new Promise<Direction | null>((resolve) => {
          resolveHint = resolve;
        });
      });

    const h = setupHookHarness();
    cleanups.push(h.cleanup);

    act(() => {
      h.get().requestHint();
    });
    expect(hintSpy).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(false);
    expect(h.get().hintDirection).toBeNull();
    expect(h.get().hintReason).toBeNull();

    await act(async () => {
      await h.get().startPracticeDrill('corner-1024');
    });

    expect(h.get().gameState.isPractice).toBe(true);
    expect(capturedSignal?.aborted).toBe(true);

    // Late resolution from the pre-drill board must not leak into hintDirection / hintReason
    await act(async () => {
      resolveHint?.('LEFT');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(h.get().hintDirection).toBeNull();
    expect(h.get().hintReason).toBeNull();

    // Subsequent hint request on the drill board works normally
    await act(async () => {
      h.get().requestHint();
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(h.get().hintDirection).not.toBeNull();
    expect(h.get().hintReason).toBeTruthy();
  });
});
