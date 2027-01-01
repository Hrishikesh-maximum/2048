// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  applyHammerPowerUp,
  applySwapPowerUp,
  canMakeAnyMove,
  getBoardMatrix,
  getWinTarget,
  hasWinningTile,
  moveBoard,
  pickSpawnValue,
  serializeTiles,
} from './gameLogic';
import { formatTileDisplay, getPaletteValueForTile } from './tileSkins';
import { analyzeTopMistakes, reconstructReplayFrames } from './replayAndAnalysis';
import { buildDuelShareUrl, generateDuelSeed, parseDuelFromSearch } from './duel';
import { checkNewAchievements } from './achievements';
import type { Tile } from '../types/game';

describe('Fibonacci, Arcade, Skins, Replay, Duel & Achievements', () => {
  it('merges adjacent Fibonacci pairs (1+2=3, 2+3=5) while blocking equal non-1 pairs (2+2)', () => {
    const tiles: Tile[] = [
      { id: '1', value: 1, row: 0, col: 0 },
      { id: '2', value: 2, row: 0, col: 1 },
      { id: '3', value: 2, row: 1, col: 0 },
      { id: '4', value: 2, row: 1, col: 1 },
      { id: '5', value: 3, row: 1, col: 2 },
    ];

    const res = moveBoard(tiles, 'LEFT', 4, 'fibonacci');
    const matrix = getBoardMatrix(res.tiles, 4);
    expect(matrix[0][0]?.value).toBe(3);
    expect(matrix[1][0]?.value).toBe(2); // 2 + 2 must NOT merge in Fibonacci
    expect(matrix[1][1]?.value).toBe(5); // 2 + 3 merges into 5
    expect(getWinTarget('fibonacci')).toBe(2584);
    expect(hasWinningTile([{ id: 'w', value: 2584, row: 0, col: 0 }], 'fibonacci')).toBe(true);

    // Spawns only 1 or 2
    expect([1, 2]).toContain(pickSpawnValue(tiles, 'fibonacci'));

    // Checks Fibonacci adjacency in full board check
    const fibLocked: Tile[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        fibLocked.push({ id: `f-${r}-${c}`, value: 2, row: r, col: c });
      }
    }
    expect(canMakeAnyMove(fibLocked, 4, 'fibonacci')).toBe(false);
  });

  it('pins Frozen blocks, thaws adjacent to merges, doubles 2x scores, and applies power-ups', () => {
    const tiles: Tile[] = [
      { id: 'a', value: 4, row: 0, col: 0, multiplier: 2 },
      { id: 'b', value: 4, row: 0, col: 1 },
      { id: 'ice', value: 8, row: 1, col: 0, frozen: true },
      { id: 'free', value: 2, row: 1, col: 3 },
    ];

    const movedLeft = moveBoard(tiles, 'LEFT', 4, 'arcade');
    // 4 * 2 + 4 -> 8 merged tile * 2x bonus = 16 score
    expect(movedLeft.scoreGained).toBe(16);
    const matrix = getBoardMatrix(movedLeft.tiles, 4);
    // Merge happened at (0,0), adjacent to frozen tile at (1,0), so ice should thaw!
    expect(matrix[1][0]?.frozen).toBe(false);
    // 'free' at (1,3) slides left against pinned (1,0) stopping at (1,1)
    expect(matrix[1][1]?.value).toBe(2);

    // Hammer thaws a frozen tile first; second hammer destroys a tile
    const frozenSample: Tile[] = [
      { id: 'f1', value: 4, row: 0, col: 0, frozen: true },
      { id: 'n1', value: 8, row: 0, col: 1 },
    ];
    const unthawed = applyHammerPowerUp(frozenSample, 'f1');
    expect(unthawed?.find((t) => t.id === 'f1')?.frozen).toBe(false);
    const smashed = applyHammerPowerUp(frozenSample, 'n1');
    expect(smashed?.length).toBe(1);

    // Swap trades coordinates cleanly
    const swapped = applySwapPowerUp(frozenSample, 'f1', 'n1');
    expect(swapped?.find((t) => t.id === 'f1')?.col).toBe(1);
    expect(swapped?.find((t) => t.id === 'n1')?.col).toBe(0);
  });

  it('formats custom tile skins cleanly across Exponents, Elements & Cosmic modes', () => {
    expect(formatTileDisplay(2048, 'numbers', 'progressive').main).toBe('2048');
    expect(formatTileDisplay(2048, 'exponents', 'progressive').main).toBe('2¹¹');
    const elem2048 = formatTileDisplay(2048, 'elements', 'progressive');
    expect(elem2048.main).toBe('Au');
    expect(elem2048.sub).toBe('79');
    expect(formatTileDisplay(2, 'cosmic', 'progressive').main).toBe('Quark');
    expect(getPaletteValueForTile(2584, 'fibonacci')).toBe(2048);
  });

  it('reconstructs replay frames and detects suboptimal moves via Mistake Review', () => {
    // Corner-locked 256 at (0,0) and adjacent 64 pair; moving DOWN breaks the corner chain vs UP/LEFT
    const startTiles: Tile[] = [
      { id: 't1', value: 256, row: 0, col: 0 },
      { id: 't2', value: 64, row: 0, col: 1 },
      { id: 't3', value: 64, row: 0, col: 2 },
      { id: 't4', value: 16, row: 0, col: 3 },
      { id: 't5', value: 32, row: 1, col: 0 },
      { id: 't6', value: 8, row: 2, col: 0 },
    ];
    const initialSnap = serializeTiles(startTiles);
    const badMove = moveBoard(startTiles, 'DOWN', 4, 'progressive');
    const secondMove = moveBoard(badMove.tiles, 'LEFT', 4, 'progressive');
    const frames = reconstructReplayFrames(
      initialSnap,
      [
        { kind: 'move', dir: 'DOWN', scoreAfter: badMove.scoreGained },
        { kind: 'move', dir: 'LEFT', scoreAfter: badMove.scoreGained + secondMove.scoreGained },
      ],
      4,
      'progressive'
    );
    expect(frames.length).toBe(3);
    expect(frames[1].score).toBe(badMove.scoreGained);
    // Earlier frames retain original tile counts, coordinates, and values after subsequent moves
    expect(frames[0].tiles.length).toBe(6);
    expect(frames[0].tiles.find((t) => t.row === 0 && t.col === 1)?.value).toBe(64);
    expect(frames[1].tiles.length).toBe(badMove.tiles.length);
    expect(frames[1].tiles.map((t) => ({ r: t.row, c: t.col, v: t.value }))).toEqual(
      badMove.tiles.map((t) => ({ r: t.row, c: t.col, v: t.value }))
    );

    const mistakes = analyzeTopMistakes(
      initialSnap,
      [{ kind: 'move', dir: 'DOWN', scoreAfter: badMove.scoreGained }],
      4,
      'progressive',
      3
    );
    expect(mistakes.length).toBe(1);
    expect(mistakes[0].playedDir).toBe('DOWN');
    expect(mistakes[0].bestDir).not.toBe('DOWN');
  });

  it('builds and parses Friend Duel seed links safely and evaluates achievements', () => {
    const seed = generateDuelSeed();
    expect(seed).toMatch(/^[A-Z]+-\d{4}$/);

    const url = buildDuelShareUrl({
      seed,
      targetScore: 12500,
      challengerName: 'Alex<script>',
      gridSize: 6,
      spawnMode: 'arcade',
    });
    const query = url.slice(url.indexOf('?'));
    const parsed = parseDuelFromSearch(query);
    expect(parsed).toEqual({
      seed,
      targetScore: 12500,
      challengerName: 'Alexscript',
      gridSize: 6,
      spawnMode: 'arcade',
    });

    const newlyUnlocked = checkNewAchievements(
      {},
      {
        biggestTile: 2584,
        score: 55000,
        gridSize: 6,
        spawnMode: 'fibonacci',
        playMode: 'standard',
        timerSeconds: 120,
        undosUsed: 0,
        hintsUsed: 0,
        hasWon: true,
        isGameOver: false,
        powerUpUsed: true,
      }
    ).map((a) => a.id);

    expect(newlyUnlocked).toContain('purist-2048');
    expect(newlyUnlocked).toContain('speed-2048');
    expect(newlyUnlocked).toContain('titan-6x6');
    expect(newlyUnlocked).toContain('fib-2584');
    expect(newlyUnlocked).toContain('arcade-tactician');
  });
});

describe('Maze Mode, 5x5 Grid, Blitz & Combo Fever Mechanics', () => {
  it('places deterministic Maze stone walls and segments sliding around walls', async () => {
    const { getDefaultBlockedCells, moveBoard, canMakeAnyMove } = await import('./gameLogic');

    const walls4 = getDefaultBlockedCells(4, 'maze');
    expect(walls4).toEqual([
      { row: 1, col: 1 },
      { row: 2, col: 2 },
    ]);
    expect(getDefaultBlockedCells(5, 'maze')).toHaveLength(3);
    expect(getDefaultBlockedCells(6, 'maze')).toHaveLength(4);
    expect(getDefaultBlockedCells(4, 'progressive')).toEqual([]);

    // On row 1 with a wall at (1, 1), (1, 2)=4 and (1, 3)=4 merge at (1, 2) without crossing the wall,
    // while (1, 0)=2 remains isolated on the left segment.
    const tiles = [
      { id: 't1', value: 2, row: 1, col: 0 },
      { id: 't2', value: 4, row: 1, col: 2 },
      { id: 't3', value: 4, row: 1, col: 3 },
    ];
    const res = moveBoard(tiles, 'LEFT', 4, 'maze', walls4);
    expect(res.hasMoved).toBe(true);
    expect(res.scoreGained).toBe(8);
    expect(res.highestMergedTile).toBe(8);
    expect(res.tiles.find((t) => t.row === 1 && t.col === 0)?.value).toBe(2);
    expect(res.tiles.find((t) => t.row === 1 && t.col === 2)?.value).toBe(8);
    expect(res.tiles.find((t) => t.row === 1 && t.col === 1)).toBeUndefined();
    for (const cell of walls4) {
      expect(res.tiles.some((t) => t.row === cell.row && t.col === cell.col)).toBe(false);
    }

    // Full 14-tile Maze board with matching values separated ONLY by wall (1, 1) has zero valid moves
    const fullMazeTiles = [
      { id: 'a0', value: 2, row: 0, col: 0 },
      { id: 'a1', value: 4, row: 0, col: 1 },
      { id: 'a2', value: 8, row: 0, col: 2 },
      { id: 'a3', value: 16, row: 0, col: 3 },
      { id: 'b0', value: 4, row: 1, col: 0 },
      { id: 'b2', value: 4, row: 1, col: 2 },
      { id: 'b3', value: 32, row: 1, col: 3 },
      { id: 'c0', value: 8, row: 2, col: 0 },
      { id: 'c1', value: 16, row: 2, col: 1 },
      { id: 'c3', value: 64, row: 2, col: 3 },
      { id: 'd0', value: 16, row: 3, col: 0 },
      { id: 'd1', value: 32, row: 3, col: 1 },
      { id: 'd2', value: 64, row: 3, col: 2 },
      { id: 'd3', value: 128, row: 3, col: 3 },
    ];
    expect(canMakeAnyMove(fullMazeTiles, 4, 'maze', walls4)).toBe(false);
  });

  it('supports 5x5 board sliding, typography scaling, Blitz time bonuses, and Combo Fever multipliers', async () => {
    const {
      INITIAL_BLITZ_SECONDS,
      moveBoard,
      getBlitzTimeBonusSec,
      getComboBonusMultiplier,
    } = await import('./gameLogic');
    const { getTileStyle } = await import('./tileColors');

    const res5 = moveBoard(
      [
        { id: 'x1', value: 8, row: 4, col: 3 },
        { id: 'x2', value: 8, row: 4, col: 4 },
      ],
      'LEFT',
      5,
      'progressive'
    );
    expect(res5.hasMoved).toBe(true);
    expect(res5.tiles.find((t) => t.row === 4 && t.col === 0)?.value).toBe(16);

    const style4 = getTileStyle(8, false, 4);
    const style5 = getTileStyle(8, false, 5);
    const style6 = getTileStyle(8, false, 6);
    expect(style5.fontSize).toBe('text-2xl sm:text-4xl font-extrabold');
    expect(style5.fontSize).not.toBe(style4.fontSize);
    expect(style5.fontSize).not.toBe(style6.fontSize);

    expect(INITIAL_BLITZ_SECONDS).toBe(120);
    expect(getBlitzTimeBonusSec(32)).toBe(0);
    expect(getBlitzTimeBonusSec(64)).toBe(3);
    expect(getBlitzTimeBonusSec(128)).toBe(5);
    expect(getBlitzTimeBonusSec(256)).toBe(8);
    expect(getBlitzTimeBonusSec(512)).toBe(12);
    expect(getBlitzTimeBonusSec(1024)).toBe(20);
    expect(getBlitzTimeBonusSec(2048)).toBe(30);

    expect(getComboBonusMultiplier(1)).toBe(0);
    expect(getComboBonusMultiplier(2)).toBe(0.1);
    expect(getComboBonusMultiplier(3)).toBe(0.25);
    expect(getComboBonusMultiplier(4)).toBe(0.4);
    expect(getComboBonusMultiplier(5)).toBe(0.5);
    expect(getComboBonusMultiplier(9)).toBe(0.5);
  });

  it('validates backup JSON imports safely and persists Best Run Hall of Fame replays', async () => {
    const { maybeSaveBestReplay, loadBestReplay, clearBestReplay } = await import('./backup');
    const { parseValidatedBackupJson } = await import('./backupCodec');

    expect(parseValidatedBackupJson('not-valid-json').ok).toBe(false);
    expect(parseValidatedBackupJson('a'.repeat(1_600_000)).ok).toBe(false);

    const protoRes = parseValidatedBackupJson(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"hacked":true}}}'
    );
    expect(protoRes.ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).hacked).toBeUndefined();

    // Non-ISO achievement timestamps are rejected
    expect(
      parseValidatedBackupJson(
        JSON.stringify({ achievements: { 'win-2048': '<script>alert(1)</script>' } })
      ).ok
    ).toBe(false);

    const validBackup = parseValidatedBackupJson(
      JSON.stringify({
        achievements: { 'purist-2048': '2026-12-20T00:00:00.000Z', 'invalid-id': 'x' },
        localData: { '2048_blitz_best_4': '4200', unsafe_key: '999' },
        bestReplay: {
          score: 1500,
          biggestTile: 128,
          moves: 40,
          timerSeconds: 50,
          gridSize: 4,
          spawnMode: 'blitz',
          initialTiles: [{ v: 2, r: 0, c: 0 }],
          replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 1500 }],
        },
      })
    );
    expect(validBackup.ok).toBe(true);
    if (validBackup.ok) {
      expect(validBackup.data.achievements).toEqual({
        'purist-2048': '2026-12-20T00:00:00.000Z',
      });
      expect(validBackup.data.extraBests).toEqual({ '2048_blitz_best_4': 4200 });
      expect(validBackup.data.bestReplay?.spawnMode).toBe('blitz');
    }

    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    };
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
    });

    try {
      clearBestReplay();
      expect(loadBestReplay()).toBeNull();

      maybeSaveBestReplay({
        score: 500,
        biggestTile: 64,
        moves: 25,
        timerSeconds: 30,
        gridSize: 4,
        spawnMode: 'progressive',
        initialTiles: [{ v: 2, r: 0, c: 0 }, { v: 4, r: 1, c: 1 }],
        replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 500 }],
        recordedAt: '2026-12-20T00:00:00.000Z',
      });
      expect(loadBestReplay()?.score).toBe(500);

      // Lower score must not overwrite Hall of Fame record
      maybeSaveBestReplay({
        score: 300,
        biggestTile: 32,
        moves: 18,
        timerSeconds: 20,
        gridSize: 4,
        spawnMode: 'progressive',
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 300 }],
        recordedAt: '2026-12-20T00:01:00.000Z',
      });
      expect(loadBestReplay()?.score).toBe(500);

      // Higher score replaces record
      maybeSaveBestReplay({
        score: 2400,
        biggestTile: 256,
        moves: 90,
        timerSeconds: 75,
        gridSize: 5,
        spawnMode: 'maze',
        blockedCells: [{ row: 1, col: 1 }],
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move', dir: 'DOWN', scoreAfter: 2400 }],
        recordedAt: '2026-12-20T00:02:00.000Z',
      });
      expect(loadBestReplay()?.score).toBe(2400);
      expect(loadBestReplay()?.gridSize).toBe(5);
      expect(loadBestReplay()?.spawnMode).toBe('maze');

      clearBestReplay();
      expect(loadBestReplay()).toBeNull();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('rejects overly nested backup JSON, invalid replay cells, and strips bidi overrides from duel URLs', async () => {
    const { parseValidatedBackupJson } = await import('./backupCodec');
    const { parseDuelFromSearch } = await import('./duel');

    // Deep nesting > 8 levels must fail closed instead of leaking raw nested keys
    let nested: Record<string, unknown> = { __proto__: { polluted: true } };
    for (let i = 0; i < 10; i++) {
      nested = { child: nested };
    }
    expect(parseValidatedBackupJson(JSON.stringify({ settings: nested })).ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // Out-of-bounds replay tiles are rejected cleanly
    const badReplay = parseValidatedBackupJson(
      JSON.stringify({
        bestReplay: {
          score: 1000,
          gridSize: 4,
          spawnMode: 'progressive',
          initialTiles: [{ v: 2, r: 99, c: 99 }],
          replayEvents: [{ kind: 'move', dir: 'UP', scoreAfter: 1000 }],
        },
      })
    );
    expect(badReplay.ok).toBe(false);

    // Duel URL challenger name strips bidi overrides and HTML brackets
    const duel = parseDuelFromSearch('?seed=NOVA-1234&by=%E2%80%AE%3Cscript%3EAdmin&grid=5&mode=blitz');
    expect(duel?.challengerName).toBe('scriptAdmin');
    expect(duel?.gridSize).toBe(5);
    expect(duel?.spawnMode).toBe('blitz');

    // Unknown or CSS-injection theme strings normalize safely to default theme IDs
    const { normalizeThemeId } = await import('./themes');
    expect(normalizeThemeId('expression(alert(1))', true)).toBe('midnight-slate');
    expect(normalizeThemeId('expression(alert(1))', false)).toBe('classic-light');
  });

  it('bounds saved replays and exported backups under 512 KB serialized limit even with 1500 powerup snapshots', async () => {
    const {
      MAX_BACKUP_SERIALIZED_CHARS,
      clearBestReplay,
      loadBestReplay,
      maybeSaveBestReplay,
    } = await import('./backup');
    const {
      buildBackupPayload,
      parseValidatedBackupJson,
      serializeBackupPayload,
    } = await import('./backupCodec');
    const { DEFAULT_SETTINGS } = await import('../hooks/useSettings');

    const store = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return store.size;
      },
      clear() {
        store.clear();
      },
      getItem(k: string) {
        return store.get(k) ?? null;
      },
      key(idx: number) {
        return Array.from(store.keys())[idx] ?? null;
      },
      removeItem(k: string) {
        store.delete(k);
      },
      setItem(k: string, v: string) {
        store.set(k, String(v));
      },
    };
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: memoryStorage,
      configurable: true,
    });

    try {
      clearBestReplay();
      const fullBoardTiles = Array.from({ length: 36 }, (_, idx) => ({
        v: 2 ** (1 + (idx % 10)),
        r: Math.floor(idx / 6),
        c: idx % 6,
        f: 1 as const,
        m: 2 as const,
      }));
      const powerupEvents = Array.from({ length: 1500 }, (_, i) => ({
        kind: 'powerup' as const,
        type: 'swap' as const,
        tilesAfter: fullBoardTiles,
        scoreAfter: 10000 + i,
      }));

      // Seed oversized saved state blobs (which import ignores) alongside valid best keys
      localStorage.setItem('2048_arcade_state_6', 'x'.repeat(250_000));
      localStorage.setItem('2048_blitz_best_4', '4200');

      const candidate = {
        score: 250000,
        biggestTile: 8192,
        moves: 1500,
        timerSeconds: 900,
        gridSize: 6 as const,
        spawnMode: 'arcade' as const,
        initialTiles: fullBoardTiles.slice(0, 2),
        replayEvents: powerupEvents,
        recordedAt: '2026-12-20T00:00:00.000Z',
      };

      const saved = maybeSaveBestReplay(candidate);
      expect(saved).not.toBeNull();
      const rawReplay = localStorage.getItem('2048_best_replay') || '';
      expect(rawReplay.length).toBeGreaterThan(0);
      expect(rawReplay.length).toBeLessThanOrEqual(MAX_BACKUP_SERIALIZED_CHARS);
      expect(loadBestReplay()?.score).toBe(250000);
      expect(loadBestReplay()?.replayEvents.length).toBeGreaterThan(100);
      expect(loadBestReplay()?.replayEvents.length).toBeLessThan(1500);

      const emptyStatsEntry = {
        gamesPlayed: 1,
        wins2048: 0,
        bestScore: 250000,
        biggestTile: 8192,
        fastestWinSeconds: null,
        totalScore: 250000,
        totalMoves: 1500,
      };
      const payload = buildBackupPayload(
        DEFAULT_SETTINGS,
        { 4: emptyStatsEntry, 5: emptyStatsEntry, 6: emptyStatsEntry },
        { 'hello-16': '2026-12-20T00:00:00.000Z' },
        candidate
      );
      const serialized = serializeBackupPayload(payload);
      expect(serialized.length).toBeLessThanOrEqual(MAX_BACKUP_SERIALIZED_CHARS);

      const reimported = parseValidatedBackupJson(serialized);
      expect(reimported.ok).toBe(true);
      if (reimported.ok) {
        expect(reimported.data.extraBests).toEqual({ '2048_blitz_best_4': 4200 });
        expect(reimported.data.bestReplay?.score).toBe(250000);
      }
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('preserves matching global best replay when modeKey is absent and saves global replay even if modeKey throws QuotaExceededError', async () => {
    const store = new Map<string, string>();
    let throwOnModeKey = false;
    const mockStorage = {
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
        if (throwOnModeKey && key === '2048_best_replay_4_progressive') {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        store.set(key, String(value));
      },
    };
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: mockStorage,
    });

    try {
      const { loadBestReplay, maybeSaveBestReplay } = await import('./backup');
      const globalClassic = {
        score: 9000,
        biggestTile: 1024,
        moves: 210,
        timerSeconds: 180,
        gridSize: 4 as const,
        spawnMode: 'classic' as const,
        initialTiles: [{ v: 2, r: 0, c: 0 }],
        replayEvents: [{ kind: 'move' as const, dir: 'LEFT' as const, scoreAfter: 4 }],
        recordedAt: '2026-12-20T00:00:00.000Z',
      };
      store.set('2048_best_replay', JSON.stringify(globalClassic));
      store.set(
        '2048_best_replay_4_classic',
        JSON.stringify({ ...globalClassic, score: 5000, biggestTile: 512 })
      );

      // Loading and saving must use the higher-scoring record between modeKey (5000) and matching global key (9000)
      expect(loadBestReplay(4, 'classic')?.score).toBe(9000);
      const midClassic = {
        ...globalClassic,
        score: 6000,
        biggestTile: 512,
        replayEvents: [{ kind: 'move' as const, dir: 'DOWN' as const, scoreAfter: 4 }],
      };
      expect(maybeSaveBestReplay(midClassic)?.score).toBe(9000);
      expect(loadBestReplay(4, 'classic')?.score).toBe(9000);

      // Replacing legacy classic global (9000) with higher progressive (15000) preserves classic 9000 under its mode key
      store.delete('2048_best_replay_4_classic');
      const higherModeOther = {
        ...globalClassic,
        gridSize: 6 as const,
        spawnMode: 'blitz' as const,
        score: 18000,
      };
      store.set('2048_best_replay_6_blitz', JSON.stringify(higherModeOther));
      const progressiveGlobal = {
        ...globalClassic,
        score: 15000,
        biggestTile: 2048,
        spawnMode: 'progressive' as const,
      };
      const replaced = maybeSaveBestReplay(progressiveGlobal);
      expect(replaced?.score).toBe(15000);
      expect(loadBestReplay()?.score).toBe(15000);
      expect(loadBestReplay(4, 'classic')?.score).toBe(9000);
      expect(loadBestReplay(6, 'blitz')?.score).toBe(18000);

      // Submitting a lower-scoring classic candidate (4000) afterward must NOT overwrite the preserved 9000 classic record
      const lowerClassic = {
        ...globalClassic,
        score: 4000,
        biggestTile: 512,
        replayEvents: [{ kind: 'move' as const, dir: 'RIGHT' as const, scoreAfter: 2 }],
      };
      maybeSaveBestReplay(lowerClassic);
      expect(loadBestReplay(4, 'classic')?.score).toBe(9000);

      // Quota failure on modeKey write must still update global replay record independently
      throwOnModeKey = true;
      const evenHigherProgressive = {
        ...progressiveGlobal,
        score: 21000,
      };
      store.delete('2048_best_replay_4_progressive');
      const saved = maybeSaveBestReplay(evenHigherProgressive);
      expect(saved?.score).toBe(21000);
      expect(store.get('2048_best_replay')).toBeTruthy();
      expect(JSON.parse(store.get('2048_best_replay')!).score).toBe(21000);
      expect(store.get('2048_best_replay_4_progressive')).toBeUndefined();
      expect(loadBestReplay()?.score).toBe(21000);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('roundtrips per-mode stats in backup export/import and parses OAuth query errors safely', async () => {
    const { DEFAULT_SETTINGS } = await import('../hooks/useSettings');
    const { buildBackupPayload, parseValidatedBackupJson, serializeBackupPayload } = await import(
      './backupCodec'
    );
    const { parseOAuthQueryError } = await import('./oauthErrors');

    const baseStat = {
      gamesPlayed: 2,
      wins2048: 1,
      bestScore: 8000,
      biggestTile: 2048,
      fastestWinSeconds: 95,
      totalScore: 12000,
      totalMoves: 380,
    };
    const payload = buildBackupPayload(
      DEFAULT_SETTINGS,
      { 4: baseStat, 5: baseStat, 6: baseStat },
      {},
      null,
      { '4:blitz': baseStat }
    );
    const parsed = parseValidatedBackupJson(serializeBackupPayload(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.modeStats?.['4:blitz']?.bestScore).toBe(8000);
    }

    expect(parseOAuthQueryError('')).toBeNull();
    expect(parseOAuthQueryError('?authError=__proto__')).toBe(
      'Google sign-in could not be completed. Please try again.'
    );
    expect(parseOAuthQueryError('?authError=access_denied')).toContain('cancelled');
  });

  it('sanitizes poisoned backup imports, depth bombs, Duel URL injections, and corrupt localStorage state', async () => {
    const { parseValidatedBackupJson } = await import('./backupCodec');
    const { parseDuelFromSearch } = await import('./duel');
    const { loadGameState } = await import('./gameStorage');

    // Depth bomb (> 8) & oversized (> 512 KB) backups with valid achievements hit their exact limit errors
    let deepNode: Record<string, unknown> = { ok: 1 };
    for (let i = 0; i < 10; i++) {
      deepNode = { child: deepNode };
    }
    const depthRes = parseValidatedBackupJson(
      JSON.stringify({
        achievements: { 'hello-16': '2026-06-01T10:00:00.000Z' },
        settings: deepNode,
      })
    );
    expect(depthRes).toEqual({
      ok: false,
      error: 'Backup JSON nesting exceeds depth limit.',
    });

    const sizeRes = parseValidatedBackupJson(
      `{"achievements":{"hello-16":"2026-06-01T10:00:00.000Z"},"pad":"${'x'.repeat(530 * 1024)}"}`
    );
    expect(sizeRes).toEqual({
      ok: false,
      error: 'Backup file is empty or exceeds 512 KB limit.',
    });

    // Own literal __proto__/constructor keys inside returned settings are stripped cleanly without polluting prototype
    const poisonedBackup = `{
      "settings": {
        "themeId": "classic-light",
        "__proto__": { "pollutedSettings": true },
        "constructor": { "prototype": { "pollutedCtor": true } }
      },
      "achievements": {
        "hello-16": "2026-99-99T<script>",
        "tile-128": "2026-06-01T10:00:00.000Z",
        "fakeAch": "2026-06-01T10:00:00.000Z"
      },
      "modeStats": {
        "9:evil": { "gamesPlayed": 99 },
        "4:arcade": { "gamesPlayed": -5, "bestScore": 9999999999, "biggestTile": 2048 }
      }
    }`;
    const cleanImport = parseValidatedBackupJson(poisonedBackup);
    expect(cleanImport.ok).toBe(true);
    expect(({} as Record<string, unknown>).pollutedSettings).toBeUndefined();
    expect(({} as Record<string, unknown>).pollutedCtor).toBeUndefined();
    if (cleanImport.ok) {
      const sanitizedSettings = cleanImport.data.settings as Record<string, unknown>;
      expect(sanitizedSettings).toBeDefined();
      expect(sanitizedSettings.themeId).toBe('classic-light');
      expect(Object.hasOwn(sanitizedSettings, '__proto__')).toBe(false);
      expect(Object.hasOwn(sanitizedSettings, 'constructor')).toBe(false);
      expect(sanitizedSettings.pollutedSettings).toBeUndefined();
      expect(cleanImport.data.achievements?.['hello-16']).toBeUndefined();
      expect(cleanImport.data.achievements?.fakeAch).toBeUndefined();
      expect(cleanImport.data.achievements?.['tile-128']).toBe('2026-06-01T10:00:00.000Z');
      expect(cleanImport.data.modeStats?.['9:evil']).toBeUndefined();
      expect(cleanImport.data.modeStats?.['4:arcade']?.gamesPlayed).toBe(0);
      expect(cleanImport.data.modeStats?.['4:arcade']?.bestScore).toBe(100_000_000);
    }

    // Duel URL injection rejects symbol-only seeds and strips < > bidi chars while coercing grid/mode/target
    expect(parseDuelFromSearch('?seed=%3C%3E!&grid=99&mode=__proto__')).toBeNull();
    expect(parseDuelFromSearch('?seed=%3Cscript%3E')?.seed).toBe('SCRIPT');
    const cleanDuel = parseDuelFromSearch(
      '?seed=APEX-1234&grid=99&mode=__proto__&by=%3Cimg%3E%E2%80%AEEvilHero&target=-50'
    );
    expect(cleanDuel).not.toBeNull();
    expect(cleanDuel?.gridSize).toBe(4);
    expect(cleanDuel?.spawnMode).toBe('progressive');
    expect(cleanDuel?.targetScore).toBe(0);
    expect(cleanDuel?.challengerName).toBe('imgEvilHero');

    // Corrupt localStorage state recovers onto a valid fresh board instead of crashing
    const store = new Map<string, string>();
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        get length() {
          return store.size;
        },
        clear() {
          store.clear();
        },
        getItem(k: string) {
          return store.get(k) ?? null;
        },
        key(i: number) {
          return Array.from(store.keys())[i] ?? null;
        },
        removeItem(k: string) {
          store.delete(k);
        },
        setItem(k: string, v: string) {
          store.set(k, v);
        },
      },
    });
    try {
      store.set(
        '2048_game_state_4',
        JSON.stringify({
          tiles: [{ id: 123, row: -1, col: 99, value: -5 }],
          score: 'NaN',
          moves: -10,
        })
      );
      const recovered = loadGameState(4, 'progressive', 'standard', null);
      expect(recovered.tiles).toHaveLength(2);
      expect(recovered.score).toBe(0);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('checkpoints initialTiles and initialScore cleanly when advanceReplayCheckpoint drops a replay prefix', async () => {
    const { advanceReplayCheckpoint, reconstructReplayFrames } = await import('./replayFrames');
    const { moveBoard, serializeTiles } = await import('./gameLogic');

    const init = [
      { id: 'c1', value: 2, row: 0, col: 0 },
      { id: 'c2', value: 2, row: 0, col: 1 },
    ];
    const m1 = moveBoard(init, 'LEFT', 4, 'classic', []);
    const s1 = { id: 'c3', value: 4, row: 0, col: 1 };
    const b1 = [...m1.tiles, s1];
    const m2 = moveBoard(b1, 'LEFT', 4, 'classic', []);
    expect(m2.scoreGained).toBe(8);
    const s2 = { id: 'c4', value: 2, row: 3, col: 3 };
    const events = [
      { kind: 'move' as const, dir: 'LEFT' as const, spawn: serializeTiles([s1])[0], scoreAfter: 4 },
      { kind: 'move' as const, dir: 'LEFT' as const, spawn: serializeTiles([s2])[0], scoreAfter: 12 },
    ];

    const fullFrames = reconstructReplayFrames(serializeTiles(init), events, 4, 'classic', []);
    const ck = advanceReplayCheckpoint(serializeTiles(init), events, 1, 4, 'classic', [], 0, 0);
    expect(ck.initialScore).toBe(4);
    expect(ck.truncatedMoves).toBe(1);
    expect(ck.replayEvents).toHaveLength(1);

    const checkpointedFrames = reconstructReplayFrames(
      ck.initialTiles,
      ck.replayEvents,
      4,
      'classic',
      [],
      ck.initialScore,
      ck.truncatedMoves
    );
    expect(checkpointedFrames).toHaveLength(2);
    expect(checkpointedFrames[1].moveNumber).toBe(2);
    expect(checkpointedFrames[1].score).toBe(fullFrames[2].score);
    expect(checkpointedFrames[1].tiles.map((t) => `${t.row},${t.col}:${t.value}`).sort()).toEqual(
      fullFrames[2].tiles.map((t) => `${t.row},${t.col}:${t.value}`).sort()
    );
  });
});
