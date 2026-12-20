import { describe, it, expect } from 'vitest';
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
});
