// @vitest-environment node
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import { buildSessionCookie } from '../_lib/auth';
import { createJsonPostReq, createMockResponse } from '../_lib/testHelpers';

describe('/api/scores & /api/stats Security & Validation', () => {
  it('enforces anti-cheat score/move/tile conservation, daily windows, SQLi guards, and routes 5x5 & extra modes to mode_scores', async () => {
    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      909,
      'anticheat@gmail.com'
    ).split(';')[0];

    const recordedQueries: Array<{ sql: string; params: unknown[] }> = [];
    class MockDbNotConfigured extends Error {}
    vi.resetModules();
    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: MockDbNotConfigured,
      getPool: async () => ({
        async execute(sql: string, params: unknown[]) {
          recordedQueries.push({ sql, params });
          if (sql.includes('SELECT grid_size, best_score')) {
            return [[{ grid_size: 4, best_score: 26500, biggest_tile: 2048 }]];
          }
          if (sql.includes('FROM player_stats')) {
            return [
              [
                {
                  grid_size: 5,
                  games_played: 4,
                  wins_2048: 1,
                  fastest_win_seconds: 90,
                  total_score: 12000,
                  total_moves: 300,
                  best_score: 6400,
                  biggest_tile: 2048,
                },
              ],
            ];
          }
          return [{ affectedRows: 1 }];
        },
      }),
    }));

    try {
      const { default: scoresHandler } = await import('../scores');
      const { default: statsHandler } = await import('../stats');

      const invalidCases = [
        { gridSize: 4, mode: 'progressive', score: 999999, biggestTile: 2, moves: 20 },
        { gridSize: 4, mode: 'classic', score: 100, biggestTile: 2048, moves: 10 },
        { gridSize: 4, mode: 'daily', dailyDate: '2026-99-99', score: 500, biggestTile: 64, moves: 30 },
        { gridSize: 4, mode: 'daily', dailyDate: '2020-01-01', score: 1200, biggestTile: 128, moves: 45 },
        { gridSize: 4, mode: 'classic', score: 25000, biggestTile: 2048, moves: 1 },
        { gridSize: 4, mode: 'progressive', score: 500000, biggestTile: 4, moves: 1 },
        { gridSize: 4, mode: 'progressive', score: 100_000_000, biggestTile: 128, moves: 30 },
        { gridSize: 4, mode: 'progressive', score: 50_000, biggestTile: 2048, moves: 30 },
        { gridSize: 4, mode: 'classic', score: 2048, biggestTile: 2048, moves: 44 },
        { gridSize: 4, mode: 'fibonacci', score: 1200, biggestTile: 200, moves: 50 },
      ];

      for (let i = 0; i < invalidCases.length; i++) {
        const res = createMockResponse();
        await scoresHandler(createJsonPostReq(invalidCases[i], `198.51.104.${i + 1}`, cookie), res.res);
        expect(res.getStatus()).toBe(400);
      }

      const sqliGet = createMockResponse();
      await scoresHandler(
        {
          method: 'GET',
          url: '/api/scores?gridSize=4&mode=users%20UNION%20SELECT%201',
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.104.99' },
        } as unknown as IncomingMessage,
        sqliGet.res
      );
      expect(sqliGet.getStatus()).toBe(400);

      // Zero SQL calls reached database for rejected payloads
      expect(recordedQueries).toHaveLength(0);

      const { createFreshBoard } = await import('../../src/utils/gameStorage');
      const { moveBoard, nextSeededRandom, serializeTiles, spawnRandomTile } = await import(
        '../../src/utils/gameLogic'
      );
      const todayKey = new Date().toISOString().slice(0, 10);
      const validDailyInit = createFreshBoard(4, 'progressive', 'daily', todayKey, null);
      let validDailyDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' = 'LEFT';
      let validDailyMove = moveBoard(validDailyInit.tiles, validDailyDir, 4, 'progressive', []);
      for (const candidateDir of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
        const res = moveBoard(validDailyInit.tiles, candidateDir, 4, 'progressive', []);
        if (res.hasMoved) {
          validDailyDir = candidateDir;
          validDailyMove = res;
          break;
        }
      }
      let validDailySeed = validDailyInit.rngState;
      const validDailySpawn = spawnRandomTile(
        validDailyMove.tiles,
        4,
        'progressive',
        () => {
          const [v, next] = nextSeededRandom(validDailySeed);
          validDailySeed = next;
          return v;
        },
        1,
        []
      )!;
      const validDailyAll = [...validDailyMove.tiles, validDailySpawn];
      const validDailyPeak = Math.max(...validDailyAll.map((t) => t.value));

      // Daily submissions without an attached deterministic replay are rejected
      const dailyNoReplayRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: todayKey,
            score: 1450,
            biggestTile: 128,
            moves: 52,
          },
          '198.51.104.98',
          cookie
        ),
        dailyNoReplayRes.res
      );
      expect(dailyNoReplayRes.getStatus()).toBe(400);

      // Valid Progressive, Classic, Daily (with replay), 5x5, and Fibonacci submissions pass
      const validCases = [
        { gridSize: 4, mode: 'progressive', score: 26500, biggestTile: 2048, moves: 450 },
        { gridSize: 4, mode: 'classic', score: 20400, biggestTile: 2048, moves: 950 },
        {
          gridSize: 4,
          mode: 'daily',
          dailyDate: todayKey,
          score: validDailyMove.scoreGained,
          biggestTile: validDailyPeak,
          moves: 1,
          replay: {
            initialTiles: serializeTiles(validDailyInit.tiles),
            replayEvents: [
              {
                kind: 'move',
                dir: validDailyDir,
                spawn: serializeTiles([validDailySpawn])[0],
                scoreAfter: validDailyMove.scoreGained,
              },
            ],
          },
        },
        { gridSize: 5, mode: 'progressive', score: 15000, biggestTile: 2048, moves: 300 },
        { gridSize: 4, mode: 'fibonacci', score: 2500, biggestTile: 377, moves: 210 },
      ];

      const queriesByModeKey: Record<string, typeof recordedQueries> = {};
      for (let i = 0; i < validCases.length; i++) {
        const beforeCount = recordedQueries.length;
        const res = createMockResponse();
        await scoresHandler(createJsonPostReq(validCases[i], `198.51.105.${i + 1}`, cookie), res.res);
        expect(res.getStatus()).toBe(200);
        queriesByModeKey[`${validCases[i].gridSize}:${validCases[i].mode}`] =
          recordedQueries.slice(beforeCount);
      }

      const progressive5Queries = queriesByModeKey['5:progressive'] || [];
      expect(
        progressive5Queries.some(
          (q) =>
            q.sql.includes('INSERT INTO mode_scores') &&
            q.params[1] === 'progressive' &&
            q.params[2] === 5
        )
      ).toBe(true);

      const fibonacci4Queries = queriesByModeKey['4:fibonacci'] || [];
      expect(
        fibonacci4Queries.some(
          (q) =>
            q.sql.includes('INSERT INTO mode_scores') &&
            q.params[1] === 'fibonacci' &&
            q.params[2] === 4
        )
      ).toBe(true);

      // Stats validation: rejects fastestWin without win, win without 2048 tile, and invalid tile
      const badStats1 = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 5, wins2048: 0, fastestWinSeconds: 25, totalScore: 500, totalMoves: 50, bestScore: 500, biggestTile: 128 },
          '198.51.105.50',
          cookie
        ),
        badStats1.res
      );
      expect(badStats1.getStatus()).toBe(400);

      const badStats2 = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 5, wins2048: 2, fastestWinSeconds: 100, totalScore: 500, totalMoves: 50, bestScore: 500, biggestTile: 64 },
          '198.51.105.51',
          cookie
        ),
        badStats2.res
      );
      expect(badStats2.getStatus()).toBe(400);

      const badStats3 = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 3, wins2048: 1, fastestWinSeconds: 95, totalScore: 15500, totalMoves: 430, bestScore: 12800, biggestTile: 2000 },
          '198.51.105.52',
          cookie
        ),
        badStats3.res
      );
      expect(badStats3.getStatus()).toBe(400);

      // Native 5x5 & Fibonacci tile stats pass cleanly and GET returns grid 5
      const okFibStats = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 2, wins2048: 1, fastestWinSeconds: 95, totalScore: 15000, totalMoves: 410, bestScore: 12800, biggestTile: 2584 },
          '198.51.105.53',
          cookie
        ),
        okFibStats.res
      );
      expect(okFibStats.getStatus()).toBe(200);

      const ok5Stats = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 5, gamesPlayed: 4, wins2048: 1, fastestWinSeconds: 90, totalScore: 12000, totalMoves: 300, bestScore: 6400, biggestTile: 2048 },
          '198.51.105.54',
          cookie
        ),
        ok5Stats.res
      );
      expect(ok5Stats.getStatus()).toBe(200);

      const getStats = createMockResponse();
      await statsHandler(
        { method: 'GET', headers: { host: 'localhost:5173', cookie }, socket: { remoteAddress: '198.51.105.55' } } as unknown as IncomingMessage,
        getStats.res
      );
      expect(getStats.getStatus()).toBe(200);
      expect(getStats.getJson().stats['5'].bestScore).toBe(6400);

      // Tightened anti-cheat: rejects impossible 4x4 tile > 131072, zero-second blitz spam, and inflated wins2048
      const impossibleTileRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'progressive', score: 100_000_000, biggestTile: 134_217_728, moves: 300 },
          '198.51.105.60',
          cookie
        ),
        impossibleTileRes.res
      );
      expect(impossibleTileRes.getStatus()).toBe(400);

      const impossibleBlitzRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'blitz', score: 8000, biggestTile: 512, moves: 5000, durationSeconds: 0 },
          '198.51.105.61',
          cookie
        ),
        impossibleBlitzRes.res
      );
      expect(impossibleBlitzRes.getStatus()).toBe(400);

      const inflatedWinsRes = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 0, wins2048: 10, fastestWinSeconds: 30, totalScore: 50000, totalMoves: 5000, bestScore: 25000, biggestTile: 2048 },
          '198.51.105.62',
          cookie
        ),
        inflatedWinsRes.res
      );
      expect(inflatedWinsRes.getStatus()).toBe(400);

      // Persists valid Blitz durationSeconds cleanly
      const validBlitzRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'blitz', score: 4200, biggestTile: 512, moves: 140, durationSeconds: 95 },
          '198.51.105.63',
          cookie
        ),
        validBlitzRes.res
      );
      expect(validBlitzRes.getStatus()).toBe(200);
      expect(
        recordedQueries.some(
          (q) =>
            q.sql.includes('INSERT INTO mode_scores') &&
            q.params[1] === 'blitz' &&
            q.params[7] === 95
        )
      ).toBe(true);

      // Deterministic Daily replay verification: accepts matching replay & rejects spoofed score
      const freshDaily = createFreshBoard(4, 'progressive', 'daily', todayKey, null);
      let firstDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' = 'LEFT';
      let movedResult = moveBoard(freshDaily.tiles, firstDir, 4, 'progressive', []);
      for (const candidateDir of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
        const res = moveBoard(freshDaily.tiles, candidateDir, 4, 'progressive', []);
        if (res.hasMoved) {
          firstDir = candidateDir;
          movedResult = res;
          break;
        }
      }
      let seedState = freshDaily.rngState;
      const spawnedDaily = spawnRandomTile(
        movedResult.tiles,
        4,
        'progressive',
        () => {
          const [v, next] = nextSeededRandom(seedState);
          seedState = next;
          return v;
        },
        1,
        []
      )!;
      const allAfterDaily = [...movedResult.tiles, spawnedDaily];
      const peakDaily = Math.max(...allAfterDaily.map((t) => t.value));
      const validReplayPayload = {
        initialTiles: serializeTiles(freshDaily.tiles),
        replayEvents: [
          {
            kind: 'move',
            dir: firstDir,
            spawn: serializeTiles([spawnedDaily])[0],
            scoreAfter: movedResult.scoreGained,
          },
        ],
      };

      const validDailyReplayRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: todayKey,
            score: movedResult.scoreGained,
            biggestTile: peakDaily,
            moves: 1,
            replay: validReplayPayload,
          },
          '198.51.105.64',
          cookie
        ),
        validDailyReplayRes.res
      );
      expect(validDailyReplayRes.getStatus()).toBe(200);

      const spoofedReplayRes = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: todayKey,
            score: 99999,
            biggestTile: 4,
            moves: 1,
            replay: validReplayPayload,
          },
          '198.51.105.65',
          cookie
        ),
        spoofedReplayRes.res
      );
      expect(spoofedReplayRes.getStatus()).toBe(400);

      // Active first win (wins2048=1, gamesPlayed=0, totalMoves=0) and multiple unfinished wins pass 200
      const activeWinStatsRes = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 0, wins2048: 1, fastestWinSeconds: 85, totalScore: 0, totalMoves: 0, bestScore: 21000, biggestTile: 2048 },
          '198.51.105.66',
          cookie
        ),
        activeWinStatsRes.res
      );
      expect(activeWinStatsRes.getStatus()).toBe(200);

      const multiActiveWinStatsRes = createMockResponse();
      await statsHandler(
        createJsonPostReq(
          { gridSize: 4, gamesPlayed: 1, wins2048: 3, fastestWinSeconds: 85, totalScore: 15000, totalMoves: 300, bestScore: 24000, biggestTile: 2048 },
          '198.51.105.67',
          cookie
        ),
        multiActiveWinStatsRes.res
      );
      expect(multiActiveWinStatsRes.getStatus()).toBe(200);

      // Long 1,000-move replay exceeding 64 KiB body serializes cleanly within 192 KiB limit
      const longBoard = createFreshBoard(6, 'classic', 'standard', todayKey, null);
      const longEvents: Array<Record<string, unknown>> = [];
      let longScore = 0;
      let longTiles = longBoard.tiles;
      for (let i = 0; i < 1000; i++) {
        const order: Array<'LEFT' | 'RIGHT' | 'UP' | 'DOWN'> =
          i % 2 === 0 ? ['LEFT', 'DOWN', 'RIGHT', 'UP'] : ['DOWN', 'LEFT', 'UP', 'RIGHT'];
        let dir = order[0];
        let resMove = moveBoard(longTiles, dir, 6, 'classic', []);
        for (const candDir of order) {
          const cand = moveBoard(longTiles, candDir, 6, 'classic', []);
          if (cand.hasMoved) {
            dir = candDir;
            resMove = cand;
            break;
          }
        }
        if (!resMove.hasMoved) break;
        longScore += resMove.scoreGained;
        const sp = spawnRandomTile(resMove.tiles, 6, 'classic', Math.random, i + 1, [])!;
        longTiles = [...resMove.tiles, sp];
        longEvents.push({
          kind: 'move',
          dir,
          spawn: serializeTiles([sp])[0],
          scoreAfter: longScore,
        });
      }
      expect(longEvents.length).toBeGreaterThanOrEqual(900);
      const longPayload = {
        gridSize: 6,
        mode: 'classic',
        score: longScore,
        biggestTile: Math.max(...longTiles.map((t) => t.value)),
        moves: longEvents.length,
        replay: {
          initialTiles: serializeTiles(longBoard.tiles),
          replayEvents: longEvents,
        },
      };
      expect(Buffer.byteLength(JSON.stringify(longPayload), 'utf8')).toBeGreaterThan(64 * 1024);
      const longRes = createMockResponse();
      await scoresHandler(createJsonPostReq(longPayload, '198.51.105.68', cookie), longRes.res);
      expect(longRes.getStatus()).toBe(200);
    } finally {
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });

  it('manages live 2-player duel rooms via /api/scores?duel=: credentials, config mismatch, monotonic seq, and Redis error propagation', async () => {
    vi.resetModules();
    const { default: scoresHandler } = await import('../scores');

    const createDuelPost = (payload: unknown, ip: string): IncomingMessage => {
      const req = createJsonPostReq(payload, ip);
      req.url = '/api/scores?duel=1';
      return req;
    };

    const createDuelGet = (seed: string, ip: string): IncomingMessage =>
      ({
        method: 'GET',
        url: `/api/scores?duel=${encodeURIComponent(seed)}`,
        headers: { host: 'localhost:5173' },
        socket: { remoteAddress: ip },
      }) as unknown as IncomingMessage;

    const hostSecret = 'sec_host_alice_12345';
    const guestSecret = 'sec_guest_bob_67890';
    const intruderSecret = 'sec_intruder_eve_999';

    // 1. Player 1 joins -> room enters 'waiting' and public payload strips secretHash & lastSeq
    const join1Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: hostSecret,
          playerName: '<Alice>',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'join',
        },
        '198.51.106.10'
      ),
      join1Res.res
    );
    expect(join1Res.getStatus()).toBe(200);
    expect(join1Res.getJson().room.status).toBe('waiting');
    expect(join1Res.getJson().room.players).toHaveLength(1);
    expect(join1Res.getJson().room.players[0].name).toBe('Alice');
    expect(join1Res.getJson().room.players[0].secretHash).toBeUndefined();
    expect(join1Res.getJson().room.players[0].lastSeq).toBeUndefined();

    // 1b. Attacker who read public playerId from GET cannot spoof sync/leave without hostSecret
    const spoofSyncRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: 'wrong_stolen_attempt_12',
          playerName: 'Alice',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 99999,
          biggestTile: 2048,
          moves: 50,
          finished: true,
          seq: 99,
          action: 'sync',
        },
        '198.51.106.99'
      ),
      spoofSyncRes.res
    );
    expect(spoofSyncRes.getStatus()).toBe(403);

    // 1c. Mismatched gridSize/spawnMode join rejected cleanly with 409 configMismatch
    const mismatchRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_guest_002',
          playerSecret: guestSecret,
          playerName: 'Bob',
          gridSize: 6,
          spawnMode: 'blitz',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'join',
        },
        '198.51.106.11'
      ),
      mismatchRes.res
    );
    expect(mismatchRes.getStatus()).toBe(409);
    expect(mismatchRes.getJson().configMismatch).toBe(true);
    expect(mismatchRes.getJson().room.players).toHaveLength(1);

    // 2. Player 2 joins with matching config -> room transitions to 'active'
    const join2Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_guest_002',
          playerSecret: guestSecret,
          playerName: 'Bob',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'join',
        },
        '198.51.106.11'
      ),
      join2Res.res
    );
    expect(join2Res.getStatus()).toBe(200);
    expect(join2Res.getJson().room.status).toBe('active');
    expect(join2Res.getJson().room.players).toHaveLength(2);

    // 3. 3rd player is rejected cleanly with 409 Conflict
    const join3Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_intruder_003',
          playerSecret: intruderSecret,
          playerName: 'Eve',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'join',
        },
        '198.51.106.12'
      ),
      join3Res.res
    );
    expect(join3Res.getStatus()).toBe(409);
    expect(join3Res.getJson().full).toBe(true);

    // 4. Higher-seq finish cannot be overwritten backward by delayed lower-seq sync
    const sync1Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: hostSecret,
          playerName: 'Alice',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 2480,
          biggestTile: 256,
          moves: 112,
          finished: true,
          seq: 5,
          action: 'sync',
        },
        '198.51.106.10'
      ),
      sync1Res.res
    );
    expect(sync1Res.getStatus()).toBe(200);

    const staleSyncRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: hostSecret,
          playerName: 'Alice',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 500,
          biggestTile: 64,
          moves: 20,
          finished: false,
          seq: 3,
          action: 'sync',
        },
        '198.51.106.10'
      ),
      staleSyncRes.res
    );
    expect(staleSyncRes.getStatus()).toBe(200);
    expect(staleSyncRes.getJson().stale).toBe(true);
    expect(staleSyncRes.getJson().room.players[0].score).toBe(2480);
    expect(staleSyncRes.getJson().room.players[0].finished).toBe(true);

    const sync2Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_guest_002',
          playerSecret: guestSecret,
          playerName: 'Bob',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 1840,
          biggestTile: 128,
          moves: 95,
          finished: true,
          seq: 2,
          action: 'sync',
        },
        '198.51.106.11'
      ),
      sync2Res.res
    );
    expect(sync2Res.getStatus()).toBe(200);
    expect(sync2Res.getJson().room.status).toBe('finished');

    const getRes = createMockResponse();
    await scoresHandler(createDuelGet('APEX-9191', '198.51.106.10'), getRes.res);
    expect(getRes.getStatus()).toBe(200);
    expect(getRes.getJson().room.players.map((p: { score: number }) => p.score)).toEqual([2480, 1840]);

    // 4b. Even with a higher seq, finished round state cannot regress score or clear finished
    const regressRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: hostSecret,
          playerName: 'Alice',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 100,
          biggestTile: 32,
          moves: 2,
          finished: false,
          seq: 20,
          action: 'sync',
        },
        '198.51.106.10'
      ),
      regressRes.res
    );
    expect(regressRes.getStatus()).toBe(200);
    const aliceAfterRegress = regressRes.getJson().room.players.find(
      (p: { id: string }) => p.id === 'tab_host_001'
    );
    expect(aliceAfterRegress.score).toBe(2480);
    expect(aliceAfterRegress.finished).toBe(true);

    // 4c. Idempotent Rematch awards win to Round 1 leader (Alice), resets boards to Round 2
    const rematchRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_host_001',
          playerSecret: hostSecret,
          playerName: 'Alice',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 21,
          action: 'rematch',
          expectedRound: 1,
        },
        '198.51.106.10'
      ),
      rematchRes.res
    );
    expect(rematchRes.getStatus()).toBe(200);
    expect(rematchRes.getJson().room.round).toBe(2);
    expect(rematchRes.getJson().room.roundSeed).toBe('APEX-9191-R2');
    expect(rematchRes.getJson().room.lastRoundWinnerId).toBe('tab_host_001');
    expect(rematchRes.getJson().room.status).toBe('active');
    const aliceR2 = rematchRes.getJson().room.players.find(
      (p: { id: string }) => p.id === 'tab_host_001'
    );
    expect(aliceR2.wins).toBe(1);
    expect(aliceR2.score).toBe(0);
    expect(aliceR2.finished).toBe(false);

    // Duplicate rematch click with expectedRound: 1 does not double-increment round or wins
    const dupRematchRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'APEX-9191',
          playerId: 'tab_guest_002',
          playerSecret: guestSecret,
          playerName: 'Bob',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 3,
          action: 'rematch',
          expectedRound: 1,
        },
        '198.51.106.11'
      ),
      dupRematchRes.res
    );
    expect(dupRematchRes.getStatus()).toBe(200);
    expect(dupRematchRes.getJson().room.round).toBe(2);
    expect(
      dupRematchRes.getJson().room.players.find((p: { id: string }) => p.id === 'tab_host_001').wins
    ).toBe(1);

    // 4d. Quick Match auto-pairs two players looking for matching 5x5 blitz room
    const qm1Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'QUICK-MATCH',
          playerId: 'qm_player_1',
          playerSecret: 'sec_qm_player_1_abcd',
          playerName: 'Quick1',
          gridSize: 5,
          spawnMode: 'blitz',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'quickmatch',
        },
        '198.51.106.14'
      ),
      qm1Res.res
    );
    expect(qm1Res.getStatus()).toBe(200);
    const qmSeed = qm1Res.getJson().room.seed;
    expect(qmSeed).toMatch(/^QM-/);
    expect(qm1Res.getJson().room.status).toBe('waiting');

    const qm2Res = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'QUICK-MATCH',
          playerId: 'qm_player_2',
          playerSecret: 'sec_qm_player_2_efgh',
          playerName: 'Quick2',
          gridSize: 5,
          spawnMode: 'blitz',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'quickmatch',
        },
        '198.51.106.15'
      ),
      qm2Res.res
    );
    expect(qm2Res.getStatus()).toBe(200);
    expect(qm2Res.getJson().room.seed).toBe(qmSeed);
    expect(qm2Res.getJson().room.status).toBe('active');
    expect(qm2Res.getJson().room.players).toHaveLength(2);

    // 5. Leaving a waiting room clears the single host slot so room goes back to empty waiting state
    const waitJoinRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'SOLO-4444',
          playerId: 'tab_host_wait',
          playerSecret: 'sec_wait_host_1234',
          playerName: 'WaitHost',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: false,
          seq: 1,
          action: 'join',
        },
        '198.51.106.13'
      ),
      waitJoinRes.res
    );
    expect(waitJoinRes.getJson().room.status).toBe('waiting');

    const waitLeaveRes = createMockResponse();
    await scoresHandler(
      createDuelPost(
        {
          seed: 'SOLO-4444',
          playerId: 'tab_host_wait',
          playerSecret: 'sec_wait_host_1234',
          playerName: 'WaitHost',
          gridSize: 4,
          spawnMode: 'progressive',
          score: 0,
          biggestTile: 2,
          moves: 0,
          finished: true,
          seq: 2,
          action: 'leave',
        },
        '198.51.106.13'
      ),
      waitLeaveRes.res
    );
    expect(waitLeaveRes.getStatus()).toBe(200);
    expect(waitLeaveRes.getJson().room.players).toHaveLength(0);

    // 6. Redis write failure must propagate 503 rather than returning false 200 OK
    const origRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const origFetch = globalThis.fetch;
    try {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis-mock.invalid';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token';
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Service unavailable' }),
      }) as unknown as typeof fetch;

      const failRes = createMockResponse();
      await scoresHandler(
        createDuelPost(
          {
            seed: 'REDIS-ERR1',
            playerId: 'tab_redis_001',
            playerSecret: 'sec_redis_001_12345',
            playerName: 'RedisUser',
            gridSize: 4,
            spawnMode: 'progressive',
            score: 100,
            biggestTile: 32,
            moves: 10,
            finished: false,
            seq: 1,
            action: 'join',
          },
          '198.51.106.20'
        ),
        failRes.res
      );
      expect(failRes.getStatus()).toBe(503);
    } finally {
      globalThis.fetch = origFetch;
      if (origRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = origRedisUrl;
      if (origRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = origRedisToken;
    }
  });
});
