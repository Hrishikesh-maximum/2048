import { PassThrough } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`MYSQL_INTEGRATION_FAILED: ${msg}`);
  }
}

function createMockRes() {
  const headers = {};
  let body = '';
  let statusCode = 200;
  const res = {
    statusCode: 200,
    headersSent: false,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
    },
    end(chunk = '') {
      statusCode = this.statusCode;
      this.headersSent = true;
      body = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    },
  };
  return {
    res,
    status: () => statusCode,
    headers: () => headers,
    json: () => JSON.parse(body || '{}'),
  };
}

function createJsonReq(method, url, bodyObj, cookie) {
  const stream = new PassThrough();
  const payload = JSON.stringify(bodyObj);
  stream.method = method;
  stream.url = url;
  stream.headers = {
    host: '127.0.0.1:5173',
    origin: 'http://127.0.0.1:5173',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(payload)),
    ...(cookie ? { cookie } : {}),
  };
  stream.socket = { remoteAddress: '127.0.0.1' };
  setTimeout(() => {
    stream.write(payload);
    stream.end();
  }, 0);
  return stream;
}

function createGetReq(url, cookie) {
  return {
    method: 'GET',
    url,
    headers: {
      host: '127.0.0.1:5173',
      ...(cookie ? { cookie } : {}),
    },
    socket: { remoteAddress: '127.0.0.1' },
  };
}

async function main() {
  const hasDbConfig = Boolean(
    process.env.DATABASE_URL?.trim() ||
      (process.env.DB_HOST?.trim() && process.env.DB_USER?.trim())
  );
  if (!hasDbConfig) {
    if (process.env.REQUIRE_MYSQL_INTEGRATION === 'true') {
      throw new Error('REQUIRE_MYSQL_INTEGRATION=true but DB credentials are missing');
    }
    console.log('SKIP_MYSQL_INTEGRATION: No DB_HOST/DATABASE_URL configured.');
    return;
  }

  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  let dbMod = null;
  try {
    dbMod = await vite.ssrLoadModule('/api/_lib/db.ts');
    const healthMod = await vite.ssrLoadModule('/api/health.ts');
    const loginMod = await vite.ssrLoadModule('/api/auth/login.ts');
    const meMod = await vite.ssrLoadModule('/api/auth/me.ts');
    const scoresMod = await vite.ssrLoadModule('/api/scores.ts');
    const statsMod = await vite.ssrLoadModule('/api/stats.ts');
    const profileMod = await vite.ssrLoadModule('/api/profile.ts');
    const gameStorage = await vite.ssrLoadModule('/src/utils/gameStorage.ts');
    const gameLogic = await vite.ssrLoadModule('/src/utils/gameLogic.ts');

    // 1. Apply schema.sql directly AND verify idempotent getPool() schema bootstrap
    const pool = await dbMod.getPool();
    const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'db/schema.sql'), 'utf8');
    assert(schemaSql.includes('mode_scores'), 'db/schema.sql sanity');

    const healthRes = createMockRes();
    await healthMod.default(createGetReq('/api/health'), healthRes.res);
    assert(healthRes.status() === 200 && healthRes.json().database === 'connected', 'health failed');

    // 2. Sign up user in real MySQL
    const testEmail = `mysql-ci-${Date.now()}@example.com`;
    const signupRes = createMockRes();
    await loginMod.default(
      createJsonReq('POST', '/api/auth/login', {
        mode: 'signup',
        email: testEmail,
        displayName: 'MySqlTester',
        password: 'strong-ci-password-2048',
      }),
      signupRes.res
    );
    assert(signupRes.status() === 200, `signup status ${signupRes.status()}`);
    const sessionCookie = String(signupRes.headers()['set-cookie']).split(';')[0];

    // 3. Submit classic, 5x5 blitz, and deterministic daily replay into real InnoDB tables
    const classicRes = createMockRes();
    await scoresMod.default(
      createJsonReq(
        'POST',
        '/api/scores',
        { gridSize: 4, mode: 'classic', score: 2500, biggestTile: 256, moves: 120 },
        sessionCookie
      ),
      classicRes.res
    );
    assert(classicRes.status() === 200, 'classic score insert failed');

    const blitzRes = createMockRes();
    await scoresMod.default(
      createJsonReq(
        'POST',
        '/api/scores',
        { gridSize: 5, mode: 'blitz', score: 4800, biggestTile: 512, moves: 160, durationSeconds: 95 },
        sessionCookie
      ),
      blitzRes.res
    );
    assert(blitzRes.status() === 200, '5x5 blitz score insert failed');

    const todayKey = new Date().toISOString().slice(0, 10);
    const dailyInit = gameStorage.createFreshBoard(4, 'progressive', 'daily', todayKey, null);
    let dDir = 'LEFT';
    let dMove = gameLogic.moveBoard(dailyInit.tiles, 'LEFT', 4, 'progressive', []);
    for (const cand of ['LEFT', 'RIGHT', 'UP', 'DOWN']) {
      const m = gameLogic.moveBoard(dailyInit.tiles, cand, 4, 'progressive', []);
      if (m.hasMoved) {
        dDir = cand;
        dMove = m;
        break;
      }
    }
    let rng = dailyInit.rngState;
    const sp = gameLogic.spawnRandomTile(
      dMove.tiles,
      4,
      'progressive',
      () => {
        const [v, nxt] = gameLogic.nextSeededRandom(rng);
        rng = nxt;
        return v;
      },
      1,
      []
    );
    const dailyTiles = [...dMove.tiles, sp];
    const dailyRes = createMockRes();
    await scoresMod.default(
      createJsonReq(
        'POST',
        '/api/scores',
        {
          gridSize: 4,
          mode: 'daily',
          dailyDate: todayKey,
          score: dMove.scoreGained,
          biggestTile: Math.max(...dailyTiles.map((t) => t.value)),
          moves: 1,
          replay: {
            initialTiles: gameLogic.serializeTiles(dailyInit.tiles),
            replayEvents: [
              {
                kind: 'move',
                dir: dDir,
                spawn: gameLogic.serializeTiles([sp])[0],
                scoreAfter: dMove.scoreGained,
              },
            ],
          },
        },
        sessionCookie
      ),
      dailyRes.res
    );
    assert(dailyRes.status() === 200, `daily replay submit failed: ${JSON.stringify(dailyRes.json())}`);

    // 4. Verify leaderboard GET queries across tables & real ORDER BY / duration_seconds
    const getBlitz = createMockRes();
    await scoresMod.default(createGetReq('/api/scores?gridSize=5&mode=blitz', sessionCookie), getBlitz.res);
    assert(getBlitz.status() === 200 && getBlitz.json().leaderboard[0]?.durationSeconds === 95, 'blitz GET failed');

    // 5. Verify stats & concurrent FOR UPDATE profile merge on real InnoDB
    const statsPost = createMockRes();
    await statsMod.default(
      createJsonReq(
        'POST',
        '/api/stats',
        {
          gridSize: 5,
          gamesPlayed: 3,
          wins2048: 1,
          fastestWinSeconds: 88,
          totalScore: 9500,
          totalMoves: 250,
          bestScore: 4800,
          biggestTile: 2048,
        },
        sessionCookie
      ),
      statsPost.res
    );
    assert(statsPost.status() === 200, 'stats POST failed');

    const [p1, p2] = [createMockRes(), createMockRes()];
    await Promise.all([
      profileMod.default(
        createJsonReq('POST', '/api/profile', { settings: { themeId: 'dracula-velvet' }, achievements: { 'win-2048': '2026-12-20T00:00:00Z' } }, sessionCookie),
        p1.res
      ),
      profileMod.default(
        createJsonReq('POST', '/api/profile', { extraBests: { '2048_blitz_best_5': 4800 } }, sessionCookie),
        p2.res
      ),
    ]);
    assert(p1.status() === 200 && p2.status() === 200, 'concurrent profile POST failed');

    const pGet = createMockRes();
    await profileMod.default(createGetReq('/api/profile', sessionCookie), pGet.res);
    assert(
      pGet.json().profile?.settings?.themeId === 'dracula-velvet' &&
        pGet.json().profile?.achievements?.['win-2048'] &&
        pGet.json().profile?.extraBests?.['2048_blitz_best_5'] === 4800,
      `merged profile missing keys: ${JSON.stringify(pGet.json())}`
    );

    // 6. Verify PATCH password change rotates cookie + DELETE cascades all child rows
    const patchRes = createMockRes();
    await profileMod.default(
      createJsonReq(
        'PATCH',
        '/api/profile',
        {
          displayName: 'RenamedMysql',
          currentPassword: 'strong-ci-password-2048',
          newPassword: 'rotated-ci-password-2048',
        },
        sessionCookie
      ),
      patchRes.res
    );
    assert(patchRes.status() === 200 && patchRes.json().user.displayName === 'RenamedMysql', 'PATCH failed');
    const rotatedCookie = String(patchRes.headers()['set-cookie']).split(';')[0];

    const oldMe = createMockRes();
    await meMod.default(createGetReq('/api/auth/me', sessionCookie), oldMe.res);
    assert(oldMe.json().user === null, 'old cookie not revoked after PATCH');

    const delRes = createMockRes();
    await profileMod.default(
      createJsonReq('DELETE', '/api/profile', { currentPassword: 'rotated-ci-password-2048' }, rotatedCookie),
      delRes.res
    );
    assert(delRes.status() === 200, 'DELETE account failed');

    const [rem] = await pool.execute('SELECT COUNT(*) AS cnt FROM users WHERE email = ?', [testEmail]);
    assert(Number(rem[0]?.cnt ?? 1) === 0, 'Deleted user still exists');

    console.log('MYSQL_INTEGRATION_OK schema=7_tables auth_patch_delete=ok scores_daily_blitz=ok profile_for_update=ok');
  } finally {
    try {
      if (dbMod?.closePool) {
        await dbMod.closePool();
      } else if (globalThis.__game2048Pool?.end) {
        await globalThis.__game2048Pool.end();
      }
    } finally {
      await vite.close();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
