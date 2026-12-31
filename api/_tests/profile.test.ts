// @vitest-environment node
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import { buildSessionCookie } from '../_lib/auth';
import { createJsonPostReq, createMockResponse } from '../_lib/testHelpers';

describe('/api/profile Persistence, Concurrency & Sanitization', () => {
  it('rejects unauthenticated, cross-origin, non-JSON, and unsupported-method requests', async () => {
    const { default: profileHandler } = await import('../profile');

    const unauthGet = createMockResponse();
    await profileHandler(
      { method: 'GET', headers: { host: 'localhost:5173' }, socket: { remoteAddress: '127.0.0.1' } } as unknown as IncomingMessage,
      unauthGet.res
    );
    expect(unauthGet.getStatus()).toBe(401);

    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      99,
      'tester@gmail.com'
    ).split(';')[0];

    const csrfPost = createMockResponse();
    await profileHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:5173', origin: 'https://evil.example', cookie, 'content-type': 'application/json' },
        socket: { remoteAddress: '127.0.0.2' },
      } as unknown as IncomingMessage,
      csrfPost.res
    );
    expect(csrfPost.getStatus()).toBe(403);

    const nonJsonPost = createMockResponse();
    await profileHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:5173', origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin', cookie, 'content-type': 'text/plain' },
        socket: { remoteAddress: '127.0.0.3' },
      } as unknown as IncomingMessage,
      nonJsonPost.res
    );
    expect(nonJsonPost.getStatus()).toBe(415);

    const badMethod = createMockResponse();
    await profileHandler(
      { method: 'PUT', headers: { host: 'localhost:5173', cookie }, socket: { remoteAddress: '127.0.0.4' } } as unknown as IncomingMessage,
      badMethod.res
    );
    expect(badMethod.getStatus()).toBe(405);
  });

  it('supports PATCH password/displayName updates and DELETE account cascade with cookie revocation', async () => {
    vi.resetModules();
    const { hashPassword, buildSessionCookie } = await import('../_lib/auth');
    const initialHash = await hashPassword('old-secret-pass-2048');
    type MockProfileUserRow = {
      id: number;
      email: string;
      google_sub: string | null;
      password_hash: string | null;
      display_name: string;
    };
    const userRow: MockProfileUserRow = {
      id: 404,
      email: 'acct@example.com',
      google_sub: null,
      password_hash: initialHash,
      display_name: 'OldName',
    };
    let currentUser: MockProfileUserRow | null = { ...userRow };

    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => ({
        async execute(sql: string, params: unknown[]) {
          if (sql.includes('SELECT id, email, google_sub, password_hash FROM users')) {
            if (!currentUser || currentUser.id !== params[0] || currentUser.email !== params[1]) {
              return [[]];
            }
            return [[{ ...currentUser }]];
          }
          if (sql.includes('SELECT id, email, google_sub, password_hash, display_name FROM users')) {
            if (!currentUser || currentUser.id !== params[0] || currentUser.email !== params[1]) {
              return [[]];
            }
            return [[{ ...currentUser }]];
          }
          if (sql.includes('UPDATE users SET display_name = ?, password_hash = ?')) {
            if (currentUser && currentUser.id === params[2] && currentUser.email === params[3]) {
              currentUser.display_name = String(params[0]);
              currentUser.password_hash = params[1] === null ? null : String(params[1]);
              return [{ affectedRows: 1 }];
            }
            return [{ affectedRows: 0 }];
          }
          if (sql.includes('DELETE FROM users WHERE id = ? AND email = ?')) {
            if (currentUser && currentUser.id === params[0] && currentUser.email === params[1]) {
              currentUser = null;
              return [{ affectedRows: 1 }];
            }
            return [{ affectedRows: 0 }];
          }
          return [[]];
        },
      }),
    }));

    try {
      const { default: profileHandler } = await import('../profile');
      const { computeCredentialVersion, getSessionFromRequest } = await import('../_lib/auth');
      const origCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        404,
        'acct@example.com',
        computeCredentialVersion(initialHash, null)
      ).split(';')[0];

      const makeReq = (method: string, body: unknown, ip: string, ck = origCookie) => {
        const req = createJsonPostReq(body, ip, ck) as unknown as IncomingMessage & { method: string };
        req.method = method;
        return req;
      };

      // Wrong current password rejected 401
      const badPwRes = createMockResponse();
      await profileHandler(
        makeReq(
          'PATCH',
          { currentPassword: 'wrong-password', newPassword: 'new-secret-pass-2048' },
          '198.51.120.1'
        ),
        badPwRes.res
      );
      expect(badPwRes.getStatus()).toBe(401);

      // Valid PATCH updates displayName + password and rotates session cookie
      const patchOk = createMockResponse();
      await profileHandler(
        makeReq(
          'PATCH',
          {
            displayName: 'NewChamp',
            currentPassword: 'old-secret-pass-2048',
            newPassword: 'new-secret-pass-2048',
          },
          '198.51.120.2'
        ),
        patchOk.res
      );
      expect(patchOk.getStatus()).toBe(200);
      expect(patchOk.getJson().user).toMatchObject({
        id: 404,
        displayName: 'NewChamp',
        hasPassword: true,
      });
      const rotatedCookie = String(patchOk.getHeaders()['set-cookie']).split(';')[0];
      expect(
        getSessionFromRequest({ headers: { cookie: rotatedCookie } } as unknown as IncomingMessage)?.cv
      ).not.toBe(
        getSessionFromRequest({ headers: { cookie: origCookie } } as unknown as IncomingMessage)?.cv
      );

      // Old cookie is rejected immediately after password rotation
      const staleRes = createMockResponse();
      await profileHandler(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: origCookie },
          socket: { remoteAddress: '198.51.120.3' },
        } as unknown as IncomingMessage,
        staleRes.res
      );
      expect(staleRes.getStatus()).toBe(401);

      // DELETE rejects wrong password, succeeds with new password, clears user & cookie
      const delBadPw = createMockResponse();
      await profileHandler(
        makeReq('DELETE', { currentPassword: 'old-secret-pass-2048' }, '198.51.120.4', rotatedCookie),
        delBadPw.res
      );
      expect(delBadPw.getStatus()).toBe(401);

      const delOk = createMockResponse();
      await profileHandler(
        makeReq('DELETE', { currentPassword: 'new-secret-pass-2048' }, '198.51.120.5', rotatedCookie),
        delOk.res
      );
      expect(delOk.getStatus()).toBe(200);
      expect(currentUser).toBeNull();
      expect(String(delOk.getHeaders()['set-cookie'])).toContain('Max-Age=0');
    } finally {
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });

  it('serializes concurrent merges, strips unknown keys, and prunes daily keys chronologically at 40 across POST and GET', async () => {
    vi.resetModules();
    const storedProfiles = new Map<number, string>();

    class MockDbNotConfigured extends Error {}
    vi.doMock('../_lib/db.js', () => ({
      DatabaseNotConfiguredError: MockDbNotConfigured,
      getPool: async () => ({
        async execute(sql: string, params: unknown[]) {
          if (sql.includes('SELECT profile_json FROM user_profiles')) {
            const json = storedProfiles.get(Number(params[0]));
            return [json ? [{ profile_json: json }] : []];
          }
          throw new Error(`Unexpected pool SQL: ${sql}`);
        },
        async getConnection() {
          return {
            async beginTransaction() {},
            async execute(sql: string, params: unknown[]) {
              await new Promise((r) => setTimeout(r, 8));
              if (sql.includes('INSERT IGNORE INTO user_profiles')) {
                const uid = Number(params[0]);
                if (!storedProfiles.has(uid)) storedProfiles.set(uid, '{}');
                return [{ affectedRows: 1 }];
              }
              if (sql.includes('SELECT profile_json')) {
                const json = storedProfiles.get(Number(params[0]));
                return [json ? [{ profile_json: json }] : []];
              }
              if (sql.includes('UPDATE user_profiles')) {
                storedProfiles.set(Number(params[1]), String(params[0]));
                return [{ affectedRows: 1 }];
              }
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
      const { default: profileHandler } = await import('../profile');
      const cookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        777,
        'concurrent@gmail.com'
      ).split(';')[0];

      // Concurrent POST merges retain both updates + strip unknown keys
      const resA = createMockResponse();
      const resB = createMockResponse();
      await Promise.all([
        profileHandler(
          createJsonPostReq(
            JSON.parse(
              '{"settings":{"__proto__":"evil","injectedKey":"bad","themeId":"dracula-velvet","soundVolume":75},"achievements":{"purist-2048":"2026-12-20T01:00:00Z"},"extraBests":{"arbitrary_bad_key":999,"2048_blitz_best_4":1200}}'
            ),
            '198.51.100.10',
            cookie
          ),
          resA.res
        ),
        profileHandler(
          createJsonPostReq(
            {
              settings: { soundEnabled: false },
              achievements: { 'titan-6x6': '2026-12-20T02:00:00Z' },
              extraBests: { '2048_maze_best_4': 3400 },
            },
            '198.51.100.11',
            cookie
          ),
          resB.res
        ),
      ]);
      expect(resA.getStatus()).toBe(200);
      expect(resB.getStatus()).toBe(200);

      const merged = JSON.parse(storedProfiles.get(777) || '{}');
      expect(merged.settings).toEqual({
        themeId: 'dracula-velvet',
        soundVolume: 75,
        soundEnabled: false,
      });
      expect(merged.achievements).toEqual({
        'purist-2048': '2026-12-20T01:00:00Z',
        'titan-6x6': '2026-12-20T02:00:00Z',
      });
      expect(merged.extraBests).toEqual({
        '2048_blitz_best_4': 1200,
        '2048_maze_best_4': 3400,
      });

      // Chronological 40-key pruning across POST & GET
      const user2Cookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        888,
        'prune@gmail.com'
      ).split(';')[0];
      const dailyKeys: Record<string, number> = {};
      for (let day = 1; day <= 30; day++) {
        dailyKeys[`2048_daily_best_2026-01-${String(day).padStart(2, '0')}`] = 100 + day;
      }
      for (let day = 1; day <= 15; day++) {
        dailyKeys[`2048_daily_best_2026-02-${String(day).padStart(2, '0')}`] = 200 + day;
      }
      dailyKeys['2048_blitz_best_4'] = 9500;

      const post1 = createMockResponse();
      await profileHandler(createJsonPostReq({ extraBests: dailyKeys }, '198.51.102.20', user2Cookie), post1.res);
      expect(Object.keys(post1.getJson().profile.extraBests)).toHaveLength(40);
      expect(post1.getJson().profile.extraBests['2048_daily_best_2026-02-15']).toBe(215);
      expect(post1.getJson().profile.extraBests['2048_daily_best_2026-01-01']).toBeUndefined();

      const post2 = createMockResponse();
      await profileHandler(
        createJsonPostReq(
          { extraBests: { '2048_daily_best_2026-03-01': 800, '2048_daily_best_2026-03-02': 900 } },
          '198.51.102.21',
          user2Cookie
        ),
        post2.res
      );
      expect(Object.keys(post2.getJson().profile.extraBests)).toHaveLength(40);
      expect(post2.getJson().profile.extraBests['2048_daily_best_2026-03-02']).toBe(900);

      const getRes = createMockResponse();
      await profileHandler(
        { method: 'GET', headers: { host: 'localhost:5173', cookie: user2Cookie }, socket: { remoteAddress: '198.51.102.22' } } as unknown as IncomingMessage,
        getRes.res
      );
      expect(getRes.getStatus()).toBe(200);
      expect(getRes.getJson().profile.extraBests).toEqual(post2.getJson().profile.extraBests);

      // Sanitizes & monotonically merges modeStats while rejecting invalid mode keys
      const modeStatsPost1 = createMockResponse();
      await profileHandler(
        createJsonPostReq(
          {
            modeStats: {
              '4:blitz': {
                gamesPlayed: 5,
                wins2048: 1,
                fastestWinSeconds: 85,
                totalScore: 22000,
                totalMoves: 400,
                bestScore: 8400,
                biggestTile: 2048,
              },
              '9:invalid': { gamesPlayed: 99, wins2048: 9, fastestWinSeconds: 1, totalScore: 1, totalMoves: 1, bestScore: 1, biggestTile: 2048 },
            },
          },
          '198.51.102.23',
          user2Cookie
        ),
        modeStatsPost1.res
      );
      expect(modeStatsPost1.getStatus()).toBe(200);
      expect(modeStatsPost1.getJson().profile.modeStats['9:invalid']).toBeUndefined();

      const modeStatsPost2 = createMockResponse();
      await profileHandler(
        createJsonPostReq(
          {
            modeStats: {
              '4:blitz': {
                gamesPlayed: 3,
                wins2048: 2,
                fastestWinSeconds: 120,
                totalScore: 10000,
                totalMoves: 200,
                bestScore: 9200,
                biggestTile: 2048,
              },
            },
          },
          '198.51.102.24',
          user2Cookie
        ),
        modeStatsPost2.res
      );
      expect(modeStatsPost2.getStatus()).toBe(200);
      expect(modeStatsPost2.getJson().profile.modeStats['4:blitz']).toEqual({
        gamesPlayed: 5,
        wins2048: 2,
        fastestWinSeconds: 85,
        totalScore: 22000,
        totalMoves: 400,
        bestScore: 9200,
        biggestTile: 2048,
      });
    } finally {
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });
});
