import type { IncomingMessage } from 'node:http';
import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { buildSessionCookie, computeCredentialVersion } from '../_lib/auth';
import { createJsonPostReq, createMockResponse } from '../_lib/testHelpers';

describe('Hardcore API Penetration & Replay Exploit Suite', () => {
  it('blocks prototype pollution, JSON depth bombs, SQLi vectors, CSRF, forged cookies, and rate-limit floods', async () => {
    const executedSql: Array<{ sql: string; params: unknown[] }> = [];
    const userRow = {
      id: 505,
      email: 'pentest@gmail.com',
      google_sub: 'sub-505',
      password_hash: null as string | null,
      display_name: 'Pentester',
    };

    vi.resetModules();
    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string, params: unknown[] = []) {
          executedSql.push({ sql, params });
          if (sql.includes('SELECT id, email, google_sub, password_hash')) {
            return [[{ ...userRow }]];
          }
          if (sql.includes('SELECT profile_json FROM user_profiles')) {
            return [[{ profile_json: '{}' }]];
          }
          return [{ affectedRows: 1 }];
        },
        async getConnection() {
          return {
            async beginTransaction() {},
            async execute(sql: string, params: unknown[] = []) {
              executedSql.push({ sql, params });
              if (sql.includes('SELECT profile_json')) return [[{ profile_json: '{}' }]];
              return [{ affectedRows: 1 }];
            },
            async commit() {},
            async rollback() {},
            release() {},
          };
        },
      }),
    }));

    try {
      const { default: scoresHandler } = await import('../scores');
      const { default: profileHandler } = await import('../profile');
      const { default: statsHandler } = await import('../stats');
      const { default: loginHandler } = await import('../auth/login');
      const { default: logoutHandler } = await import('../auth/logout');
      const { default: meHandler } = await import('../auth/me');

      const validCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        505,
        'pentest@gmail.com',
        computeCredentialVersion(null, 'sub-505')
      ).split(';')[0];

      // 1. Prototype pollution & depth bomb rejection (depth > 6)
      const depthBomb = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
      const depthRes = createMockResponse();
      await profileHandler(createJsonPostReq(depthBomb, '198.51.200.1', validCookie), depthRes.res);
      expect(depthRes.getStatus()).toBe(400);

      const pollutedJson =
        '{"settings":{"__proto__":{"polluted":true},"constructor":{"prototype":{"evil":1}},"themeId":"classic-light"},"achievements":{},"extraBests":{}}';
      const pollutedReq = {
        method: 'POST',
        headers: {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
          cookie: validCookie,
        },
        body: pollutedJson,
        socket: { remoteAddress: '198.51.200.2' },
      } as unknown as IncomingMessage;
      const pollutedRes = createMockResponse();
      await profileHandler(pollutedReq, pollutedRes.res);
      expect(pollutedRes.getStatus()).toBe(200);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();

      // 2. Same-origin / Fetch-Metadata CSRF & duplicate cookie checks
      const crossSiteRes = createMockResponse();
      await logoutHandler(
        {
          method: 'POST',
          headers: {
            host: 'localhost:5173',
            origin: 'http://localhost:5173',
            'sec-fetch-site': 'cross-site',
            cookie: validCookie,
          },
          socket: { remoteAddress: '198.51.200.3' },
        } as unknown as IncomingMessage,
        crossSiteRes.res
      );
      expect(crossSiteRes.getStatus()).toBe(403);

      const dupCookieRes = createMockResponse();
      await statsHandler(
        {
          method: 'GET',
          headers: {
            host: 'localhost:5173',
            cookie: `${validCookie}; game2048_session=forged.token`,
          },
          socket: { remoteAddress: '198.51.200.4' },
        } as unknown as IncomingMessage,
        dupCookieRes.res
      );
      expect(dupCookieRes.getStatus()).toBe(401);

      const forgedRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'classic', score: 100, biggestTile: 32, moves: 15 },
          '198.51.200.5',
          'game2048_session=eyJ1c2VySWQiOjF9.invalidSignatureHere'
        ),
        forgedRes.res
      );
      expect(forgedRes.getStatus()).toBe(401);

      // 3. SQL injection query & payload battery never hits DB
      const sqlBeforeCount = executedSql.length;
      for (const badMode of [
        "classic' OR '1'='1",
        'progressive; DROP TABLE users;--',
        '1 UNION SELECT password_hash FROM users',
      ]) {
        const res = createMockResponse();
        await scoresHandler(
          {
            method: 'GET',
            url: `/api/scores?gridSize=4&mode=${encodeURIComponent(badMode)}`,
            headers: { host: 'localhost:5173' },
            socket: { remoteAddress: '198.51.200.6' },
          } as unknown as IncomingMessage,
          res.res
        );
        expect(res.getStatus()).toBe(400);
      }
      const badEmailLogin = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'login', email: "admin'@gmail.com OR 1=1--", password: 'password123' },
          '198.51.200.7'
        ),
        badEmailLogin.res
      );
      expect(badEmailLogin.getStatus()).toBe(400);
      expect(executedSql.length).toBe(sqlBeforeCount);

      // 4. Rate-limit flood triggers 429 + Retry-After cleanly
      let saw429 = false;
      for (let i = 0; i < 25; i++) {
        const floodRes = createMockResponse();
        await loginHandler(
          {
            method: 'POST',
            headers: {
              host: 'localhost:5173',
              origin: 'http://localhost:5173',
              'sec-fetch-site': 'same-origin',
              'content-type': 'application/json',
            },
            body: { mode: 'login', email: 'not-an-email', password: 'abc' },
            socket: { remoteAddress: '198.51.200.99' },
          } as unknown as IncomingMessage,
          floodRes.res
        );
        if (floodRes.getStatus() === 429) {
          saw429 = true;
          expect(Number(floodRes.getHeaders()['retry-after'])).toBeGreaterThanOrEqual(1);
          break;
        }
      }
      expect(saw429).toBe(true);

      // 5. Old pre-password cookie is invalidated after password_hash is attached
      userRow.password_hash = 'scrypt$16384$8$1$saltsalt12345678$' + 'b'.repeat(86);
      const staleRes = createMockResponse();
      await meHandler(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: validCookie },
          socket: { remoteAddress: '198.51.200.10' },
        } as unknown as IncomingMessage,
        staleRes.res
      );
      expect(staleRes.getStatus()).toBe(200);
      expect(staleRes.getJson().user).toBeNull();
      expect(String(staleRes.getHeaders()['set-cookie'])).toContain('Max-Age=0');
    } finally {
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  }, 15000);

  it('defeats forged Arcade powerup injections, fake spawns, and Daily seed tampering while accepting genuine runs', async () => {
    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      606,
      'replayguard@gmail.com'
    ).split(';')[0];

    vi.resetModules();
    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string) {
          if (sql.includes('SELECT grid_size')) return [[]];
          return [{ affectedRows: 1 }];
        },
      }),
    }));

    try {
      const { default: scoresHandler } = await import('../scores');
      const { createFreshBoard } = await import('../../src/utils/gameStorage');
      const { applyHammerPowerUp, applySwapPowerUp, moveBoard, nextSeededRandom, serializeTiles, spawnRandomTile } =
        await import('../../src/utils/gameLogic');

      const todayKey = new Date().toISOString().slice(0, 10);

      // Build a real 15-move deterministic Daily Challenge run
      const dailyBoard = createFreshBoard(4, 'progressive', 'daily', todayKey, null);
      let dailyTiles = dailyBoard.tiles;
      let rngState = dailyBoard.rngState;
      let dailyScore = 0;
      const dailyEvents: Array<Record<string, unknown>> = [];

      for (let step = 0; step < 15; step++) {
        let chosenDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' | null = null;
        let moveRes: ReturnType<typeof moveBoard> | null = null;
        for (const dir of ['LEFT', 'DOWN', 'RIGHT', 'UP'] as const) {
          const cand = moveBoard(dailyTiles, dir, 4, 'progressive', []);
          if (cand.hasMoved) {
            chosenDir = dir;
            moveRes = cand;
            break;
          }
        }
        if (!chosenDir || !moveRes) break;

        dailyScore += moveRes.scoreGained;
        const spawned = spawnRandomTile(
          moveRes.tiles,
          4,
          'progressive',
          () => {
            const [val, next] = nextSeededRandom(rngState);
            rngState = next;
            return val;
          },
          step + 1,
          []
        );
        dailyTiles = spawned ? [...moveRes.tiles, spawned] : moveRes.tiles;
        dailyEvents.push({
          kind: 'move',
          dir: chosenDir,
          ...(spawned ? { spawn: serializeTiles([spawned])[0] } : {}),
          scoreAfter: dailyScore,
        });
      }

      const dailyPeak = Math.max(...dailyTiles.map((t) => t.value));
      const genuineDailyRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: todayKey,
            score: dailyScore,
            biggestTile: dailyPeak,
            moves: dailyEvents.length,
            replay: {
              initialTiles: serializeTiles(dailyBoard.tiles),
              replayEvents: dailyEvents,
            },
          },
          '198.51.201.1',
          cookie
        ),
        genuineDailyRes.res
      );
      expect(genuineDailyRes.getStatus()).toBe(200);

      // Tamper 1 spawn coordinate on Daily replay -> always change spawn value so it rejects 400
      const tamperedEvents = dailyEvents.map((e, idx) =>
        idx === 0 && e.spawn
          ? {
              ...e,
              spawn: {
                ...(e.spawn as Record<string, unknown>),
                v: (e.spawn as { v: number }).v === 2 ? 4 : 2,
              },
            }
          : e
      );
      const tamperedDailyRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: todayKey,
            score: dailyScore,
            biggestTile: dailyPeak,
            moves: dailyEvents.length,
            replay: {
              initialTiles: serializeTiles(dailyBoard.tiles),
              replayEvents: tamperedEvents,
            },
          },
          '198.51.201.2',
          cookie
        ),
        tamperedDailyRes.res
      );
      expect(tamperedDailyRes.getStatus()).toBe(400);

      // Arcade forged powerup injecting 131072 tiles -> rejected 400
      const forgedArcadeRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: 262144,
            biggestTile: 131072,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                {
                  kind: 'powerup',
                  type: 'hammer',
                  tilesAfter: [
                    { v: 65536, r: 0, c: 0 },
                    { v: 65536, r: 0, c: 1 },
                  ],
                  scoreAfter: 0,
                },
                { kind: 'move', dir: 'LEFT', scoreAfter: 262144 },
              ],
            },
          },
          '198.51.201.3',
          cookie
        ),
        forgedArcadeRes.res
      );
      expect(forgedArcadeRes.getStatus()).toBe(400);

      // Classic omitting required spawn on move or smuggling initial multiplier -> rejected 400
      const smuggledClassicRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'classic',
            score: 8,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0, m: 2 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                { kind: 'move', dir: 'LEFT', spawn: { v: 2, r: 3, c: 3 }, scoreAfter: 8 },
              ],
            },
          },
          '198.51.201.4',
          cookie
        ),
        smuggledClassicRes.res
      );
      expect(smuggledClassicRes.getStatus()).toBe(400);

      const missingSpawnClassicRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'classic',
            score: 4,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 4 }],
            },
          },
          '198.51.201.14',
          cookie
        ),
        missingSpawnClassicRes.res
      );
      expect(missingSpawnClassicRes.getStatus()).toBe(400);

      // 4 initial tiles or pre-move-8 Arcade multiplier -> rejected 400
      const badInitCountRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'classic',
            score: 16,
            biggestTile: 8,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 4, r: 0, c: 0 },
                { v: 4, r: 0, c: 1 },
                { v: 4, r: 0, c: 2 },
                { v: 4, r: 0, c: 3 },
              ],
              replayEvents: [
                { kind: 'move', dir: 'LEFT', spawn: { v: 2, r: 3, c: 3 }, scoreAfter: 16 },
              ],
            },
          },
          '198.51.201.15',
          cookie
        ),
        badInitCountRes.res
      );
      expect(badInitCountRes.getStatus()).toBe(400);

      const earlyArcadeMultRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: 4,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                { kind: 'move', dir: 'LEFT', spawn: { v: 2, r: 3, c: 3, m: 2 }, scoreAfter: 4 },
              ],
            },
          },
          '198.51.201.16',
          cookie
        ),
        earlyArcadeMultRes.res
      );
      expect(earlyArcadeMultRes.getStatus()).toBe(400);

      // Double Freeze without earning a charge or Freeze+Spawn sneaking -> rejected 400
      const exhaustedFreezeRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: 4,
            biggestTile: 4,
            moves: 2,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                {
                  kind: 'powerup',
                  type: 'freeze',
                  tilesAfter: [
                    { v: 2, r: 0, c: 0 },
                    { v: 2, r: 0, c: 1 },
                  ],
                  scoreAfter: 0,
                },
                { kind: 'move', dir: 'LEFT', scoreAfter: 4 },
                {
                  kind: 'powerup',
                  type: 'freeze',
                  tilesAfter: [{ v: 4, r: 0, c: 0 }],
                  scoreAfter: 4,
                },
                { kind: 'move', dir: 'RIGHT', scoreAfter: 4 },
              ],
            },
          },
          '198.51.201.17',
          cookie
        ),
        exhaustedFreezeRes.res
      );
      expect(exhaustedFreezeRes.getStatus()).toBe(400);

      const frozenWithSpawnRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: 4,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                {
                  kind: 'powerup',
                  type: 'freeze',
                  tilesAfter: [
                    { v: 2, r: 0, c: 0 },
                    { v: 2, r: 0, c: 1 },
                  ],
                  scoreAfter: 0,
                },
                { kind: 'move', dir: 'LEFT', spawn: { v: 2, r: 3, c: 3 }, scoreAfter: 4 },
              ],
            },
          },
          '198.51.201.18',
          cookie
        ),
        frozenWithSpawnRes.res
      );
      expect(frozenWithSpawnRes.getStatus()).toBe(400);

      // Genuine 2-tile-start Arcade run combining Move, Freeze (suppresses spawn), Hammer, Swap & Move passes cleanly 200
      const arcStartTiles = [
        { id: 'a1', value: 2, row: 0, col: 0 },
        { id: 'a2', value: 2, row: 1, col: 1 },
      ];
      const arcInit = serializeTiles(arcStartTiles);
      const move1 = moveBoard(arcStartTiles, 'RIGHT', 4, 'arcade', []);
      const move1Spawn = { id: 'a3', value: 2, row: 0, col: 0 };
      const afterMove1 = [...move1.tiles, move1Spawn];
      const afterHammer = applyHammerPowerUp(afterMove1, 'a3')!;
      const afterSwap = applySwapPowerUp(afterHammer, 'a1', 'a2')!;
      const afterMove2 = moveBoard(afterSwap, 'UP', 4, 'arcade', []);
      const arcScore = move1.scoreGained + afterMove2.scoreGained;
      const arcEvents = [
        {
          kind: 'move',
          dir: 'RIGHT',
          spawn: serializeTiles([move1Spawn])[0],
          scoreAfter: move1.scoreGained,
        },
        { kind: 'powerup', type: 'freeze', tilesAfter: serializeTiles(afterMove1), scoreAfter: move1.scoreGained },
        { kind: 'powerup', type: 'hammer', tilesAfter: serializeTiles(afterHammer), scoreAfter: move1.scoreGained },
        { kind: 'powerup', type: 'swap', tilesAfter: serializeTiles(afterSwap), scoreAfter: move1.scoreGained },
        { kind: 'move', dir: 'UP', scoreAfter: arcScore },
      ];
      const validArcadeRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: arcScore,
            biggestTile: 4,
            moves: 2,
            replay: {
              initialTiles: arcInit,
              replayEvents: arcEvents,
            },
          },
          '198.51.201.5',
          cookie
        ),
        validArcadeRes.res
      );
      expect(validArcadeRes.getStatus()).toBe(200);

      // Move 18 frozen tile: deleting frozen tile via Hammer rejects 400, thawing passes 200
      let fTiles: Array<{ id: string; value: number; row: number; col: number; frozen?: boolean }> = [
        { id: 'f1', value: 2, row: 0, col: 0 },
        { id: 'f2', value: 2, row: 0, col: 1 },
      ];
      const fInit = serializeTiles(fTiles);
      const fEvents: Array<Record<string, unknown>> = [];
      let fScore = 0;
      for (let step = 1; step <= 18; step++) {
        let dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' = 'LEFT';
        let mRes = moveBoard(fTiles, dir, 4, 'arcade', []);
        for (const candDir of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
          const cand = moveBoard(fTiles, candDir, 4, 'arcade', []);
          if (cand.hasMoved) {
            dir = candDir;
            mRes = cand;
            break;
          }
        }
        fScore += mRes.scoreGained;
        const occ = new Set(mRes.tiles.map((t) => `${t.row},${t.col}`));
        let spot = { row: 0, col: 0 };
        outer: for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            if (!occ.has(`${r},${c}`)) {
              spot = { row: r, col: c };
              break outer;
            }
          }
        }
        const spTile = {
          id: `fs-${step}`,
          value: 2,
          row: spot.row,
          col: spot.col,
          ...(step === 18 ? { frozen: true } : {}),
        };
        fTiles = [...mRes.tiles, spTile];
        fEvents.push({
          kind: 'move',
          dir,
          spawn: serializeTiles([spTile])[0],
          scoreAfter: fScore,
        });
      }
      const frozenPeak = Math.max(...fTiles.map((t) => t.value));
      const frozenTileObj = fTiles.find((t) => t.frozen)!;
      const badDeleteFrozenRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: fScore,
            biggestTile: frozenPeak,
            moves: 18,
            replay: {
              initialTiles: fInit,
              replayEvents: [
                ...fEvents,
                {
                  kind: 'powerup',
                  type: 'hammer',
                  tilesAfter: serializeTiles(fTiles.filter((t) => t.id !== frozenTileObj.id)),
                  scoreAfter: fScore,
                },
              ],
            },
          },
          '198.51.201.19',
          cookie
        ),
        badDeleteFrozenRes.res
      );
      expect(badDeleteFrozenRes.getStatus()).toBe(400);

      const thawedTiles = applyHammerPowerUp(fTiles, frozenTileObj.id)!;
      const okThawFrozenRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: fScore,
            biggestTile: frozenPeak,
            moves: 18,
            replay: {
              initialTiles: fInit,
              replayEvents: [
                ...fEvents,
                {
                  kind: 'powerup',
                  type: 'hammer',
                  tilesAfter: serializeTiles(thawedTiles),
                  scoreAfter: fScore,
                },
              ],
            },
          },
          '198.51.201.20',
          cookie
        ),
        okThawFrozenRes.res
      );
      expect(okThawFrozenRes.getStatus()).toBe(200);
    } finally {
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });

  it('accepts a real client useGame Arcade replay across 18+ moves, Hammer->Undo->Hammer, Freeze, Swap, and 128/256 milestone grants', async () => {
    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      707,
      'e2earcade@gmail.com'
    ).split(';')[0];

    const memStore = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return memStore.size;
      },
      clear() {
        memStore.clear();
      },
      getItem(key: string) {
        return memStore.get(key) ?? null;
      },
      key(index: number) {
        return Array.from(memStore.keys())[index] ?? null;
      },
      removeItem(key: string) {
        memStore.delete(key);
      },
      setItem(key: string, value: string) {
        memStore.set(key, String(value));
      },
    };

    vi.useFakeTimers();
    vi.resetModules();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', memoryStorage);

    const { nextSeededRandom } = await import('../../src/utils/gameLogic');
    let rngSeed = 0x13579bdf;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      const [val, next] = nextSeededRandom(rngSeed);
      rngSeed = next;
      return val;
    });

    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string) {
          if (sql.includes('SELECT grid_size')) return [[]];
          return [{ affectedRows: 1 }];
        },
      }),
    }));

    memoryStorage.setItem('2048_grid_size', '4');
    memoryStorage.setItem('2048_spawn_mode', 'arcade');
    memoryStorage.setItem('2048_play_mode', 'standard');

    const { default: scoresHandler } = await import('../scores');
    const { scoreCandidateMoves } = await import('../../src/utils/hintAI');
    const { soundManager } = await import('../../src/utils/audio');
    const { useGame } = await import('../../src/hooks/useGame');

    vi.spyOn(soundManager, 'playMove').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playMerge').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playClick').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playGameOver').mockImplementation(() => undefined);
    vi.spyOn(soundManager, 'playWin').mockImplementation(() => undefined);

    let latestHook!: ReturnType<typeof useGame>;
    const captureHook = (val: ReturnType<typeof useGame>) => {
      latestHook = val;
    };
    function ArcadeHarness({ onHook }: { onHook: (val: ReturnType<typeof useGame>) => void }) {
      const val = useGame({
        soundEnabled: false,
        hapticsEnabled: false,
        animationsEnabled: false,
        animationSpeed: 'fast',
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
        root.render(createElement(ArcadeHarness, { onHook: captureHook }));
      });
      expect(latestHook.gameState.initialTiles).toHaveLength(2);
      expect(latestHook.gameState.powerUps).toEqual({ hammer: 1, swap: 1, freeze: 1 });

      const stepMove = async () => {
        const candidates = scoreCandidateMoves(
          latestHook.gameState.tiles,
          latestHook.gameState.gridSize,
          latestHook.gameState.spawnMode,
          2,
          latestHook.gameState.blockedCells
        );
        const dir = candidates.sort((a, b) => b.score - a.score)[0]?.dir;
        if (!dir) return false;
        act(() => {
          latestHook.handleMove(dir);
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10);
        });
        return true;
      };

      // Make initial moves, then test Hammer -> Undo -> Hammer reuse (refuting stale replay powerup event concern)
      await stepMove();
      await stepMove();
      const nonFrozen = latestHook.gameState.tiles.find((t) => !t.frozen)!;
      expect(nonFrozen).toBeDefined();

      act(() => {
        latestHook.activatePowerUp('hammer');
      });
      act(() => {
        latestHook.handleTileClick(nonFrozen.id);
      });
      expect(latestHook.gameState.powerUps.hammer).toBe(0);

      act(() => {
        latestHook.undoLastMove();
      });
      expect(latestHook.gameState.powerUps.hammer).toBe(1);
      expect(
        latestHook.gameState.replayEvents.filter((e) => e.kind === 'powerup' && e.type === 'hammer')
      ).toHaveLength(0);

      const nonFrozenAgain = latestHook.gameState.tiles.find((t) => !t.frozen)!;
      act(() => {
        latestHook.activatePowerUp('hammer');
      });
      act(() => {
        latestHook.handleTileClick(nonFrozenAgain.id);
      });
      expect(latestHook.gameState.powerUps.hammer).toBe(0);
      expect(
        latestHook.gameState.replayEvents.filter((e) => e.kind === 'powerup' && e.type === 'hammer')
      ).toHaveLength(1);

      // Continue via Expectimax until >= 18 moves AND both 128 (+1 Hammer) & 256 (+1 Swap) milestones trigger
      let peakTile = latestHook.gameState.tiles.reduce((m, t) => Math.max(m, t.value), 1);
      let guard = 0;
      while ((latestHook.gameState.moves < 20 || peakTile < 256) && guard < 250) {
        const moved = await stepMove();
        if (!moved) break;
        peakTile = latestHook.gameState.tiles.reduce((m, t) => Math.max(m, t.value), 1);
        guard += 1;
      }

      expect(latestHook.gameState.moves).toBeGreaterThanOrEqual(20);
      expect(peakTile).toBeGreaterThanOrEqual(256);
      expect(latestHook.gameState.powerUps.hammer).toBeGreaterThanOrEqual(1);
      expect(latestHook.gameState.powerUps.swap).toBeGreaterThanOrEqual(2);

      // Exercise Freeze (suppresses next spawn), milestone-awarded Hammer, and Swap
      act(() => {
        latestHook.activatePowerUp('freeze');
      });
      expect(latestHook.gameState.freezeActive).toBe(true);
      await stepMove();
      expect(latestHook.gameState.freezeActive).toBe(false);

      const removable = latestHook.gameState.tiles.find((t) => !t.frozen);
      if (removable && latestHook.gameState.powerUps.hammer > 0) {
        act(() => {
          latestHook.activatePowerUp('hammer');
        });
        act(() => {
          latestHook.handleTileClick(removable.id);
        });
      }

      if (latestHook.gameState.tiles.length >= 2 && latestHook.gameState.powerUps.swap > 0) {
        const [tA, tB] = latestHook.gameState.tiles;
        act(() => {
          latestHook.activatePowerUp('swap');
        });
        act(() => {
          latestHook.handleTileClick(tA.id);
        });
        act(() => {
          latestHook.handleTileClick(tB.id);
        });
      }

      const finalPeak = latestHook.gameState.tiles.reduce((m, t) => Math.max(m, t.value), 1);
      const livePayload = {
        gridSize: latestHook.gameState.gridSize,
        mode: latestHook.gameState.spawnMode,
        score: latestHook.gameState.score,
        biggestTile: finalPeak,
        moves: latestHook.gameState.moves,
        replay: {
          initialTiles: latestHook.gameState.initialTiles,
          replayEvents: latestHook.gameState.replayEvents,
        },
      };

      // Switch back to real timers so createJsonPostReq's setTimeout stream settles cleanly
      vi.useRealTimers();
      const clientSubmissionRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(livePayload, '198.51.201.30', cookie),
        clientSubmissionRes.res
      );
      expect(clientSubmissionRes.getStatus()).toBe(200);
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  }, 15000);

  it('enforces OAuth host/state cookie isolation, PII redaction, Maze wall boundaries, and profile/stats sanitization', async () => {
    const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
    const prevGoogleSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

    vi.resetModules();
    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string) {
          if (sql.includes('SELECT id, email, google_sub, password_hash')) {
            return [
              [
                {
                  id: 808,
                  email: 'private.player@gmail.com',
                  google_sub: 'google-sub-secret-808',
                  password_hash: null,
                  display_name: 'PublicAce',
                },
              ],
            ];
          }
          if (sql.includes('FROM highscores') || sql.includes('FROM mode_scores')) {
            return [
              [
                {
                  user_id: 808,
                  display_name: 'PublicAce',
                  best_score: 12000,
                  biggest_tile: 1024,
                  moves: 410,
                  updated_at: new Date(),
                },
              ],
            ];
          }
          if (sql.includes('SELECT profile_json FROM user_profiles')) {
            return [[{ profile_json: '{}' }]];
          }
          if (sql.includes('SELECT grid_size')) return [[]];
          return [{ affectedRows: 1 }];
        },
        async getConnection() {
          let stored = '{}';
          return {
            async beginTransaction() {},
            async execute(sql: string, params: unknown[] = []) {
              if (sql.includes('SELECT profile_json')) return [[{ profile_json: stored }]];
              if (sql.includes('UPDATE user_profiles')) stored = String(params[0] ?? '{}');
              return [{ affectedRows: 1 }];
            },
            async commit() {},
            async rollback() {},
            release() {},
          };
        },
      }),
    }));

    try {
      const { buildOAuthStateCookie, buildSessionCookie } = await import('../_lib/auth');
      const { default: googleStartHandler } = await import('../auth/google');
      const { default: googleCallbackHandler } = await import('../auth/google/callback');
      const { default: scoresHandler } = await import('../scores');
      const { default: profileHandler } = await import('../profile');
      const { default: statsHandler } = await import('../stats');

      // 1. Host header injection on OAuth start rejected 400 with zero cookies/redirects
      const spoofedHostRes = createMockResponse();
      await googleStartHandler(
        {
          method: 'GET',
          headers: {
            host: 'localhost:5173@attacker.example',
            'x-forwarded-host': 'attacker.example',
          },
          socket: { remoteAddress: '198.51.202.1' },
        } as unknown as IncomingMessage,
        spoofedHostRes.res
      );
      expect(spoofedHostRes.getStatus()).toBe(400);
      expect(spoofedHostRes.getHeaders()['set-cookie']).toBeUndefined();

      // 2. OAuth callback state mismatch preserves active oauth_state cookie (code & error branches)
      const activeOAuthCookie = buildOAuthStateCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        'valid-state-1234567890abcdef',
        'verifier-abcdefghijklmnopqrstuvwxyz0123456789ABCDEF'
      ).split(';')[0];

      const mismatchCodeRes = createMockResponse();
      await googleCallbackHandler(
        {
          method: 'GET',
          url: '/api/auth/google/callback?state=tampered-state&code=some-auth-code',
          headers: { host: 'localhost:5173', cookie: activeOAuthCookie },
          socket: { remoteAddress: '198.51.202.2' },
        } as unknown as IncomingMessage,
        mismatchCodeRes.res
      );
      expect(mismatchCodeRes.getStatus()).toBe(302);
      expect(mismatchCodeRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(mismatchCodeRes.getHeaders()['set-cookie']).toBeUndefined();

      const mismatchErrRes = createMockResponse();
      await googleCallbackHandler(
        {
          method: 'GET',
          url: '/api/auth/google/callback?state=tampered-state&error=access_denied',
          headers: { host: 'localhost:5173', cookie: activeOAuthCookie },
          socket: { remoteAddress: '198.51.202.3' },
        } as unknown as IncomingMessage,
        mismatchErrRes.res
      );
      expect(mismatchErrRes.getStatus()).toBe(302);
      expect(mismatchErrRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(mismatchErrRes.getHeaders()['set-cookie']).toBeUndefined();

      const postCallbackRes = createMockResponse();
      await googleCallbackHandler(
        {
          method: 'POST',
          url: '/api/auth/google/callback',
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.202.4' },
        } as unknown as IncomingMessage,
        postCallbackRes.res
      );
      expect(postCallbackRes.getStatus()).toBe(405);

      // 3. Public leaderboard GET never leaks email, password_hash, or google_sub
      const publicLbRes = createMockResponse();
      await scoresHandler(
        {
          method: 'GET',
          url: '/api/scores?gridSize=4&mode=progressive',
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.202.5' },
        } as unknown as IncomingMessage,
        publicLbRes.res
      );
      expect(publicLbRes.getStatus()).toBe(200);
      const rawLbText = JSON.stringify(publicLbRes.getJson());
      expect(rawLbText).not.toContain('private.player@gmail.com');
      expect(rawLbText).not.toContain('google-sub-secret-808');
      expect(rawLbText).not.toContain('password_hash');

      // 4. Maze wall bypass, sole-tile hammer, swap teleport, non-Fibonacci & invalid calendar date blocked
      const cookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        808,
        'private.player@gmail.com'
      ).split(';')[0];

      // Maze replay: otherwise valid move/score/peak, so wall membership (1,1) solely drives rejection
      const mazeWallRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'maze',
            score: 4,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                { kind: 'move', dir: 'LEFT', spawn: { v: 2, r: 1, c: 1 }, scoreAfter: 4 }, // wall cell in 4x4 Maze
              ],
            },
          },
          '198.51.202.6',
          cookie
        ),
        mazeWallRes.res
      );
      expect(mazeWallRes.getStatus()).toBe(400);

      const swapTeleportRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: 0,
            biggestTile: 2,
            moves: 0,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 2 },
              ],
              replayEvents: [
                {
                  kind: 'powerup',
                  type: 'swap',
                  tilesAfter: [
                    { v: 2, r: 0, c: 0 },
                    { v: 2, r: 3, c: 3 }, // empty target instead of swapping occupied pair
                  ],
                  scoreAfter: 0,
                },
              ],
            },
          },
          '198.51.202.7',
          cookie
        ),
        swapTeleportRes.res
      );
      expect(swapTeleportRes.getStatus()).toBe(400);

      const nonFibRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'fibonacci', score: 256, biggestTile: 256, moves: 180 },
          '198.51.202.8',
          cookie
        ),
        nonFibRes.res
      );
      expect(nonFibRes.getStatus()).toBe(400);

      // Pin Date near Feb/Mar boundary so 2026-02-31 (JS rollover 2026-03-03) would pass window check if calendar guard broke
      const badDateRes = createMockResponse();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-03-02T12:00:00Z'));
      try {
        await scoresHandler(
          createJsonPostReq(
            {
              gridSize: 4,
              mode: 'daily',
              dailyDate: '2026-02-31',
              score: 100,
              biggestTile: 32,
              moves: 15,
            },
            '198.51.202.9',
            cookie
          ),
          badDateRes.res
        );
      } finally {
        vi.useRealTimers();
      }
      expect(badDateRes.getStatus()).toBe(400);

      // 5. Profile strips invalid achievement dates / traversal themeId / out-of-range volume
      const poisonedProfileRes = createMockResponse();
      await profileHandler(
        createJsonPostReq(
          {
            settings: {
              themeId: '../etc/passwd',
              soundVolume: 9999,
              soundEnabled: 'not-boolean',
            },
            achievements: {
              'hello-16': '9999-99-99T<img onerror=alert(1)>',
              'win-2048': '2026-05-01T12:00:00.000Z',
              bogusKey: '2026-05-01T12:00:00.000Z',
            },
          },
          '198.51.202.10',
          cookie
        ),
        poisonedProfileRes.res
      );
      expect(poisonedProfileRes.getStatus()).toBe(200);
      const cleanProfile = poisonedProfileRes.getJson().profile;
      expect(cleanProfile.settings).toBeUndefined();
      expect(cleanProfile.achievements['hello-16']).toBeUndefined();
      expect(cleanProfile.achievements.bogusKey).toBeUndefined();
      expect(cleanProfile.achievements['win-2048']).toBe('2026-05-01T12:00:00.000Z');

      // 6. Stats endpoint rejects totalMoves < gamesPlayed & inflated completed wins
      const badMovesStats = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            gamesPlayed: 5,
            wins2048: 0,
            fastestWinSeconds: null,
            totalScore: 500,
            totalMoves: 2,
            bestScore: 500,
            biggestTile: 64,
          },
          '198.51.202.11',
          cookie
        ),
        badMovesStats.res
      );
      expect(badMovesStats.getStatus()).toBe(400);

      // Tampered per-turn scoreAfter inflation & missing Daily replay rejected 400
      const missingDailyReplay = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: new Date().toISOString().slice(0, 10),
            score: 100,
            biggestTile: 16,
            moves: 10,
          },
          '198.51.202.13',
          cookie
        ),
        missingDailyReplay.res
      );
      expect(missingDailyReplay.getStatus()).toBe(400);

      const inflatedPerTurnReplay = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'classic',
            score: 12,
            biggestTile: 4,
            moves: 1,
            replay: {
              initialTiles: [
                { v: 2, r: 0, c: 0 },
                { v: 2, r: 0, c: 1 },
              ],
              replayEvents: [
                {
                  kind: 'move',
                  dir: 'LEFT',
                  spawn: { v: 2, r: 3, c: 3 },
                  scoreAfter: 12, // 2+2=4 max with 1.5x fever is 6
                },
              ],
            },
          },
          '198.51.202.14',
          cookie
        ),
        inflatedPerTurnReplay.res
      );
      expect(inflatedPerTurnReplay.getStatus()).toBe(400);

      const inflatedCompletedWins = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            gamesPlayed: 20,
            wins2048: 20,
            fastestWinSeconds: 50,
            totalScore: 50000,
            totalMoves: 100,
            bestScore: 25000,
            biggestTile: 2048,
          },
          '198.51.202.12',
          cookie
        ),
        inflatedCompletedWins.res
      );
      expect(inflatedCompletedWins.getStatus()).toBe(400);
    } finally {
      if (prevGoogleId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleId;
      if (prevGoogleSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
      else process.env.GOOGLE_CLIENT_SECRET = prevGoogleSecret;
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });
});
