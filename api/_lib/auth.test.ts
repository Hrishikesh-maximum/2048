// @vitest-environment node
import type { IncomingMessage } from 'node:http';
import { describe, it, expect } from 'vitest';
import {
  buildSessionCookie,
  getSessionFromRequest,
  hashPassword,
  normalizeAndValidateEmail,
  normalizeAndValidateGmail,
  sanitizeDisplayName,
  maskEmail,
  validatePasswordInput,
  verifyPassword,
} from './auth';

describe('Gmail & Google OAuth Auth Utilities', () => {
  it('validates and normalizes valid @gmail.com and verified Workspace addresses', () => {
    expect(normalizeAndValidateGmail('  Player.One+2048@GMAIL.com  ')).toBe(
      'player.one+2048@gmail.com'
    );
    expect(normalizeAndValidateGmail('ab@gmail.com')).toBe('ab@gmail.com');

    expect(normalizeAndValidateEmail('  Alice.Dev@Acme-Corp.io ')).toBe('alice.dev@acme-corp.io');
    expect(normalizeAndValidateEmail('bob@sub.domain.edu')).toBe('bob@sub.domain.edu');
    expect(normalizeAndValidateEmail("o'connor@acme-corp.io")).toBe("o'connor@acme-corp.io");
    expect(normalizeAndValidateEmail('_ops@acme-corp.io')).toBe('_ops@acme-corp.io');
    expect(normalizeAndValidateEmail('ops_@acme-corp.io')).toBe('ops_@acme-corp.io');
    expect(normalizeAndValidateEmail('-team-@acme-corp.io')).toBe('-team-@acme-corp.io');
  });

  it('rejects non-gmail for legacy helper and rejects malformed email addresses for all helpers', () => {
    expect(normalizeAndValidateGmail('user@yahoo.com')).toBeNull();
    expect(normalizeAndValidateGmail('user@outlook.com')).toBeNull();
    expect(normalizeAndValidateGmail('_user@gmail.com')).toBeNull();
    expect(normalizeAndValidateGmail("o'connor@gmail.com")).toBeNull();
    expect(normalizeAndValidateGmail('bad..dots@gmail.com')).toBeNull();
    expect(normalizeAndValidateEmail('bad..dots@company.com')).toBeNull();
    expect(normalizeAndValidateEmail('.leadingdot@company.com')).toBeNull();
    expect(normalizeAndValidateEmail('trailingdot.@company.com')).toBeNull();
    expect(normalizeAndValidateEmail('user@localhost')).toBeNull();
    expect(normalizeAndValidateEmail('no-at-sign')).toBeNull();
    expect(normalizeAndValidateEmail('')).toBeNull();
    expect(normalizeAndValidateEmail(123)).toBeNull();
  });

  it('sanitizes display names and falls back to email prefix when empty', () => {
    expect(sanitizeDisplayName('  <b>Alice</b>  ')).toBe('bAlice/b');
    expect(sanitizeDisplayName('   Alex   Player  ')).toBe('Alex Player');
    expect(sanitizeDisplayName('', 'coolgamer@gmail.com')).toBe('coolgamer');
    expect(sanitizeDisplayName('', 'a@company.io')).toBe('Player');
    expect(sanitizeDisplayName('A')).toBeNull();
  });

  it('masks email addresses safely for public leaderboard display', () => {
    expect(maskEmail('hrishikesh@gmail.com')).toBe('h***h@gmail.com');
    expect(maskEmail('ab@gmail.com')).toBe('a***@gmail.com');
  });

  it('issues and verifies signed session cookies for Google Workspace domain emails', () => {
    const req = { headers: { host: 'localhost:5173' } } as unknown as IncomingMessage;
    const cookie = buildSessionCookie(req, 515, 'alice@acme-corp.io').split(';')[0];
    const parsed = getSessionFromRequest({ headers: { cookie } } as unknown as IncomingMessage);
    expect(parsed?.userId).toBe(515);
    expect(parsed?.email).toBe('alice@acme-corp.io');
  });

  it('hashes passwords with unique per-user scrypt salts and verifies safely', async () => {
    expect(validatePasswordInput('', true)).toBeTruthy();
    expect(validatePasswordInput('short', true)).toBeTruthy();
    expect(validatePasswordInput('short', false)).toBeNull();
    expect(validatePasswordInput('strong-pass-2048', true)).toBeNull();

    const hashA = await hashPassword('strong-pass-2048');
    const hashB = await hashPassword('strong-pass-2048');
    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith('scrypt$')).toBe(true);

    expect(await verifyPassword('strong-pass-2048', hashA)).toBe(true);
    expect(await verifyPassword('wrong-pass-2048', hashA)).toBe(false);
    expect(await verifyPassword('strong-pass-2048', null)).toBe(false);
    expect(await verifyPassword('strong-pass-2048', 'invalid-hash')).toBe(false);
  });
});
