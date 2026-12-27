/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Direction, GridSize, ReplayEvent, SpawnMode, Tile } from '../types/game';
import { soundManager } from './audio';
import {
  applyHammerPowerUp,
  applySwapPowerUp,
  canMakeAnyMove,
  getDefaultBlockedCells,
  initializeBoard,
  moveBoard,
  nextSeededRandom,
  serializeTiles,
  spawnRandomTile,
} from './gameLogic';
import { reconstructReplayFrames } from './replayAndAnalysis';
import {
  initWasmEngineFromBytes,
  isWasmEngineReady,
  setWasmEngineEnabled,
} from './wasmEngine';

function canonicalBoard(tiles: Tile[]) {
  return [...tiles]
    .sort((a, b) => a.row - b.row || a.col - b.col || a.value - b.value)
    .map((t) => ({
      v: t.value,
      r: t.row,
      c: t.col,
      pr: t.prevRow,
      pc: t.prevCol,
      mrg: Boolean(t.isMerged),
      frz: Boolean(t.frozen),
      mult: t.multiplier ?? 1,
    }));
}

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

describe('Hardcore Engine Fuzzing, Wasm/TS Parity & Replay Reconstruction', () => {
  beforeAll(() => {
    const wasmPath = path.resolve(process.cwd(), 'src/wasm/game2048_engine.wasm');
    const bytes = fs.readFileSync(wasmPath);
    expect(initWasmEngineFromBytes(bytes)).toBe(true);
    expect(isWasmEngineReady()).toBe(true);
  });

  beforeEach(() => {
    setWasmEngineEnabled(true);
  });

  afterAll(() => {
    setWasmEngineEnabled(true);
  });

  it('maintains 100% Wasm vs TS moveBoard, canMakeAnyMove, and replay reconstruction parity across 180 randomized multi-mode games', () => {
    const dirs: Direction[] = ['UP', 'LEFT', 'DOWN', 'RIGHT'];
    const grids: GridSize[] = [4, 5, 6];
    const modes: SpawnMode[] = ['progressive', 'classic', 'fibonacci', 'arcade', 'blitz', 'maze'];

    let seed = 0xdeadbeef;
    const rng = () => {
      const [val, next] = nextSeededRandom(seed);
      seed = next;
      return val;
    };

    for (let gameIdx = 0; gameIdx < 180; gameIdx++) {
      const gridSize = grids[gameIdx % grids.length];
      const spawnMode = modes[Math.floor(gameIdx / grids.length) % modes.length];
      const blocked = getDefaultBlockedCells(gridSize, spawnMode);

      let tiles = initializeBoard(gridSize, spawnMode, rng, blocked);
      const initialTiles = serializeTiles(tiles);
      const events: ReplayEvent[] = [];
      let liveScore = 0;
      const expectedSnapshots: Array<{ score: number; tiles: ReturnType<typeof serializeTiles> }> = [
        { score: 0, tiles: initialTiles },
      ];

      for (let move = 1; move <= 22; move++) {
        // Test every direction for Wasm vs TS exact equality on the current board
        for (const testDir of dirs) {
          setWasmEngineEnabled(true);
          const wasmMove = moveBoard(tiles, testDir, gridSize, spawnMode, blocked);
          const wasmCanMove = canMakeAnyMove(tiles, gridSize, spawnMode, blocked);

          setWasmEngineEnabled(false);
          const tsMove = moveBoard(tiles, testDir, gridSize, spawnMode, blocked);
          const tsCanMove = canMakeAnyMove(tiles, gridSize, spawnMode, blocked);

          expect(wasmCanMove).toBe(tsCanMove);
          expect(wasmMove.hasMoved).toBe(tsMove.hasMoved);
          expect(wasmMove.scoreGained).toBe(tsMove.scoreGained);
          expect(wasmMove.mergedCount).toBe(tsMove.mergedCount);
          expect(wasmMove.highestMergedTile).toBe(tsMove.highestMergedTile);
          expect(canonicalBoard(wasmMove.tiles)).toEqual(canonicalBoard(tsMove.tiles));
        }

        // Advance simulation cleanly via one valid move (plus occasional Arcade power-ups)
        setWasmEngineEnabled(true);
        const startDirIdx = Math.floor(rng() * 4);
        let chosenDir: Direction | null = null;
        let result: ReturnType<typeof moveBoard> | null = null;
        for (let offset = 0; offset < 4; offset++) {
          const candDir = dirs[(startDirIdx + offset) % 4];
          const res = moveBoard(tiles, candDir, gridSize, spawnMode, blocked);
          if (res.hasMoved) {
            chosenDir = candDir;
            result = res;
            break;
          }
        }
        if (!chosenDir || !result) break;

        liveScore += result.scoreGained;
        const spawned = spawnRandomTile(result.tiles, gridSize, spawnMode, rng, move, blocked);
        tiles = spawned ? [...result.tiles, spawned] : result.tiles;
        events.push({
          kind: 'move',
          dir: chosenDir,
          ...(spawned ? { spawn: serializeTiles([spawned])[0] } : {}),
          scoreAfter: liveScore,
        });
        expectedSnapshots.push({ score: liveScore, tiles: serializeTiles(tiles) });

        if (spawnMode === 'arcade' && tiles.length >= 2 && move % 7 === 0) {
          if (rng() < 0.5) {
            const hammered = applyHammerPowerUp(tiles, tiles[tiles.length - 1].id);
            if (hammered) {
              tiles = hammered;
              events.push({
                kind: 'powerup',
                type: 'hammer',
                tilesAfter: serializeTiles(tiles),
                scoreAfter: liveScore,
              });
              expectedSnapshots.push({ score: liveScore, tiles: serializeTiles(tiles) });
            }
          } else {
            const swapped = applySwapPowerUp(tiles, tiles[0].id, tiles[1].id);
            if (swapped) {
              tiles = swapped;
              events.push({
                kind: 'powerup',
                type: 'swap',
                tilesAfter: serializeTiles(tiles),
                scoreAfter: liveScore,
              });
              expectedSnapshots.push({ score: liveScore, tiles: serializeTiles(tiles) });
            }
          }
        }
      }

      const frames = reconstructReplayFrames(initialTiles, events, gridSize, spawnMode, blocked);
      expect(frames).toHaveLength(expectedSnapshots.length);
      for (let i = 0; i < frames.length; i++) {
        expect(frames[i].score).toBe(expectedSnapshots[i].score);
        expect(
          [...serializeTiles(frames[i].tiles)].sort((a, b) => a.r - b.r || a.c - b.c || a.v - b.v)
        ).toEqual(
          [...expectedSnapshots[i].tiles].sort((a, b) => a.r - b.r || a.c - b.c || a.v - b.v)
        );
      }
    }
  }, 15000);

  it('reverses Arcade Freeze, Hammer, and Swap cleanly on Undo inside useGame without desyncing replayEvents', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.spyOn(soundManager, 'playMove').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playMerge').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playClick').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playGameOver').mockImplementation(() => undefined);

    localStorage.setItem('2048_grid_size', '4');
    localStorage.setItem('2048_spawn_mode', 'arcade');
    localStorage.setItem('2048_play_mode', 'standard');
    localStorage.setItem(
      '2048_arcade_state_4',
      JSON.stringify({
        tiles: [
          { id: 't1', value: 2, row: 0, col: 0 },
          { id: 't2', value: 2, row: 0, col: 1 },
          { id: 't3', value: 8, row: 3, col: 3 },
        ],
        score: 16,
        moves: 2,
        timer: 5,
        elapsedSeconds: 5,
        isGameOver: false,
        hasWon: false,
        hasContinued: false,
        powerUps: { hammer: 1, swap: 1, freeze: 1 },
        freezeActive: false,
        initialTiles: [
          { v: 2, r: 0, c: 0 },
          { v: 2, r: 0, c: 1 },
          { v: 8, r: 3, c: 3 },
        ],
        replayEvents: [],
        history: [],
      })
    );

    const { useGame } = await import('../hooks/useGame');
    let latestHook!: ReturnType<typeof useGame>;
    const captureHook = (val: ReturnType<typeof useGame>) => {
      latestHook = val;
    };
    function Harness({ onHook }: { onHook: (val: ReturnType<typeof useGame>) => void }) {
      const val = useGame({
        soundEnabled: false,
        hapticsEnabled: false,
        animationsEnabled: true,
        animationSpeed: 'normal',
        confettiEnabled: false,
      });
      useEffect(() => {
        onHook(val);
      }, [val, onHook]);
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(createElement(Harness, { onHook: captureHook }));
      });

      // 1. Play a move LEFT -> merges 2+2 into 4 and spawns a tile
      act(() => {
        latestHook.handleMove('LEFT');
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
      const afterMoveTilesCount = latestHook.gameState.tiles.length;
      expect(latestHook.gameState.moves).toBe(3);
      expect(latestHook.gameState.replayEvents).toHaveLength(1);

      // 2. Activate Freeze, then Hammer on t3
      act(() => {
        latestHook.activatePowerUp('freeze');
      });
      expect(latestHook.gameState.freezeActive).toBe(true);
      expect(latestHook.gameState.powerUps.freeze).toBe(0);
      expect(latestHook.gameState.replayEvents).toHaveLength(2);

      act(() => {
        latestHook.activatePowerUp('hammer');
      });
      act(() => {
        latestHook.handleTileClick('t3');
      });
      expect(latestHook.gameState.tiles).toHaveLength(afterMoveTilesCount - 1);
      expect(latestHook.gameState.powerUps.hammer).toBe(0);
      expect(latestHook.gameState.replayEvents).toHaveLength(3);

      // 3. Undo Hammer -> restores t3, hammer=1, keeps freezeActive=true, and trims Hammer from replayEvents
      act(() => {
        latestHook.undoLastMove();
      });
      expect(latestHook.gameState.tiles).toHaveLength(afterMoveTilesCount);
      expect(latestHook.gameState.powerUps.hammer).toBe(1);
      expect(latestHook.gameState.freezeActive).toBe(true);
      expect(latestHook.gameState.replayEvents).toHaveLength(2);
      expect(latestHook.gameState.replayEvents.at(-1)).toMatchObject({ kind: 'powerup', type: 'freeze' });

      // 4. Undo Freeze -> restores freeze=1, freezeActive=false, and leaves only Move LEFT in replayEvents
      act(() => {
        latestHook.undoLastMove();
      });
      expect(latestHook.gameState.powerUps.freeze).toBe(1);
      expect(latestHook.gameState.freezeActive).toBe(false);
      expect(latestHook.gameState.replayEvents).toHaveLength(1);
      expect(latestHook.gameState.replayEvents[0]).toMatchObject({ kind: 'move', dir: 'LEFT' });
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
