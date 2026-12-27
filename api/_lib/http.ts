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
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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

export function sendRedirect(
  res: ServerResponse,
  location: string,
  extraHeaders: Record<string, string | string[]> = {}
): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end();
}

export function getValidatedHostHeader(req: IncomingMessage): string {
  const trustedProxy = process.env.VERCEL === '1' || process.env.TRUST_PROXY === 'true';
  const rawHost = req.headers.host;
  const forwardedHost = trustedProxy ? req.headers['x-forwarded-host'] : undefined;
  const rawHostCandidate =
    (typeof rawHost === 'string' && rawHost.trim()) ||
    (typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0].trim()
      : '');
  if (!rawHostCandidate || /[\s,/\\@?#]/.test(rawHostCandidate)) {
    return '';
  }
  for (let i = 0; i < rawHostCandidate.length; i++) {
    const code = rawHostCandidate.charCodeAt(i);
    if (code <= 31 || code === 127) return '';
  }
  return rawHostCandidate.toLowerCase();
}

export function getTrustedRequestOrigin(req: IncomingMessage): string | null {
  const host = getValidatedHostHeader(req);
  if (!host) return null;
  if (!/^(\[[a-f0-9:]+\]|[a-z0-9.-]+)(:\d{1,5})?$/.test(host)) {
    return null;
  }

  const hostnameOnly = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0];
  const isLoopback =
    hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1' || hostnameOnly === '[::1]';

  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    process.env.VERCEL === '1'
      ? 'https'
      : typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim().toLowerCase() === 'https'
      ? 'https'
      : isLoopback
      ? 'http'
      : process.env.NODE_ENV === 'production'
      ? 'https'
      : 'http';

  return `${proto}://${host}`;
}

export function verifySameOrigin(req: IncomingMessage, res: ServerResponse): boolean {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (
    typeof secFetchSite === 'string' &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'none'
  ) {
    sendJson(res, 403, { ok: false, error: 'Cross-site requests are not allowed.' });
    return false;
  }

  const hostHeader = getValidatedHostHeader(req);

  const checkOriginUrl = (candidate: string): boolean => {
    if (!hostHeader) {
      sendJson(res, 403, { ok: false, error: 'Missing Host header.' });
      return false;
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        sendJson(res, 403, { ok: false, error: 'Unsupported Origin scheme.' });
        return false;
      }

      const forwardedProto = req.headers['x-forwarded-proto'];
      const expectedProto =
        process.env.VERCEL === '1'
          ? 'https'
          : typeof forwardedProto === 'string'
          ? forwardedProto.split(',')[0].trim().toLowerCase()
          : null;
      if (
        (expectedProto === 'https' && parsed.protocol !== 'https:') ||
        (expectedProto === 'http' && parsed.protocol !== 'http:')
      ) {
        sendJson(res, 403, { ok: false, error: 'Origin protocol mismatch.' });
        return false;
      }

      if (parsed.host.toLowerCase() !== hostHeader) {
        sendJson(res, 403, { ok: false, error: 'Origin mismatch.' });
        return false;
      }
      return true;
    } catch {
      sendJson(res, 403, { ok: false, error: 'Invalid Origin header.' });
      return false;
    }
  };

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim() !== '') {
    return checkOriginUrl(origin);
  }

  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.trim() !== '') {
    return checkOriginUrl(referer);
  }

  return true;
}

export function requireJsonContentType(req: IncomingMessage, res: ServerResponse): boolean {
  const ct = req.headers['content-type'];
  if (typeof ct !== 'string') {
    sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
    return false;
  }

  const mimeEssence = ct.split(';')[0].trim().toLowerCase();
  if (mimeEssence !== 'application/json' && mimeEssence !== 'application/problem+json') {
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

function parseJsonString<T>(rawText: string, maxBytes: number): T {
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  try {
    const parsed = rawText.trim() ? JSON.parse(rawText) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('INVALID_JSON');
    }
    return stripDangerousKeys(parsed as Record<string, unknown>) as T;
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_JSON') throw err;
    throw new Error('INVALID_JSON');
  }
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
      return parseJsonString<T>(preParsed, maxBytes);
    }
    if (Buffer.isBuffer(preParsed)) {
      if (preParsed.length > maxBytes) {
        throw new Error('PAYLOAD_TOO_LARGE');
      }
      return parseJsonString<T>(preParsed.toString('utf8'), maxBytes);
    }
    if (preParsed && typeof preParsed === 'object' && !Array.isArray(preParsed)) {
      let serializedLength = 0;
      try {
        serializedLength = Buffer.byteLength(JSON.stringify(preParsed), 'utf8');
      } catch {
        throw new Error('INVALID_JSON');
      }
      if (serializedLength > maxBytes) {
        throw new Error('PAYLOAD_TOO_LARGE');
      }
      return stripDangerousKeys(preParsed as Record<string, unknown>) as T;
    }
    throw new Error('INVALID_JSON');
  }

  const contentLengthHeader = req.headers?.['content-length'];
  if (typeof contentLengthHeader === 'string') {
    const declaredLen = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLen)) {
      if (declaredLen < 0) {
        throw new Error('INVALID_JSON');
      }
      if (declaredLen > maxBytes) {
        throw new Error('PAYLOAD_TOO_LARGE');
      }
    }
  }

  return new Promise<T>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      fn();
    };

    const timeoutId = setTimeout(() => {
      finish(() => reject(new Error('INVALID_JSON')));
    }, 10_000);

    req.on('data', (chunk: Buffer) => {
      if (tooLarge || settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        finish(() => reject(new Error('PAYLOAD_TOO_LARGE')));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        finish(() => reject(new Error('PAYLOAD_TOO_LARGE')));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          finish(() => resolve({} as T));
          return;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          finish(() => reject(new Error('INVALID_JSON')));
          return;
        }
        const clean = stripDangerousKeys(parsed as Record<string, unknown>) as T;
        finish(() => resolve(clean));
      } catch {
        finish(() => reject(new Error('INVALID_JSON')));
      }
    });

    req.on('error', (err) => finish(() => reject(err)));
  });
}
