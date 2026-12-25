import { isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendJson } from './http.js';

interface Bucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __game2048RateBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__game2048RateBuckets) {
    globalForRateLimit.__game2048RateBuckets = new Map<string, Bucket>();
  }
  return globalForRateLimit.__game2048RateBuckets;
}

function normalizeIpCandidate(raw: string): string | null {
  const zoneStripped = raw.trim().toLowerCase().split('%')[0];
  if (!zoneStripped || zoneStripped.length > 64) return null;
  const dottedMapped = zoneStripped.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  const candidate = dottedMapped ? dottedMapped[1] : zoneStripped;
  if (isIP(candidate) === 0) return null;
  return candidate;
}

function decodeHexMappedIpv4(ip: string): string | null {
  const match = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!match) return null;
  const hi = Number.parseInt(match[1], 16);
  const lo = Number.parseInt(match[2], 16);
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isLoopbackOrPrivateIp(ip: string): boolean {
  const rawNorm = normalizeIpCandidate(ip) ?? '';
  const normalized = decodeHexMappedIpv4(rawNorm) ?? rawNorm;
  if (normalized === '127.0.0.1' || normalized === '::1') return true;
  if (normalized.startsWith('10.') || normalized.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(normalized)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(normalized)) return true;
  return false;
}

function getTrustedProxyHops(): number {
  const parsed = Number.parseInt(process.env.TRUST_PROXY_HOPS || '1', 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function selectForwardedClientIp(forwardedHeader: string, hops: number): string | null {
  const parts = forwardedHeader
    .split(',')
    .map((entry) => normalizeIpCandidate(entry))
    .filter((entry): entry is string => Boolean(entry));
  if (parts.length === 0) return null;
  const idx = Math.max(0, parts.length - hops);
  return parts[idx];
}

export function getClientIp(req: IncomingMessage): string {
  const rawRemote = req.socket?.remoteAddress;
  const remote = typeof rawRemote === 'string' ? normalizeIpCandidate(rawRemote) : null;

  // Only trust Vercel edge headers when actually running inside the Vercel runtime
  if (process.env.VERCEL === '1') {
    const vercelIp = req.headers['x-vercel-forwarded-for'];
    if (typeof vercelIp === 'string' && vercelIp.trim()) {
      const first = normalizeIpCandidate(vercelIp.split(',')[0]);
      if (first) return first;
    }
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const first = normalizeIpCandidate(forwarded.split(',')[0]);
      if (first) return first;
    }
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      const normalized = normalizeIpCandidate(realIp);
      if (normalized) return normalized;
    }
    return remote || 'unknown';
  }

  // Behind an explicit reverse proxy (TRUST_PROXY=true) whose socket peer is loopback/private
  if (process.env.TRUST_PROXY === 'true' && remote && isLoopbackOrPrivateIp(remote)) {
    // Allow explicit opt-in when deployment specifically guarantees a proxy-overwritten X-Real-IP
    if (process.env.TRUST_PROXY_HEADER === 'x-real-ip') {
      const realIp = req.headers['x-real-ip'];
      if (typeof realIp === 'string' && realIp.trim()) {
        const normalized = normalizeIpCandidate(realIp);
        if (normalized) return normalized;
      }
    }

    // Prefer X-Forwarded-For selected by trusted proxy hop count so unsanitized client X-Real-IP
    // cannot override verified X-Forwarded-For and trailing shared intermediaries are skipped
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const selected = selectForwardedClientIp(forwarded, getTrustedProxyHops());
      if (selected) return selected;
    }
  }

  // Direct backend connection: never accept client-controlled forwarding headers
  return remote || 'unknown';
}

export function enforceRateLimitKey(
  res: ServerResponse,
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const buckets = getBuckets();

  if (buckets.size > 1000) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
    if (buckets.size > 5000) {
      const toEvict = buckets.size - 4000;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed += 1;
        if (removed >= toEvict) break;
      }
    }
  }

  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    sendJson(
      res,
      429,
      { ok: false, error: 'Too many requests. Please wait a moment and try again.' },
      { 'Retry-After': String(retryAfterSec) }
    );
    return false;
  }

  existing.count += 1;
  return true;
}

export function enforceRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  keyPrefix: string,
  maxRequests: number,
  windowMs: number
): boolean {
  return enforceRateLimitKey(res, `${keyPrefix}:${getClientIp(req)}`, maxRequests, windowMs);
}

/**
 * Enforces cross-instance rate limiting via Upstash Redis REST when UPSTASH_REDIS_REST_URL
 * and UPSTASH_REDIS_REST_TOKEN are configured, falling back to process-local buckets otherwise.
 */
export async function enforceDistributedRateLimitKey(
  res: ServerResponse,
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (redisUrl && redisToken && typeof fetch === 'function') {
    const namespacedKey = `rl:2048:${key}`;
    let count = NaN;
    let pttl = -1;
    let lookupSucceeded = false;

    try {
      const pipelineRes = await fetch(`${redisUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', namespacedKey],
          ['PTTL', namespacedKey],
        ]),
        signal: AbortSignal.timeout(1200),
      });

      if (pipelineRes.ok) {
        const results = (await pipelineRes.json()) as Array<{ result?: unknown }>;
        const parsedCount = Number(results?.[0]?.result ?? NaN);
        const parsedPttl = Number(results?.[1]?.result ?? -1);
        if (Number.isFinite(parsedCount)) {
          count = parsedCount;
          pttl = Number.isFinite(parsedPttl) ? parsedPttl : -1;
          lookupSucceeded = true;
        }
      }
    } catch {
      // Fall back to in-memory limiter if Upstash counter lookup fails or times out
    }

    if (lookupSucceeded) {
      if (count === 1 || pttl < 0) {
        try {
          await fetch(`${redisUrl}/pipeline`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${redisToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify([['PEXPIRE', namespacedKey, String(windowMs)]]),
            signal: AbortSignal.timeout(1000),
          });
        } catch {
          // Keep the Redis counter result & denial intact even if expiration fails
        }
      }

      if (count > maxRequests) {
        const effectiveTtlMs = pttl > 0 ? pttl : windowMs;
        const retryAfterSec = Math.max(1, Math.ceil(effectiveTtlMs / 1000));
        sendJson(
          res,
          429,
          { ok: false, error: 'Too many requests. Please wait a moment and try again.' },
          { 'Retry-After': String(retryAfterSec) }
        );
        return false;
      }
      return true;
    }
  }

  return enforceRateLimitKey(res, key, maxRequests, windowMs);
}

export async function enforceDistributedRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  keyPrefix: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  return enforceDistributedRateLimitKey(
    res,
    `${keyPrefix}:${getClientIp(req)}`,
    maxRequests,
    windowMs
  );
}
