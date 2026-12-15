import { describe, it, expect } from 'vitest';
import {
  normalizeAndValidateGmail,
  sanitizeDisplayName,
  maskEmail,
} from './auth';

describe('Gmail Auth & Sanitization Utilities', () => {
  it('validates and normalizes valid @gmail.com addresses', () => {
    expect(normalizeAndValidateGmail('  Player.One+2048@GMAIL.com  ')).toBe(
      'player.one+2048@gmail.com'
    );
    expect(normalizeAndValidateGmail('ab@gmail.com')).toBe('ab@gmail.com');
  });

  it('rejects non-gmail or malformed email addresses', () => {
    expect(normalizeAndValidateGmail('user@yahoo.com')).toBeNull();
    expect(normalizeAndValidateGmail('user@outlook.com')).toBeNull();
    expect(normalizeAndValidateGmail('bad..dots@gmail.com')).toBeNull();
    expect(normalizeAndValidateGmail('no-at-sign')).toBeNull();
    expect(normalizeAndValidateGmail('')).toBeNull();
    expect(normalizeAndValidateGmail(123)).toBeNull();
  });

  it('sanitizes display names and falls back to email prefix when empty', () => {
    expect(sanitizeDisplayName('  <b>Alice</b>  ')).toBe('bAlice/b');
    expect(sanitizeDisplayName('   Alex   Player  ')).toBe('Alex Player');
    expect(sanitizeDisplayName('', 'coolgamer@gmail.com')).toBe('coolgamer');
    expect(sanitizeDisplayName('A')).toBeNull();
  });

  it('masks email addresses safely for public leaderboard display', () => {
    expect(maskEmail('hrishikesh@gmail.com')).toBe('h***h@gmail.com');
    expect(maskEmail('ab@gmail.com')).toBe('a***@gmail.com');
  });
});
