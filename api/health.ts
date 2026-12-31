import type { IncomingMessage, ServerResponse } from 'node:http';
import { DatabaseNotConfiguredError, getPool } from './_lib/db.js';
import { methodNotAllowed, sendJson } from './_lib/http.js';
import { enforceDistributedRateLimit } from './_lib/rateLimit.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  if (!(await enforceDistributedRateLimit(req, res, 'health-get', 60, 60_000))) return;

  try {
    const pool = await getPool();
    await pool.query('SELECT 1');
    const rateLimitMode =
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
        ? 'redis'
        : 'memory';
    sendJson(res, 200, { ok: true, database: 'connected', rateLimitMode });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      sendJson(res, 503, { ok: false, database: 'not_configured' });
      return;
    }
    console.error('Health DB check failed:', err instanceof Error ? err.message : err);
    sendJson(res, 503, { ok: false, database: 'unavailable' });
  }
}
