import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const COOKIE_NAME = 'game2048_session';
const OAUTH_STATE_COOKIE_NAME = 'game2048_oauth_state';
const OAUTH_STATE_COOKIE_PATH = '/api/auth/google/callback';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

export interface SessionPayload {
  userId: number;
  email: string;
  exp: number;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  exp: number;
}

const globalForSecret = globalThis as typeof globalThis & {
  __game2048EphemeralSecret?: string;
  __game2048WarnedWeakSecret?: boolean;
};

const WEAK_PLACEHOLDER_SECRETS = new Set([
  'replace_with_a_long_random_secret_string',
  'changeme',
  'secret',
  'default',
  'password',
  'session_secret',
]);

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && !WEAK_PLACEHOLDER_SECRETS.has(configured.toLowerCase())) {
    if (configured.length < 32 && !globalForSecret.__game2048WarnedWeakSecret) {
      globalForSecret.__game2048WarnedWeakSecret = true;
      console.warn(
        'SESSION_SECRET is shorter than 32 characters; consider rotating to a longer random secret.'
      );
    }
    return configured;
  }

  if (configured && !globalForSecret.__game2048WarnedWeakSecret) {
    globalForSecret.__game2048WarnedWeakSecret = true;
    console.warn(
      'SESSION_SECRET uses an example placeholder; falling back to an ephemeral 256-bit secret.'
    );
  }

  if (!globalForSecret.__game2048EphemeralSecret) {
    // Fallback ephemeral secret if env var is omitted or placeholder (sessions reset on cold start)
    globalForSecret.__game2048EphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSecret.__game2048EphemeralSecret;
}

export function normalizeAndValidateEmail(rawEmail: unknown): string | null {
  if (typeof rawEmail !== 'string') return null;
  const email = rawEmail.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;

  const atIdx = email.indexOf('@');
  if (atIdx <= 0 || atIdx !== email.lastIndexOf('@')) return null;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);

  if (
    local.length === 0 ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9._+'-]+$/.test(local)
  ) {
    return null;
  }

  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
    return null;
  }

  return email;
}

export function normalizeAndValidateGmail(rawEmail: unknown): string | null {
  if (typeof rawEmail !== 'string') return null;
  const email = rawEmail.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;

  const gmailRegex = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@gmail\.com$/;
  if (!gmailRegex.test(email) || email.includes('..')) return null;

  return email;
}

export function sanitizeDisplayName(rawName: unknown, fallbackEmail?: string): string | null {
  const input = typeof rawName === 'string' ? rawName : '';
  // Remove C0/C1 control characters, bidi/zero-width overrides, and HTML angle brackets
  let candidate = Array.from(input)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (code < 32 || (code >= 127 && code <= 159)) return false;
      if (
        (code >= 0x200b && code <= 0x200f) ||
        (code >= 0x2028 && code <= 0x202f) ||
        (code >= 0x2060 && code <= 0x206f) ||
        code === 0xfeff
      ) {
        return false;
      }
      return ch !== '<' && ch !== '>';
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

  if (!candidate && fallbackEmail) {
    candidate = fallbackEmail.split('@')[0].slice(0, 32);
  }

  if (candidate.length < 2 || candidate.length > 40) {
    return null;
  }

  return candidate;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@gmail.com';
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

function signPayload<T extends object>(payload: T): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifySignedPayload<T>(token: string): T | null {
  if (!token || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!/^[A-Za-z0-9_-]{8,1024}$/.test(encoded) || !/^[A-Za-z0-9_-]{16,256}$/.test(signature)) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function verifyToken(token: string): SessionPayload | null {
  const parsed = verifySignedPayload<SessionPayload>(token);
  if (
    !parsed ||
    typeof parsed.userId !== 'number' ||
    !Number.isInteger(parsed.userId) ||
    parsed.userId <= 0 ||
    typeof parsed.email !== 'string' ||
    !normalizeAndValidateEmail(parsed.email) ||
    typeof parsed.exp !== 'number' ||
    !Number.isFinite(parsed.exp)
  ) {
    return null;
  }
  if (Date.now() / 1000 > parsed.exp) {
    return null;
  }
  return parsed;
}

function extractSingleCookie(req: IncomingMessage, cookieName: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader || cookieHeader.length > 4096) return null;

  let matchedValue: string | null = null;
  const cookies = cookieHeader.split(';');
  for (const cookie of cookies) {
    const idx = cookie.indexOf('=');
    if (idx === -1) continue;
    const name = cookie.slice(0, idx).trim();
    if (name === cookieName) {
      if (matchedValue !== null) {
        // Reject ambiguous duplicate cookies
        return null;
      }
      matchedValue = cookie.slice(idx + 1).trim();
    }
  }
  return matchedValue;
}

function isHttpsRequest(req: IncomingMessage): boolean {
  if (process.env.VERCEL === '1') {
    return true;
  }
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return process.env.NODE_ENV === 'production';
}

export function buildSessionCookie(req: IncomingMessage, userId: number, email: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = signPayload<SessionPayload>({ userId, email, exp });
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookie(req: IncomingMessage): string {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function getSessionFromRequest(req: IncomingMessage): SessionPayload | null {
  const value = extractSingleCookie(req, COOKIE_NAME);
  return value ? verifyToken(value) : null;
}

export function buildOAuthStateCookie(
  req: IncomingMessage,
  state: string,
  codeVerifier: string
): string {
  const exp = Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS;
  const token = signPayload<OAuthStatePayload>({ state, codeVerifier, exp });
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${token}`,
    `Path=${OAUTH_STATE_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${OAUTH_STATE_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearOAuthStateCookie(req: IncomingMessage): string {
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=`,
    `Path=${OAUTH_STATE_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function getOAuthStateFromRequest(req: IncomingMessage): OAuthStatePayload | null {
  const value = extractSingleCookie(req, OAUTH_STATE_COOKIE_NAME);
  if (!value) return null;
  const parsed = verifySignedPayload<OAuthStatePayload>(value);
  if (
    !parsed ||
    typeof parsed.state !== 'string' ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(parsed.state) ||
    typeof parsed.codeVerifier !== 'string' ||
    !/^[A-Za-z0-9._~-]{43,128}$/.test(parsed.codeVerifier) ||
    typeof parsed.exp !== 'number' ||
    !Number.isFinite(parsed.exp)
  ) {
    return null;
  }
  if (Date.now() / 1000 > parsed.exp) {
    return null;
  }
  return parsed;
}
