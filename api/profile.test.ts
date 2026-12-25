import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import { buildSessionCookie } from './_lib/auth';
import { createJsonPostReq, createMockResponse } from './_lib/testHelpers';

describe('/api/profile Persistence, Concurrency & Sanitization', () => {
  it('rejects unauthenticated, cross-origin, non-JSON, and unsupported-method requests', async () => {
    const { default: profileHandler } = await import('./profile');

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
      { method: 'DELETE', headers: { host: 'localhost:5173', cookie }, socket: { remoteAddress: '127.0.0.4' } } as unknown as IncomingMessage,
      badMethod.res
    );
    expect(badMethod.getStatus()).toBe(405);
  });

  it('serializes concurrent merges, strips unknown keys, and prunes daily keys chronologically at 40 across POST and GET', async () => {
    vi.resetModules();
    const storedProfiles = new Map<number, string>();

    class MockDbNotConfigured extends Error {}
    vi.doMock('./_lib/db.js', () => ({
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
      const { default: profileHandler } = await import('./profile');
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
      expect(merged.settings).toEqual({ themeId: 'dracula-velvet', soundVolume: 75 });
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
    } finally {
      vi.doUnmock('./_lib/db.js');
      vi.resetModules();
    }
  });
});
