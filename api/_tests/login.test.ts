// @vitest-environment node
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import {
  buildSessionCookie,
  getSessionFromRequest,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
} from '../_lib/auth';
import { createJsonPostReq, createMockResponse } from '../_lib/testHelpers';

describe('/api/auth Session, Login, Signup, Account Upgrade & Logout Endpoints', () => {
  it('blocks SQL injection payloads in Gmail validation and strips dangerous displayName chars', () => {
    const sqliPayloads = [
      "' OR '1'='1@gmail.com",
      "admin@gmail.com' OR 1=1--",
      'test@gmail.com; DROP TABLE users;--',
      'a" OR "1"="1@gmail.com',
      'user@gmail.com\0@evil.com',
      'admin@gmail.com UNION SELECT 1,2,3',
    ];
    for (const payload of sqliPayloads) {
      expect(normalizeAndValidateGmail(payload)).toBeNull();
    }

    expect(sanitizeDisplayName('<script>alert(1)</script>')).toBe('scriptalert(1)/script');
    expect(sanitizeDisplayName('Alex\u0000\u001bPlayer')).toBe('AlexPlayer');
    expect(sanitizeDisplayName('Admin\u202e\u200b\u0085User')).toBe('AdminUser');
  });

  it('rejects tampered, duplicate, oversized, or placeholder-signed cookies while preserving short shared secrets & Vercel Secure flag', async () => {
    const prevSecret = process.env.SESSION_SECRET;
    const prevVercel = process.env.VERCEL;

    try {
      const fakeReq = { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage;
      const validCookie = buildSessionCookie(fakeReq, 42, 'player@gmail.com').split(';')[0];
      const [encodedPayload, sig] = validCookie.split('=')[1].split('.');

      expect(
        getSessionFromRequest({ headers: { cookie: validCookie } } as unknown as IncomingMessage)?.userId
      ).toBe(42);

      const tamperedPayload = Buffer.from(
        JSON.stringify({
          userId: 1,
          email: 'player@gmail.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString('base64url');
      expect(
        getSessionFromRequest({
          headers: { cookie: `game2048_session=${tamperedPayload}.${sig}` },
        } as unknown as IncomingMessage)
      ).toBeNull();
      expect(
        getSessionFromRequest({
          headers: { cookie: `game2048_session=${encodedPayload}.` },
        } as unknown as IncomingMessage)
      ).toBeNull();
      expect(
        getSessionFromRequest({
          headers: { cookie: `game2048_session=${'a'.repeat(5000)}` },
        } as unknown as IncomingMessage)
      ).toBeNull();

      process.env.VERCEL = '1';
      vi.resetModules();
      const vercelAuth = await import('../_lib/auth');
      const setCookie = vercelAuth.buildSessionCookie(
        { headers: { host: '2048-online-leaderboard.vercel.app', 'x-forwarded-proto': 'http' } } as unknown as IncomingMessage,
        101,
        'vercelsec@gmail.com'
      );
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toContain('Secure');
      delete process.env.VERCEL;

      process.env.SESSION_SECRET = 'replace_with_a_long_random_secret_string';
      vi.resetModules();
      const weakAuth = await import('../_lib/auth');
      const forgedSig = crypto
        .createHmac('sha256', 'replace_with_a_long_random_secret_string')
        .update(encodedPayload)
        .digest('base64url');
      expect(
        weakAuth.getSessionFromRequest({
          headers: { cookie: `game2048_session=${encodedPayload}.${forgedSig}` },
        } as unknown as IncomingMessage)
      ).toBeNull();

      const legitimate = weakAuth.buildSessionCookie(fakeReq, 42, 'player@gmail.com').split(';')[0];
      expect(
        weakAuth.getSessionFromRequest({
          headers: { cookie: `${legitimate}; game2048_session=${encodedPayload}.${forgedSig}` },
        } as unknown as IncomingMessage)
      ).toBeNull();

      process.env.SESSION_SECRET = 'short-shared-prod-key';
      vi.resetModules();
      const workerA = await import('../_lib/auth');
      const shortCookie = workerA.buildSessionCookie(fakeReq, 77, 'shared@gmail.com').split(';')[0];
      delete (globalThis as { __game2048EphemeralSecret?: string }).__game2048EphemeralSecret;
      vi.resetModules();
      const workerB = await import('../_lib/auth');
      expect(
        workerB.getSessionFromRequest({ headers: { cookie: shortCookie } } as unknown as IncomingMessage)?.userId
      ).toBe(77);
    } finally {
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      vi.resetModules();
    }
  });

  it('enforces offline 503, email flood 429 rate limits, OAuth lock on legacy handle, non-overwrite zero-OAuth login, and logout CSRF guards', async () => {
    const prevGoogleClient = process.env.GOOGLE_CLIENT_ID;

    try {
      class MockDbNotConfigured extends Error {}
      vi.resetModules();
      vi.doMock('../_lib/db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => {
          throw new MockDbNotConfigured();
        },
      }));

      const { default: loginHandler } = await import('../auth/login');
      const { default: logoutHandler } = await import('../auth/logout');

      for (let i = 0; i < 12; i++) {
        const res = createMockResponse();
        await loginHandler(
          createJsonPostReq({ email: 'floodtarget@gmail.com', displayName: 'Tester' }, `198.51.101.${i + 1}`),
          res.res
        );
        if (i === 0) {
          expect(res.getStatus()).toBe(503);
          expect(res.getJson()).toMatchObject({ ok: false, offline: true });
        }
      }
      const flooded = createMockResponse();
      await loginHandler(
        createJsonPostReq({ email: 'floodtarget@gmail.com', displayName: 'Tester' }, '198.51.101.99'),
        flooded.res
      );
      expect(flooded.getStatus()).toBe(429);

      const getLogout = createMockResponse();
      await logoutHandler(
        { method: 'GET', headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        getLogout.res
      );
      expect(getLogout.getStatus()).toBe(405);

      const csrfLogout = createMockResponse();
      await logoutHandler(
        {
          method: 'POST',
          headers: { host: 'localhost:5173', origin: 'https://evil.example' },
          socket: { remoteAddress: '198.51.104.9' },
        } as unknown as IncomingMessage,
        csrfLogout.res
      );
      expect(csrfLogout.getStatus()).toBe(403);

      // With OAuth configured, passwordless handle requests are blocked (401)
      process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';
      vi.resetModules();
      vi.doMock('../_lib/db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({ async execute() { return [[]]; } }),
      }));
      const { default: oauthLockedLogin } = await import('../auth/login');
      const blockedHandle = createMockResponse();
      await oauthLockedLogin(
        createJsonPostReq({ email: 'verified@gmail.com', displayName: 'Fake' }, '198.51.105.2'),
        blockedHandle.res
      );
      expect(blockedHandle.getStatus()).toBe(401);

      // Zero-OAuth keeps existing display_name without overwrite & hydrates authoritative modeBests
      delete process.env.GOOGLE_CLIENT_ID;
      const executedQueries: Array<{ sql: string; params: unknown[] }> = [];
      vi.resetModules();
      vi.doMock('../_lib/db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('SELECT id, email') && sql.includes('FROM users')) {
              return [[{ id: 404, email: 'nick@gmail.com', google_sub: null, password_hash: null, display_name: 'OriginalOwner' }]];
            }
            if (sql.includes('FROM highscores')) {
              return [[{ grid_size: 4, best_score: 4096, biggest_tile: 512 }]];
            }
            if (sql.includes('FROM mode_scores')) {
              return [[{ mode: 'arcade', grid_size: 4, challenge_date: '', best_score: 8800 }]];
            }
            return [[]];
          },
        }),
      }));
      const { default: nickLogin } = await import('../auth/login');
      const nickRes = createMockResponse();
      await nickLogin(createJsonPostReq({ email: 'nick@gmail.com', displayName: 'AttemptOverwrite' }, '198.51.105.4'), nickRes.res);
      expect(nickRes.getStatus()).toBe(200);
      expect(nickRes.getJson()).toMatchObject({
        ok: true,
        user: { displayName: 'OriginalOwner', hasPassword: false, hasGoogleLinked: false },
        bestScores: {
          best4: 4096,
          modeBests: {
            '2048_best_score_4': 4096,
            '2048_arcade_best_4': 8800,
          },
        },
      });
      const insertSql = executedQueries.find((q) => q.sql.includes('INSERT INTO users'))?.sql ?? '';
      expect(insertSql).not.toContain('display_name = VALUES(display_name)');
    } finally {
      if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClient;
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });

  it('supports Email + Password Sign Up, Log In, signed-in Google-to-password upgrade, and legacy session credential revocation', async () => {
    const prevGoogleClient = process.env.GOOGLE_CLIENT_ID;
    const rows: Array<{
      id: number;
      email: string;
      google_sub: string | null;
      password_hash: string | null;
      display_name: string;
    }> = [
      {
        id: 10,
        email: 'googleonly@gmail.com',
        google_sub: 'sub-google-only',
        password_hash: null,
        display_name: 'GoogleAce',
      },
      {
        id: 11,
        email: 'legacy@gmail.com',
        google_sub: null,
        password_hash: null,
        display_name: 'LegacyPlayer',
      },
    ];

    try {
      process.env.GOOGLE_CLIENT_ID = 'oauth2-client.apps.googleusercontent.com';
      let simulateConcurrentPasswordAttach = false;
      let simulateStaleEmailPasswordAttach = false;
      vi.resetModules();
      vi.doMock('../_lib/db.js', () => ({
        DatabaseNotConfiguredError: class extends Error {},
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            if (sql.includes('SELECT id, email') && sql.includes('WHERE email = ?')) {
              const found = rows.find((r) => r.email === params[0]);
              return [found ? [{ ...found }] : []];
            }
            if (sql.includes('INSERT INTO users (email, password_hash')) {
              const [email, passwordHash, name] = params as [string, string, string];
              const created = {
                id: 100 + rows.length,
                email,
                google_sub: null,
                password_hash: passwordHash,
                display_name: name,
              };
              rows.push(created);
              return [{ insertId: created.id }];
            }
            if (
              sql.includes('UPDATE users') &&
              sql.includes('SET password_hash = ?') &&
              sql.includes('AND email = ?')
            ) {
              if (simulateConcurrentPasswordAttach) {
                return [{ affectedRows: 0 }];
              }
              const [passwordHash, nextName, id, expectedEmail, expectedGoogleSub] = params as [
                string,
                string,
                number,
                string,
                string?,
              ];
              const target = rows.find((r) => r.id === id);
              if (target && simulateStaleEmailPasswordAttach) {
                target.email = 'stale-mutated@gmail.com';
              }
              const googleMatches = expectedGoogleSub
                ? target?.google_sub === expectedGoogleSub
                : target?.google_sub === null;
              if (!target || target.email !== expectedEmail || target.password_hash !== null || !googleMatches) {
                return [{ affectedRows: 0 }];
              }
              target.password_hash = passwordHash;
              target.display_name = nextName;
              return [{ affectedRows: 1 }];
            }
            return [[]];
          },
        }),
      }));

      const { default: loginHandler } = await import('../auth/login');

      const weakRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'newuser@company.io', password: '123', displayName: 'NewPro' },
          '198.51.110.1'
        ),
        weakRes.res
      );
      expect(weakRes.getStatus()).toBe(400);

      const signupRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          {
            mode: 'signup',
            email: "o'connor@company.io",
            password: 'correct-horse-battery',
            displayName: 'CustomDomainPro',
          },
          '198.51.110.2'
        ),
        signupRes.res
      );
      expect(signupRes.getStatus()).toBe(200);
      expect(signupRes.getJson()).toMatchObject({
        ok: true,
        user: {
          email: "o'connor@company.io",
          displayName: 'CustomDomainPro',
          hasPassword: true,
          hasGoogleLinked: false,
        },
      });
      const created = rows.find((r) => r.email === "o'connor@company.io")!;

      // Signed-out hijack attempt returns 409 for all existing accounts
      for (const targetEmail of ["o'connor@company.io", 'googleonly@gmail.com', 'legacy@gmail.com']) {
        const dupRes = createMockResponse();
        await loginHandler(
          createJsonPostReq(
            { mode: 'signup', email: targetEmail, password: 'attacker-password-999' },
            '198.51.110.3'
          ),
          dupRes.res
        );
        expect(dupRes.getStatus()).toBe(409);
      }

      // Signed-in Google-only account can attach an initial password in-place while preserving google_sub
      const googleOwnerCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        10,
        'googleonly@gmail.com'
      ).split(';')[0];
      const attachGooglePwRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'googleonly@gmail.com', password: 'google-linked-password-2048' },
          '198.51.110.300',
          googleOwnerCookie
        ),
        attachGooglePwRes.res
      );
      expect(attachGooglePwRes.getStatus()).toBe(200);
      expect(attachGooglePwRes.getJson()).toMatchObject({
        ok: true,
        user: { email: 'googleonly@gmail.com', hasPassword: true, hasGoogleLinked: true },
      });
      expect(rows.find((r) => r.id === 10)?.google_sub).toBe('sub-google-only');
      expect(rows.find((r) => r.id === 10)?.password_hash).toMatch(/^scrypt\$/);

      // Concurrent & stale-email password attach conflicts return 409
      const legacySessionCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        11,
        'legacy@gmail.com'
      ).split(';')[0];
      simulateConcurrentPasswordAttach = true;
      const attachRaceRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'legacy@gmail.com', password: 'new-password-2048' },
          '198.51.110.301',
          legacySessionCookie
        ),
        attachRaceRes.res
      );
      expect(attachRaceRes.getStatus()).toBe(409);
      simulateConcurrentPasswordAttach = false;

      rows.push({
        id: 12,
        email: 'legacy-stale@gmail.com',
        google_sub: null,
        password_hash: null,
        display_name: 'LegacyStale',
      });
      const legacyStaleCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        12,
        'legacy-stale@gmail.com'
      ).split(';')[0];
      simulateStaleEmailPasswordAttach = true;
      const attachStaleRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'legacy-stale@gmail.com', password: 'new-password-2048' },
          '198.51.110.303',
          legacyStaleCookie
        ),
        attachStaleRes.res
      );
      expect(attachStaleRes.getStatus()).toBe(409);
      expect(rows.find((r) => r.id === 12)?.password_hash).toBeNull();
      simulateStaleEmailPasswordAttach = false;

      const attachOkRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'legacy@gmail.com', password: 'new-password-2048' },
          '198.51.110.302',
          legacySessionCookie
        ),
        attachOkRes.res
      );
      expect(attachOkRes.getStatus()).toBe(200);
      expect(rows.find((r) => r.id === 11)?.password_hash).toMatch(/^scrypt\$/);

      // Login checks
      const loginOkRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'login', email: "o'connor@company.io", password: 'correct-horse-battery' },
          '198.51.110.4'
        ),
        loginOkRes.res
      );
      expect(loginOkRes.getStatus()).toBe(200);
      expect(String(loginOkRes.getHeaders()['set-cookie'])).toContain('HttpOnly');

      const loginBadPw = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'login', email: "o'connor@company.io", password: 'wrong-password-123' },
          '198.51.110.5'
        ),
        loginBadPw.res
      );
      expect(loginBadPw.getStatus()).toBe(401);

      // Legacy fallback races + post-attachment credential version invalidation
      delete process.env.GOOGLE_CLIENT_ID;
      rows.push(
        {
          id: 205,
          email: 'protected@gmail.com',
          google_sub: null,
          password_hash: created.password_hash,
          display_name: 'ProtectedUser',
        },
        {
          id: 206,
          email: 'raced@gmail.com',
          google_sub: null,
          password_hash: null,
          display_name: 'RacedUser',
        },
        {
          id: 207,
          email: 'truly-legacy@gmail.com',
          google_sub: null,
          password_hash: null,
          display_name: 'TrulyLegacy',
        },
        {
          id: 208,
          email: 'midflight-race@gmail.com',
          google_sub: null,
          password_hash: null,
          display_name: 'MidflightRace',
        }
      );
      let racedSelectCount = 0;
      let simulatePasswordAttachDuringBestScores = false;
      vi.resetModules();
      vi.doMock('../_lib/db.js', () => ({
        DatabaseNotConfiguredError: class extends Error {},
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            if (sql.includes('FROM highscores') && simulatePasswordAttachDuringBestScores) {
              simulatePasswordAttachDuringBestScores = false;
              const target = rows.find((r) => r.email === 'midflight-race@gmail.com');
              if (target) target.password_hash = created.password_hash;
              return [[]];
            }
            if (sql.includes('WHERE email = ?') || sql.includes('WHERE id = ? AND email = ?')) {
              const targetEmail = sql.includes('WHERE id = ? AND email = ?') ? params[1] : params[0];
              const found = rows.find(
                (r) =>
                  r.email === targetEmail &&
                  (!sql.includes('WHERE id = ?') || r.id === params[0])
              );
              if (params[0] === 'raced@gmail.com') {
                racedSelectCount += 1;
                if (racedSelectCount >= 2 && found) {
                  found.password_hash = created.password_hash;
                }
              }
              return [found ? [{ ...found }] : []];
            }
            return [[]];
          },
        }),
      }));
      const { default: localHandler } = await import('../auth/login');
      const { default: meHandler } = await import('../auth/me');
      const { default: scoresHandler } = await import('../scores');
      const { default: profileHandler } = await import('../profile');
      const { default: statsHandler } = await import('../stats');

      const bypassRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'protected@gmail.com', displayName: 'Fake' }, '198.51.110.7'),
        bypassRes.res
      );
      expect(bypassRes.getStatus()).toBe(401);

      const postUpsertRaceRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'raced@gmail.com' }, '198.51.110.8'),
        postUpsertRaceRes.res
      );
      expect(postUpsertRaceRes.getStatus()).toBe(401);
      expect(postUpsertRaceRes.getHeaders()['set-cookie']).toBeUndefined();

      simulatePasswordAttachDuringBestScores = true;
      const midflightRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'midflight-race@gmail.com' }, '198.51.110.81'),
        midflightRes.res
      );
      expect(midflightRes.getStatus()).toBe(401);
      expect(midflightRes.getHeaders()['set-cookie']).toBeUndefined();

      const legacyOkRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'truly-legacy@gmail.com' }, '198.51.110.9'),
        legacyOkRes.res
      );
      expect(legacyOkRes.getStatus()).toBe(200);
      const legacyIssuedCookie = String(legacyOkRes.getHeaders()['set-cookie']).split(';')[0];

      // Post-issuance password attachment revokes previously issued legacy cookie on every endpoint
      rows.find((r) => r.id === 207)!.password_hash = created.password_hash;

      const invalidatedMe = createMockResponse();
      await meHandler(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: legacyIssuedCookie },
          socket: { remoteAddress: '198.51.110.10' },
        } as unknown as IncomingMessage,
        invalidatedMe.res
      );
      expect(invalidatedMe.getJson()).toMatchObject({ ok: true, user: null });
      expect(String(invalidatedMe.getHeaders()['set-cookie'])).toContain('Max-Age=0');

      const invalidatedProfile = createMockResponse();
      await profileHandler(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: legacyIssuedCookie },
          socket: { remoteAddress: '198.51.110.11' },
        } as unknown as IncomingMessage,
        invalidatedProfile.res
      );
      expect(invalidatedProfile.getStatus()).toBe(401);

      const invalidatedStats = createMockResponse();
      await statsHandler(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: legacyIssuedCookie },
          socket: { remoteAddress: '198.51.110.12' },
        } as unknown as IncomingMessage,
        invalidatedStats.res
      );
      expect(invalidatedStats.getStatus()).toBe(401);

      const invalidatedScorePost = createMockResponse();
      await scoresHandler(
        createJsonPostReq(
          { gridSize: 4, mode: 'progressive', score: 120, biggestTile: 32, moves: 20 },
          '198.51.110.13',
          legacyIssuedCookie
        ),
        invalidatedScorePost.res
      );
      expect(invalidatedScorePost.getStatus()).toBe(401);
    } finally {
      if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClient;
      vi.doUnmock('../_lib/db.js');
      vi.resetModules();
    }
  });
});
