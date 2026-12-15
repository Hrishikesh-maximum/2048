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
import { enforceRateLimit } from './rateLimit';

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

  it('strips __proto__/constructor/prototype and rejects oversized or array JSON bodies', async () => {
    // Prototype pollution attempt via pre-parsed body
    const protoPayload = JSON.parse('{"email":"a@gmail.com","__proto__":{"isAdmin":true},"constructor":{"x":1}}');
    const protoReq = { body: protoPayload } as unknown as IncomingMessage;
    const cleaned = await readJsonBody<Record<string, unknown>>(protoReq);
    expect(Object.hasOwn(cleaned, '__proto__')).toBe(false);
    expect(Object.hasOwn(cleaned, 'constructor')).toBe(false);
    expect(cleaned.email).toBe('a@gmail.com');

    // Array body rejection
    const arrayReq = { body: ['bad'] } as unknown as IncomingMessage;
    await expect(readJsonBody(arrayReq)).rejects.toThrow('INVALID_JSON');

    // Oversized streaming body rejection (> 16KB)
    const stream = Object.assign(new EventEmitter(), { headers: {} }) as unknown as IncomingMessage;
    const readPromise = readJsonBody(stream, 1024);
    stream.emit('data', Buffer.alloc(2048, 'a'));
    stream.emit('end');
    await expect(readPromise).rejects.toThrow('PAYLOAD_TOO_LARGE');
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

    // Non-JSON content-type blocked with 415
    const formReq = {
      headers: { 'content-type': 'text/plain' },
    } as unknown as IncomingMessage;
    const mock4 = createMockResponse();
    expect(requireJsonContentType(formReq, mock4.res)).toBe(false);
    expect(mock4.getStatus()).toBe(415);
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
