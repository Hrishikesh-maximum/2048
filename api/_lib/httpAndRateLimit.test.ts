// @vitest-environment node
import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { describe, it, expect, vi } from 'vitest';
import {
  readJsonBody,
  requireJsonContentType,
  verifySameOrigin,
} from './http';
import {
  enforceDistributedRateLimit,
  enforceRateLimit,
  getClientIp,
} from './rateLimit';
import { createMockResponse } from './testHelpers';

describe('HTTP Security, IP Resolution & Rate Limiting', () => {
  it('strips nested __proto__/constructor/prototype and rejects deep, array, negative-len, or oversized JSON', async () => {
    const protoPayload = JSON.parse(
      '{"email":"a@gmail.com","nested":{"__proto__":{"isAdmin":true},"ok":1},"constructor":{"x":1}}'
    );
    const cleaned = await readJsonBody<{ email: string; nested: Record<string, unknown> }>(
      { body: protoPayload } as unknown as IncomingMessage
    );
    expect(Object.hasOwn(cleaned, 'constructor')).toBe(false);
    expect(Object.hasOwn(cleaned.nested, '__proto__')).toBe(false);
    expect(cleaned.nested.ok).toBe(1);

    const nestedArrPayload = JSON.parse(
      '{"items":[[{"__proto__":{"isAdmin":true},"val":42}]]}'
    );
    const cleanedArr = await readJsonBody<{ items: Array<Array<Record<string, unknown>>> }>(
      { body: nestedArrPayload } as unknown as IncomingMessage
    );
    expect(Object.hasOwn(cleanedArr.items[0][0], '__proto__')).toBe(false);
    expect(cleanedArr.items[0][0].val).toBe(42);

    const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
    await expect(readJsonBody({ body: deep } as unknown as IncomingMessage)).rejects.toThrow('INVALID_JSON');

    const deepArrays = { a: [[[[[[[{ ok: 1 }]]]]]]] };
    await expect(readJsonBody({ body: deepArrays } as unknown as IncomingMessage)).rejects.toThrow('INVALID_JSON');

    await expect(readJsonBody({ body: ['bad'] } as unknown as IncomingMessage)).rejects.toThrow('INVALID_JSON');

    const stream = Object.assign(new EventEmitter(), { headers: {} }) as unknown as IncomingMessage;
    const readPromise = readJsonBody(stream, 1024);
    stream.emit('data', Buffer.alloc(2048, 'a'));
    stream.emit('end');
    await expect(readPromise).rejects.toThrow('PAYLOAD_TOO_LARGE');

    await expect(
      readJsonBody({ body: { big: 'x'.repeat(2048) } } as unknown as IncomingMessage, 1024)
    ).rejects.toThrow('PAYLOAD_TOO_LARGE');

    const negLenStream = Object.assign(new EventEmitter(), {
      headers: { 'content-length': '-10' },
    }) as unknown as IncomingMessage;
    await expect(readJsonBody(negLenStream)).rejects.toThrow('INVALID_JSON');
  });

  it('ignores forwarding headers on direct access, resolves trusted proxy chains & hex-mapped IPv6, and rejects junk IPs', () => {
    const prevVercel = process.env.VERCEL;
    const prevTrustProxy = process.env.TRUST_PROXY;
    const prevTrustProxyHops = process.env.TRUST_PROXY_HOPS;
    const prevTrustProxyHeader = process.env.TRUST_PROXY_HEADER;

    try {
      delete process.env.VERCEL;
      delete process.env.TRUST_PROXY;
      delete process.env.TRUST_PROXY_HOPS;
      delete process.env.TRUST_PROXY_HEADER;

      expect(
        getClientIp({
          headers: {
            'x-vercel-forwarded-for': '1.2.3.4',
            'x-real-ip': '5.6.7.8',
            'x-forwarded-for': '9.9.9.9',
          },
          socket: { remoteAddress: '198.51.100.42' },
        } as unknown as IncomingMessage)
      ).toBe('198.51.100.42');

      process.env.TRUST_PROXY = 'true';
      expect(
        getClientIp({
          headers: { 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1, 203.0.113.10' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('203.0.113.10');

      expect(
        getClientIp({
          headers: { 'x-forwarded-for': '::ffff:c000:201' },
          socket: { remoteAddress: '::ffff:7f00:1' },
        } as unknown as IncomingMessage)
      ).toBe('::ffff:c000:201');

      expect(
        getClientIp({
          headers: { 'x-forwarded-for': 'not-an-ip/subnet, ---junk---' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('127.0.0.1');

      process.env.TRUST_PROXY_HOPS = '2';
      expect(
        getClientIp({
          headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.25, 198.51.100.250' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('203.0.113.25');

      process.env.TRUST_PROXY_HEADER = 'x-real-ip';
      expect(
        getClientIp({
          headers: { 'x-real-ip': '203.0.113.77', 'x-forwarded-for': '1.1.1.1, 198.51.100.250' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('203.0.113.77');

      delete process.env.TRUST_PROXY_HOPS;
      delete process.env.TRUST_PROXY_HEADER;
      expect(
        getClientIp({
          headers: { 'x-real-ip': '9.9.9.9' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('127.0.0.1');

      expect(
        getClientIp({
          headers: { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' },
          socket: { remoteAddress: '::ffff:198.51.100.99' },
        } as unknown as IncomingMessage)
      ).toBe('198.51.100.99');

      delete process.env.TRUST_PROXY;
      process.env.VERCEL = '1';
      expect(
        getClientIp({
          headers: { 'x-vercel-forwarded-for': '198.51.100.7', 'x-forwarded-for': '1.2.3.4' },
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as IncomingMessage)
      ).toBe('198.51.100.7');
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

  it('blocks CSRF, same-site subdomains, scheme downgrades, userinfo Host spoofs, non-JSON bodies, and sets security headers', () => {
    const prevVercel = process.env.VERCEL;
    try {
      delete process.env.VERCEL;

      const crossOrigin = createMockResponse();
      expect(
        verifySameOrigin(
          {
            headers: {
              host: '2048-online-leaderboard.vercel.app',
              'x-forwarded-host': 'evil-attacker.example',
              origin: 'https://evil-attacker.example',
            },
          } as unknown as IncomingMessage,
          crossOrigin.res
        )
      ).toBe(false);
      expect(crossOrigin.getStatus()).toBe(403);

      const sameSite = createMockResponse();
      expect(
        verifySameOrigin(
          { headers: { host: 'app.example.com', 'sec-fetch-site': 'same-site' } } as unknown as IncomingMessage,
          sameSite.res
        )
      ).toBe(false);
      expect(sameSite.getStatus()).toBe(403);
      expect(sameSite.getHeaders()['x-frame-options']).toBe('DENY');
      expect(sameSite.getHeaders()['x-content-type-options']).toBe('nosniff');

      const missingHost = createMockResponse();
      expect(
        verifySameOrigin({ headers: { origin: 'https://app.example.com' } } as unknown as IncomingMessage, missingHost.res)
      ).toBe(false);

      const nullOrigin = createMockResponse();
      expect(
        verifySameOrigin(
          { headers: { host: 'app.example.com', origin: 'null' } } as unknown as IncomingMessage,
          nullOrigin.res
        )
      ).toBe(false);

      const badReferer = createMockResponse();
      expect(
        verifySameOrigin(
          { headers: { host: 'app.example.com', referer: 'https://evil.example/csrf.html' } } as unknown as IncomingMessage,
          badReferer.res
        )
      ).toBe(false);

      const userinfoSpoof = createMockResponse();
      expect(
        verifySameOrigin(
          {
            headers: {
              host: 'evil.example@2048-online-leaderboard.vercel.app',
              origin: 'https://2048-online-leaderboard.vercel.app',
            },
          } as unknown as IncomingMessage,
          userinfoSpoof.res
        )
      ).toBe(false);

      const sameOrigin = createMockResponse();
      expect(
        verifySameOrigin(
          {
            headers: {
              host: '2048-online-leaderboard.vercel.app',
              origin: 'https://2048-online-leaderboard.vercel.app',
              'sec-fetch-site': 'same-origin',
            },
          } as unknown as IncomingMessage,
          sameOrigin.res
        )
      ).toBe(true);

      const schemeMismatch = createMockResponse();
      expect(
        verifySameOrigin(
          {
            headers: {
              host: '2048-online-leaderboard.vercel.app',
              'x-forwarded-proto': 'https',
              origin: 'http://2048-online-leaderboard.vercel.app',
            },
          } as unknown as IncomingMessage,
          schemeMismatch.res
        )
      ).toBe(false);

      process.env.VERCEL = '1';
      const vercelDowngrade = createMockResponse();
      expect(
        verifySameOrigin(
          {
            headers: {
              host: '2048-online-leaderboard.vercel.app',
              'x-forwarded-proto': 'http',
              origin: 'http://2048-online-leaderboard.vercel.app',
            },
          } as unknown as IncomingMessage,
          vercelDowngrade.res
        )
      ).toBe(false);

      const bypassCt = createMockResponse();
      expect(
        requireJsonContentType(
          { headers: { 'content-type': 'text/plain; boundary=application/json' } } as unknown as IncomingMessage,
          bypassCt.res
        )
      ).toBe(false);
      expect(bypassCt.getStatus()).toBe(415);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });

  it('enforces local and awaited distributed Upstash Redis rate limiting with PEXPIRE & 429 Retry-After', async () => {
    const req = {
      headers: { 'x-forwarded-for': '203.0.113.99' },
      socket: {},
    } as unknown as IncomingMessage;

    expect(enforceRateLimit(req, createMockResponse().res, 'test-sec', 2, 60_000)).toBe(true);
    expect(enforceRateLimit(req, createMockResponse().res, 'test-sec', 2, 60_000)).toBe(true);
    const limited = createMockResponse();
    expect(enforceRateLimit(req, limited.res, 'test-sec', 2, 60_000)).toBe(false);
    expect(limited.getStatus()).toBe(429);
    expect(limited.getHeaders()['retry-after']).toBeDefined();

    const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const prevFetch = globalThis.fetch;

    try {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'test-redis-token';

      // Verify first request (count === 1) awaits PEXPIRE pipeline before resolving
      const fetchCalls: string[] = [];
      let resolveExpire!: (res: Response) => void;
      const expirePromise = new Promise<Response>((resolve) => {
        resolveExpire = resolve;
      });
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        fetchCalls.push(String(init?.body ?? ''));
        if (fetchCalls.length === 1) {
          return Promise.resolve(
            new Response(JSON.stringify([{ result: 1 }, { result: -1 }]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          );
        }
        return expirePromise;
      }) as unknown as typeof fetch;

      let settled = false;
      const pendingFirst = enforceDistributedRateLimit(
        { headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.106.1' } } as unknown as IncomingMessage,
        createMockResponse().res,
        'auth-me',
        60,
        60_000
      ).then((allowed) => {
        settled = true;
        return allowed;
      });

      await vi.waitFor(() => {
        expect(fetchCalls).toHaveLength(2);
      });
      expect(fetchCalls[1]).toContain('PEXPIRE');
      await Promise.resolve();
      expect(settled).toBe(false);

      resolveExpire(
        new Response(JSON.stringify([{ result: 1 }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
      const firstOk = await pendingFirst;
      expect(settled).toBe(true);
      expect(firstOk).toBe(true);

      // Verify count > max returns 429 + Retry-After
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify([{ result: 25 }, { result: 45000 }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      ) as unknown as typeof fetch;

      const redisBlocked = createMockResponse();
      const allowed = await enforceDistributedRateLimit(
        { headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.106.2' } } as unknown as IncomingMessage,
        redisBlocked.res,
        'login',
        20,
        60_000
      );
      expect(allowed).toBe(false);
      expect(redisBlocked.getStatus()).toBe(429);
      expect(redisBlocked.getHeaders()['retry-after']).toBe('45');

      // PEXPIRE network failure must NOT discard an already-established Redis 429 denial
      let pexpireCall = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        pexpireCall += 1;
        if (pexpireCall === 1) {
          return new Response(JSON.stringify([{ result: 25 }, { result: -1 }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new Error('PEXPIRE timeout');
      }) as unknown as typeof fetch;

      const blockedDespiteExpireErr = createMockResponse();
      const deniedEvenIfExpireFails = await enforceDistributedRateLimit(
        { headers: { host: 'localhost:5173' }, socket: { remoteAddress: '198.51.106.3' } } as unknown as IncomingMessage,
        blockedDespiteExpireErr.res,
        'login',
        20,
        60_000
      );
      expect(deniedEvenIfExpireFails).toBe(false);
      expect(blockedDespiteExpireErr.getStatus()).toBe(429);

      // Counter lookup failure falls back cleanly to process-local rate limiter
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Redis lookup unreachable')) as unknown as typeof fetch;
      const fallbackReq = {
        headers: { host: 'localhost:5173' },
        socket: { remoteAddress: '198.51.106.4' },
      } as unknown as IncomingMessage;
      expect(await enforceDistributedRateLimit(fallbackReq, createMockResponse().res, 'lookup-fallback', 1, 60_000)).toBe(true);
      const fallbackBlocked = createMockResponse();
      expect(await enforceDistributedRateLimit(fallbackReq, fallbackBlocked.res, 'lookup-fallback', 1, 60_000)).toBe(false);
      expect(fallbackBlocked.getStatus()).toBe(429);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
      if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    }
  });
});
