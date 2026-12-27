# 2048

A modern, responsive 2048 puzzle game built with React, TypeScript, Tailwind CSS, and a `#![no_std]` Rust → WebAssembly core, with optional MySQL/TiDB cloud leaderboards and profile sync.

**Live:** https://2048-online-leaderboard.vercel.app/

## Features

- **Play Immediately (Zero Login Gate)**: Opens directly onto the live `4×4` board with offline `localStorage` persistence. Optional Email + Password (`Log In` / `Sign Up`) and Google OAuth 2.0 sign-in are available anytime from the top bar, Settings, or end-of-game prompts for cloud leaderboards and profile sync.
- **Grids & Modes**: Switch between **4×4**, **5×5**, and **6×6** boards across **Modern (Progressive)**, **Classic**, **Fibonacci**, **Arcade** (Hammer, Swap, Freeze power-ups with Undo snapshots, ice locks, `2×` tiles), **Blitz** (2:00 timed run with merge time bonuses & survival-duration tracking), **Maze** (stone blockers), **Daily Challenge**, and seeded **Friend Duels**, with per-mode stats synced across local backups and cloud profiles.
- **Hybrid Rust/Wasm Core & AI**: Stack-allocated `#![no_std]` Rust WebAssembly (`14.1 kB` raw / `6.75 kB` gzipped) accelerates board moves, game-over checks, Expectimax **Hint** & **AI Auto-Pilot**, and **Match Replay & Mistake Review** off the main thread in a Web Worker (`src/workers/aiWorker.ts`), paired with a TypeScript fallback and server-side replay physics verification on submitted runs.
- **Focused Board UI & Mobile Accessibility**: Zero-delay frame-1 tile slides with rapid input queueing, height-capped landscape/mobile board sizing inside `100dvh`, `44 px` touch targets, `6×6` compact badges, fixed non-overlapping status strip, bottom-docked dismissible toasts, collapsible mobile Peak/Leaderboard summary, ink-safe WCAG `--accent` & tile/badge contrast across all 18 themes, mouse/touch swipe + optional D-Pad, keyboard Replay controls, `ErrorBoundary`-protected lazy views, and dialog focus traps with focus restoration.
- **Customization & PWA**: 18 curated themes (8 Light, 10 Dark), tile skins (`Numbers`, `2ⁿ Exponents`, `Periodic Elements`, `Cosmic`), JSON backup import/export, Web Audio effects, 12 achievements, and installable PWA shell.

## Controls

| Action | Input |
| --- | --- |
| Move tiles | `Arrow keys`, `WASD`, Touch swipe, Mouse drag, or On-screen D-Pad |
| Undo last move | `Ctrl+Z` / `Cmd+Z` |
| Hint | `H` |
| AI Auto-Pilot | `Shift+Space` to start/toggle · `Space` to stop |
| Arcade power-ups | `1` (Hammer), `2` (Swap), `3` (Freeze) |
| Mute / Light-Dark / Replay | `M` / `T` / `R` |
| Close modal or menu | `Esc` |

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, lazy-loaded `canvas-confetti` / `SettingsPage` / `LeaderboardModal` / `GmailLoginPage` / `ReplayAndMistakesModal`
- **Game / AI Core**: Dependency-free `#![no_std]` Rust → WebAssembly (`rust/engine`) + TypeScript fallback
- **API & Database**: Vercel Node Serverless Functions (`/api/*`), MySQL / TiDB (`mysql2`)
- **Tooling**: Vite, Vitest, `oxlint`

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your database settings (`.env` is gitignored):

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=game2048
DB_SSL=false
SESSION_SECRET=replace_with_a_long_random_secret_string
```

Or pass a single `DATABASE_URL` connection string. Optional variables supported by `.env.example`:
- `DB_AUTO_MIGRATE=false` — Skip cold-start schema migrations after applying [db/schema.sql](db/schema.sql).
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (+ optional `GOOGLE_REDIRECT_URI` / `VITE_GOOGLE_CLIENT_ID`) — Enable Google OAuth 2.0 Authorization Code + PKCE sign-in (`/api/auth/google` → `/api/auth/google/callback`) alongside the Email + Password Log In / Sign Up UI for both `@gmail.com` and Google Workspace / custom-domain accounts. When OAuth is disabled (`GOOGLE_CLIENT_ID` unset), older passwordless `@gmail.com` handles (`google_sub` and `password_hash` both null) can recover via **Legacy Gmail handle (no password)** on the sign-in screen (password-protected or Google-linked accounts are rejected there); when OAuth is enabled, unverified prior registrations without active-session ownership proof are quarantined rather than linked in-place.
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — Enable shared distributed rate limiting across serverless instances.

### 3. Scripts

```bash
npm run dev           # Start Vite dev server with local /api/* endpoints
npm run build:wasm    # Recompile rust/engine -> src/wasm/game2048_engine.wasm (only needed after Rust edits)
npm run typecheck:api # Strict TypeScript check across api/**/*.ts
npm run test          # Run Vitest unit, Wasm parity, UI, and API security tests
npm run test:safety   # Verify Vercel function cap, CSP headers, schema, and Wasm ABI
npm run lint          # Run oxlint
npm run build         # Type-check (client + api) and build production bundle into dist/
npm run test:browser  # Run headless browser smoke checks against dist/
npm run test:e2e      # Run live Vite dev HTTP security & Chromium gameplay E2E checks
```

### 4. Deploy on Vercel

1. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true` (or `DATABASE_URL`), and a strong `SESSION_SECRET` (plus optional `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `DB_AUTO_MIGRATE=false`, and `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` to add Continue with Google alongside Email + Password sign-in) in **Vercel Project Settings → Environment Variables**. Add `https://<your-domain>/api/auth/google/callback` (and `http://localhost:5173/api/auth/google/callback` for local dev) as an Authorized Redirect URI in Google Cloud Console.
2. Deploy with Vercel (`vercel.json` configures the Vite build, `/api/*` functions, and security headers). If self-hosting behind another reverse proxy, set `TRUST_PROXY=true`.

## Project Structure

```text
2048/
├── .github/
│   └── workflows/
│       └── ci.yml                  # GitHub Actions CI (Rust tests/Wasm, safety/audit, lint, tests, build, E2E)
├── api/
│   ├── _lib/
│   │   ├── auth.test.ts            # Email, Workspace & session cookie tests
│   │   ├── auth.ts                 # Signed HttpOnly session & OAuth PKCE state cookies
│   │   ├── db.test.ts              # Combined metadata query & TiDB-safe DDL tests
│   │   ├── db.ts                   # MySQL/TiDB pool & auto-schema bootstrap
│   │   ├── googleOAuth.test.ts     # Google OAuth 2.0 PKCE & quarantine isolation tests
│   │   ├── googleOAuth.ts          # Google OAuth 2.0 PKCE token exchange & upsert helper
│   │   ├── http.ts                 # Same-origin CSRF, JSON limits & prototype stripping
│   │   ├── httpAndRateLimit.test.ts# CSRF, payload limit & distributed rate-limit tests
│   │   ├── rateLimit.ts            # Per-IP memory & Upstash Redis rate limiter
│   │   ├── replayVerify.ts         # Server-side replay physics, power-up & spawn verifier
│   │   ├── scoresService.ts        # Shared leaderboard/best-score queries (all grids & modes)
│   │   └── testHelpers.ts          # Shared mock Req/Res helpers for API tests
│   ├── _tests/
│   │   ├── hardcoreSecurity.test.ts# Penetration, replay-tampering, CSRF & rate-limit tests
│   │   ├── login.test.ts           # Password signup/login, handle lock & session revocation tests
│   │   ├── profile.test.ts         # Profile sync merge, sanitization & concurrency tests
│   │   └── scoresAndStats.test.ts  # Score ceiling, SQLi & stats endpoint tests
│   ├── auth/
│   │   ├── google/
│   │   │   └── callback.ts         # GET /api/auth/google/callback (PKCE code exchange)
│   │   ├── google.ts               # GET /api/auth/google (OAuth 2.0 PKCE redirect)
│   │   ├── login.ts                # POST /api/auth/login
│   │   ├── logout.ts               # POST /api/auth/logout
│   │   └── me.ts                   # GET /api/auth/me (session & oauthProviders state)
│   ├── health.ts                   # GET /api/health
│   ├── profile.ts                  # GET/POST /api/profile
│   ├── scores.ts                   # GET/POST /api/scores
│   └── stats.ts                    # GET/POST /api/stats
├── db/
│   └── schema.sql                  # MySQL / TiDB schema (incl. mode_scores & duration_seconds)
├── public/
│   ├── favicon.svg                 # App icon
│   ├── manifest.webmanifest        # PWA manifest
│   └── sw.js                       # Offline same-origin shell service worker
├── rust/
│   └── engine/
│       ├── Cargo.toml              # Dependency-free cdylib config
│       ├── Cargo.lock
│       └── src/
│           └── lib.rs              # #![no_std] move, Expectimax & unit-tested Wasm engine
├── scripts/
│   ├── browser-smoke.mjs           # Headless CDP smoke & mobile viewport check
│   ├── ci-safety-checks.mjs        # Static Vercel cap, CSP, schema, Wasm & secret checks
│   └── e2e-security.mjs            # Live Vite dev HTTP penetration & browser gameplay E2E
├── src/
│   ├── components/
│   │   ├── settings/
│   │   │   ├── DataTab.tsx         # Export/import backup & keyboard shortcut reference
│   │   │   ├── GameplayTab.tsx     # Input, hints, D-Pad & board behavior toggles
│   │   │   ├── SettingControls.tsx # Reusable switch & segmented control widgets
│   │   │   ├── ThemesTab.tsx       # 18-theme gallery & filter tabs
│   │   │   └── VisualsTab.tsx      # Tile skins, shapes, fonts, audio & high contrast
│   │   ├── AchievementsModal.tsx   # 12-badge shelf modal
│   │   ├── AuthShowcasePanel.tsx   # Interactive sign-in mode preview panel
│   │   ├── BiggestBlockSign.tsx    # Peak tile showcase & live spawn pool
│   │   ├── Board.tsx               # Touch/pointer grid, status strip & D-Pad
│   │   ├── CloudAndAuthFlow.test.tsx # Cross-account replay & Gmail handle-lock tests
│   │   ├── Controls.tsx            # Compact telemetry & Undo/Hint/New + power-ups
│   │   ├── ErrorBoundary.tsx       # Offline/chunk-load safety boundary
│   │   ├── GameFocusLayout.test.tsx# Header, More menu, focus & board UI tests
│   │   ├── GmailLoginPage.tsx      # Optional Gmail / Google OAuth sign-in & previews
│   │   ├── Header.tsx              # Score, Best, grid/mode popover & Duel bar
│   │   ├── HighscoresSideCard.tsx  # Top-3 leaderboard card
│   │   ├── LeaderboardModal.tsx    # Global rankings across 4x4/5x5/6x6 & all modes (lazy)
│   │   ├── Modals.tsx              # Confirm Restart, How to Play, Victory & Game Over
│   │   ├── MoreMenu.tsx            # Secondary actions dropdown & keyboard navigation
│   │   ├── ReplayAndMistakesModal.tsx # Move scrubber & Expectimax blunder review
│   │   ├── SettingsPage.test.tsx   # 18 themes & preferences integration tests
│   │   ├── SettingsPage.tsx        # Settings, theme search & JSON backup UI (lazy)
│   │   ├── StatsModal.tsx          # Per-grid lifetime stats modal
│   │   ├── SuspenseOverlays.tsx    # Accessible suspense fallbacks for lazy modals/pages
│   │   ├── TileView.tsx            # GPU-animated tile renderer
│   │   └── ToastDock.tsx           # Bottom-docked achievement & duel notifications
│   ├── hooks/
│   │   ├── useCloudSync.ts         # Cloud profile hydration, replay ownership & stats sync
│   │   ├── useGame.test.tsx        # Timer, power-up, undo & replay hook tests
│   │   ├── useGame.ts              # Game state, AI autoplay, Blitz/Duel & input queue
│   │   ├── useGameKeyboardShortcuts.ts # Global gameplay shortcuts (modal/menu aware)
│   │   ├── useGameTimers.ts        # Blitz countdown, elapsed timer & expiry handling
│   │   ├── usePowerUps.test.tsx    # Freeze, Hammer, Swap & moving-lock unit tests
│   │   ├── usePowerUps.ts          # Arcade Hammer, Swap & Freeze tool state
│   │   ├── useSettings.ts          # Theme CSS vars & preferences state
│   │   ├── useStats.ts             # Per-grid & per-mode stats tracking & cloud sync
│   │   └── useToastTimers.ts       # Unmount-safe achievement & duel toast timers
│   ├── types/
│   │   ├── auth.ts                 # Auth user & leaderboard types
│   │   ├── game.ts                 # Board, tile, mode, replay & achievement types
│   │   └── settings.ts             # 18 theme IDs & AppSettings types
│   ├── utils/
│   │   ├── achievements.ts         # 12 achievement definitions & evaluator
│   │   ├── aiWorkerClient.ts       # Async Web Worker Expectimax client with sync fallback
│   │   ├── api.ts                  # Client wrappers for /api/* endpoints
│   │   ├── audio.test.ts           # Web Audio synthesizer tests
│   │   ├── audio.ts                # Web Audio move/merge/win sound engine
│   │   ├── backup.ts               # Validated JSON backup & Hall of Fame replay
│   │   ├── contrast.ts             # WCAG luminance, ink & accessible accent helpers
│   │   ├── dialogA11y.ts           # Shared dialog focus-trap & return-focus hook
│   │   ├── duel.ts                 # Deterministic Friend Duel seed links
│   │   ├── engineFuzz.test.ts      # 180-game Wasm/TS parity fuzz & Undo invariant suite
│   │   ├── gameLogic.test.ts       # Core 4x4/6x6 & progressive mode tests
│   │   ├── gameLogic.ts            # Pure-TS board rules & fallback engine
│   │   ├── gameStorage.ts          # Snapshot persistence & memoized replay serialization
│   │   ├── haptics.ts              # Mobile vibration helpers
│   │   ├── hintAI.test.ts          # Expectimax depth & direction tests
│   │   ├── hintAI.ts               # Expectimax heuristic AI & Wasm delegation
│   │   ├── newModes.test.ts        # Fibonacci, Arcade, Blitz, Maze & replay tests
│   │   ├── oauthErrors.ts          # Safe Map-based OAuth query error mapper
│   │   ├── replayAndAnalysis.ts    # Replay reconstruction & Top-3 blunders
│   │   ├── share.ts                # Share card text builder & clipboard helper
│   │   ├── themes.test.ts          # Theme & settings sanitization tests
│   │   ├── themes.ts               # 18 light/dark theme palettes
│   │   ├── tileColors.test.ts      # Tile tier & post-8192 color scaling tests
│   │   ├── tileColors.ts           # Tile styles & WCAG luminance contrast helper
│   │   ├── tileSkins.ts            # Numbers, Exponents, Elements & Cosmic labels
│   │   ├── wasmEngine.test.ts      # Rust/Wasm vs TypeScript parity tests
│   │   └── wasmEngine.ts           # WebAssembly loader & zero-alloc FFI bridge
│   ├── wasm/
│   │   └── game2048_engine.wasm    # Precompiled Wasm binary bundled by Vite
│   ├── workers/
│   │   └── aiWorker.ts             # Off-thread Expectimax & mistake-review Web Worker
│   ├── App.profileSync.test.tsx    # Cloud profile hydration gate tests
│   ├── App.tsx                     # Root workspace, menus, modals & cloud sync
│   ├── index.css                   # Tailwind v4 layers & keyframe animations
│   └── main.tsx                    # Entry point, Wasm preload & SW registration
├── .env.example                    # Safe environment variable template
├── AGENTS.md                       # AI agent instructions & codebase invariants
├── index.html
├── package.json
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── vercel.json                     # Vercel routing, asset caching & CSP headers
├── vite.config.ts                  # Vite config & local /api middleware
└── vitest.config.ts                # Vitest jsdom configuration
```
