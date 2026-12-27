# AGENTS.md

Instructions and codebase invariants for AI coding agents working in this repository.

## Stack & Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, `vite` (`src/`).
- **Hybrid Game/AI Core**: Dependency-free `#![no_std]` Rust → WebAssembly crate (`rust/engine/`) compiled to [src/wasm/game2048_engine.wasm](src/wasm/game2048_engine.wasm), bridged by [src/utils/wasmEngine.ts](src/utils/wasmEngine.ts) with pure TypeScript fallback in [src/utils/gameLogic.ts](src/utils/gameLogic.ts) and [src/utils/hintAI.ts](src/utils/hintAI.ts).
- **Backend API**: Vercel Node Serverless Functions (`api/*.ts`, `api/auth/*.ts`) and shared helpers (`api/_lib/*.ts`, including server replay verification in [api/_lib/replayVerify.ts](api/_lib/replayVerify.ts)), served locally by Vite middleware in [vite.config.ts](vite.config.ts).
- **Database**: MySQL / TiDB Serverless via `mysql2/promise` ([db/schema.sql](db/schema.sql), auto-bootstrapped in [api/_lib/db.ts](api/_lib/db.ts)).

## Commands & Verification

Always verify changes using all relevant checks before finishing:

- `npm run test` — Run all Vitest suites (unit logic, Wasm/TS parity, React UI/accessibility, and API security tests).
- `npm run typecheck:api` — Run strict TypeScript validation across `api/**/*.ts`.
- `npm run build` — Run `tsc -b && npm run typecheck:api && vite build` (`dist/`). Vercel builds do **not** run Cargo; they bundle the checked-in `src/wasm/game2048_engine.wasm`.
- `npm run lint` — Run `oxlint`.
- `npm run test:safety` — Verify Vercel Hobby `<= 12` function cap, `vercel.json` CSP/security headers, Wasm binary exports, schema invariants, and repo hygiene ([scripts/ci-safety-checks.mjs](scripts/ci-safety-checks.mjs)).
- `npm run test:browser` — Run headless Chromium/Edge smoke checks against built `dist/` (`scripts/browser-smoke.mjs`).
- `npm run test:e2e` — Run live Vite dev HTTP security checks and headless Chromium E2E gameplay/Worker checks ([scripts/e2e-security.mjs](scripts/e2e-security.mjs)).
- `npm run build:wasm` — Recompile `rust/engine` (`wasm32-unknown-unknown --release`) and update `src/wasm/game2048_engine.wasm`. Required whenever `rust/engine/` changes (needs local `cargo` + `wasm32-unknown-unknown` target).
- `npm run dev` — Local Vite dev server with `/api/*` endpoints.
- **GitHub Actions CI**: [.github/workflows/ci.yml](.github/workflows/ci.yml) runs Rust `cargo test` + `wasm32` release build, `npm run test:safety` + `npm audit --audit-level=high --omit=dev`, `oxlint`, `vitest run`, `npm run build`, `npm run test:browser`, and `npm run test:e2e` on pushes and PRs to `main` (and `workflow_dispatch`).

## Key Invariants

### 1. Rust/Wasm & TypeScript Engine Parity
- Changes to board movement, merging, thawing, multipliers, Maze walls, Fibonacci adjacency, `canMakeAnyMove`, or Expectimax evaluation (`gameLogic.ts`, `hintAI.ts`) **must** stay in sync across:
  1. `rust/engine/src/lib.rs`
  2. `src/utils/wasmEngine.ts`
  3. `src/utils/gameLogic.ts` / `src/utils/hintAI.ts`
  4. Rebuilt `src/wasm/game2048_engine.wasm` (`npm run build:wasm`)
- Verify parity with [src/utils/wasmEngine.test.ts](src/utils/wasmEngine.test.ts), the multi-mode fuzz suite in [src/utils/engineFuzz.test.ts](src/utils/engineFuzz.test.ts), and Rust `#[cfg(test)]` cases in `rust/engine/src/lib.rs` (`cargo test --manifest-path rust/engine/Cargo.toml`; or `cargo check --tests` where host C++/MSVC linking is unavailable).
- **Server Replay Parity**: Keep [api/_lib/replayVerify.ts](api/_lib/replayVerify.ts) synchronized with client movement, spawn weights, Daily/Duel seeding, and Arcade power-up conservation (`hammer`, `swap`, `freeze`) so genuine replays verify and tampered runs (smuggled `f`/`m` flags, fabricated spawns, power-up tile injections) are rejected.
- Keep `rust/engine/Cargo.toml` free of external crates and preserve `#![cfg_attr(target_arch = "wasm32", no_std)]` so `.wasm` builds cleanly without host C++ toolchains and stays compact.

### 2. Frontend TypeScript, UI/UX & Accessibility
- [tsconfig.app.json](tsconfig.app.json) enforces `strict`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, and `"types": ["vite/client"]` — do not import Node built-ins in production code under `src/` (only test files using `/// <reference types="node" />`).
- **Play-first entry & Error Safety**: Users land directly on the live playable `4×4` board without a blocking login gate or blank startup screen; `GmailLoginPage` opens on demand (`Sign in` utility bar button, Settings, or post-game sync prompt). Lazy views (`SettingsPage`, `LeaderboardModal`) must stay wrapped in [ChunkErrorBoundary](src/components/ErrorBoundary.tsx) with visible `<Suspense>` fallbacks.
- **Board-first layout, responsiveness & status separation**: Keep [Board.tsx](src/components/Board.tsx) capped to fit both mobile portrait and landscape (`100dvh`), keep status badges (`Power-up`, `Spawn shield`, `Hint`, `Combo Fever`) in their dedicated non-overlapping strip above the tray, dock toasts at the bottom so `Score`/`Best` are never covered, and collapse the `< md` mobile side rail behind a toggle. Keep `displayTiles` immediate slide updates synced cleanly with queued follow-up input in [useGame.ts](src/hooks/useGame.ts), and read `latestSnapshotRef.current` inside `handleMove` so timer/state updates do not churn its identity during queued moves or Auto-Pilot.
- **Hook separation, Undo & Replay safety**: [useGame.ts](src/hooks/useGame.ts) delegates persistence/replay caching (`WeakMap`-memoized bounded replay serialization + throttled timer flushes) to [gameStorage.ts](src/utils/gameStorage.ts), global keyboard shortcuts to [useGameKeyboardShortcuts.ts](src/hooks/useGameKeyboardShortcuts.ts), timers to [useGameTimers.ts](src/hooks/useGameTimers.ts), power-ups to [usePowerUps.ts](src/hooks/usePowerUps.ts) (which records Undo snapshots for `freeze`/`hammer`/`swap` and fires game-over/replay/achievement callbacks if removing/swapping leaves zero legal moves), and cloud/replay reconciliation to [useCloudSync.ts](src/hooks/useCloudSync.ts). Stamp `ownerUserId` on `bestReplay` records and guard against uploading replays owned by another user account. Map OAuth query errors through `Map` in [oauthErrors.ts](src/utils/oauthErrors.ts), and restrict [public/sw.js](public/sw.js) response caching to same-origin `response.type === 'basic'` entries.
- **Input ergonomics**: Support Arrow keys, WASD, touch swipes, mouse/pointer drags on the board, and optional D-Pad, keeping `>= 44 px` mobile hit areas, compact `6×6` corner badges, and `overscroll-behavior: contain`. Keep `Shift+Space` as AI Auto-Pilot start/toggle (`Space` stops only when active) and `Esc` to disarm armed Arcade power-up tools.
- **Dialog & Menu Accessibility**: All modals must use [useDialogA11y](src/utils/dialogA11y.ts) (focus move on open, `Tab`/`Shift+Tab` trap, focus restoration on close). Menu triggers (`Header` mode selector and `More` menu in `App.tsx`) and full-screen views (`SettingsPage`, `GmailLoginPage`) must restore opener focus on dismissal and disable gameplay shortcuts while open.
- **Contrast & Selection**: Derive ink-safe `--accent` via `pickAccessibleAccentInk` and readable icon/gradient text via `pickReadableInk` ([src/utils/contrast.ts](src/utils/contrast.ts), [src/utils/tileColors.ts](src/utils/tileColors.ts)) across all 18 themes, never set global `* { user-select: none; }`, and guard destructive actions (`Reset`, `Clear Local Scores`) with auto-disarming 2-click confirmation.

### 3. Cloud Sync, Security, API & Database
- Never let client profile/stats uploads (`syncCloudProfile`, per-mode `modeStats`) overwrite cloud records before initial hydration completes (`hydratedUserId` and `statsHydratedUserId` checks in [src/App.tsx](src/App.tsx) and [src/hooks/useStats.ts](src/hooks/useStats.ts)).
- Keep backup payloads and stored replays within the serialized size cap ([src/utils/backup.ts](src/utils/backup.ts)).
- Use parameterized SQL queries (`mysql2/promise`) only; keep [db/schema.sql](db/schema.sql) backwards-compatible (`highscores`, `classic_scores`, `daily_scores`, `player_stats`, `user_profiles`, and additive `mode_scores` with `duration_seconds` for Blitz + unified `4×4`/`5×5`/`6×6` & all-mode rankings).
- Never expose user emails on public endpoints/leaderboards, and never weaken `verifySameOrigin`, `requireJsonContentType`, payload/depth limits (compute/sanitize streamed payloads *before* `finish()` settles `readJsonBody` in [api/_lib/http.ts](api/_lib/http.ts)), signed `HttpOnly` cookie checks ([api/_lib/auth.ts](api/_lib/auth.ts)), or rate limits ([api/_lib/rateLimit.ts](api/_lib/rateLimit.ts), awaiting `PEXPIRE` when Upstash Redis is enabled); maintain adversarial verification in [api/_tests/hardcoreSecurity.test.ts](api/_tests/hardcoreSecurity.test.ts).
- **Vercel Hobby Function Cap (`<= 12`)**: Keep all API test suites and helpers inside `_`-prefixed folders ([api/_lib/](api/_lib/), [api/_tests/](api/_tests/)) rather than directly under `api/` or `api/auth/`, so Vercel only deploys the 9 actual Serverless Function routes and stays under the 12-function Hobby plan limit.
- Keep `'wasm-unsafe-eval'` in [vercel.json](vercel.json) `Content-Security-Policy` `script-src` so WebAssembly loads on Vercel without enabling JS `eval`, and keep Google OAuth 2.0 PKCE redirects/callbacks (`api/auth/google.ts`, `api/auth/google/callback.ts`) bound to validated origins and `HttpOnly` signed state cookies.
- Never commit `.env` or real credentials.
