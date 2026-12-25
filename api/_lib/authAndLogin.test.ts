import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import {
  buildSessionCookie,
  getSessionFromRequest,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
} from './auth';
import { createJsonPostReq, createMockResponse } from './testHelpers';

describe('Auth, Session Cookies, Google OAuth & Login/Logout Endpoints', () => {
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
      const vercelAuth = await import('./auth');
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
      const weakAuth = await import('./auth');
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
      const workerA = await import('./auth');
      const shortCookie = workerA.buildSessionCookie(fakeReq, 77, 'shared@gmail.com').split(';')[0];
      delete (globalThis as { __game2048EphemeralSecret?: string }).__game2048EphemeralSecret;
      vi.resetModules();
      const workerB = await import('./auth');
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

  it('enforces email flood rate limits, Google OAuth verification, non-overwrite zero-OAuth login, and logout CSRF guards', async () => {
    const prevGoogleClient = process.env.GOOGLE_CLIENT_ID;
    const prevFetch = globalThis.fetch;

    try {
      class MockDbNotConfigured extends Error {}
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => {
          throw new MockDbNotConfigured();
        },
      }));

      const { default: loginHandler } = await import('../auth/login');
      const { default: logoutHandler } = await import('../auth/logout');

      for (let i = 0; i < 12; i++) {
        await loginHandler(
          createJsonPostReq({ email: 'floodtarget@gmail.com', displayName: 'Tester' }, `198.51.101.${i + 1}`),
          createMockResponse().res
        );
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

      // Optional GOOGLE_CLIENT_ID requires & verifies Google ID tokens
      process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';
      const executedQueries: Array<{ sql: string; params: unknown[] }> = [];
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('SELECT id, email, display_name FROM users')) {
              return [[{ id: 303, email: 'verified@gmail.com', display_name: 'VerifiedPro' }]];
            }
            return [[]];
          },
        }),
      }));
      const { default: oauthLogin } = await import('../auth/login');
      const noToken = createMockResponse();
      await oauthLogin(createJsonPostReq({ email: 'verified@gmail.com', displayName: 'Fake' }, '198.51.105.2'), noToken.res);
      expect(noToken.getStatus()).toBe(401);

      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            aud: 'client-123.apps.googleusercontent.com',
            email: 'verified@gmail.com',
            email_verified: 'true',
            name: 'VerifiedPro',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      // Returning OAuth login with omitted displayName preserves existing DB display_name while inserting verified hint for new users
      const preservedOAuth = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-ok' }, '198.51.105.3'), preservedOAuth.res);
      expect(preservedOAuth.getStatus()).toBe(200);
      expect(executedQueries[0].sql).not.toContain('display_name = VALUES(display_name)');
      expect(executedQueries[0].params).toEqual(['verified@gmail.com', 'VerifiedPro']);

      // Explicit replacement displayName on OAuth updates display_name
      executedQueries.length = 0;
      const validOAuth = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-ok', displayName: 'CustomAce' }, '198.51.105.30'), validOAuth.res);
      expect(validOAuth.getStatus()).toBe(200);
      expect(executedQueries[0].sql).toContain('display_name = VALUES(display_name)');
      expect(executedQueries[0].params).toEqual(['verified@gmail.com', 'CustomAce']);

      // Zero-OAuth keeps existing display_name without overwrite
      delete process.env.GOOGLE_CLIENT_ID;
      executedQueries.length = 0;
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('SELECT id, email, display_name FROM users')) {
              return [[{ id: 404, email: 'nick@gmail.com', display_name: 'OriginalOwner' }]];
            }
            return [[]];
          },
        }),
      }));
      const { default: nickLogin } = await import('../auth/login');
      const nickRes = createMockResponse();
      await nickLogin(createJsonPostReq({ email: 'nick@gmail.com', displayName: 'AttemptOverwrite' }, '198.51.105.4'), nickRes.res);
      expect(nickRes.getStatus()).toBe(200);
      expect(executedQueries[0].sql).not.toContain('display_name = VALUES(display_name)');
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClient;
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });
});
