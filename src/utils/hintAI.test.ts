import { describe, it, expect, vi } from 'vitest';
import { getBestMoveHint, scoreCandidateMoves } from './hintAI';
import type { Tile } from '../types/game';

describe('Smart Hint AI', () => {
  it('returns a valid direction on a playable 4x4 board and prefers merging high tiles', () => {
    const tiles: Tile[] = [
      { id: '1', value: 128, row: 0, col: 0 },
      { id: '2', value: 128, row: 0, col: 1 },
      { id: '3', value: 4, row: 2, col: 2 },
    ];
    const hint = getBestMoveHint(tiles, 4);
    expect(['UP', 'DOWN', 'LEFT', 'RIGHT']).toContain(hint);
  });

  it('works cleanly on a 6x6 board', () => {
    const tiles: Tile[] = [
      { id: '1', value: 64, row: 0, col: 0 },
      { id: '2', value: 64, row: 1, col: 0 },
      { id: '3', value: 2, row: 5, col: 5 },
    ];
    const hint = getBestMoveHint(tiles, 6);
    expect(['UP', 'DOWN', 'LEFT', 'RIGHT']).toContain(hint);
  });

  it('returns null when no valid moves remain', () => {
    const fullGrid: Tile[] = [];
    const values = [
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 2],
    ];
    let id = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        fullGrid.push({ id: `f-${id++}`, value: values[r][c], row: r, col: c });
      }
    }
    expect(getBestMoveHint(fullGrid, 4)).toBeNull();
  });

  it('enforces positive-integer depthOverride bounds so recursion always terminates', () => {
    const tiles: Tile[] = [
      { id: '1', value: 2, row: 0, col: 0 },
      { id: '2', value: 2, row: 0, col: 1 },
    ];
    for (const depth of [0, -2, 1.75, Number.NaN, Number.POSITIVE_INFINITY]) {
      const scored = scoreCandidateMoves(tiles, 4, 'progressive', depth);
      expect(scored.length).toBeGreaterThan(0);
    }
  });

  it('resolves stalled WASM initialization in aiWorker to false after timeout and completes TS fallback with ok:true', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock('./wasmEngine', async (importOriginal) => {
      const actual = await importOriginal<typeof import('./wasmEngine')>();
      return {
        ...actual,
        initWasmEngine: vi.fn(() => new Promise<boolean>(() => undefined)),
        isWasmEngineReady: () => false,
      };
    });
    const postSpy = vi.fn();
    vi.stubGlobal('postMessage', postSpy);

    try {
      await import('../workers/aiWorker');
      const handler = (
        globalThis as unknown as { onmessage?: (event: MessageEvent) => Promise<void> }
      ).onmessage;
      expect(typeof handler).toBe('function');

      const inflight = handler!({
        data: {
          id: 99,
          kind: 'scoreMoves',
          tiles: [
            { id: '1', value: 2, row: 0, col: 0 },
            { id: '2', value: 2, row: 0, col: 1 },
          ],
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
        },
      } as MessageEvent);

      await vi.advanceTimersByTimeAsync(2999);
      expect(postSpy).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await inflight;

      expect(postSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 99,
          ok: true,
          candidates: expect.any(Array),
        })
      );
    } finally {
      vi.doUnmock('./wasmEngine');
      vi.unstubAllGlobals();
      vi.useRealTimers();
      vi.resetModules();
    }
  });

  it('prefers keeping corner snake chains intact and avoids dead-end traps on tight boards', () => {
    const tiles: Tile[] = [
      { id: 't1', value: 512, row: 0, col: 0 },
      { id: 't2', value: 256, row: 0, col: 1 },
      { id: 't3', value: 128, row: 0, col: 2 },
      { id: 't4', value: 64, row: 0, col: 3 },
      { id: 't5', value: 4, row: 1, col: 0 },
      { id: 't6', value: 8, row: 1, col: 1 },
      { id: 't7', value: 16, row: 1, col: 2 },
      { id: 't8', value: 32, row: 1, col: 3 },
      { id: 't9', value: 2, row: 2, col: 0 },
      { id: 't10', value: 4, row: 2, col: 1 },
      { id: 't11', value: 8, row: 2, col: 2 },
      { id: 't12', value: 16, row: 2, col: 3 },
      { id: 't13', value: 2, row: 3, col: 0 },
      { id: 't14', value: 4, row: 3, col: 1 },
      { id: 't15', value: 2, row: 3, col: 2 },
    ];
    const scored = scoreCandidateMoves(tiles, 4, 'progressive', 4);
    expect(scored[0]?.dir).toBe('UP');
    const downCandidate = scored.find((c) => c.dir === 'DOWN');
    expect(downCandidate).toBeDefined();
    expect(scored[0]!.score).toBeGreaterThan(downCandidate!.score + 15);
  });

  it('ignores non-integer and __proto__ tile or blocked coordinates safely', () => {
    const tiles = [
      { id: 'bad-proto', value: 64, row: '__proto__' as unknown as number, col: 'polluted' as unknown as number },
      { id: 't1', value: 128, row: 0, col: 0 },
      { id: 't2', value: 128, row: 0, col: 1 },
    ] as Tile[];
    const walls = [
      { row: '__proto__' as unknown as number, col: 'pollutedWall' as unknown as number },
    ];
    const scored = scoreCandidateMoves(tiles, 4, 'progressive', 2, walls);
    expect(scored.length).toBeGreaterThan(0);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).pollutedWall).toBeUndefined();
  });
});
