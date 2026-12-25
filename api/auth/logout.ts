import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildClearSessionCookie } from '../_lib/auth.js';
import { methodNotAllowed, sendJson, verifySameOrigin } from '../_lib/http.js';
import { enforceDistributedRateLimit } from '../_lib/rateLimit.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  if (!verifySameOrigin(req, res)) return;
  if (!(await enforceDistributedRateLimit(req, res, 'logout', 30, 60_000))) return;

  sendJson(
    res,
    200,
    { ok: true },
    { 'Set-Cookie': buildClearSessionCookie(req) }
  );
}
