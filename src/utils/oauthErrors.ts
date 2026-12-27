const OAUTH_ERROR_MESSAGES = new Map<string, string>([
  ['access_denied', 'Google sign-in was cancelled. You can retry or continue as Guest.'],
  ['oauth_not_configured', 'Google OAuth 2.0 is not configured on this server.'],
  ['invalid_oauth_state', 'Sign-in session expired or did not match. Please try again.'],
  ['email_not_verified', 'Please use a Google account with a verified email address.'],
  [
    'ownership_proof_required',
    'Existing account requires verified domain authority or active-session link confirmation.',
  ],
  ['oauth_account_conflict', 'This email is already linked to a different Google account.'],
  [
    'database_offline',
    'Leaderboard database is temporarily unavailable. Play as Guest to save locally.',
  ],
  ['oauth_failed', 'Google sign-in could not be completed. Please try again.'],
]);

/**
 * Resolves the `authError` query string parameter into a user-safe message without prototype lookups.
 */
export function parseOAuthQueryError(search: string): string | null {
  if (!search) return null;
  const authError = new URLSearchParams(search).get('authError');
  if (!authError) return null;
  return OAUTH_ERROR_MESSAGES.get(authError) ?? OAUTH_ERROR_MESSAGES.get('oauth_failed')!;
}
