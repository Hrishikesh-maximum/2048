import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../types/game';
import { serializeTiles } from '../utils/gameLogic';
import { usePowerUps } from './usePowerUps';

function makeArcadeState(overrides: Partial<GameState> = {}): GameState {
  return {
    tiles: [
      { id: 't1', value: 4, row: 0, col: 0 },
      { id: 't2', value: 8, row: 0, col: 1 },
      { id: 't3', value: 16, row: 1, col: 0 },
    ],
    score: 120,
    bestScore: 120,
    moves: 5,
    timer: 10,
    elapsedSeconds: 10,
    hasWon: false,
    hasContinued: false,
    winRecorded: false,
    isGameOver: false,
    gridSize: 4,
    spawnMode: 'arcade',
    playMode: 'standard',
    dailyDate: '2026-12-21',
    duel: null,
    rngState: 0,
    blockedCells: [],
    freezeActive: false,
    powerUpMilestoneMax: 64,
    timeUp: false,
    timeUpRecorded: false,
    powerUps: { hammer: 1, swap: 1, freeze: 1 },
    initialTiles: [
      { v: 4, r: 0, c: 0 },
      { v: 8, r: 0, c: 1 },
    ],
    replayEvents: [],
    history: [],
    undosUsed: 0,
    hintsUsed: 0,
    ...overrides,
  };
}

describe('usePowerUps', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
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
  });

  function mountPowerUps(initialState: GameState, initialMoving = false) {
    let state = initialState;
    const isMovingRef = { current: initialMoving };
    const setIsAutoPlaying = vi.fn();
    const onAchievementCheck = vi.fn();
    let api!: ReturnType<typeof usePowerUps>;

    const setGameState: React.Dispatch<React.SetStateAction<GameState>> = (updater) => {
      state = typeof updater === 'function' ? updater(state) : updater;
      renderNow();
    };

    const Harness = ({ current }: { current: GameState }) => {
      api = usePowerUps({
        gameState: current,
        setGameState,
        isMovingRef,
        hapticsEnabled: false,
        setIsAutoPlaying,
        onAchievementCheck,
      });
      return null;
    };

    const renderNow = () => {
      act(() => {
        root!.render(<Harness current={state} />);
      });
    };

    renderNow();

    return {
      getState: () => state,
      getApi: () => api,
      isMovingRef,
      setIsAutoPlaying,
      onAchievementCheck,
    };
  }

  it('blocks power-up activation and tile clicks while a move is in flight', () => {
    const h = mountPowerUps(makeArcadeState(), true);

    act(() => {
      h.getApi().activatePowerUp('freeze');
      h.getApi().activatePowerUp('hammer');
    });
    expect(h.getState().freezeActive).toBe(false);
    expect(h.getState().powerUps.freeze).toBe(1);
    expect(h.getApi().activePowerUpTool).toBeNull();

    h.isMovingRef.current = false;
    act(() => {
      h.getApi().activatePowerUp('hammer');
    });
    expect(h.getApi().activePowerUpTool).toBe('hammer');

    // Tile click is still blocked if a move starts afterward
    h.isMovingRef.current = true;
    act(() => {
      h.getApi().handleTileClick('t1');
    });
    expect(h.getState().tiles).toHaveLength(3);
    expect(h.getState().powerUps.hammer).toBe(1);
  });

  it('applies Freeze, Hammer, and two-step Swap cleanly with replay events', () => {
    const h = mountPowerUps(makeArcadeState(), false);

    // Freeze
    act(() => {
      h.getApi().activatePowerUp('freeze');
    });
    expect(h.getState().freezeActive).toBe(true);
    expect(h.getState().powerUps.freeze).toBe(0);
    expect(h.getState().replayEvents.at(-1)).toMatchObject({ kind: 'powerup', type: 'freeze' });
    expect(h.onAchievementCheck).toHaveBeenCalledTimes(1);

    // Hammer
    const beforeHammerCount = h.getState().replayEvents.length;
    act(() => {
      h.getApi().activatePowerUp('hammer');
    });
    expect(h.getApi().activePowerUpTool).toBe('hammer');
    act(() => {
      h.getApi().handleTileClick('t1');
    });
    expect(h.getState().tiles.find((t) => t.id === 't1')).toBeUndefined();
    expect(h.getState().powerUps.hammer).toBe(0);
    expect(h.getApi().activePowerUpTool).toBeNull();
    expect(h.getState().replayEvents).toHaveLength(beforeHammerCount + 1);
    expect(h.getState().replayEvents.at(-1)).toEqual({
      kind: 'powerup',
      type: 'hammer',
      tilesAfter: serializeTiles(h.getState().tiles),
      scoreAfter: h.getState().score,
    });

    // Swap (deselect same tile, then swap two distinct tiles)
    const beforeSwapCount = h.getState().replayEvents.length;
    act(() => {
      h.getApi().activatePowerUp('swap');
    });
    act(() => {
      h.getApi().handleTileClick('t2');
    });
    expect(h.getApi().swapFirstTileId).toBe('t2');
    act(() => {
      h.getApi().handleTileClick('t2');
    });
    expect(h.getApi().swapFirstTileId).toBeNull();

    act(() => {
      h.getApi().handleTileClick('t2');
    });
    act(() => {
      h.getApi().handleTileClick('t3');
    });
    const t2After = h.getState().tiles.find((t) => t.id === 't2')!;
    const t3After = h.getState().tiles.find((t) => t.id === 't3')!;
    expect(t2After).toMatchObject({ row: 1, col: 0 });
    expect(t3After).toMatchObject({ row: 0, col: 1 });
    expect(h.getState().powerUps.swap).toBe(0);
    expect(h.getApi().activePowerUpTool).toBeNull();
    expect(h.getState().replayEvents).toHaveLength(beforeSwapCount + 1);
    expect(h.getState().replayEvents.at(-1)).toEqual({
      kind: 'powerup',
      type: 'swap',
      tilesAfter: serializeTiles(h.getState().tiles),
      scoreAfter: h.getState().score,
    });
  });
});
