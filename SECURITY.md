# Security Policy

## Supported Versions

Security updates are applied to the active `main` branch and the live production deployment at `https://2048-online-leaderboard.vercel.app/`.

| Version / Branch | Supported |
| --- | --- |
| `main` (latest deployed release) | Yes |
| Older commits / snapshots | No |

## Reporting a Vulnerability

Please **do not** disclose potential security vulnerabilities in public GitHub issues, pull requests, or discussions.

Report vulnerabilities privately using **GitHub Private Vulnerability Reporting**:

- Open a private draft advisory at: <https://github.com/Hrishikesh-maximum/2048/security/advisories/new>

When submitting a report, please include:

- A clear description of the vulnerability and its potential impact.
- Affected endpoint(s), component(s), or configuration requirements.
- Step-by-step reproduction instructions or a minimal proof-of-concept request (without running disruptive load tests or targeting other users' data).
- Suggested remediation or mitigation ideas, if any.

You can expect an acknowledgment and initial triage review once submitted via GitHub Security Advisories, followed by coordinated remediation and release notes when fixed.

## Security Architecture & Controls

Key security controls enforced across the codebase include:

- **Authentication & Sessions** ([api/_lib/auth.ts](api/_lib/auth.ts), [api/_lib/googleOAuth.ts](api/_lib/googleOAuth.ts)):
  - Passwords hashed with `crypto.scrypt` (`N=16384`, per-user 16-byte random salt) and constant-time comparison (`crypto.timingSafeEqual`).
  - `HttpOnly`, `SameSite=Lax`, `Secure` (production/HTTPS) HMAC-SHA256 session cookies carrying credential-version revocation tokens (`cv`).
  - Google OAuth 2.0 Authorization Code + PKCE + OIDC `nonce` bound to validated origins and `HttpOnly` state cookies, with strict ownership checks / isolation for legacy rows.
- **API Request & Abuse Protection** ([api/_lib/http.ts](api/_lib/http.ts), [api/_lib/rateLimit.ts](api/_lib/rateLimit.ts), [api/_lib/replayVerify.ts](api/_lib/replayVerify.ts), [api/_lib/duelRooms.ts](api/_lib/duelRooms.ts)):
  - Same-origin CSRF validation (`Origin` / `Sec-Fetch-Site`), JSON `Content-Type` enforcement, strict byte-size and JSON nesting depth caps, and prototype-key stripping (`__proto__`, `constructor`, `prototype`).
  - Parameterized SQL statements exclusively via `mysql2/promise` ([api/_lib/db.ts](api/_lib/db.ts), [api/scores.ts](api/scores.ts), [api/stats.ts](api/stats.ts), [api/profile.ts](api/profile.ts)).
  - Distributed Upstash Redis / per-IP rate limiting across auth, profile, leaderboard, stats, and Duel endpoints.
  - Server-side deterministic replay physics, tile/move conservation, and Arcade power-up verification for submitted runs, plus per-slot secret authorization and atomic mutations on live Duel rooms.
- **Browser & Client Security** ([vercel.json](vercel.json)):
  - Strict Content-Security-Policy (`default-src 'self'`, `script-src` allowing `'wasm-unsafe-eval'` without `'unsafe-eval'` or inline `<script>`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and HSTS headers.
  - Continuous verification via Vitest security/penetration tests, live E2E checks (`npm run test:e2e`), static/bundle safety checks (`npm run test:safety`), CodeQL (`actions`, `javascript-typescript`, `rust`), and Dependabot.

## Out of Scope

- Local-only modifications to browser `localStorage` or offline client-side game state (global leaderboards and `daily` mode validate scores and deterministic replays server-side).
- Reports requiring compromised third-party browser extensions or physical device access.
- Missing optional security configurations that only apply when external services (`GOOGLE_CLIENT_ID`, `UPSTASH_REDIS_REST_*`, etc.) are not configured by the operator.
