// @vitest-environment node
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Direction, GridCell, GridSize, SpawnMode, Tile } from '../types/game';
import {
  canMakeAnyMove,
  getDefaultBlockedCells,
  moveBoard,
  serializeTiles,
} from './gameLogic';
import { getBestMoveHint, scoreCandidateMoves } from './hintAI';
import { analyzeTopMistakes } from './replayAndAnalysis';
import {
  initWasmEngineFromBytes,
  isWasmEngineReady,
  setWasmEngineEnabled,
} from './wasmEngine';

function normalizeBoardSignature(tiles: Tile[]) {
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

describe('Rust/Wasm Hybrid Engine Parity & Acceleration', () => {
  beforeAll(() => {
    const wasmPath = path.resolve(process.cwd(), 'src/wasm/game2048_engine.wasm');
    const bytes = fs.readFileSync(wasmPath);
    const loaded = initWasmEngineFromBytes(bytes);
    expect(loaded).toBe(true);
    expect(isWasmEngineReady()).toBe(true);
  });

  beforeEach(() => {
    setWasmEngineEnabled(true);
  });

  afterAll(() => {
    setWasmEngineEnabled(true);
  });

  it('matches TS moveBoard & canMakeAnyMove exactly across random boards, Arcade, Fibonacci & 6x6 Maze high bits', () => {
    const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
    const scenarios: Array<{
      gridSize: GridSize;
      spawnMode: SpawnMode;
      blockedCells: GridCell[];
      tiles: Tile[];
    }> = [
      {
        gridSize: 4,
        spawnMode: 'progressive',
        blockedCells: [],
        tiles: [
          { id: '1', value: 2, row: 0, col: 0 },
          { id: '2', value: 2, row: 0, col: 1 },
          { id: '3', value: 2, row: 0, col: 2 },
          { id: '4', value: 4, row: 0, col: 3 },
          { id: '5', value: 8, row: 1, col: 2 },
          { id: '6', value: 8, row: 3, col: 2 },
        ],
      },
      {
        gridSize: 4,
        spawnMode: 'fibonacci',
        blockedCells: [],
        tiles: [
          { id: 'f1', value: 1, row: 0, col: 0 },
          { id: 'f2', value: 1, row: 0, col: 1 },
          { id: 'f3', value: 2, row: 1, col: 0 },
          { id: 'f4', value: 2, row: 1, col: 1 },
          { id: 'f5', value: 3, row: 1, col: 2 },
          { id: 'f6', value: 5, row: 2, col: 2 },
        ],
      },
      {
        gridSize: 5,
        spawnMode: 'arcade',
        blockedCells: [],
        tiles: [
          { id: 'a1', value: 4, row: 0, col: 0, multiplier: 2 },
          { id: 'a2', value: 4, row: 0, col: 3 },
          { id: 'a3', value: 16, row: 1, col: 0, frozen: true },
          { id: 'a4', value: 32, row: 4, col: 4, frozen: true },
          { id: 'a5', value: 2, row: 1, col: 4 },
        ],
      },
      {
        gridSize: 6,
        spawnMode: 'maze',
        // Covers high bit indices >= 32 (cell (5,5) is bit index 35)
        blockedCells: [...getDefaultBlockedCells(6, 'maze'), { row: 5, col: 5 }],
        tiles: [
          { id: 'm1', value: 8, row: 1, col: 0 },
          { id: 'm2', value: 8, row: 1, col: 2 },
          { id: 'm3', value: 16, row: 4, col: 3 },
          { id: 'm4', value: 16, row: 4, col: 5 },
          { id: 'm5', value: 4, row: 5, col: 3 },
          { id: 'm6', value: 4, row: 5, col: 4 },
        ],
      },
    ];

    for (const sc of scenarios) {
      setWasmEngineEnabled(true);
      const wasmCan = canMakeAnyMove(sc.tiles, sc.gridSize, sc.spawnMode, sc.blockedCells);
      setWasmEngineEnabled(false);
      const tsCan = canMakeAnyMove(sc.tiles, sc.gridSize, sc.spawnMode, sc.blockedCells);
      expect(wasmCan).toBe(tsCan);

      for (const dir of dirs) {
        setWasmEngineEnabled(true);
        const wasmMove = moveBoard(sc.tiles, dir, sc.gridSize, sc.spawnMode, sc.blockedCells);
        setWasmEngineEnabled(false);
        const tsMove = moveBoard(sc.tiles, dir, sc.gridSize, sc.spawnMode, sc.blockedCells);

        expect(wasmMove.hasMoved).toBe(tsMove.hasMoved);
        expect(wasmMove.scoreGained).toBe(tsMove.scoreGained);
        expect(wasmMove.mergedCount).toBe(tsMove.mergedCount);
        expect(wasmMove.highestMergedTile).toBe(tsMove.highestMergedTile);
        expect(normalizeBoardSignature(wasmMove.tiles)).toEqual(
          normalizeBoardSignature(tsMove.tiles)
        );
      }
    }
  });

  it('fuzzes random boards across sizes and detects locked 6x6 Maze correctly', () => {
    const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
    let seed = 0x12345678;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let trial = 0; trial < 30; trial++) {
      const gridSize: GridSize = trial % 3 === 0 ? 4 : trial % 3 === 1 ? 5 : 6;
      const spawnMode: SpawnMode =
        trial % 4 === 0
          ? 'progressive'
          : trial % 4 === 1
            ? 'fibonacci'
            : trial % 4 === 2
              ? 'arcade'
              : 'maze';
      const blockedCells = getDefaultBlockedCells(gridSize, spawnMode);
      const wallSet = new Set(blockedCells.map((w) => `${w.row},${w.col}`));
      const tiles: Tile[] = [];

      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          if (wallSet.has(`${r},${c}`) || rand() < 0.45) continue;
          const fibVals = [1, 2, 3, 5, 8, 13];
          const stdVals = [2, 4, 8, 16, 32];
          const pool = spawnMode === 'fibonacci' ? fibVals : stdVals;
          const value = pool[Math.floor(rand() * pool.length)];
          tiles.push({
            id: `t-${trial}-${r}-${c}`,
            value,
            row: r,
            col: c,
            ...(spawnMode === 'arcade' && rand() < 0.15 ? { frozen: true } : {}),
            ...(spawnMode === 'arcade' && rand() < 0.15 ? { multiplier: 2 } : {}),
          });
        }
      }

      const dir = dirs[trial % 4];
      setWasmEngineEnabled(true);
      const wasmCan = canMakeAnyMove(tiles, gridSize, spawnMode, blockedCells);
      const wasmRes = moveBoard(tiles, dir, gridSize, spawnMode, blockedCells);

      setWasmEngineEnabled(false);
      const tsCan = canMakeAnyMove(tiles, gridSize, spawnMode, blockedCells);
      const tsRes = moveBoard(tiles, dir, gridSize, spawnMode, blockedCells);

      expect(wasmCan).toBe(tsCan);
      expect(wasmRes.hasMoved).toBe(tsRes.hasMoved);
      expect(wasmRes.scoreGained).toBe(tsRes.scoreGained);
      expect(wasmRes.mergedCount).toBe(tsRes.mergedCount);
      expect(wasmRes.highestMergedTile).toBe(tsRes.highestMergedTile);
      expect(normalizeBoardSignature(wasmRes.tiles)).toEqual(
        normalizeBoardSignature(tsRes.tiles)
      );
    }

    // Locked 6x6 maze board with no moves
    const walls6 = getDefaultBlockedCells(6, 'maze');
    const wallSet6 = new Set(walls6.map((w) => `${w.row},${w.col}`));
    const locked6: Tile[] = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (wallSet6.has(`${r},${c}`)) continue;
        locked6.push({
          id: `l-${r}-${c}`,
          value: (r + c) % 2 === 0 ? 2 : 4,
          row: r,
          col: c,
        });
      }
    }
    setWasmEngineEnabled(true);
    expect(canMakeAnyMove(locked6, 6, 'maze', walls6)).toBe(false);
    expect(getBestMoveHint(locked6, 6, 'maze', walls6)).toBeNull();
  });

  it('matches TS Expectimax AI scoreCandidateMoves at fixed depth and powers Mistake Review', () => {
    const startTiles: Tile[] = [
      { id: 't1', value: 256, row: 0, col: 0 },
      { id: 't2', value: 64, row: 0, col: 1 },
      { id: 't3', value: 64, row: 0, col: 2 },
      { id: 't4', value: 16, row: 0, col: 3 },
      { id: 't5', value: 32, row: 1, col: 0 },
      { id: 't6', value: 8, row: 2, col: 0 },
    ];

    setWasmEngineEnabled(true);
    const wasmScores = scoreCandidateMoves(startTiles, 4, 'progressive', 3);
    setWasmEngineEnabled(false);
    const tsScores = scoreCandidateMoves(startTiles, 4, 'progressive', 3);

    expect(wasmScores.length).toBe(tsScores.length);
    for (let i = 0; i < wasmScores.length; i++) {
      expect(wasmScores[i].dir).toBe(tsScores[i].dir);
      expect(wasmScores[i].score).toBeCloseTo(tsScores[i].score, 8);
    }

    // Verify no_std fast_log2_u32 accuracy across non-power-of-two Fibonacci values
    const fibTiles: Tile[] = [
      { id: 'fb1', value: 13, row: 0, col: 0 },
      { id: 'fb2', value: 21, row: 0, col: 1 },
      { id: 'fb3', value: 3, row: 1, col: 0 },
      { id: 'fb4', value: 5, row: 1, col: 1 },
      { id: 'fb5', value: 8, row: 2, col: 0 },
    ];
    setWasmEngineEnabled(true);
    const wasmFibScores = scoreCandidateMoves(fibTiles, 4, 'fibonacci', 3);
    setWasmEngineEnabled(false);
    const tsFibScores = scoreCandidateMoves(fibTiles, 4, 'fibonacci', 3);

    expect(wasmFibScores.length).toBe(tsFibScores.length);
    for (let i = 0; i < wasmFibScores.length; i++) {
      expect(wasmFibScores[i].dir).toBe(tsFibScores[i].dir);
      expect(wasmFibScores[i].score).toBeCloseTo(tsFibScores[i].score, 8);
    }

    // Exercise default deep Wasm Expectimax search (adaptive depth on tight boards) & mistake review
    setWasmEngineEnabled(true);
    const hint = getBestMoveHint(startTiles, 4, 'progressive');
    expect(['UP', 'LEFT']).toContain(hint);

    // Verify full-cell 2/4 tight-board parity across Arcade flags + Maze walls
    const tightArcade: Tile[] = [
      { id: 'a1', value: 512, row: 0, col: 0 },
      { id: 'a2', value: 256, row: 0, col: 1 },
      { id: 'a3', value: 128, row: 0, col: 2 },
      { id: 'a4', value: 64, row: 0, col: 3 },
      { id: 'a5', value: 32, row: 1, col: 0, frozen: true },
      { id: 'a6', value: 16, row: 1, col: 1, multiplier: 2 },
      { id: 'a7', value: 8, row: 1, col: 2 },
      { id: 'a8', value: 8, row: 1, col: 3 },
      { id: 'a9', value: 4, row: 2, col: 0 },
      { id: 'a10', value: 2, row: 2, col: 1 },
      { id: 'a11', value: 4, row: 2, col: 2 },
      { id: 'a12', value: 2, row: 2, col: 3 },
    ];
    const arcadeWalls = [{ row: 3, col: 0 }, { row: 3, col: 3 }];
    setWasmEngineEnabled(true);
    const wasmTight = scoreCandidateMoves(tightArcade, 4, 'arcade', 3, arcadeWalls);
    setWasmEngineEnabled(false);
    const tsTight = scoreCandidateMoves(tightArcade, 4, 'arcade', 3, arcadeWalls);
    expect(wasmTight.length).toBe(tsTight.length);
    for (let i = 0; i < wasmTight.length; i++) {
      expect(wasmTight[i].dir).toBe(tsTight[i].dir);
      expect(wasmTight[i].score).toBeCloseTo(tsTight[i].score, 8);
    }

    setWasmEngineEnabled(true);
    const badMove = moveBoard(startTiles, 'DOWN', 4, 'progressive');
    const mistakes = analyzeTopMistakes(
      serializeTiles(startTiles),
      [{ kind: 'move', dir: 'DOWN', scoreAfter: badMove.scoreGained }],
      4,
      'progressive',
      3
    );
    expect(mistakes.length).toBe(1);
    expect(mistakes[0].playedDir).toBe('DOWN');
    expect(mistakes[0].bestDir).not.toBe('DOWN');
  });
});
