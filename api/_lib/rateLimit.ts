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

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function enforceRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  keyPrefix: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const buckets = getBuckets();

  // Opportunistic cleanup so map never grows unboundedly
  if (buckets.size > 1000) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }

  const key = `${keyPrefix}:${getClientIp(req)}`;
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
