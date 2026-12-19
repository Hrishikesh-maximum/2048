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
        host: '2048-game-soulbeast.vercel.app',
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
        host: '2048-game-soulbeast.vercel.app',
        'sec-fetch-site': 'cross-site',
      },
    } as unknown as IncomingMessage;
    const mock2 = createMockResponse();
    expect(verifySameOrigin(crossSiteReq, mock2.res)).toBe(false);
    expect(mock2.getStatus()).toBe(403);

    // Same-origin passes
    const sameOriginReq = {
      headers: {
        host: '2048-game-soulbeast.vercel.app',
        origin: 'https://2048-game-soulbeast.vercel.app',
        'sec-fetch-site': 'same-origin',
      },
    } as unknown as IncomingMessage;
    const mock3 = createMockResponse();
    expect(verifySameOrigin(sameOriginReq, mock3.res)).toBe(true);

    // Origin scheme mismatch (http against HTTPS proxy) blocked with 403
    const schemeMismatchReq = {
      headers: {
        host: '2048-game-soulbeast.vercel.app',
        'x-forwarded-proto': 'https',
        origin: 'http://2048-game-soulbeast.vercel.app',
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
});
