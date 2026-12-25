import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildSessionCookie,
  getSessionFromRequest,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
} from './auth';
import {
  readJsonBody,
  requireJsonContentType,
  verifySameOrigin,
} from './http';
import { enforceRateLimit, getClientIp } from './rateLimit';

function createMockResponse() {
  const headers: Record<string, string | string[]> = {};
  let body = '';
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string | string[]) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
    },
  } as unknown as ServerResponse;

  return {
    res,
    getStatus: () => res.statusCode,
    getHeaders: () => headers,
    getJson: () => (body ? JSON.parse(body) : null),
  };
}

describe('Defensive Security Hardening', () => {
  it('blocks SQL injection payloads in Gmail validation', () => {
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
  });

  it('rejects tampered, forged, expired, or non-gmail session cookies', () => {
    const fakeReq = {
      headers: { host: 'localhost:5173' },
    } as unknown as IncomingMessage;

    const validCookie = buildSessionCookie(fakeReq, 42, 'player@gmail.com').split(';')[0];
    const tokenValue = validCookie.split('=')[1];
    const [encodedPayload, sig] = tokenValue.split('.');

    // Valid cookie passes
    const validReq = { headers: { cookie: validCookie } } as unknown as IncomingMessage;
    expect(getSessionFromRequest(validReq)?.userId).toBe(42);

    // 1. Tamper payload (change userId 42 -> 1) keeping original signature
    const tamperedPayload = Buffer.from(
      JSON.stringify({ userId: 1, email: 'player@gmail.com', exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString('base64url');
    const tamperedReq = {
      headers: { cookie: `game2048_session=${tamperedPayload}.${sig}` },
    } as unknown as IncomingMessage;
    expect(getSessionFromRequest(tamperedReq)).toBeNull();

    // 2. Empty signature bypass attempt
    const noSigReq = {
      headers: { cookie: `game2048_session=${encodedPayload}.` },
    } as unknown as IncomingMessage;
    expect(getSessionFromRequest(noSigReq)).toBeNull();

    // 3. Truncated / malformed token
    const badReq = {
      headers: { cookie: 'game2048_session=not-a-valid-token' },
    } as unknown as IncomingMessage;
    expect(getSessionFromRequest(badReq)).toBeNull();
  });

  it('strips HTML angle brackets and control chars from displayName', () => {
    const xss = sanitizeDisplayName('<script>alert(1)</script>');
    expect(xss).not.toContain('<');
    expect(xss).not.toContain('>');

    const ctrl = sanitizeDisplayName('Alex\u0000\u001bPlayer');
    expect(ctrl).toBe('AlexPlayer');
  });

  it('strips nested __proto__/constructor/prototype and rejects deeply nested JSON', async () => {
    const protoPayload = JSON.parse(
      '{"email":"a@gmail.com","nested":{"__proto__":{"isAdmin":true},"ok":1},"constructor":{"x":1}}'
    );
    const protoReq = { body: protoPayload } as unknown as IncomingMessage;
    const cleaned = await readJsonBody<{ email: string; nested: Record<string, unknown> }>(protoReq);
    expect(Object.hasOwn(cleaned, 'constructor')).toBe(false);
    expect(Object.hasOwn(cleaned.nested, '__proto__')).toBe(false);
    expect(cleaned.nested.ok).toBe(1);

    // Nested array objects must also have __proto__/constructor stripped
    const nestedArrPayload = JSON.parse(
      '{"items":[[{"__proto__":{"isAdmin":true},"val":42}]]}'
    );
    const cleanedArr = await readJsonBody<{ items: Array<Array<Record<string, unknown>>> }>(
      { body: nestedArrPayload } as unknown as IncomingMessage
    );
    expect(Object.hasOwn(cleanedArr.items[0][0], '__proto__')).toBe(false);
    expect(cleanedArr.items[0][0].val).toBe(42);

    // Reject overly deep JSON nesting (>6 levels) including nested arrays
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
    await expect(readJsonBody({ body: deep } as unknown as IncomingMessage)).rejects.toThrow('INVALID_JSON');

    const deepArrays = { a: [[[[[[[{ ok: 1 }]]]]]]] };
    await expect(readJsonBody({ body: deepArrays } as unknown as IncomingMessage)).rejects.toThrow('INVALID_JSON');

    // Array body rejection
    const arrayReq = { body: ['bad'] } as unknown as IncomingMessage;
    await expect(readJsonBody(arrayReq)).rejects.toThrow('INVALID_JSON');

    // Oversized streaming body rejection (> 16KB)
    const stream = Object.assign(new EventEmitter(), { headers: {} }) as unknown as IncomingMessage;
    const readPromise = readJsonBody(stream, 1024);
    stream.emit('data', Buffer.alloc(2048, 'a'));
    stream.emit('end');
    await expect(readPromise).rejects.toThrow('PAYLOAD_TOO_LARGE');

    // Oversized pre-parsed body rejection (> 1KB)
    const oversizedPreParsed = { big: 'x'.repeat(2048) };
    await expect(
      readJsonBody({ body: oversizedPreParsed } as unknown as IncomingMessage, 1024)
    ).rejects.toThrow('PAYLOAD_TOO_LARGE');
  });

  it('ignores forwarding headers on direct access and respects trusted proxy/Vercel headers', () => {
    const prevVercel = process.env.VERCEL;
    const prevTrustProxy = process.env.TRUST_PROXY;
    const prevTrustProxyHops = process.env.TRUST_PROXY_HOPS;
    const prevTrustProxyHeader = process.env.TRUST_PROXY_HEADER;

    try {
      // 1. Direct backend access (neither VERCEL nor TRUST_PROXY): ignore spoofed headers
      delete process.env.VERCEL;
      delete process.env.TRUST_PROXY;
      delete process.env.TRUST_PROXY_HOPS;
      delete process.env.TRUST_PROXY_HEADER;
      const directReq = {
        headers: {
          'x-vercel-forwarded-for': '1.2.3.4',
          'x-real-ip': '5.6.7.8',
          'x-forwarded-for': '9.9.9.9',
        },
        socket: { remoteAddress: '198.51.100.42' },
      } as unknown as IncomingMessage;
      expect(getClientIp(directReq)).toBe('198.51.100.42');

      // 2. Behind trusted reverse proxy (TRUST_PROXY=true, loopback peer):
      // verified X-Forwarded-For takes precedence over unsanitized client-supplied X-Real-IP
      process.env.TRUST_PROXY = 'true';
      const proxiedClientA = {
        headers: {
          'x-real-ip': '9.9.9.9',
          'x-forwarded-for': '1.1.1.1, 203.0.113.10',
        },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      const proxiedClientB = {
        headers: { 'x-forwarded-for': '203.0.113.11' },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      expect(getClientIp(proxiedClientA)).toBe('203.0.113.10');
      expect(getClientIp(proxiedClientB)).toBe('203.0.113.11');

      // Multi-hop proxy topology (TRUST_PROXY_HOPS=2 skips trailing shared intermediary)
      process.env.TRUST_PROXY_HOPS = '2';
      const multiHopReq = {
        headers: {
          'x-forwarded-for': '1.1.1.1, 203.0.113.25, 198.51.100.250',
        },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      expect(getClientIp(multiHopReq)).toBe('203.0.113.25');

      // Explicit TRUST_PROXY_HEADER=x-real-ip honors verified X-Real-IP when configured
      process.env.TRUST_PROXY_HEADER = 'x-real-ip';
      const verifiedRealIpReq = {
        headers: {
          'x-real-ip': '203.0.113.77',
          'x-forwarded-for': '1.1.1.1, 198.51.100.250',
        },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      expect(getClientIp(verifiedRealIpReq)).toBe('203.0.113.77');

      // Without TRUST_PROXY_HEADER=x-real-ip, X-Real-IP alone is not trusted when X-Forwarded-For is absent
      delete process.env.TRUST_PROXY_HOPS;
      delete process.env.TRUST_PROXY_HEADER;
      const realIpOnlyProxiedReq = {
        headers: { 'x-real-ip': '9.9.9.9' },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      expect(getClientIp(realIpOnlyProxiedReq)).toBe('127.0.0.1');

      // Direct public peer even when TRUST_PROXY=true cannot spoof forwarding headers
      const directPublicReq = {
        headers: { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' },
        socket: { remoteAddress: '::ffff:198.51.100.99' },
      } as unknown as IncomingMessage;
      expect(getClientIp(directPublicReq)).toBe('198.51.100.99');

      // 3. On Vercel edge (VERCEL=1): prefers x-vercel-forwarded-for
      delete process.env.TRUST_PROXY;
      process.env.VERCEL = '1';
      const vercelReq = {
        headers: {
          'x-vercel-forwarded-for': '198.51.100.7',
          'x-forwarded-for': '1.2.3.4',
        },
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as IncomingMessage;
      expect(getClientIp(vercelReq)).toBe('198.51.100.7');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrustProxy;
      if (prevTrustProxyHops === undefined) delete process.env.TRUST_PROXY_HOPS;
      else process.env.TRUST_PROXY_HOPS = prevTrustProxyHops;
      if (prevTrustProxyHeader === undefined) delete process.env.TRUST_PROXY_HEADER;
      else process.env.TRUST_PROXY_HEADER = prevTrustProxyHeader;
    }
  });

  it('blocks cross-site Origin / Sec-Fetch-Site CSRF and non-JSON Content-Type', () => {
    // Cross-origin header mismatch (even if attacker spoofs x-forwarded-host)
    const crossOriginReq = {
      headers: {
        host: '2048-online-leaderboard.vercel.app',
        'x-forwarded-host': 'evil-attacker.example',
        origin: 'https://evil-attacker.example',
      },
    } as unknown as IncomingMessage;
    const mock1 = createMockResponse();
    expect(verifySameOrigin(crossOriginReq, mock1.res)).toBe(false);
    expect(mock1.getStatus()).toBe(403);

    // Sec-Fetch-Site: cross-site
    const crossSiteReq = {
      headers: {
        host: '2048-online-leaderboard.vercel.app',
        'sec-fetch-site': 'cross-site',
      },
    } as unknown as IncomingMessage;
    const mock2 = createMockResponse();
    expect(verifySameOrigin(crossSiteReq, mock2.res)).toBe(false);
    expect(mock2.getStatus()).toBe(403);

    // Same-origin passes
    const sameOriginReq = {
      headers: {
        host: '2048-online-leaderboard.vercel.app',
        origin: 'https://2048-online-leaderboard.vercel.app',
        'sec-fetch-site': 'same-origin',
      },
    } as unknown as IncomingMessage;
    const mock3 = createMockResponse();
    expect(verifySameOrigin(sameOriginReq, mock3.res)).toBe(true);

    // Origin scheme mismatch (http against HTTPS proxy) blocked with 403
    const schemeMismatchReq = {
      headers: {
        host: '2048-online-leaderboard.vercel.app',
        'x-forwarded-proto': 'https',
        origin: 'http://2048-online-leaderboard.vercel.app',
      },
    } as unknown as IncomingMessage;
    const mockScheme = createMockResponse();
    expect(verifySameOrigin(schemeMismatchReq, mockScheme.res)).toBe(false);
    expect(mockScheme.getStatus()).toBe(403);

    // Non-JSON content-type & CORS-safelisted text/plain bypass blocked with 415
    const formReq = {
      headers: { 'content-type': 'text/plain' },
    } as unknown as IncomingMessage;
    const mock4 = createMockResponse();
    expect(requireJsonContentType(formReq, mock4.res)).toBe(false);
    expect(mock4.getStatus()).toBe(415);

    const bypassReq = {
      headers: { 'content-type': 'text/plain; boundary=application/json' },
    } as unknown as IncomingMessage;
    const mock5 = createMockResponse();
    expect(requireJsonContentType(bypassReq, mock5.res)).toBe(false);
    expect(mock5.getStatus()).toBe(415);
  });

  it('enforces per-IP rate limiting with 429 and Retry-After', () => {
    const req = {
      headers: { 'x-forwarded-for': '203.0.113.99' },
      socket: {},
    } as unknown as IncomingMessage;

    const mock1 = createMockResponse();
    const mock2 = createMockResponse();
    const mock3 = createMockResponse();

    expect(enforceRateLimit(req, mock1.res, 'test-sec', 2, 60_000)).toBe(true);
    expect(enforceRateLimit(req, mock2.res, 'test-sec', 2, 60_000)).toBe(true);
    expect(enforceRateLimit(req, mock3.res, 'test-sec', 2, 60_000)).toBe(false);
    expect(mock3.getStatus()).toBe(429);
    expect(mock3.getHeaders()['retry-after']).toBeDefined();
  });

  it('rejects unauthenticated, cross-origin, and non-JSON requests on /api/profile', async () => {
    const { default: profileHandler } = await import('../profile');

    const unauthGet = {
      method: 'GET',
      headers: { host: 'localhost:5173' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as IncomingMessage;
    const mockGet = createMockResponse();
    await profileHandler(unauthGet, mockGet.res);
    expect(mockGet.getStatus()).toBe(401);

    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      99,
      'tester@gmail.com'
    ).split(';')[0];

    const csrfPost = {
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'https://evil.example',
        cookie,
        'content-type': 'application/json',
      },
      socket: { remoteAddress: '127.0.0.2' },
    } as unknown as IncomingMessage;
    const mockCsrf = createMockResponse();
    await profileHandler(csrfPost, mockCsrf.res);
    expect(mockCsrf.getStatus()).toBe(403);

    const nonJsonPost = {
      method: 'POST',
      headers: {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'same-origin',
        cookie,
        'content-type': 'text/plain',
      },
      socket: { remoteAddress: '127.0.0.3' },
    } as unknown as IncomingMessage;
    const mockNonJson = createMockResponse();
    await profileHandler(nonJsonPost, mockNonJson.res);
    expect(mockNonJson.getStatus()).toBe(415);

    const badMethod = {
      method: 'DELETE',
      headers: {
        host: 'localhost:5173',
        cookie,
      },
      socket: { remoteAddress: '127.0.0.4' },
    } as unknown as IncomingMessage;
    const mockMethod = createMockResponse();
    await profileHandler(badMethod, mockMethod.res);
    expect(mockMethod.getStatus()).toBe(405);
  });

  it('serializes concurrent /api/profile POST merges for the same user without losing updates', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();

    const storedProfiles = new Map<number, string>();
    const fakePool = {
      async getConnection() {
        let inTx = false;
        return {
          async beginTransaction() {
            inTx = true;
          },
          async execute(sql: string, params: unknown[]) {
            await new Promise((r) => setTimeout(r, 12));
            if (!inTx) throw new Error('Expected transaction');
            if (sql.includes('INSERT IGNORE INTO user_profiles')) {
              const userId = Number(params[0]);
              if (!storedProfiles.has(userId)) {
                storedProfiles.set(userId, '{}');
              }
              return [{ affectedRows: 1 }];
            }
            if (sql.includes('SELECT profile_json FROM user_profiles')) {
              const userId = Number(params[0]);
              const json = storedProfiles.get(userId);
              return [json ? [{ profile_json: json }] : []];
            }
            if (sql.includes('UPDATE user_profiles SET profile_json')) {
              const json = String(params[0]);
              const userId = Number(params[1]);
              storedProfiles.set(userId, json);
              return [{ affectedRows: 1 }];
            }
            throw new Error(`Unexpected SQL: ${sql}`);
          },
          async commit() {
            inTx = false;
          },
          async rollback() {
            inTx = false;
          },
          release() {
            // no-op
          },
        };
      },
    };

    vi.doMock('./db.js', () => ({
      DatabaseNotConfiguredError: class extends Error {},
      getPool: async () => fakePool,
    }));

    try {
      const { default: profileHandler } = await import('../profile');
      const cookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        777,
        'concurrent@gmail.com'
      ).split(';')[0];

      const makePostReq = (payload: Record<string, unknown>, ip: string) => {
        const stream = new EventEmitter() as IncomingMessage;
        stream.method = 'POST';
        stream.headers = {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'same-origin',
          cookie,
          'content-type': 'application/json',
        };
        stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
        setTimeout(() => {
          stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
          stream.emit('end');
        }, 0);
        return stream;
      };

      const resA = createMockResponse();
      const resB = createMockResponse();

      await Promise.all([
        profileHandler(
          makePostReq(
            {
              settings: { themeId: 'dracula-velvet' },
              achievements: { 'purist-2048': '2026-12-20T01:00:00Z' },
              extraBests: { '2048_blitz_best_4': 1200 },
            },
            '198.51.100.10'
          ),
          resA.res
        ),
        profileHandler(
          makePostReq(
            {
              achievements: { 'titan-6x6': '2026-12-20T02:00:00Z' },
              extraBests: { '2048_maze_best_4': 3400 },
            },
            '198.51.100.11'
          ),
          resB.res
        ),
      ]);

      expect(resA.getStatus()).toBe(200);
      expect(resB.getStatus()).toBe(200);

      const finalStored = JSON.parse(storedProfiles.get(777) || '{}');
      expect(finalStored.settings).toEqual({ themeId: 'dracula-velvet' });
      expect(finalStored.achievements).toEqual({
        'purist-2048': '2026-12-20T01:00:00Z',
        'titan-6x6': '2026-12-20T02:00:00Z',
      });
      expect(finalStored.extraBests).toEqual({
        '2048_blitz_best_4': 1200,
        '2048_maze_best_4': 3400,
      });
    } finally {
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('blocks same-site subdomains, Origin:null, missing Host, cross-site Referer, and adds API headers', () => {
    const sameSiteReq = {
      headers: {
        host: 'app.example.com',
        'sec-fetch-site': 'same-site',
      },
    } as unknown as IncomingMessage;
    const mockSameSite = createMockResponse();
    expect(verifySameOrigin(sameSiteReq, mockSameSite.res)).toBe(false);
    expect(mockSameSite.getStatus()).toBe(403);
    expect(mockSameSite.getHeaders()['x-frame-options']).toBe('DENY');
    expect(mockSameSite.getHeaders()['x-content-type-options']).toBe('nosniff');

    const missingHostReq = {
      headers: {
        origin: 'https://app.example.com',
      },
    } as unknown as IncomingMessage;
    const mockMissingHost = createMockResponse();
    expect(verifySameOrigin(missingHostReq, mockMissingHost.res)).toBe(false);
    expect(mockMissingHost.getStatus()).toBe(403);

    const nullOriginReq = {
      headers: {
        host: 'app.example.com',
        origin: 'null',
      },
    } as unknown as IncomingMessage;
    const mockNullOrigin = createMockResponse();
    expect(verifySameOrigin(nullOriginReq, mockNullOrigin.res)).toBe(false);
    expect(mockNullOrigin.getStatus()).toBe(403);

    const badRefererReq = {
      headers: {
        host: 'app.example.com',
        referer: 'https://evil.example/csrf.html',
      },
    } as unknown as IncomingMessage;
    const mockReferer = createMockResponse();
    expect(verifySameOrigin(badRefererReq, mockReferer.res)).toBe(false);
    expect(mockReferer.getStatus()).toBe(403);
  });

  it('strips Unicode bidi/RLO & C1 chars and rejects oversized Cookie headers', () => {
    const bidiName = sanitizeDisplayName('Admin\u202e\u200b\u0085User');
    expect(bidiName).toBe('AdminUser');

    const hugeCookieReq = {
      headers: { cookie: `game2048_session=${'a'.repeat(5000)}` },
    } as unknown as IncomingMessage;
    expect(getSessionFromRequest(hugeCookieReq)).toBeNull();
  });

  it('rejects forged score/stats consistency bypasses, unknown profile keys, and login email floods', async () => {
    const { vi } = await import('vitest');
    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      555,
      'hardcore@gmail.com'
    ).split(';')[0];

    const { default: scoresHandler } = await import('../scores');
    const { default: statsHandler } = await import('../stats');

    const postJson = (payload: unknown, ip: string, withAuth = true) => {
      const stream = new EventEmitter() as IncomingMessage;
      stream.method = 'POST';
      stream.headers = {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        ...(withAuth ? { cookie } : {}),
      };
      stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
      setTimeout(() => {
        stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
        stream.emit('end');
      }, 0);
      return stream;
    };

    // 1. Score > 0 with biggestTile < 4 or score < biggestTile (when >= 8) rejected cleanly with 400
    const fakeScoreRes1 = createMockResponse();
    await scoresHandler(
      postJson({ gridSize: 4, mode: 'progressive', score: 999999, biggestTile: 2, moves: 20 }, '198.51.100.51'),
      fakeScoreRes1.res
    );
    expect(fakeScoreRes1.getStatus()).toBe(400);

    const fakeScoreRes2 = createMockResponse();
    await scoresHandler(
      postJson({ gridSize: 4, mode: 'classic', score: 100, biggestTile: 2048, moves: 10 }, '198.51.100.52'),
      fakeScoreRes2.res
    );
    expect(fakeScoreRes2.getStatus()).toBe(400);

    const badDailyDateRes = createMockResponse();
    await scoresHandler(
      postJson(
        { gridSize: 4, mode: 'daily', dailyDate: '2026-99-99', score: 500, biggestTile: 64, moves: 30 },
        '198.51.100.53'
      ),
      badDailyDateRes.res
    );
    expect(badDailyDateRes.getStatus()).toBe(400);

    // 2. Stats claiming fastestWinSeconds without any 2048 win or win without >=2048 tile rejected with 400
    const badStats1 = createMockResponse();
    await statsHandler(
      postJson(
        {
          gridSize: 4,
          gamesPlayed: 5,
          wins2048: 0,
          fastestWinSeconds: 25,
          totalScore: 500,
          totalMoves: 50,
          bestScore: 500,
          biggestTile: 128,
        },
        '198.51.100.54'
      ),
      badStats1.res
    );
    expect(badStats1.getStatus()).toBe(400);

    const badStats2 = createMockResponse();
    await statsHandler(
      postJson(
        {
          gridSize: 4,
          gamesPlayed: 5,
          wins2048: 2,
          fastestWinSeconds: 100,
          totalScore: 500,
          totalMoves: 50,
          bestScore: 500,
          biggestTile: 64,
        },
        '198.51.100.55'
      ),
      badStats2.res
    );
    expect(badStats2.getStatus()).toBe(400);

    // 3. Profile endpoint strips unknown settings/extraBests & dangerous keys before saving,
    // and login endpoint enforces per-email rate limit cleanly across rotating IPs
    vi.resetModules();
    let capturedProfile = '';
    class MockDbNotConfigured extends Error {}
    vi.doMock('./db.js', () => ({
      DatabaseNotConfiguredError: MockDbNotConfigured,
      getPool: async () => ({
        async getConnection() {
          return {
            async beginTransaction() {},
            async execute(sql: string, params: unknown[]) {
              if (sql.includes('SELECT profile_json')) return [[{ profile_json: '{}' }]];
              if (sql.includes('UPDATE user_profiles')) capturedProfile = String(params[0]);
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
      const profileRes = createMockResponse();
      await profileHandler(
        postJson(
          JSON.parse(
            '{"settings":{"__proto__":"evil","injectedKey":"bad","themeId":"sakura-blossom","soundVolume":75},"extraBests":{"__proto__":999,"arbitrary_bad_key":999,"2048_blitz_best_4":2100}}'
          ),
          '198.51.100.56'
        ),
        profileRes.res
      );
      expect(profileRes.getStatus()).toBe(200);
      const saved = JSON.parse(capturedProfile);
      expect(saved.settings).toEqual({ themeId: 'sakura-blossom', soundVolume: 75 });
      expect(saved.extraBests).toEqual({ '2048_blitz_best_4': 2100 });
      expect(Object.hasOwn(saved.settings, 'injectedKey')).toBe(false);
      expect(Object.hasOwn(saved.extraBests, 'arbitrary_bad_key')).toBe(false);

      // Mock DB not configured for login flood check so zero real DB writes happen
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => {
          throw new MockDbNotConfigured();
        },
      }));
      const { default: loginHandler } = await import('../auth/login');
      for (let i = 0; i < 12; i++) {
        const r = createMockResponse();
        await loginHandler(
          postJson({ email: 'floodtarget@gmail.com', displayName: 'Tester' }, `198.51.101.${i + 1}`, false),
          r.res
        );
      }
      const loginRes = createMockResponse();
      await loginHandler(
        postJson({ email: 'floodtarget@gmail.com', displayName: 'Tester' }, '198.51.101.99', false),
        loginRes.res
      );
      expect(loginRes.getStatus()).toBe(429);
    } finally {
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('accepts Fibonacci tile values in /api/stats and prunes oldest daily keys at 40 in /api/profile', async () => {
    const { vi } = await import('vitest');
    const cookie = buildSessionCookie(
      { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
      888,
      'fibprofile@gmail.com'
    ).split(';')[0];

    const postJson = (payload: unknown, ip: string) => {
      const stream = new EventEmitter() as IncomingMessage;
      stream.method = 'POST';
      stream.headers = {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        cookie,
      };
      stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
      setTimeout(() => {
        stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
        stream.emit('end');
      }, 0);
      return stream;
    };

    const getReq = (ip: string) =>
      ({
        method: 'GET',
        headers: { host: 'localhost:5173', cookie },
        socket: { remoteAddress: ip },
      }) as unknown as IncomingMessage;

    vi.resetModules();
    const storedProfiles = new Map<number, string>();
    const statsUpserts: unknown[][] = [];

    class MockDbNotConfigured extends Error {}
    vi.doMock('./db.js', () => ({
      DatabaseNotConfiguredError: MockDbNotConfigured,
      getPool: async () => ({
        async execute(sql: string, params: unknown[]) {
          if (sql.includes('INSERT INTO player_stats')) {
            statsUpserts.push(params);
            return [{ affectedRows: 1 }];
          }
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
      const { default: statsHandler } = await import('../stats');
      const { default: profileHandler } = await import('../profile');

      // 1. Fibonacci tiles (e.g., 377 and 2584 win) must sync cleanly without blocking subsequent stats updates
      const fibLossRes = createMockResponse();
      await statsHandler(
        postJson(
          {
            gridSize: 4,
            gamesPlayed: 1,
            wins2048: 0,
            fastestWinSeconds: null,
            totalScore: 2200,
            totalMoves: 120,
            bestScore: 2200,
            biggestTile: 377,
          },
          '198.51.102.10'
        ),
        fibLossRes.res
      );
      expect(fibLossRes.getStatus()).toBe(200);

      const fibWinRes = createMockResponse();
      await statsHandler(
        postJson(
          {
            gridSize: 4,
            gamesPlayed: 2,
            wins2048: 1,
            fastestWinSeconds: 95,
            totalScore: 15000,
            totalMoves: 410,
            bestScore: 12800,
            biggestTile: 2584,
          },
          '198.51.102.11'
        ),
        fibWinRes.res
      );
      expect(fibWinRes.getStatus()).toBe(200);
      expect(statsUpserts).toHaveLength(2);

      // Invalid non-power-of-two, non-Fibonacci tile still rejected cleanly with 400
      const invalidTileRes = createMockResponse();
      await statsHandler(
        postJson(
          {
            gridSize: 4,
            gamesPlayed: 3,
            wins2048: 1,
            fastestWinSeconds: 95,
            totalScore: 15500,
            totalMoves: 430,
            bestScore: 12800,
            biggestTile: 2000,
          },
          '198.51.102.12'
        ),
        invalidTileRes.res
      );
      expect(invalidTileRes.getStatus()).toBe(400);

      // 2. Profile extraBests keeps permanent keys + newest daily keys at a consistent 40-key cap across POST and GET
      const olderDaily: Record<string, number> = {};
      for (let day = 1; day <= 30; day++) {
        const dd = String(day).padStart(2, '0');
        olderDaily[`2048_daily_best_2026-01-${dd}`] = 100 + day;
      }
      // Put newer daily & permanent keys AFTER older keys to ensure pruning is chronological, not insertion-order
      for (let day = 1; day <= 15; day++) {
        const dd = String(day).padStart(2, '0');
        olderDaily[`2048_daily_best_2026-02-${dd}`] = 200 + day;
      }
      olderDaily['2048_blitz_best_4'] = 9500;

      const post1 = createMockResponse();
      await profileHandler(postJson({ extraBests: olderDaily }, '198.51.102.20'), post1.res);
      expect(post1.getStatus()).toBe(200);
      const post1Keys = Object.keys(post1.getJson().profile.extraBests);
      expect(post1Keys).toHaveLength(40);
      expect(post1.getJson().profile.extraBests['2048_blitz_best_4']).toBe(9500);
      expect(post1.getJson().profile.extraBests['2048_daily_best_2026-02-15']).toBe(215);
      expect(post1.getJson().profile.extraBests['2048_daily_best_2026-01-01']).toBeUndefined();

      // Merging additional newer daily keys via a second POST keeps total <= 40 consistently between POST and GET
      const post2 = createMockResponse();
      await profileHandler(
        postJson(
          {
            extraBests: {
              '2048_daily_best_2026-03-01': 800,
              '2048_daily_best_2026-03-02': 900,
              '2048_maze_best_6': 7200,
            },
          },
          '198.51.102.21'
        ),
        post2.res
      );
      expect(post2.getStatus()).toBe(200);
      const post2Extra = post2.getJson().profile.extraBests;
      expect(Object.keys(post2Extra)).toHaveLength(40);
      expect(post2Extra['2048_daily_best_2026-03-02']).toBe(900);
      expect(post2Extra['2048_maze_best_6']).toBe(7200);

      const getRes = createMockResponse();
      await profileHandler(getReq('198.51.102.22'), getRes.res);
      expect(getRes.getStatus()).toBe(200);
      expect(getRes.getJson().profile.extraBests).toEqual(post2Extra);
    } finally {
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('rejects weak/placeholder secrets, duplicate session cookies, userinfo Host spoofs, invalid IPs & impossible move scores', async () => {
    const { vi } = await import('vitest');
    const crypto = await import('node:crypto');
    const prevSecret = process.env.SESSION_SECRET;
    const prevTrustProxy = process.env.TRUST_PROXY;

    try {
      // 1. Weak placeholder SESSION_SECRET must not be accepted to forge cookies
      process.env.SESSION_SECRET = 'replace_with_a_long_random_secret_string';
      vi.resetModules();
      const { buildSessionCookie: buildWeakCookie, getSessionFromRequest: parseSession } =
        await import('./auth');

      const encodedPayload = Buffer.from(
        JSON.stringify({
          userId: 1,
          email: 'victim@gmail.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString('base64url');
      const forgedSig = crypto
        .createHmac('sha256', 'replace_with_a_long_random_secret_string')
        .update(encodedPayload)
        .digest('base64url');

      expect(
        parseSession({
          headers: { cookie: `game2048_session=${encodedPayload}.${forgedSig}` },
        } as unknown as IncomingMessage)
      ).toBeNull();

      // 2. Duplicate game2048_session cookies rejected cleanly
      const legitimateCookie = buildWeakCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        42,
        'player@gmail.com'
      ).split(';')[0];
      expect(
        parseSession({
          headers: { cookie: `${legitimateCookie}; game2048_session=${encodedPayload}.${forgedSig}` },
        } as unknown as IncomingMessage)
      ).toBeNull();

      // 3. Rejects @ userinfo in Host and negative Content-Length
      const spoofedHostReq = {
        headers: {
          host: 'evil.example@2048-online-leaderboard.vercel.app',
          origin: 'https://2048-online-leaderboard.vercel.app',
        },
      } as unknown as IncomingMessage;
      const hostRes = createMockResponse();
      expect(verifySameOrigin(spoofedHostReq, hostRes.res)).toBe(false);
      expect(hostRes.getStatus()).toBe(403);

      const negLenStream = Object.assign(new EventEmitter(), {
        headers: { 'content-length': '-10' },
      }) as unknown as IncomingMessage;
      await expect(readJsonBody(negLenStream)).rejects.toThrow('INVALID_JSON');

      // 4. Rejects non-IP junk strings in forwarding headers
      process.env.TRUST_PROXY = 'true';
      expect(
        getClientIp({
          headers: { 'x-forwarded-for': 'not-an-ip/subnet, ---junk---' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('127.0.0.1');

      // 5. Rejects mathematically impossible move/score submissions on /api/scores
      const { default: scoresHandler } = await import('../scores');
      const postScore = (payload: unknown, ip: string) => {
        const stream = new EventEmitter() as IncomingMessage;
        stream.method = 'POST';
        stream.headers = {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          cookie: legitimateCookie,
        };
        stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
        setTimeout(() => {
          stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
          stream.emit('end');
        }, 0);
        return stream;
      };

      const forged1Move2048 = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'classic', score: 25000, biggestTile: 2048, moves: 1 },
          '198.51.103.1'
        ),
        forged1Move2048.res
      );
      expect(forged1Move2048.getStatus()).toBe(400);

      const forged1MoveScore = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'progressive', score: 500000, biggestTile: 4, moves: 1 },
          '198.51.103.2'
        ),
        forged1MoveScore.res
      );
      expect(forged1MoveScore.getStatus()).toBe(400);

      // 6. Existing short non-placeholder SESSION_SECRET stays consistent across isolated module loads
      process.env.SESSION_SECRET = 'short-shared-prod-key';
      vi.resetModules();
      const authWorkerA = await import('./auth');
      const shortCookie = authWorkerA
        .buildSessionCookie(
          { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
          77,
          'shared@gmail.com'
        )
        .split(';')[0];

      // Clear process-local ephemeral state to simulate a separate serverless worker verifying the same secret
      delete (globalThis as { __game2048EphemeralSecret?: string }).__game2048EphemeralSecret;
      vi.resetModules();
      const authWorkerB = await import('./auth');
      expect(
        authWorkerB.getSessionFromRequest({ headers: { cookie: shortCookie } } as unknown as IncomingMessage)
          ?.userId
      ).toBe(77);

      // 7. Retains hexadecimal IPv4-mapped IPv6 addresses (e.g. ::ffff:c000:201) from proxy headers & loopback sockets
      process.env.TRUST_PROXY = 'true';
      expect(
        getClientIp({
          headers: { 'x-forwarded-for': '::ffff:c000:201' },
          socket: { remoteAddress: '::ffff:7f00:1' },
        } as unknown as IncomingMessage)
      ).toBe('::ffff:c000:201');
    } finally {
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
      if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrustProxy;
      vi.resetModules();
    }
  });

  it('closes progressive unbounded score bypass, enforces classic/progressive move ceilings, locks Vercel TLS/cookies, and validates SQLi/CSRF/backup boundaries', async () => {
    const { vi } = await import('vitest');
    const prevVercel = process.env.VERCEL;

    try {
      // 1. VERCEL=1 guarantees Secure cookie flag and rejects http downgrade Origin even with spoofed x-forwarded-proto
      process.env.VERCEL = '1';
      vi.resetModules();
      const { buildSessionCookie: buildVercelCookie } = await import('./auth');
      const { verifySameOrigin: verifyVercelOrigin } = await import('./http');

      const spoofedHttpReq = {
        headers: {
          host: '2048-online-leaderboard.vercel.app',
          'x-forwarded-proto': 'http',
          origin: 'http://2048-online-leaderboard.vercel.app',
        },
      } as unknown as IncomingMessage;

      const setCookie = buildVercelCookie(spoofedHttpReq, 101, 'vercelsec@gmail.com');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toContain('Secure');

      const downgradeRes = createMockResponse();
      expect(verifyVercelOrigin(spoofedHttpReq, downgradeRes.res)).toBe(false);
      expect(downgradeRes.getStatus()).toBe(403);

      // 2. Enforce progressive & classic move/score invariants while accepting realistic valid runs
      delete process.env.VERCEL;
      vi.resetModules();
      const cookie = buildSessionCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        909,
        'anticheat@gmail.com'
      ).split(';')[0];

      const recordedQueries: string[] = [];
      class MockDbNotConfigured extends Error {}
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string) {
            recordedQueries.push(sql);
            if (sql.includes('SELECT grid_size, best_score')) {
              return [[{ grid_size: 4, best_score: 26500, biggest_tile: 2048 }]];
            }
            return [{ affectedRows: 1 }];
          },
        }),
      }));

      const { default: scoresHandler } = await import('../scores');
      const { default: logoutHandler } = await import('../auth/logout');

      const postScore = (payload: unknown, ip: string) => {
        const stream = new EventEmitter() as IncomingMessage;
        stream.method = 'POST';
        stream.headers = {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          cookie,
        };
        stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
        setTimeout(() => {
          stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
          stream.emit('end');
        }, 0);
        return stream;
      };

      // High-severity progressive bypass attempts rejected with 400
      const prog100MCheat = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'progressive', score: 100_000_000, biggestTile: 128, moves: 30 },
          '198.51.104.1'
        ),
        prog100MCheat.res
      );
      expect(prog100MCheat.getStatus()).toBe(400);

      const progLowMove2048 = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'progressive', score: 50_000, biggestTile: 2048, moves: 30 },
          '198.51.104.2'
        ),
        progLowMove2048.res
      );
      expect(progLowMove2048.getStatus()).toBe(400);

      // Classic impossible 2048 in 44 moves rejected with 400 (minimum mass requires >= 510 moves)
      const classicLowMove2048 = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'classic', score: 2048, biggestTile: 2048, moves: 44 },
          '198.51.104.3'
        ),
        classicLowMove2048.res
      );
      expect(classicLowMove2048.getStatus()).toBe(400);

      // Out-of-window stale Daily date rejected with 400
      const staleDaily = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'daily', dailyDate: '2020-01-01', score: 1200, biggestTile: 128, moves: 45 },
          '198.51.104.4'
        ),
        staleDaily.res
      );
      expect(staleDaily.getStatus()).toBe(400);

      // SQLi / invalid table / invalid query parameters on GET /api/scores rejected with 400
      const sqliGet = createMockResponse();
      await scoresHandler(
        {
          method: 'GET',
          url: '/api/scores?gridSize=4&mode=users%20UNION%20SELECT%201',
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.104.5' },
        } as unknown as IncomingMessage,
        sqliGet.res
      );
      expect(sqliGet.getStatus()).toBe(400);

      // Zero DB writes should have happened for any rejected cheat attempt
      expect(recordedQueries).toHaveLength(0);

      // Legitimate Progressive, Classic, and Daily runs succeed cleanly
      const validProg = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'progressive', score: 26500, biggestTile: 2048, moves: 450 },
          '198.51.104.6'
        ),
        validProg.res
      );
      expect(validProg.getStatus()).toBe(200);

      const validClassic = createMockResponse();
      await scoresHandler(
        postScore(
          { gridSize: 4, mode: 'classic', score: 20400, biggestTile: 2048, moves: 950 },
          '198.51.104.7'
        ),
        validClassic.res
      );
      expect(validClassic.getStatus()).toBe(200);

      const validDaily = createMockResponse();
      await scoresHandler(
        postScore(
          {
            gridSize: 4,
            mode: 'daily',
            dailyDate: new Date().toISOString().slice(0, 10),
            score: 1450,
            biggestTile: 128,
            moves: 52,
          },
          '198.51.104.8'
        ),
        validDaily.res
      );
      expect(validDaily.getStatus()).toBe(200);

      // 3. Logout enforces POST + SameOrigin CSRF guard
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

      // 4. Client URL duel / theme / backup sanitization blocks XSS/bidi/oversized payloads
      const { parseDuelFromSearch } = await import('../../src/utils/duel');
      const { normalizeThemeId } = await import('../../src/utils/themes');
      const { parseValidatedBackupJson } = await import('../../src/utils/backup');

      const duel = parseDuelFromSearch(
        '?seed=flux-9999%3Cscript%3E&grid=6&mode=progressive&target=5000&by=%3Cimg%20onerror=1%3EAdmin\u202eUser'
      );
      expect(duel?.seed).toBe('FLUX-9999SCRIPT');
      expect(duel?.challengerName).not.toContain('<');
      expect(duel?.challengerName).not.toContain('>');
      expect(duel?.challengerName).not.toContain('\u202e');

      expect(normalizeThemeId('expression(alert(1))', false)).toBe('classic-light');

      const poisonedBackup = parseValidatedBackupJson(
        JSON.stringify({
          stats: {
            4: {
              gamesPlayed: 5,
              wins2048: 1,
              fastestWinSeconds: 50,
              totalScore: 20000,
              totalMoves: 400,
              bestScore: 5000,
              biggestTile: 2048,
            },
          },
          bestReplay: {
            score: 1000,
            biggestTile: 64,
            moves: 10,
            timerSeconds: 20,
            gridSize: 4,
            spawnMode: 'progressive',
            initialTiles: [{ v: 2, r: 99, c: 0 }],
            replayEvents: [],
          },
        })
      );
      expect(poisonedBackup.ok).toBe(true);
      if (poisonedBackup.ok) {
        expect(poisonedBackup.data.bestReplay).toBeUndefined();
      }
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });

  it('supports optional Google OAuth tokeninfo verification, prevents unverified displayName overwrite, normalizes 5x5/extra modes, and supports distributed Redis rate limiting', async () => {
    const { vi } = await import('vitest');
    const prevGoogleClient = process.env.GOOGLE_CLIENT_ID;
    const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const prevFetch = globalThis.fetch;

    try {
      // 1. Optional distributed Upstash Redis REST pipeline enforces 429 across instances
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'test-redis-token';
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify([{ result: 25 }, { result: 45000 }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      ) as unknown as typeof fetch;

      vi.resetModules();
      const { enforceDistributedRateLimit } = await import('./rateLimit');
      const redisRes = createMockResponse();
      const allowed = await enforceDistributedRateLimit(
        {
          headers: { host: 'localhost:5173' },
          socket: { remoteAddress: '198.51.105.1' },
        } as unknown as IncomingMessage,
        redisRes.res,
        'login',
        20,
        60_000
      );
      expect(allowed).toBe(false);
      expect(redisRes.getStatus()).toBe(429);
      expect(redisRes.getHeaders()['retry-after']).toBe('45');

      // 2. Google OAuth mode (when GOOGLE_CLIENT_ID is set) rejects missing/bad tokens & accepts verified token
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';

      const executedSql: Array<{ sql: string; params: unknown[] }> = [];
      class MockDbNotConfigured extends Error {}
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string, params: unknown[]) {
            executedSql.push({ sql, params });
            if (sql.includes('SELECT id, email, display_name FROM users')) {
              return [[{ id: 303, email: 'verified@gmail.com', display_name: 'VerifiedPro' }]];
            }
            if (sql.includes('SELECT grid_size, best_score')) {
              return [[]];
            }
            if (sql.includes('FROM player_stats')) {
              return [[{ grid_size: 5, games_played: 3, wins_2048: 1, fastest_win_seconds: 88, total_score: 9000, total_moves: 210, best_score: 4200, biggest_tile: 2048 }]];
            }
            return [{ affectedRows: 1 }];
          },
        }),
      }));

      const { default: oauthLoginHandler } = await import('../auth/login');
      const postReq = (payload: unknown, ip: string, extraCookie?: string) => {
        const stream = new EventEmitter() as IncomingMessage;
        stream.method = 'POST';
        stream.headers = {
          host: 'localhost:5173',
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          ...(extraCookie ? { cookie: extraCookie } : {}),
        };
        stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
        setTimeout(() => {
          stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
          stream.emit('end');
        }, 0);
        return stream;
      };

      const missingTokenRes = createMockResponse();
      await oauthLoginHandler(
        postReq({ email: 'verified@gmail.com', displayName: 'Fake' }, '198.51.105.2'),
        missingTokenRes.res
      );
      expect(missingTokenRes.getStatus()).toBe(401);

      globalThis.fetch = vi.fn().mockResolvedValue(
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

      const validOAuthRes = createMockResponse();
      await oauthLoginHandler(
        postReq({ idToken: 'valid-google-jwt-token', displayName: 'VerifiedPro' }, '198.51.105.3'),
        validOAuthRes.res
      );
      expect(validOAuthRes.getStatus()).toBe(200);
      expect(executedSql[0].sql).toContain('display_name = VALUES(display_name)');

      // 3. Zero-OAuth mode preserves existing display_name without overwrite & supports 5x5/extra mode_scores
      delete process.env.GOOGLE_CLIENT_ID;
      executedSql.length = 0;
      vi.resetModules();
      vi.doMock('./db.js', () => ({
        DatabaseNotConfiguredError: MockDbNotConfigured,
        getPool: async () => ({
          async execute(sql: string, params: unknown[]) {
            executedSql.push({ sql, params });
            if (sql.includes('SELECT id, email, display_name FROM users')) {
              return [[{ id: 404, email: 'nick@gmail.com', display_name: 'OriginalOwner' }]];
            }
            if (sql.includes('SELECT grid_size, best_score')) {
              return [[]];
            }
            if (sql.includes('FROM player_stats')) {
              return [[{ grid_size: 5, games_played: 4, wins_2048: 1, fastest_win_seconds: 90, total_score: 12000, total_moves: 300, best_score: 6400, biggest_tile: 2048 }]];
            }
            return [{ affectedRows: 1 }];
          },
        }),
      }));

      const { buildSessionCookie: makeNickCookie } = await import('./auth');
      const { default: nickLoginHandler } = await import('../auth/login');
      const { default: stats5Handler } = await import('../stats');
      const { default: scores5Handler } = await import('../scores');

      const nickRes = createMockResponse();
      await nickLoginHandler(
        postReq({ email: 'nick@gmail.com', displayName: 'AttemptOverwrite' }, '198.51.105.4'),
        nickRes.res
      );
      expect(nickRes.getStatus()).toBe(200);
      expect(executedSql[0].sql).not.toContain('display_name = VALUES(display_name)');

      const authCookie = makeNickCookie(
        { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage,
        404,
        'nick@gmail.com'
      ).split(';')[0];

      // 5x5 stats save natively in player_stats
      const stats5Res = createMockResponse();
      await stats5Handler(
        postReq(
          {
            gridSize: 5,
            gamesPlayed: 4,
            wins2048: 1,
            fastestWinSeconds: 90,
            totalScore: 12000,
            totalMoves: 300,
            bestScore: 6400,
            biggestTile: 2048,
          },
          '198.51.105.5',
          authCookie
        ),
        stats5Res.res
      );
      expect(stats5Res.getStatus()).toBe(200);

      // 5x5 progressive & Fibonacci route to normalized mode_scores while rejecting bogus Fib tiles
      const score5Res = createMockResponse();
      await scores5Handler(
        postReq(
          { gridSize: 5, mode: 'progressive', score: 15000, biggestTile: 2048, moves: 300 },
          '198.51.105.6',
          authCookie
        ),
        score5Res.res
      );
      expect(score5Res.getStatus()).toBe(200);
      expect(executedSql.some((q) => q.sql.includes('INSERT INTO mode_scores'))).toBe(true);

      const badFibScore = createMockResponse();
      await scores5Handler(
        postReq(
          { gridSize: 4, mode: 'fibonacci', score: 1200, biggestTile: 200, moves: 50 },
          '198.51.105.7',
          authCookie
        ),
        badFibScore.res
      );
      expect(badFibScore.getStatus()).toBe(400);

      const validFibScore = createMockResponse();
      await scores5Handler(
        postReq(
          { gridSize: 4, mode: 'fibonacci', score: 2500, biggestTile: 377, moves: 210 },
          '198.51.105.8',
          authCookie
        ),
        validFibScore.res
      );
      expect(validFibScore.getStatus()).toBe(200);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClient;
      if (prevRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
      if (prevRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevRedisToken;
      vi.doUnmock('./db.js');
      vi.resetModules();
    }
  });
});
