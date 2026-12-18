import type { IncomingMessage, ServerResponse } from 'node:http';

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  data: unknown,
  extraHeaders: Record<string, string | string[]> = {}
): void {
  const body = JSON.stringify(data);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end(body);
}

export function methodNotAllowed(res: ServerResponse, allowed: string[]): void {
  sendJson(
    res,
    405,
    { ok: false, error: `Method not allowed. Expected: ${allowed.join(', ')}` },
    { Allow: allowed.join(', ') }
  );
}

export function getQueryParam(req: IncomingMessage, key: string): string | null {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(key);
  } catch {
    return null;
  }
}

export function verifySameOrigin(req: IncomingMessage, res: ServerResponse): boolean {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite === 'cross-site') {
    sendJson(res, 403, { ok: false, error: 'Cross-site requests are not allowed.' });
    return false;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim() !== '') {
    const forwardedHost = req.headers['x-forwarded-host'];
    const hostHeader =
      req.headers.host ||
      (typeof forwardedHost === 'string' && forwardedHost.trim()
        ? forwardedHost.split(',')[0].trim()
        : undefined);

    if (hostHeader) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== hostHeader) {
          sendJson(res, 403, { ok: false, error: 'Origin mismatch.' });
          return false;
        }
      } catch {
        sendJson(res, 403, { ok: false, error: 'Invalid Origin header.' });
        return false;
      }
    }
  }

  return true;
}

export function requireJsonContentType(req: IncomingMessage, res: ServerResponse): boolean {
  const ct = req.headers['content-type'];
  if (typeof ct !== 'string' || !ct.toLowerCase().includes('application/json')) {
    sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
    return false;
  }
  return true;
}

function sanitizeJsonValue(value: unknown, depth: number): unknown {
  if (Array.isArray(value)) {
    if (depth > 6) {
      throw new Error('INVALID_JSON');
    }
    return value.map((item) => sanitizeJsonValue(item, depth + 1));
  }

  if (value && typeof value === 'object') {
    if (depth > 6) {
      throw new Error('INVALID_JSON');
    }
    const clean: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      clean[key] = sanitizeJsonValue(entryValue, depth + 1);
    }
    return clean;
  }

  return value;
}

function stripDangerousKeys(obj: Record<string, unknown>): Record<string, unknown> {
  return sanitizeJsonValue(obj, 0) as Record<string, unknown>;
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage,
  maxBytes = 16 * 1024
): Promise<T> {
  let preParsed: unknown;
  try {
    preParsed = (req as IncomingMessage & { body?: unknown }).body;
  } catch {
    throw new Error('INVALID_JSON');
  }
  if (preParsed !== undefined) {
    if (typeof preParsed === 'string') {
      if (Buffer.byteLength(preParsed, 'utf8') > maxBytes) {
        throw new Error('PAYLOAD_TOO_LARGE');
      }
      try {
        const parsed = preParsed ? JSON.parse(preParsed) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('INVALID_JSON');
        }
        return stripDangerousKeys(parsed as Record<string, unknown>) as T;
      } catch {
        throw new Error('INVALID_JSON');
      }
    }
    if (
      preParsed &&
      typeof preParsed === 'object' &&
      !Array.isArray(preParsed) &&
      !Buffer.isBuffer(preParsed)
    ) {
      return stripDangerousKeys(preParsed as Record<string, unknown>) as T;
    }
    if (!Buffer.isBuffer(preParsed)) {
      throw new Error('INVALID_JSON');
    }
  }

  const contentLengthHeader = req.headers?.['content-length'];
  if (typeof contentLengthHeader === 'string') {
    const declaredLen = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
  }

  return new Promise<T>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({} as T);
          return;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('INVALID_JSON'));
          return;
        }
        resolve(stripDangerousKeys(parsed as Record<string, unknown>) as T);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}
