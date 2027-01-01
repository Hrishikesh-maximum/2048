import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Pool, RowDataPacket } from 'mysql2/promise';

const COOKIE_NAME = 'game2048_session';
const OAUTH_STATE_COOKIE_NAME = 'game2048_oauth_state';
const OAUTH_STATE_COOKIE_PATH = '/api/auth/google/callback';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const STATE_COOKIE_MAX_AGE_SECONDS = 60 * 10; // 10 minutes
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LEN = 64;
const DUMMY_PASSWORD_SALT = Buffer.from('00112233445566778899aabbccddeeff', 'hex');

function deriveScryptKey(password: string, salt: Buffer, n = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEY_LEN,
      { N: n, r, p, maxmem: 32 * 1024 * 1024 },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export function validatePasswordInput(rawPassword: unknown, requireMinLength: boolean): string | null {
  if (typeof rawPassword !== 'string') return 'Password is required.';
  if (rawPassword.length > 128) return 'Password must be 128 characters or fewer.';
  if (rawPassword.trim().length === 0) return 'Password cannot be blank.';
  if (requireMinLength && rawPassword.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await deriveScryptKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!password || password.length > 128) {
    return false;
  }
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) {
    // Perform dummy derivation so missing-hash vs wrong-password timing stays uniform
    await deriveScryptKey(password, DUMMY_PASSWORD_SALT);
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 6) {
    await deriveScryptKey(password, DUMMY_PASSWORD_SALT);
    return false;
  }

  const n = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 1024 ||
    n > 65536 ||
    r < 1 ||
    r > 16 ||
    p < 1 ||
    p > 8
  ) {
    await deriveScryptKey(password, DUMMY_PASSWORD_SALT);
    return false;
  }

  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (salt.length < 8 || expected.length !== SCRYPT_KEY_LEN) {
    await deriveScryptKey(password, DUMMY_PASSWORD_SALT);
    return false;
  }

  const actual = await deriveScryptKey(password, salt, n, r, p);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export interface SessionPayload {
  userId: number;
  email: string;
  cv?: string;
  exp: number;
}

export function computeCredentialVersion(
  passwordHash?: string | null,
  googleSub?: string | null
): string {
  const ph = typeof passwordHash === 'string' && passwordHash.length > 0 ? passwordHash : '';
  const gs = typeof googleSub === 'string' && googleSub.length > 0 ? googleSub : '';
  if (!ph && !gs) {
    return 'unlinked';
  }
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${ph}\0${gs}`)
    .digest('base64url')
    .slice(0, 22);
}

/** Keyed SHA-256 HMAC hex digest for ephemeral server slot credentials. */
export function computeKeyedDigestHex(value: string): string {
  return crypto
    .createHmac('sha256', getSharedDigestSecret())
    .update(value, 'utf8')
    .digest('hex');
}

function getSharedDigestSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && !WEAK_PLACEHOLDER_SECRETS.has(configured.toLowerCase())) {
    return getSessionSecret();
  }

  // Derive a consistent cross-instance key from shared persistence credentials when SESSION_SECRET is unset
  const sharedParts = [
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
    process.env.DATABASE_URL?.trim(),
    process.env.MYSQL_URL?.trim(),
    process.env.DB_HOST?.trim() && process.env.DB_USER?.trim() && process.env.DB_PASSWORD !== undefined
      ? `${process.env.DB_HOST.trim()}:${process.env.DB_USER.trim()}:${process.env.DB_PASSWORD}`
      : '',
  ].filter((part): part is string => Boolean(part && part.length > 0));

  if (sharedParts.length > 0) {
    return crypto
      .createHash('sha256')
      .update('game2048-shared-digest-v1\0')
      .update(sharedParts.join('\0'), 'utf8')
      .digest('hex');
  }

  return getSessionSecret();
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  nonce?: string;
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
    const prefix = fallbackEmail.split('@')[0].slice(0, 32);
    candidate = prefix.length >= 2 ? prefix : 'Player';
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
    (parsed.cv !== undefined &&
      (typeof parsed.cv !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(parsed.cv))) ||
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

export function buildSessionCookie(
  req: IncomingMessage,
  userId: number,
  email: string,
  credentialVersion?: string
): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload: SessionPayload = {
    userId,
    email,
    ...(credentialVersion !== undefined ? { cv: credentialVersion } : {}),
    exp,
  };
  const token = signPayload<SessionPayload>(payload);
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

interface CredentialVersionRow extends RowDataPacket {
  id: number;
  email: string;
  google_sub: string | null;
  password_hash: string | null;
}

/**
 * Verifies that a session cookie's embedded credential version (`cv`) still matches the
 * row's `password_hash` and `google_sub` state in the database.
 */
export async function verifySessionCredentials(
  pool: Pick<Pool, 'execute'>,
  session: SessionPayload
): Promise<boolean> {
  if (session.cv === undefined) {
    return true;
  }
  const [rows] = await pool.execute<CredentialVersionRow[]>(
    'SELECT id, email, google_sub, password_hash FROM users WHERE id = ? AND email = ? LIMIT 1',
    [session.userId, session.email]
  );
  const row = rows[0];
  if (!row) {
    return false;
  }
  return computeCredentialVersion(row.password_hash, row.google_sub) === session.cv;
}

export function buildOAuthStateCookie(
  req: IncomingMessage,
  state: string,
  codeVerifier: string,
  nonce?: string
): string {
  const maxAgeSeconds = Math.trunc(STATE_COOKIE_MAX_AGE_SECONDS);
  const exp = Math.floor(Date.now() / 1000) + maxAgeSeconds;
  const payload: OAuthStatePayload = {
    state,
    codeVerifier,
    ...(nonce ? { nonce } : {}),
    exp,
  };
  const token = signPayload<OAuthStatePayload>(payload);
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${token}`,
    `Path=${OAUTH_STATE_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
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
    (parsed.nonce !== undefined &&
      (typeof parsed.nonce !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(parsed.nonce))) ||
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
