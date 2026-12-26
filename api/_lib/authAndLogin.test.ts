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
      class MockDbNotConfigured extends Error { }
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

      // Optional GOOGLE_CLIENT_ID requires & verifies Google ID tokens
      process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';
      const executedQueries: Array<{ sql: string; params: unknown[] }> = [];
      const userRows: Array<{
        id: number;
        email: string;
        google_sub: string | null;
        password_hash?: string | null;
        display_name: string;
      }> = [
          {
            id: 303,
            email: 'verified@gmail.com',
            google_sub: null,
            password_hash: null,
            display_name: 'VerifiedPro',
          },
          {
            id: 304,
            email: 'legacy@external-org.org',
            google_sub: null,
            password_hash: null,
            display_name: 'LegacyExternal',
          },
          {
            id: 305,
            email: 'victim@gmail.com',
            google_sub: null,
            password_hash: 'scrypt$16384$8$1$abcdefghijklmnop$' + 'a'.repeat(86),
            display_name: 'Hijacker',
          },
          {
            id: 308,
            email: 'dup-exhausted@gmail.com',
            google_sub: null,
            password_hash: null,
            display_name: 'DupExhausted',
          },
          {
            id: 309,
            email: 'stale-link@gmail.com',
            google_sub: null,
            password_hash: null,
            display_name: 'StaleLink',
          },
        ];
      let forceIsolateDupCount = 0;
      let staleEmailOnGoogleLinkId: number | null = null;
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('SELECT') && sql.includes('WHERE id = ? AND email = ?')) {
              const row = userRows.find((u) => u.id === params[0] && u.email === params[1]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('WHERE google_sub = ?')) {
              const row = userRows.find((u) => u.google_sub === params[0]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('WHERE email = ?')) {
              const row = userRows.find((u) => u.email === params[0]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('UPDATE users') && sql.includes('WHERE id = ? AND google_sub IS NULL AND email = ?')) {
              if (forceIsolateDupCount > 0) {
                forceIsolateDupCount -= 1;
                const dupErr = Object.assign(new Error('Duplicate email'), {
                  code: 'ER_DUP_ENTRY',
                  errno: 1062,
                });
                throw dupErr;
              }
              const [isolatedEmail, id, expectedEmail] = params as [string, number, string];
              if (userRows.some((u) => u.email === isolatedEmail && u.id !== id)) {
                const dupErr = Object.assign(new Error('Duplicate email'), {
                  code: 'ER_DUP_ENTRY',
                  errno: 1062,
                });
                throw dupErr;
              }
              const row = userRows.find(
                (u) => u.id === id && u.google_sub === null && u.email === expectedEmail
              );
              if (row) {
                row.email = isolatedEmail;
                return [{ affectedRows: 1 }];
              }
              return [{ affectedRows: 0 }];
            }
            if (
              sql.includes('UPDATE users') &&
              sql.includes('WHERE id = ? AND email = ? AND google_sub IS NULL')
            ) {
              const [sub, nextName, id, expectedEmail] = params as [string, string, number, string];
              const row = userRows.find((u) => u.id === id);
              if (row && staleEmailOnGoogleLinkId === id) {
                row.email = 'changed-concurrently@gmail.com';
              }
              if (row && row.google_sub === null && row.email === expectedEmail) {
                row.google_sub = sub;
                row.display_name = nextName;
                return [{ affectedRows: 1 }];
              }
              return [{ affectedRows: 0 }];
            }
            if (sql.includes('UPDATE users') && sql.includes('WHERE id = ? AND google_sub = ?')) {
              const [nextEmail, nextName, id, sub] = params as [string, string, number, string];
              const row = userRows.find((u) => u.id === id && u.google_sub === sub);
              if (row) {
                row.email = nextEmail;
                row.display_name = nextName;
                return [{ affectedRows: 1 }];
              }
              return [{ affectedRows: 0 }];
            }
            if (sql.includes('INSERT INTO users')) {
              const [email, sub, name] = params as [string, string, string];
              const newRow = {
                id: 300 + userRows.length + 1,
                email,
                google_sub: sub,
                password_hash: null,
                display_name: name,
              };
              userRows.push(newRow);
              return [{ insertId: newRow.id }];
            }
            return [[]];
          },
        }),
      }));
      const { default: oauthLogin } = await import('../auth/login');
      const { default: meEndpoint } = await import('../auth/me');
      const noToken = createMockResponse();
      await oauthLogin(createJsonPostReq({ email: 'verified@gmail.com', displayName: 'Fake' }, '198.51.105.2'), noToken.res);
      expect(noToken.getStatus()).toBe(401);

      let tokenInfoPayload: Record<string, unknown> = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-303',
        email: 'verified@gmail.com',
        email_verified: 'true',
        name: 'VerifiedPro',
      };
      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify(tokenInfoPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      ) as unknown as typeof fetch;

      // Authoritative Gmail WITH active-session ownership proof links legacy row atomically and preserves display_name
      const ownerCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        303,
        'verified@gmail.com'
      ).split(';')[0];
      const preservedOAuth = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-ok' }, '198.51.105.3', ownerCookie), preservedOAuth.res);
      expect(preservedOAuth.getStatus()).toBe(200);
      expect(userRows[0].google_sub).toBe('google-sub-303');
      expect(userRows[0].display_name).toBe('VerifiedPro');

      // Authoritative Google login WITHOUT session ownership proof isolates unverified prior registrant credentials & session,
      // even when an initial isolation attempt encounters ER_DUP_ENTRY on users.email
      const priorSquatterCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        305,
        'victim@gmail.com'
      ).split(';')[0];
      forceIsolateDupCount = 1;
      tokenInfoPayload = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-victim',
        email: 'victim@gmail.com',
        email_verified: 'true',
        name: 'RealVictim',
      };
      const isolatedVictimRes = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-victim' }, '198.51.105.301'), isolatedVictimRes.res);
      expect(forceIsolateDupCount).toBe(0);
      expect(isolatedVictimRes.getStatus()).toBe(200);
      expect(isolatedVictimRes.getJson()).toMatchObject({
        ok: true,
        user: { email: 'victim@gmail.com', displayName: 'RealVictim' },
      });
      const verifiedVictimId = isolatedVictimRes.getJson().user.id;
      expect(verifiedVictimId).not.toBe(305);
      expect(userRows.find((u) => u.id === 305)?.email).toMatch(
        /^legacy\+305\.[0-9a-f]{16}@isolated\.invalid$/
      );
      expect(userRows.find((u) => u.id === 305)?.google_sub).toBeNull();
      expect(userRows.find((u) => u.id === verifiedVictimId)?.password_hash).toBeNull();

      // Persistent ER_DUP_ENTRY during isolation returns clean 409 conflict instead of leaking a 500 server error
      forceIsolateDupCount = 3;
      tokenInfoPayload = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-dup-exhausted',
        email: 'dup-exhausted@gmail.com',
        email_verified: 'true',
        name: 'DupUser',
      };
      const dupExhaustedRes = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-dup-exhausted' }, '198.51.105.304'), dupExhaustedRes.res);
      expect(forceIsolateDupCount).toBe(0);
      expect(dupExhaustedRes.getStatus()).toBe(409);

      // Google linking rejects stale email when row.email mutated concurrently after initial lookup
      const staleLinkCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        309,
        'stale-link@gmail.com'
      ).split(';')[0];
      staleEmailOnGoogleLinkId = 309;
      tokenInfoPayload = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-stale',
        email: 'stale-link@gmail.com',
        email_verified: 'true',
        name: 'StaleUser',
      };
      const staleLinkRes = createMockResponse();
      await oauthLogin(
        createJsonPostReq({ idToken: 'jwt-stale' }, '198.51.105.305', staleLinkCookie),
        staleLinkRes.res
      );
      expect(staleLinkRes.getStatus()).toBe(409);
      expect(userRows.find((u) => u.id === 309)?.google_sub).toBeNull();
      staleEmailOnGoogleLinkId = null;

      // Prior registrant cannot read verified Google user's session via stale 30-day cookie
      const squatterMeRes = createMockResponse();
      await meEndpoint(
        {
          method: 'GET',
          headers: { host: 'localhost:5173', cookie: priorSquatterCookie },
          socket: { remoteAddress: '198.51.105.302' },
        } as unknown as IncomingMessage,
        squatterMeRes.res
      );
      expect(squatterMeRes.getJson()).toMatchObject({ ok: true, user: null });
      expect(String(squatterMeRes.getHeaders()['set-cookie'])).toContain('Max-Age=0');

      // Prior registrant's password cannot log into verified victim@gmail.com row
      const squatterPwRes = createMockResponse();
      await oauthLogin(
        createJsonPostReq({ mode: 'login', email: 'victim@gmail.com', password: 'wrong-or-prior-password' }, '198.51.105.303'),
        squatterPwRes.res
      );
      expect(squatterPwRes.getStatus()).toBe(401);

      // Non-authoritative consumer Google identity linking to existing email-keyed row requires ownership proof
      tokenInfoPayload = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-untrusted',
        email: 'legacy@external-org.org',
        email_verified: 'true',
        name: 'ExternalClaimer',
      };
      const blockedNonAuth = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-untrusted' }, '198.51.105.31'), blockedNonAuth.res);
      expect(blockedNonAuth.getStatus()).toBe(403);
      expect(userRows[1].google_sub).toBeNull();

      // Explicit replacement displayName on linked OAuth updates display_name without touching other fields
      tokenInfoPayload = {
        aud: 'client-123.apps.googleusercontent.com',
        sub: 'google-sub-303',
        email: 'verified@gmail.com',
        email_verified: 'true',
        name: 'VerifiedPro',
      };
      const validOAuth = createMockResponse();
      await oauthLogin(createJsonPostReq({ idToken: 'jwt-ok', displayName: 'CustomAce' }, '198.51.105.30'), validOAuth.res);
      expect(validOAuth.getStatus()).toBe(200);
      expect(userRows[0].display_name).toBe('CustomAce');

      // Zero-OAuth keeps existing display_name without overwrite
      delete process.env.GOOGLE_CLIENT_ID;
      executedQueries.length = 0;
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('SELECT id, email') && sql.includes('FROM users')) {
              return [[{ id: 404, email: 'nick@gmail.com', google_sub: null, password_hash: null, display_name: 'OriginalOwner' }]];
            }
            return [[]];
          },
        }),
      }));
      const { default: nickLogin } = await import('../auth/login');
      const nickRes = createMockResponse();
      await nickLogin(createJsonPostReq({ email: 'nick@gmail.com', displayName: 'AttemptOverwrite' }, '198.51.105.4'), nickRes.res);
      expect(nickRes.getStatus()).toBe(200);
      const insertSql = executedQueries.find((q) => q.sql.includes('INSERT INTO users'))?.sql ?? '';
      expect(insertSql).not.toContain('display_name = VALUES(display_name)');
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClient;
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('executes full Google OAuth 2.0 Authorization Code + PKCE flow cleanly with CSRF state & Workspace emails', async () => {
    const prevClientId = process.env.GOOGLE_CLIENT_ID;
    const prevClientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
    const prevFetch = globalThis.fetch;

    try {
      vi.resetModules();
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GOOGLE_REDIRECT_URI;

      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
        getPool: async () => ({ async execute() { return [[]]; } }),
      }));

      const { default: meDisabled } = await import('../auth/me');
      const meOffRes = createMockResponse();
      await meDisabled(
        { method: 'GET', headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.108.1' } } as unknown as IncomingMessage,
        meOffRes.res
      );
      expect(meOffRes.getJson()).toMatchObject({
        ok: true,
        user: null,
        oauthProviders: { google: false },
      });

      const { default: googleStartOff } = await import('../auth/google');
      const startOffRes = createMockResponse();
      await googleStartOff(
        { method: 'GET', headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.108.2' } } as unknown as IncomingMessage,
        startOffRes.res
      );
      expect(startOffRes.getStatus()).toBe(302);
      expect(startOffRes.getHeaders().location).toBe('/?authError=oauth_not_configured');

      // Enable OAuth 2.0 client ID & secret
      process.env.GOOGLE_CLIENT_ID = 'oauth2-client.apps.googleusercontent.com';
      process.env.GOOGLE_CLIENT_SECRET = 'oauth2-secret-value';

      const executedQueries: Array<{ sql: string; params: unknown[] }> = [];
      const userRows: Array<{
        id: number;
        email: string;
        google_sub: string | null;
        display_name: string;
      }> = [];
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            executedQueries.push({ sql, params });
            if (sql.includes('WHERE google_sub = ?')) {
              const row = userRows.find((u) => u.google_sub === params[0]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('WHERE email = ?')) {
              const row = userRows.find((u) => u.email === params[0]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('UPDATE users') && sql.includes('WHERE id = ? AND google_sub IS NULL')) {
              const [sub, nextName, id] = params as [string, string, number];
              const row = userRows.find((u) => u.id === id && u.google_sub === null);
              if (row) {
                row.google_sub = sub;
                row.display_name = nextName;
                return [{ affectedRows: 1 }];
              }
              return [{ affectedRows: 0 }];
            }
            if (sql.includes('UPDATE users') && sql.includes('WHERE id = ? AND google_sub = ?')) {
              const [nextEmail, nextName, id, sub] = params as [string, string, number, string];
              const row = userRows.find((u) => u.id === id && u.google_sub === sub);
              if (row) {
                row.email = nextEmail;
                row.display_name = nextName;
                return [{ affectedRows: 1 }];
              }
              return [{ affectedRows: 0 }];
            }
            if (sql.includes('INSERT INTO users')) {
              const [email, sub, name] = params as [string, string, string];
              const newRow = {
                id: 909 + userRows.length,
                email,
                google_sub: sub,
                display_name: name,
              };
              userRows.push(newRow);
              return [{ insertId: newRow.id }];
            }
            return [[]];
          },
        }),
      }));

      const { default: meEnabled } = await import('../auth/me');
      const meOnRes = createMockResponse();
      await meEnabled(
        { method: 'GET', headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.108.3' } } as unknown as IncomingMessage,
        meOnRes.res
      );
      expect(meOnRes.getJson()).toMatchObject({
        ok: true,
        oauthProviders: { google: true },
      });

      const { default: googleStart } = await import('../auth/google');
      const { default: googleCallback } = await import('../auth/google/callback');

      // When GOOGLE_REDIRECT_URI is configured on another host, /api/auth/google canonicalizes BEFORE issuing state cookie
      process.env.GOOGLE_REDIRECT_URI = 'https://2048-online-leaderboard.vercel.app/api/auth/google/callback';
      const canonicalRes = createMockResponse();
      await googleStart(
        {
          method: 'GET',
          url: '/api/auth/google',
          headers: { host: 'preview-branch.vercel.app', 'x-forwarded-proto': 'https' },
          socket: { remoteAddress: '198.51.108.40' },
        } as unknown as IncomingMessage,
        canonicalRes.res
      );
      expect(canonicalRes.getStatus()).toBe(302);
      expect(canonicalRes.getHeaders().location).toBe(
        'https://2048-online-leaderboard.vercel.app/api/auth/google'
      );
      expect(canonicalRes.getHeaders()['set-cookie']).toBeUndefined();
      delete process.env.GOOGLE_REDIRECT_URI;

      // Rejects spoofed Host header on /api/auth/google
      const badHostRes = createMockResponse();
      await googleStart(
        {
          method: 'GET',
          headers: { host: 'evil.com@2048-online-leaderboard.vercel.app' },
          socket: { remoteAddress: '198.51.108.4' },
        } as unknown as IncomingMessage,
        badHostRes.res
      );
      expect(badHostRes.getStatus()).toBe(400);

      // Start valid PKCE OAuth request
      const startRes = createMockResponse();
      await googleStart(
        {
          method: 'GET',
          url: '/api/auth/google',
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.108.5' },
        } as unknown as IncomingMessage,
        startRes.res
      );
      expect(startRes.getStatus()).toBe(302);
      const authUrl = new URL(String(startRes.getHeaders().location));
      expect(`${authUrl.origin}${authUrl.pathname}`).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth'
      );
      expect(authUrl.searchParams.get('client_id')).toBe('oauth2-client.apps.googleusercontent.com');
      expect(authUrl.searchParams.get('redirect_uri')).toBe(
        'http://localhost:5173/api/auth/google/callback'
      );
      expect(authUrl.searchParams.get('response_type')).toBe('code');
      expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
      const state = authUrl.searchParams.get('state')!;
      const codeChallenge = authUrl.searchParams.get('code_challenge')!;
      expect(state.length).toBeGreaterThan(16);
      expect(codeChallenge.length).toBeGreaterThan(30);

      const rawStateCookie = String(startRes.getHeaders()['set-cookie']);
      expect(rawStateCookie).toContain('HttpOnly');
      expect(rawStateCookie).toContain('Path=/api/auth/google/callback');
      const stateCookiePair = rawStateCookie.split(';')[0];

      // Callback rejects CSRF state mismatch WITHOUT clearing the active OAuth state cookie
      const mismatchRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: '/api/auth/google/callback?code=auth-code-1&state=wrong-state-value-123456',
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.6' },
        } as unknown as IncomingMessage,
        mismatchRes.res
      );
      expect(mismatchRes.getStatus()).toBe(302);
      expect(mismatchRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(mismatchRes.getHeaders()['set-cookie']).toBeUndefined();

      // Unmatched provider error callback also MUST NOT clear active state cookie
      const unmatchedErrRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: '/api/auth/google/callback?error=access_denied&state=other-tab-state-999999',
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.61' },
        } as unknown as IncomingMessage,
        unmatchedErrRes.res
      );
      expect(unmatchedErrRes.getStatus()).toBe(302);
      expect(unmatchedErrRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(unmatchedErrRes.getHeaders()['set-cookie']).toBeUndefined();

      // Matched provider error clears the active state cookie and reports access_denied
      const cancelRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.7' },
        } as unknown as IncomingMessage,
        cancelRes.res
      );
      expect(cancelRes.getStatus()).toBe(302);
      expect(cancelRes.getHeaders().location).toBe('/?authError=access_denied');
      expect(String(cancelRes.getHeaders()['set-cookie'])).toContain('Max-Age=0');

      // Callback rejects unverified email claim in id_token
      const makeMockJwt = (claims: Record<string, unknown>) =>
        `e30.${Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')}.sig`;

      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              sub: 'sub-alice-909',
              email: 'alice@acme-corp.io',
              email_verified: false,
              hd: 'acme-corp.io',
              name: 'Alice Corp',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      const unverifiedRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?code=code-unverified&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.8' },
        } as unknown as IncomingMessage,
        unverifiedRes.res
      );
      expect(unverifiedRes.getStatus()).toBe(302);
      expect(unverifiedRes.getHeaders().location).toBe('/?authError=email_not_verified');

      // Valid PKCE exchange with authoritative Workspace identity verifies challenge, persists google_sub, and issues cookie
      let capturedTokenForm = '';
      globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
        capturedTokenForm = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              sub: 'sub-alice-909',
              email: "o'connor@acme-corp.io",
              email_verified: true,
              hd: 'acme-corp.io',
              name: 'Alice Corp',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as unknown as typeof fetch;

      const okRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?code=valid-auth-code&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.9' },
        } as unknown as IncomingMessage,
        okRes.res
      );

      expect(okRes.getStatus()).toBe(302);
      expect(okRes.getHeaders().location).toBe('/');
      const tokenParams = new URLSearchParams(capturedTokenForm);
      expect(tokenParams.get('code')).toBe('valid-auth-code');
      expect(tokenParams.get('client_secret')).toBe('oauth2-secret-value');
      const codeVerifier = tokenParams.get('code_verifier')!;
      expect(crypto.createHash('sha256').update(codeVerifier).digest('base64url')).toBe(
        codeChallenge
      );

      expect(userRows[0]).toMatchObject({
        id: 909,
        email: "o'connor@acme-corp.io",
        google_sub: 'sub-alice-909',
        display_name: 'Alice Corp',
      });

      const setCookies = okRes.getHeaders()['set-cookie'] as string[];
      expect(Array.isArray(setCookies)).toBe(true);
      const sessionCookie = setCookies.find((c) => c.startsWith('game2048_session='))!;
      expect(sessionCookie).toContain('HttpOnly');
      expect(setCookies.some((c) => c.includes('game2048_oauth_state=') && c.includes('Max-Age=0'))).toBe(
        true
      );

      const { getSessionFromRequest: verifyCookie } = await import('./auth');
      const verifiedSession = verifyCookie({
        headers: { cookie: sessionCookie.split(';')[0] },
      } as unknown as IncomingMessage);
      expect(verifiedSession?.userId).toBe(909);
      expect(verifiedSession?.email).toBe("o'connor@acme-corp.io");

      // Re-login via userinfo fallback after Workspace email change looks up by google_sub & updates email on same user ID
      globalThis.fetch = vi.fn().mockImplementation(async (url) => {
        if (String(url).includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'access-tok-1' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            sub: 'sub-alice-909',
            email: 'alice.renamed@acme-corp.io',
            email_verified: true,
            hd: 'acme-corp.io',
            name: 'ChangedNameIgnored',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as unknown as typeof fetch;

      const renameRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?code=rename-code&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.10' },
        } as unknown as IncomingMessage,
        renameRes.res
      );
      expect(renameRes.getStatus()).toBe(302);
      expect(renameRes.getHeaders().location).toBe('/');
      expect(userRows).toHaveLength(1);
      expect(userRows[0]).toMatchObject({
        id: 909,
        email: 'alice.renamed@acme-corp.io',
        google_sub: 'sub-alice-909',
        display_name: 'Alice Corp',
      });

      // Blocks non-authoritative consumer account from silently taking over an unlinked email-keyed row
      userRows.push({
        id: 950,
        email: 'legacy@otherdomain.org',
        google_sub: null,
        display_name: 'ExistingOther',
      });
      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              sub: 'sub-consumer-untrusted',
              email: 'legacy@otherdomain.org',
              email_verified: true,
              name: 'Hijacker',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      const linkBlockedRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?code=untrusted-link&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.11' },
        } as unknown as IncomingMessage,
        linkBlockedRes.res
      );
      expect(linkBlockedRes.getStatus()).toBe(302);
      expect(linkBlockedRes.getHeaders().location).toBe('/?authError=ownership_proof_required');
      expect(userRows.find((u) => u.id === 950)?.google_sub).toBeNull();
    } finally {
      globalThis.fetch = prevFetch;
      if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevClientId;
      if (prevClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
      else process.env.GOOGLE_CLIENT_SECRET = prevClientSecret;
      if (prevRedirect === undefined) delete process.env.GOOGLE_REDIRECT_URI;
      else process.env.GOOGLE_REDIRECT_URI = prevRedirect;
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('migrates users.google_sub with separate single-operation ALTER TABLE DDLs safe for TiDB Serverless', async () => {
    const prevHost = process.env.DB_HOST;
    const prevUser = process.env.DB_USER;
    const prevPass = process.env.DB_PASSWORD;
    const prevName = process.env.DB_NAME;
    const prevAuto = process.env.DB_AUTO_MIGRATE;
    const globalForDb = globalThis as {
      __game2048Pool?: unknown;
      __game2048SchemaReady?: Promise<void>;
      __game2048SchemaVersion?: number;
    };

    try {
      process.env.DB_HOST = 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com';
      process.env.DB_USER = 'tester';
      process.env.DB_PASSWORD = 'pw';
      process.env.DB_NAME = 'game2048';
      delete process.env.DB_AUTO_MIGRATE;

      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;

      const ddls: string[] = [];
      let hasGoogleSubCol = false;
      let hasGoogleSubIdx = false;
      let hasPasswordHashCol = false;

      vi.resetModules();
      vi.doMock('mysql2/promise', () => ({
        default: {
          createPool: () => ({
            async query(sql: string) {
              const clean = sql.replace(/\s+/g, ' ').trim();
              if (clean.includes('information_schema.tables')) {
                return [[{ table_count: 7 }]];
              }
              if (clean.includes("column_name) = 'google_sub'")) {
                return [[{ col_count: hasGoogleSubCol ? 1 : 0 }]];
              }
              if (clean.includes('information_schema.statistics')) {
                return [[{ idx_count: hasGoogleSubIdx ? 1 : 0 }]];
              }
              if (clean.includes("column_name) = 'password_hash'")) {
                return [[{ col_count: hasPasswordHashCol ? 1 : 0 }]];
              }
              if (clean.startsWith('ALTER TABLE users')) {
                ddls.push(clean);
                if (clean.includes('ADD COLUMN google_sub')) {
                  if (clean.includes('ADD UNIQUE')) {
                    throw new Error('Unsupported multi schema change');
                  }
                  hasGoogleSubCol = true;
                }
                if (clean.includes('ADD UNIQUE KEY')) {
                  hasGoogleSubIdx = true;
                }
                if (clean.includes('ADD COLUMN password_hash')) {
                  hasPasswordHashCol = true;
                }
                return [{}];
              }
              return [[]];
            },
          }),
        },
      }));

      const { getPool } = await import('./db');
      await getPool();

      expect(ddls).toEqual([
        'ALTER TABLE users ADD COLUMN google_sub VARCHAR(255) NULL',
        'ALTER TABLE users ADD UNIQUE KEY uq_users_google_sub (google_sub)',
        'ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL',
      ]);
    } finally {
      delete globalForDb.__game2048Pool;
      delete globalForDb.__game2048SchemaReady;
      delete globalForDb.__game2048SchemaVersion;
      if (prevHost === undefined) delete process.env.DB_HOST;
      else process.env.DB_HOST = prevHost;
      if (prevUser === undefined) delete process.env.DB_USER;
      else process.env.DB_USER = prevUser;
      if (prevPass === undefined) delete process.env.DB_PASSWORD;
      else process.env.DB_PASSWORD = prevPass;
      if (prevName === undefined) delete process.env.DB_NAME;
      else process.env.DB_NAME = prevName;
      if (prevAuto === undefined) delete process.env.DB_AUTO_MIGRATE;
      else process.env.DB_AUTO_MIGRATE = prevAuto;
      vi.doUnmock('mysql2/promise');
      vi.resetModules();
    }
  });

  it('supports Email + Password Sign Up and Log In alongside Google OAuth while preventing account hijacking', async () => {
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
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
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
              const [passwordHash, nextName, id, expectedEmail] = params as [
                string,
                string,
                number,
                string,
              ];
              const target = rows.find((r) => r.id === id);
              if (target && simulateStaleEmailPasswordAttach) {
                target.email = 'stale-mutated@gmail.com';
              }
              if (
                !target ||
                target.email !== expectedEmail ||
                target.password_hash !== null ||
                target.google_sub !== null
              ) {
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

      // Short password rejected on Sign Up
      const weakRes = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'signup', email: 'newuser@company.io', password: '123', displayName: 'NewPro' },
          '198.51.110.1'
        ),
        weakRes.res
      );
      expect(weakRes.getStatus()).toBe(400);

      // Valid Sign Up with non-Gmail custom domain creates hashed account and sets session cookie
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
        user: { email: "o'connor@company.io", displayName: 'CustomDomainPro' },
      });
      const created = rows.find((r) => r.email === "o'connor@company.io")!;
      expect(created.password_hash).toMatch(/^scrypt\$/);

      // Duplicate signup cannot hijack passworded, Google-only, or unlinked legacy accounts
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

      // Concurrent password attachment conflict returns 409 when affectedRows === 0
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

      // Stale email selection during password attachment is also rejected via WHERE ... AND email = ?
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

      // Owner holding active legacy session attaches password successfully when affectedRows === 1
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

      // Log In succeeds with right password and fails generically on wrong password or Google-only account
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

      const loginGoogleOnly = createMockResponse();
      await loginHandler(
        createJsonPostReq(
          { mode: 'login', email: 'googleonly@gmail.com', password: 'some-password-123' },
          '198.51.110.6'
        ),
        loginGoogleOnly.res
      );
      expect(loginGoogleOnly.getStatus()).toBe(401);

      // Legacy passwordless fallback cannot bypass a password-protected account OR a concurrent password attachment race even when OAuth is off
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
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error { },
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

      // Password attached while fetchUserBestScores is in flight inside sendSignedInUser MUST NOT issue a session
      simulatePasswordAttachDuringBestScores = true;
      const midflightRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'midflight-race@gmail.com' }, '198.51.110.81'),
        midflightRes.res
      );
      expect(midflightRes.getStatus()).toBe(401);
      expect(midflightRes.getHeaders()['set-cookie']).toBeUndefined();

      // Unlinked passwordless legacy handle (password_hash = null && google_sub = null) still signs in cleanly when OAuth is off
      const legacyOkRes = createMockResponse();
      await localHandler(
        createJsonPostReq({ email: 'truly-legacy@gmail.com' }, '198.51.110.9'),
        legacyOkRes.res
      );
      expect(legacyOkRes.getStatus()).toBe(200);
      const legacyIssuedCookie = String(legacyOkRes.getHeaders()['set-cookie']).split(';')[0];
      expect(String(legacyOkRes.getHeaders()['set-cookie'])).toContain('HttpOnly');

      // Once a password is later attached to that legacy row, the previously issued legacy session cookie is rejected everywhere
      const legacyRow = rows.find((r) => r.id === 207)!;
      legacyRow.password_hash = created.password_hash;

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
      expect(String(invalidatedProfile.getHeaders()['set-cookie'])).toContain('Max-Age=0');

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
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });
});
