# 2048

A fast, tactile 2048 puzzle game with 7 distinct game modes across 4×4, 5×5, and 6×6 boards, smart move hints, match replays, 18 customizable themes, and optional online leaderboards and profile sync.

**Live:** https://2048-online-leaderboard.vercel.app/

## Features

- **Play Immediately (Zero Login Gate)**: Opens directly onto the live `4×4` board with offline `localStorage` persistence. Optional Email + Password (`Log In` / `Sign Up`), Google OAuth 2.0 (PKCE + OIDC `nonce`) sign-in, and in-Settings account management (display name, password updates/setup, and cascading account deletion) are available anytime for cloud leaderboards and profile sync.
- **Grids & Modes**: Switch between **4×4**, **5×5**, and **6×6** boards across **Modern (Progressive)**, **Classic**, **Fibonacci**, **Arcade** (Hammer, Swap, Freeze power-ups with Undo snapshots & milestone restoration, ice locks, `2×` tiles), **Blitz** (2:00 timed run with merge time bonuses & survival-duration tracking), **Maze** (stone blockers), **Daily Challenge**, and seeded **Friend Duels**, with per-mode stats synced across local backups and cloud profiles.
- **Smart Hints, AI Solver & Replay Review**: Get best-move **Hints**, run the **AI Auto-Pilot** solver, and inspect checkpointed **Match Replay & Mistake Review** off the main thread (`daily` submissions include server-verified replays).
- **Focused Board UI & Mobile Accessibility**: Zero-FOUC external theme pre-paint, directional merge-collapse-slide animations, floating pill toolbars & shrink-on-scroll sticky headers, menus growing directly from pills, animated interactive icons, mobile push-over board details drawer, swipe-between-tabs & swipe-back navigation, long-press/`Alt` shortcut peeking, structured shimmer skeleton loaders, theme-derived neutral ramp & soft translucent gradients with colored shadows, tabular slashed-zero (`0`) numerals, optical hanging quotes, `aria-live` move announcements, accessible accent ink across all 18 themes, lazy-loaded modals (`ErrorBoundary` + `<Suspense>`), persistent focus outlines, and dialog focus traps.
- **Customization & PWA**: 18 curated themes (8 Light, 10 Dark), tile skins (`Numbers`, `2ⁿ Exponents`, `Periodic Elements`, `Cosmic`) including procedural `2^26+` colors, JSON backup import/export, Web Audio effects, 12 achievements, and installable PWA shell with 192/512 PNG icons.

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
npm run dev              # Start Vite dev server with local /api/* endpoints
npm run build:wasm       # Recompile rust/engine -> src/wasm/game2048_engine.wasm (only needed after Rust edits)
npm run typecheck:api    # Strict TypeScript check across api/**/*.ts
npm run typecheck:tests  # Strict TypeScript check across API & security tests
npm run test             # Run Vitest unit, Wasm parity, UI, and API security tests
npm run test:safety      # Verify Vercel function cap, CSP headers, schema, PWA assets & Wasm ABI
npm run lint             # Run oxlint
npm run build            # Type-check (client + api) and build production bundle into dist/
npm run test:safety:dist # Verify dist/ bundle gzip budgets, lazy chunk split & strict CSP/SW output
npm run test:browser     # Run headless browser smoke checks against dist/
npm run test:e2e         # Run live Vite dev HTTP security & Chromium gameplay E2E checks
npm run test:mysql       # Run real MySQL 8 integration checks (sets/requires DB_HOST or DATABASE_URL)
```

### 4. Deploy on Vercel

1. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true` (or `DATABASE_URL`), and a strong `SESSION_SECRET` (plus optional `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `DB_AUTO_MIGRATE=false`, and `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` to add Continue with Google alongside Email + Password sign-in) in **Vercel Project Settings → Environment Variables**. Add `https://<your-domain>/api/auth/google/callback` (and `http://localhost:5173/api/auth/google/callback` for local dev) as an Authorized Redirect URI in Google Cloud Console.
2. Deploy with Vercel (`vercel.json` configures the Vite build, `/api/*` functions, and security headers). If self-hosting behind another reverse proxy, set `TRUST_PROXY=true`.

## Project Structure

```text
2048/
├── .github/
│   ├── dependabot.yml              # Weekly npm, Cargo & GitHub Actions security updates
│   └── workflows/
│       ├── ci.yml                  # CI (Rust fmt/clippy/tests/Wasm, audit, typecheck, Vite, budgets, E2E, MySQL 8)
│       └── codeql.yml              # CodeQL scanning (Actions, JavaScript/TypeScript & Rust)
├── api/
│   ├── _lib/
│   │   ├── auth.test.ts            # Email, Workspace & session cookie tests
│   │   ├── auth.ts                 # Signed HttpOnly session & OAuth PKCE/nonce cookies
│   │   ├── db.test.ts              # Combined metadata query & TiDB-safe DDL tests
│   │   ├── db.ts                   # MySQL/TiDB pool & auto-schema bootstrap
│   │   ├── googleOAuth.test.ts     # Google OAuth 2.0 PKCE, OIDC nonce & quarantine tests
│   │   ├── googleOAuth.ts          # Google OAuth 2.0 PKCE token exchange & upsert helper
│   │   ├── http.ts                 # Same-origin CSRF, JSON limits & prototype stripping
│   │   ├── httpAndRateLimit.test.ts# CSRF, payload limit & distributed rate-limit tests
│   │   ├── profileService.ts       # Profile sanitization, chronological pruning & transactional merge
│   │   ├── rateLimit.ts            # Per-IP memory & Upstash Redis rate limiter
│   │   ├── replayVerify.ts         # Server-side replay physics, per-turn bounds & spawn verifier
│   │   ├── scoreValidation.ts      # Anti-cheat move/tile/score ceilings & query parsers
│   │   ├── scoresService.ts        # Shared leaderboard/best-score queries (all grids & modes)
│   │   └── testHelpers.ts          # Shared mock Req/Res helpers for API tests
│   ├── _tests/
│   │   ├── hardcoreSecurity.test.ts# Penetration, replay-tampering, CSRF & rate-limit tests
│   │   ├── login.test.ts           # Password signup/login, handle lock & session revocation tests
│   │   ├── profile.test.ts         # Profile sync merge, sanitization & PATCH/DELETE account tests
│   │   └── scoresAndStats.test.ts  # Score ceiling, mandatory Daily replay, SQLi & stats tests
│   ├── auth/
│   │   ├── google/
│   │   │   └── callback.ts         # GET /api/auth/google/callback (PKCE + OIDC nonce verification)
│   │   ├── google.ts               # GET /api/auth/google (OAuth 2.0 PKCE + nonce redirect)
│   │   ├── login.ts                # POST /api/auth/login
│   │   ├── logout.ts               # POST /api/auth/logout
│   │   └── me.ts                   # GET /api/auth/me (session & oauthProviders state)
│   ├── health.ts                   # GET /api/health
│   ├── profile.ts                  # GET/POST/PATCH/DELETE /api/profile
│   ├── scores.ts                   # GET/POST /api/scores
│   └── stats.ts                    # GET/POST /api/stats
├── db/
│   └── schema.sql                  # MySQL / TiDB schema (incl. mode_scores & duration_seconds)
├── public/
│   ├── favicon.ico                 # Standard 48x48 2048 tile favicon
│   ├── favicon.svg                 # App SVG icon
│   ├── icon-192.png                # PWA 192x192 PNG icon & Apple touch icon
│   ├── icon-512.png                # PWA 512x512 PNG icon
│   ├── manifest.webmanifest        # PWA manifest
│   ├── og-image.jpg                # 1200x630 social link preview card
│   ├── robots.txt                  # Crawler directives allowing / and blocking /api/
│   ├── sw.js                       # Offline same-origin shell service worker
│   └── theme-init.js               # CSP-compliant zero-FOUC theme pre-paint initializer
├── rust/
│   └── engine/
│       ├── Cargo.toml              # Dependency-free cdylib config
│       ├── Cargo.lock
│       └── src/
│           └── lib.rs              # #![no_std] move, Expectimax & unit-tested Wasm engine
├── scripts/
│   ├── browser-smoke.mjs           # Headless CDP smoke & portrait/landscape viewport checks
│   ├── ci-safety-checks.mjs        # Static & --dist bundle budgets, CSP, schema, Wasm & secret checks
│   ├── e2e-security.mjs            # Live Vite dev HTTP penetration & browser gameplay E2E
│   └── mysql-integration.mjs       # Real MySQL 8 schema & endpoint lifecycle integration test
├── src/
│   ├── components/
│   │   ├── settings/
│   │   │   ├── DataTab.tsx         # Export/import backup, account password/delete & shortcuts
│   │   │   ├── GameplayTab.tsx     # Input, hints, D-Pad & board behavior toggles
│   │   │   ├── SettingControls.tsx # Reusable switch & segmented control widgets
│   │   │   ├── ThemesTab.tsx       # 18-theme gallery & filter tabs
│   │   │   └── VisualsTab.tsx      # Tile skins, shapes, fonts, audio & high contrast
│   │   ├── AchievementsModal.tsx   # 12-badge shelf modal (lazy)
│   │   ├── AuthShowcasePanel.tsx   # Interactive 4x4/5x5/6x6 sign-in mode preview panel
│   │   ├── BiggestBlockSign.tsx    # Peak tile showcase & live spawn pool
│   │   ├── Board.tsx               # Touch/pointer grid, status strip, aria-live & D-Pad
│   │   ├── CloudAndAuthFlow.test.tsx # Cross-account replay & Gmail handle-lock tests
│   │   ├── Controls.tsx            # Compact telemetry & Undo/Hint/New + power-ups
│   │   ├── ErrorBoundary.tsx       # Offline/chunk-load safety boundary
│   │   ├── GameFocusLayout.test.tsx# Header, More menu, focus & board UI tests
│   │   ├── GmailLoginPage.tsx      # Email + Password / Google OAuth sign-in & previews (lazy)
│   │   ├── Header.tsx              # Score, Best, landscape-safe grid/mode popover & Duel bar
│   │   ├── HighscoresSideCard.tsx  # Top-3 leaderboard card
│   │   ├── LeaderboardModal.tsx    # Global rankings across 4x4/5x5/6x6 & all modes (lazy)
│   │   ├── Modals.tsx              # Confirm Restart, How to Play, Victory & Game Over (lazy)
│   │   ├── MoreMenu.tsx            # Landscape-safe secondary actions dropdown & keyboard nav
│   │   ├── OverlayHost.tsx         # Layered modal host (z-50 base dialogs, z-[60] Replay dialogs)
│   │   ├── ReplayAndMistakesModal.tsx # Checkpointed move scrubber & mistake review (lazy)
│   │   ├── SettingsPage.test.tsx   # 18 themes, swipe navigation & preferences tests
│   │   ├── SettingsPage.tsx        # Settings, theme search & JSON backup UI (lazy)
│   │   ├── Skeleton.tsx            # Theme-tinted shimmer skeleton loader primitives
│   │   ├── StatsModal.tsx          # Per-grid lifetime stats modal (lazy)
│   │   ├── SuspenseOverlays.tsx    # Accessible skeleton fallbacks for lazy modals/pages
│   │   ├── TileView.tsx            # Collapse-merge & GPU-animated tile renderer
│   │   ├── ToastDock.tsx           # Bottom-docked sequential achievement & duel notifications
│   │   └── TopUtilityNav.tsx       # Sticky floating-pill workspace utilities bar
│   ├── hooks/
│   │   ├── gameTransitions.ts      # Pure move-commit, replay-window & Blitz-safe Undo transitions
│   │   ├── useCloudSync.ts         # Cloud profile hydration, replay ownership & stats sync
│   │   ├── useGame.test.tsx        # Timer, power-up, undo & replay hook tests
│   │   ├── useGame.ts              # Game state, worker hints/autoplay, Blitz/Duel & input queue
│   │   ├── useGameKeyboardShortcuts.ts # Global gameplay shortcuts (modal/menu aware)
│   │   ├── useGameTimers.ts        # Blitz countdown, elapsed timer & expiry handling
│   │   ├── useHoldShortcut.ts      # Long-press button & Alt/? shortcut peek hooks
│   │   ├── usePowerUps.test.tsx    # Freeze, Hammer, Swap & moving-lock unit tests
│   │   ├── usePowerUps.ts          # Arcade Hammer, Swap & Freeze tool state
│   │   ├── useSettings.ts          # Theme CSS vars & preferences state
│   │   ├── useStats.ts             # Per-grid & per-mode stats tracking & cloud sync
│   │   ├── useToastTimers.ts       # Unmount-safe sequential achievement & single toast timers
│   │   └── useUiGestures.ts        # Scroll-shrink, swipe-between-tabs & swipe-back hooks
│   ├── types/
│   │   ├── auth.ts                 # Auth user & leaderboard types
│   │   ├── game.ts                 # Board, tile, mode, replay & achievement types
│   │   └── settings.ts             # 18 theme IDs & AppSettings types
│   ├── utils/
│   │   ├── achievements.ts         # 12 achievement definitions & evaluator
│   │   ├── aiWorkerClient.ts       # Async Web Worker Expectimax client with lazy sync fallback
│   │   ├── api.ts                  # Client wrappers for /api/* endpoints
│   │   ├── audio.test.ts           # Web Audio synthesizer tests
│   │   ├── audio.ts                # Web Audio move/merge/win sound engine
│   │   ├── backup.ts               # Validated JSON backup & checkpointed Hall of Fame replay
│   │   ├── contrast.ts             # WCAG luminance, ink & accessible accent helpers
│   │   ├── dialogA11y.ts           # Shared topmost dialog focus-trap & return-focus hook
│   │   ├── duel.ts                 # Deterministic Friend Duel seed links
│   │   ├── engineFuzz.test.ts      # 180-game Wasm/TS parity fuzz & Undo invariant suite
│   │   ├── gameLogic.test.ts       # Core 4x4/6x6 & progressive mode tests
│   │   ├── gameLogic.ts            # Pure-TS board rules & fallback engine
│   │   ├── gameStorage.ts          # Snapshot persistence & checkpointed replay serialization
│   │   ├── haptics.ts              # Mobile vibration helpers
│   │   ├── hintAI.test.ts          # Expectimax depth & direction tests
│   │   ├── hintAI.ts               # Expectimax heuristic AI & Wasm delegation
│   │   ├── newModes.test.ts        # Fibonacci, Arcade, Blitz, Maze & checkpointed replay tests
│   │   ├── oauthErrors.ts          # Safe Map-based OAuth query error mapper
│   │   ├── replayAndAnalysis.ts    # Replay reconstruction & Top-3 blunders
│   │   ├── replayFrames.ts         # Lightweight replay reconstruction & prefix checkpointing
│   │   ├── share.ts                # Share card text builder & clipboard helper
│   │   ├── themes.test.ts          # 18 themes WCAG AA contrast & settings sanitization tests
│   │   ├── themes.ts               # 18 light/dark theme palettes
│   │   ├── tileColors.test.ts      # Tile tier & procedural 2^26+ color contrast tests
│   │   ├── tileColors.ts           # Tile styles & WCAG luminance contrast helper
│   │   ├── tileSkins.ts            # Numbers, Exponents, Elements & Cosmic labels
│   │   ├── wasmEngine.test.ts      # Rust/Wasm vs TypeScript parity tests
│   │   └── wasmEngine.ts           # WebAssembly loader & zero-alloc FFI bridge
│   ├── wasm/
│   │   └── game2048_engine.wasm    # Precompiled Wasm binary bundled by Vite
│   ├── workers/
│   │   └── aiWorker.ts             # Off-thread Expectimax & mistake-review Web Worker
│   ├── App.profileSync.test.tsx    # Cloud profile hydration gate tests
│   ├── App.tsx                     # Root workspace, menus, lazy modals & cloud sync
│   ├── index.css                   # Tailwind v4 layers, zero-FOUC dark fallback & merge animations
│   └── main.tsx                    # Entry point, Wasm preload & SW registration
├── .env.example                    # Safe environment variable template
├── .nvmrc                          # Pinned Node 24 LTS version for contributors
├── AGENTS.md                       # AI agent instructions & codebase invariants
├── index.html
├── package.json
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── tsconfig.tests.json             # Strict TypeScript config for API & security test suites
├── vercel.json                     # Vercel routing, asset caching & CSP headers
├── vite.config.ts                  # Vite config & local /api middleware
└── vitest.config.ts                # Vitest jsdom configuration
```
