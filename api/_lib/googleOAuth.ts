import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { normalizeAndValidateEmail, sanitizeDisplayName } from './auth.js';
import { getPool } from './db.js';
import { getTrustedRequestOrigin } from './http.js';

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  google_sub: string | null;
  password_hash?: string | null;
  display_name: string;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name?: string;
  hd?: string;
  isAuthoritative: boolean;
}

export interface GoogleRedirectInfo {
  redirectUri: string;
  configuredOrigin: string | null;
}

export function isAuthoritativeGoogleAccount(email: string, hd?: string): boolean {
  const atIdx = email.indexOf('@');
  const domain = atIdx !== -1 ? email.slice(atIdx + 1).toLowerCase() : '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return true;
  }
  const normalizedHd = hd?.trim().toLowerCase();
  return Boolean(normalizedHd && normalizedHd === domain);
}

export function buildVerifiedGoogleIdentity(raw: {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  hd?: unknown;
}): VerifiedGoogleIdentity | null {
  const sub = typeof raw.sub === 'string' ? raw.sub.trim() : '';
  if (!sub || sub.length > 255) return null;

  const verified = raw.email_verified === true || raw.email_verified === 'true';
  if (!verified) return null;

  const email = normalizeAndValidateEmail(raw.email);
  if (!email) return null;

  const hd = typeof raw.hd === 'string' && raw.hd.trim() ? raw.hd.trim().toLowerCase() : undefined;
  return {
    sub,
    email,
    name: typeof raw.name === 'string' ? raw.name : undefined,
    ...(hd ? { hd } : {}),
    isAuthoritative: isAuthoritativeGoogleAccount(email, hd),
  };
}

export function resolveGoogleRedirectInfo(
  req: IncomingMessage,
  trustedOrigin = getTrustedRequestOrigin(req)
): GoogleRedirectInfo | null {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      const isLoopback =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]';
      if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        return null;
      }
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
        return null;
      }
      return {
        redirectUri: parsed.toString(),
        configuredOrigin: parsed.origin,
      };
    } catch {
      return null;
    }
  }

  if (!trustedOrigin) return null;
  return {
    redirectUri: `${trustedOrigin}/api/auth/google/callback`,
    configuredOrigin: null,
  };
}

export function resolveGoogleRedirectUri(req: IncomingMessage): string | null {
  return resolveGoogleRedirectInfo(req)?.redirectUri ?? null;
}

export function extractVerifiedIdentityFromIdToken(
  idToken: string,
  expectedClientId: string,
  expectedNonce?: string
): VerifiedGoogleIdentity | null {
  if (!idToken || idToken.length > 8192) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      iss?: unknown;
      aud?: unknown;
      exp?: unknown;
      nonce?: unknown;
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
      hd?: unknown;
    };

    if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') {
      return null;
    }
    const audMatches =
      claims.aud === expectedClientId ||
      (Array.isArray(claims.aud) && claims.aud.includes(expectedClientId));
    if (!audMatches) {
      return null;
    }
    if (expectedNonce && claims.nonce !== expectedNonce) {
      return null;
    }
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
      return null;
    }
    if (claims.exp <= Math.floor(Date.now() / 1000) - 60) {
      return null;
    }

    return buildVerifiedGoogleIdentity(claims);
  } catch {
    return null;
  }
}

export async function exchangeGoogleAuthorizationCode(params: {
  code: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  codeVerifier: string;
  expectedNonce?: string;
}): Promise<
  | { ok: true; identity: VerifiedGoogleIdentity }
  | { ok: false; code: 'oauth_failed' | 'email_not_verified' }
> {
  if (typeof fetch !== 'function') {
    return { ok: false, code: 'oauth_failed' };
  }

  const form = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: params.codeVerifier,
  });
  if (params.clientSecret) {
    form.set('client_secret', params.clientSecret);
  }

  let tokenJson: { id_token?: unknown; access_token?: unknown } | null = null;
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(6000),
    });
    if (!tokenRes.ok) {
      return { ok: false, code: 'oauth_failed' };
    }
    tokenJson = (await tokenRes.json()) as { id_token?: unknown; access_token?: unknown };
  } catch {
    return { ok: false, code: 'oauth_failed' };
  }

  if (typeof tokenJson?.id_token === 'string') {
    const fromIdToken = extractVerifiedIdentityFromIdToken(
      tokenJson.id_token,
      params.clientId,
      params.expectedNonce
    );
    if (fromIdToken) {
      return { ok: true, identity: fromIdToken };
    }
    return { ok: false, code: 'email_not_verified' };
  }

  if (typeof tokenJson?.access_token === 'string' && tokenJson.access_token.length > 0) {
    try {
      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(4000),
      });
      if (!profileRes.ok) {
        return { ok: false, code: 'oauth_failed' };
      }
      const profile = (await profileRes.json()) as {
        sub?: unknown;
        email?: unknown;
        email_verified?: unknown;
        name?: unknown;
        hd?: unknown;
      };
      const fromUserInfo = buildVerifiedGoogleIdentity(profile);
      if (!fromUserInfo) {
        return { ok: false, code: 'email_not_verified' };
      }
      return { ok: true, identity: fromUserInfo };
    } catch {
      return { ok: false, code: 'oauth_failed' };
    }
  }

  return { ok: false, code: 'oauth_failed' };
}

export interface UpsertGoogleUserOptions {
  explicitDisplayName?: string;
  authenticatedUserId?: number;
  authenticatedEmail?: string;
}

export type UpsertGoogleUserResult =
  | {
      ok: true;
      user: {
        id: number;
        email: string;
        display_name: string;
        google_sub: string | null;
        password_hash?: string | null;
      };
    }
  | { ok: false; code: 'ownership_proof_required' | 'oauth_account_conflict' | 'oauth_failed' };

function isMysqlDupEntryError(err: unknown): boolean {
  return (
    Boolean(err) &&
    typeof err === 'object' &&
    ((err as { code?: string }).code === 'ER_DUP_ENTRY' ||
      (err as { errno?: number }).errno === 1062)
  );
}

/**
 * Resolves a verified Google identity primarily by immutable `google_sub`, updating changed
 * emails independently while gating migration of legacy email-only rows with explicit
 * authority or active-session ownership proof.
 */
export async function upsertVerifiedGoogleUser(
  identity: VerifiedGoogleIdentity,
  options?: UpsertGoogleUserOptions
): Promise<UpsertGoogleUserResult> {
  const pool = await getPool();
  const explicitName = options?.explicitDisplayName
    ? sanitizeDisplayName(options.explicitDisplayName)
    : null;

  // 1. Primary lookup by immutable Google `sub`
  const [bySubRows] = await pool.execute<UserRow[]>(
    'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE google_sub = ? LIMIT 1',
    [identity.sub]
  );
  const existingBySub = bySubRows[0];

  if (existingBySub) {
    const nextDisplayName = explicitName ?? existingBySub.display_name;
    try {
      await pool.execute<ResultSetHeader>(
        `UPDATE users
         SET email = ?, display_name = ?, last_login_at = CURRENT_TIMESTAMP
         WHERE id = ? AND google_sub = ?`,
        [identity.email, nextDisplayName, existingBySub.id, identity.sub]
      );
    } catch (err) {
      if (isMysqlDupEntryError(err)) {
        return { ok: false, code: 'oauth_account_conflict' };
      }
      throw err;
    }

    return {
      ok: true,
      user: {
        id: existingBySub.id,
        email: identity.email,
        display_name: nextDisplayName,
        google_sub: existingBySub.google_sub,
        password_hash: existingBySub.password_hash ?? null,
      },
    };
  }

  // 2. Legacy / email-keyed row lookup before creating a new `google_sub`-bound row
  const [byEmailRows] = await pool.execute<UserRow[]>(
    'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE email = ? LIMIT 1',
    [identity.email]
  );
  const existingByEmail = byEmailRows[0];

  if (existingByEmail) {
    if (existingByEmail.google_sub) {
      return { ok: false, code: 'oauth_account_conflict' };
    }

    const hasSessionOwnershipProof =
      options?.authenticatedUserId === existingByEmail.id &&
      (!options?.authenticatedEmail || options.authenticatedEmail === existingByEmail.email);

    if (hasSessionOwnershipProof) {
      const nextDisplayName = explicitName ?? existingByEmail.display_name;
      const [linkRes] = await pool.execute<ResultSetHeader>(
        `UPDATE users
         SET google_sub = ?, display_name = ?, last_login_at = CURRENT_TIMESTAMP
         WHERE id = ? AND email = ? AND google_sub IS NULL`,
        [identity.sub, nextDisplayName, existingByEmail.id, existingByEmail.email]
      );
      if (linkRes.affectedRows === 0) {
        return { ok: false, code: 'oauth_account_conflict' };
      }

      return {
        ok: true,
        user: {
          id: existingByEmail.id,
          email: existingByEmail.email,
          display_name: nextDisplayName,
          google_sub: identity.sub,
          password_hash: existingByEmail.password_hash ?? null,
        },
      };
    }

    // Non-authoritative identities cannot take over an unlinked email-keyed row without active-session proof
    if (!identity.isAuthoritative) {
      return { ok: false, code: 'ownership_proof_required' };
    }

    // Quarantine the unverified prior row before creating a clean Google-bound user row so
    // any prior registrant's password_hash and session cookie remain isolated from the verified user.
    let isolated = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const suffix = crypto.randomBytes(8).toString('hex');
      const isolatedEmail = `legacy+${existingByEmail.id}.${suffix}@isolated.invalid`;
      try {
        const [isolateRes] = await pool.execute<ResultSetHeader>(
          `UPDATE users
           SET email = ?
           WHERE id = ? AND google_sub IS NULL AND email = ?`,
          [isolatedEmail, existingByEmail.id, identity.email]
        );
        if (isolateRes.affectedRows === 0) {
          return { ok: false, code: 'oauth_account_conflict' };
        }
        isolated = true;
        break;
      } catch (err) {
        if (!isMysqlDupEntryError(err)) {
          throw err;
        }
      }
    }
    if (!isolated) {
      return { ok: false, code: 'oauth_account_conflict' };
    }
  }

  // 3. New account creation bound permanently to `(google_sub, email)`
  const fallbackName =
    explicitName ??
    sanitizeDisplayName(identity.name, identity.email) ??
    sanitizeDisplayName('', identity.email) ??
    'Player';

  try {
    const [insertRes] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (email, google_sub, display_name, last_login_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
      [identity.email, identity.sub, fallbackName]
    );
    return {
      ok: true,
      user: {
        id: insertRes.insertId,
        email: identity.email,
        display_name: fallbackName,
        google_sub: identity.sub,
        password_hash: null,
      },
    };
  } catch (err) {
    if (!isMysqlDupEntryError(err)) {
      throw err;
    }
    const [retryRows] = await pool.execute<UserRow[]>(
      'SELECT id, email, google_sub, password_hash, display_name FROM users WHERE google_sub = ? LIMIT 1',
      [identity.sub]
    );
    const retryUser = retryRows[0];
    if (retryUser) {
      return {
        ok: true,
        user: {
          id: retryUser.id,
          email: retryUser.email,
          display_name: retryUser.display_name,
          google_sub: retryUser.google_sub,
          password_hash: retryUser.password_hash ?? null,
        },
      };
    }
    return { ok: false, code: 'oauth_account_conflict' };
  }
}
