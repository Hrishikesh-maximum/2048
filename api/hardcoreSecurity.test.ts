import type { IncomingMessage } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { buildSessionCookie, computeCredentialVersion } from './_lib/auth';
import { createJsonPostReq, createMockResponse } from './_lib/testHelpers';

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
    vi.doMock('./_lib/db.js', () => ({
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
      const { default: scoresHandler } = await import('./scores');
      const { default: profileHandler } = await import('./profile');
      const { default: statsHandler } = await import('./stats');
      const { default: loginHandler } = await import('./auth/login');
      const { default: logoutHandler } = await import('./auth/logout');
      const { default: meHandler } = await import('./auth/me');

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
      vi.doUnmock('./_lib/db.js');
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
    vi.doMock('./_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string) {
          if (sql.includes('SELECT grid_size')) return [[]];
          return [{ affectedRows: 1 }];
        },
      }),
    }));

    try {
      const { default: scoresHandler } = await import('./scores');
      const { createFreshBoard } = await import('../src/utils/gameStorage');
      const { applyHammerPowerUp, applySwapPowerUp, moveBoard, nextSeededRandom, serializeTiles, spawnRandomTile } =
        await import('../src/utils/gameLogic');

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

      // Tamper 1 spawn coordinate on Daily replay -> rejected 400
      const tamperedEvents = dailyEvents.map((e, idx) =>
        idx === 0 && e.spawn
          ? {
              ...e,
              spawn: { ...(e.spawn as Record<string, unknown>), v: 4 },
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

      // Classic smuggling 2x multiplier flag or bogus spawn 65536 -> rejected 400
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
              replayEvents: [{ kind: 'move', dir: 'LEFT', scoreAfter: 8 }],
            },
          },
          '198.51.201.4',
          cookie
        ),
        smuggledClassicRes.res
      );
      expect(smuggledClassicRes.getStatus()).toBe(400);

      // Genuine Arcade run combining Freeze, Hammer, Swap & Move passes cleanly 200
      let arcTiles = [
        { id: 'a1', value: 2, row: 0, col: 0 },
        { id: 'a2', value: 2, row: 0, col: 2 },
        { id: 'a3', value: 4, row: 3, col: 3 },
      ];
      const arcInit = serializeTiles(arcTiles);
      const afterHammer = applyHammerPowerUp(arcTiles, 'a3')!;
      const afterSwap = applySwapPowerUp(afterHammer, 'a1', 'a2')!;
      const afterMove = moveBoard(afterSwap, 'LEFT', 4, 'arcade', []);
      const arcEvents = [
        { kind: 'powerup', type: 'freeze', tilesAfter: serializeTiles(arcTiles), scoreAfter: 0 },
        { kind: 'powerup', type: 'hammer', tilesAfter: serializeTiles(afterHammer), scoreAfter: 0 },
        { kind: 'powerup', type: 'swap', tilesAfter: serializeTiles(afterSwap), scoreAfter: 0 },
        { kind: 'move', dir: 'LEFT', scoreAfter: afterMove.scoreGained },
      ];
      const validArcadeRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'arcade',
            score: afterMove.scoreGained,
            biggestTile: 4,
            moves: 1,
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
    } finally {
      vi.doUnmock('./_lib/db.js');
      vi.resetModules();
    }
  });
});
