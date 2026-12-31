// @vitest-environment node
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import { buildSessionCookie } from './auth';
import { createJsonPostReq, createMockResponse } from './testHelpers';

describe('Google OAuth 2.0 PKCE Flow & Unverified Row Isolation', () => {
  it('enforces ownership proof, quarantine isolation with ER_DUP_ENTRY retries, and stale-email protection in upsertVerifiedGoogleUser', async () => {
    const prevGoogleClient = process.env.GOOGLE_CLIENT_ID;
    const prevFetch = globalThis.fetch;

    try {
      process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';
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
        DatabaseNotConfiguredError: class extends Error {},
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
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
                throw Object.assign(new Error('Duplicate email'), {
                  code: 'ER_DUP_ENTRY',
                  errno: 1062,
                });
              }
              const [isolatedEmail, id, expectedEmail] = params as [string, number, string];
              if (userRows.some((u) => u.email === isolatedEmail && u.id !== id)) {
                throw Object.assign(new Error('Duplicate email'), {
                  code: 'ER_DUP_ENTRY',
                  errno: 1062,
                });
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

      const { upsertVerifiedGoogleUser } = await import('./googleOAuth');
      const { default: loginEndpoint } = await import('../auth/login');
      const { default: meEndpoint } = await import('../auth/me');

      // 1. Authenticated session owner links Google sub in-place preserving display_name
      const linked = await upsertVerifiedGoogleUser(
        {
          sub: 'google-sub-303',
          email: 'verified@gmail.com',
          name: 'DifferentNameIgnored',
          isAuthoritative: true,
        },
        { authenticatedUserId: 303, authenticatedEmail: 'verified@gmail.com' }
      );
      expect(linked).toMatchObject({
        ok: true,
        user: { id: 303, email: 'verified@gmail.com', display_name: 'VerifiedPro' },
      });
      expect(userRows[0].google_sub).toBe('google-sub-303');

      // 2. Authoritative Google login without session proof quarantines squatter & recovers from ER_DUP_ENTRY retries
      const priorSquatterCookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        305,
        'victim@gmail.com'
      ).split(';')[0];
      forceIsolateDupCount = 1;
      const isolated = await upsertVerifiedGoogleUser({
        sub: 'google-sub-victim',
        email: 'victim@gmail.com',
        name: 'RealVictim',
        isAuthoritative: true,
      });
      expect(forceIsolateDupCount).toBe(0);
      expect(isolated.ok).toBe(true);
      if (!isolated.ok) throw new Error('expected isolation success');
      expect(isolated.user.id).not.toBe(305);
      expect(isolated.user.display_name).toBe('RealVictim');
      expect(userRows.find((u) => u.id === 305)?.email).toMatch(
        /^legacy\+305\.[0-9a-f]{16}@isolated\.invalid$/
      );
      expect(userRows.find((u) => u.id === 305)?.google_sub).toBeNull();
      expect(userRows.find((u) => u.id === isolated.user.id)?.password_hash).toBeNull();

      // Prior registrant's 30-day session cookie & password cannot access verified victim account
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

      const squatterPwRes = createMockResponse();
      await loginEndpoint(
        createJsonPostReq(
          { mode: 'login', email: 'victim@gmail.com', password: 'wrong-or-prior-password' },
          '198.51.105.303'
        ),
        squatterPwRes.res
      );
      expect(squatterPwRes.getStatus()).toBe(401);

      // 3. Exhausted ER_DUP_ENTRY retries return clean oauth_account_conflict instead of escaping
      forceIsolateDupCount = 3;
      const exhausted = await upsertVerifiedGoogleUser({
        sub: 'google-sub-dup-exhausted',
        email: 'dup-exhausted@gmail.com',
        name: 'DupUser',
        isAuthoritative: true,
      });
      expect(forceIsolateDupCount).toBe(0);
      expect(exhausted).toEqual({ ok: false, code: 'oauth_account_conflict' });

      // 4. Stale email concurrent mutation during authenticated link returns oauth_account_conflict
      staleEmailOnGoogleLinkId = 309;
      const staleRes = await upsertVerifiedGoogleUser(
        {
          sub: 'google-sub-stale',
          email: 'stale-link@gmail.com',
          name: 'StaleUser',
          isAuthoritative: true,
        },
        { authenticatedUserId: 309, authenticatedEmail: 'stale-link@gmail.com' }
      );
      expect(staleRes).toEqual({ ok: false, code: 'oauth_account_conflict' });
      expect(userRows.find((u) => u.id === 309)?.google_sub).toBeNull();
      staleEmailOnGoogleLinkId = null;

      // 5. Non-authoritative consumer account requires ownership proof
      const blockedNonAuth = await upsertVerifiedGoogleUser({
        sub: 'google-sub-untrusted',
        email: 'legacy@external-org.org',
        name: 'ExternalClaimer',
        isAuthoritative: false,
      });
      expect(blockedNonAuth).toEqual({ ok: false, code: 'ownership_proof_required' });
      expect(userRows[1].google_sub).toBeNull();

      // 6. Explicit replacement displayName updates existing google_sub row
      const renamed = await upsertVerifiedGoogleUser(
        {
          sub: 'google-sub-303',
          email: 'verified@gmail.com',
          name: 'VerifiedPro',
          isAuthoritative: true,
        },
        { explicitDisplayName: 'CustomAce' }
      );
      expect(renamed).toMatchObject({
        ok: true,
        user: { id: 303, display_name: 'CustomAce' },
      });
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
        DatabaseNotConfiguredError: class extends Error {},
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

      process.env.GOOGLE_CLIENT_ID = 'oauth2-client.apps.googleusercontent.com';
      process.env.GOOGLE_CLIENT_SECRET = 'oauth2-secret-value';

      const userRows: Array<{
        id: number;
        email: string;
        google_sub: string | null;
        display_name: string;
      }> = [];
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: class extends Error {},
        getPool: async () => ({
          async execute(sql: string, params: unknown[] = []) {
            if (sql.includes('WHERE google_sub = ?')) {
              const row = userRows.find((u) => u.google_sub === params[0]);
              return [row ? [{ ...row }] : []];
            }
            if (sql.includes('WHERE email = ?')) {
              const row = userRows.find((u) => u.email === params[0]);
              return [row ? [{ ...row }] : []];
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

      // Canonicalizes host before issuing state cookie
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

      // Rejects spoofed Host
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

      // Start valid PKCE request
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
      const state = authUrl.searchParams.get('state')!;
      const nonce = authUrl.searchParams.get('nonce')!;
      const codeChallenge = authUrl.searchParams.get('code_challenge')!;
      expect(nonce).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
      const rawStateCookie = String(startRes.getHeaders()['set-cookie']);
      expect(rawStateCookie).toContain('HttpOnly');
      expect(rawStateCookie).toContain('Path=/api/auth/google/callback');
      const stateCookiePair = rawStateCookie.split(';')[0];

      // Mismatch + unmatched provider error do NOT clear active state cookie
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
      expect(mismatchRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(mismatchRes.getHeaders()['set-cookie']).toBeUndefined();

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
      expect(unmatchedErrRes.getHeaders().location).toBe('/?authError=invalid_oauth_state');
      expect(unmatchedErrRes.getHeaders()['set-cookie']).toBeUndefined();

      // Matched provider error clears active cookie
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
      expect(cancelRes.getHeaders().location).toBe('/?authError=access_denied');
      expect(String(cancelRes.getHeaders()['set-cookie'])).toContain('Max-Age=0');

      const makeMockJwt = (claims: Record<string, unknown>) =>
        `e30.${Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')}.sig`;

      // Unverified email & mismatched OIDC nonce rejected
      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              nonce: 'wrong-nonce-value-should-fail',
              sub: 'sub-alice-909',
              email: 'alice@acme-corp.io',
              email_verified: true,
              hd: 'acme-corp.io',
              name: 'Alice Corp',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      const badNonceRes = createMockResponse();
      await googleCallback(
        {
          method: 'GET',
          url: `/api/auth/google/callback?code=code-bad-nonce&state=${encodeURIComponent(state)}`,
          headers: { host: 'localhost:5173', cookie: stateCookiePair },
          socket: { remoteAddress: '198.51.108.81' },
        } as unknown as IncomingMessage,
        badNonceRes.res
      );
      expect(badNonceRes.getHeaders().location).toBe('/?authError=email_not_verified');

      // Unverified email rejected
      globalThis.fetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              nonce,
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
      expect(unverifiedRes.getHeaders().location).toBe('/?authError=email_not_verified');

      // Valid Workspace PKCE exchange
      let capturedTokenForm = '';
      globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
        capturedTokenForm = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            id_token: makeMockJwt({
              iss: 'https://accounts.google.com',
              aud: 'oauth2-client.apps.googleusercontent.com',
              exp: Math.floor(Date.now() / 1000) + 300,
              nonce,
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
      expect(
        crypto.createHash('sha256').update(tokenParams.get('code_verifier')!).digest('base64url')
      ).toBe(codeChallenge);
      expect(userRows[0]).toMatchObject({
        id: 909,
        email: "o'connor@acme-corp.io",
        google_sub: 'sub-alice-909',
        display_name: 'Alice Corp',
      });

      const setCookies = okRes.getHeaders()['set-cookie'] as string[];
      const sessionCookie = setCookies.find((c) => c.startsWith('game2048_session='))!;
      const { getSessionFromRequest: verifyCookie } = await import('./auth');
      const verifiedSession = verifyCookie({
        headers: { cookie: sessionCookie.split(';')[0] },
      } as unknown as IncomingMessage);
      expect(verifiedSession?.userId).toBe(909);

      // Re-login after Workspace email rename keeps userId=909 & updates email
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
      expect(renameRes.getHeaders().location).toBe('/');
      expect(userRows[0].email).toBe('alice.renamed@acme-corp.io');

      // Blocks non-authoritative consumer account takeover in PKCE callback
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
              nonce,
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
});
