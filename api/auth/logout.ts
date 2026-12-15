import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildClearSessionCookie } from '../_lib/auth';
import { methodNotAllowed, sendJson, verifySameOrigin } from '../_lib/http';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  if (!verifySameOrigin(req, res)) return;

  sendJson(
    res,
    200,
    { ok: true },
    { 'Set-Cookie': buildClearSessionCookie(req) }
  );
}
