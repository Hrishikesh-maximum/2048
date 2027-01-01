# 2048

A fast, tactile 2048 puzzle game with 6 rule modes, Daily Challenge, Live 2-Player Duels & Quick Match, Tactical Practice Drills, smart move hints, match replays with move analytics, 14 animated board companions, 18 customizable themes, and optional online leaderboards and profile sync.

**Live:** https://2048-online-leaderboard.vercel.app/

## Features

- **Play Immediately (Zero Login Gate)**: Opens directly onto the live `4×4` board with offline `localStorage` persistence. Optional Email + Password (`Log In` / `Sign Up`), Google OAuth 2.0 (PKCE + OIDC `nonce`) sign-in, and in-Settings account management (display name, password updates/setup, and cascading account deletion) are available anytime for cloud leaderboards and profile sync.
- **Grids, Rule Modes & Tactical Practice Drills**: Switch between **4×4**, **5×5**, and **6×6** boards across **Modern (Progressive)**, **Classic**, **Fibonacci**, **Arcade** (Hammer, Swap, Freeze power-ups with Undo snapshots & milestone restoration, ice locks, `2×` tiles), **Blitz** (2:00 timed run with merge time bonuses & survival-duration tracking), **Maze** (stone blockers), **Daily Challenge**, **Live 2-Player Friend Duels**, and lazy-loaded **Tactical Practice Drills** (`Corner 1024` progressive, `Escape Tight` classic, `Fib 987` fibonacci — isolated from best scores, stats, achievements, cloud sync, and saved boards), with per-mode stats synced across local backups and cloud profiles.
- **Daily Challenge, Streak Expiry & Yesterday's Podium**: Shared UTC `4×4` seed with a live UTC midnight reset countdown (`Xh Ym UTC`), active Daily participation streak tracking (auto-expires after a `>1` UTC day gap and ignores older Daily boards), expandable **Yesterday's Top 3** Daily podium inside [LeaderboardModal.tsx](src/components/LeaderboardModal.tsx), and mandatory server-verified deterministic replays on Daily submissions.
- **Live 2-Player Friend Duels, Quick Match & Rematch Series**: Race on shared deterministic seeds via invite links (`?seed=...`) or **Quick Match** (`QM-*` auto-pairing queue), locked behind the lazy-loaded [BoardDuelLobby.tsx](src/components/BoardDuelLobby.tsx) wait overlay until both players join. Includes live score/lead bar, opponent idle heartbeat, multi-round **Rematch** series with cumulative win badges and `expectedRound` guards, live **Duel Milestone Pings** (`128+` rival tile toasts & companion reactions), and atomic cross-instance room persistence via Upstash Redis Lua CAS, MySQL `duel_rooms` row-locked (`FOR UPDATE`) fallback, or local memory + `BroadcastChannel`.
- **Smart Hints, AI Solver & Replay Analytics**: Get best-move **Hints**, run the **AI Auto-Pilot** solver, and inspect checkpointed **Match Replay & Mistake Review** off the main thread ([ReplayAndMistakesModal.tsx](src/components/ReplayAndMistakesModal.tsx)), including directional **Move Mix** counts/percentages (`↑ / ↓ / ← / →`) and an inline `<svg>` **Score Progression Sparkline** alongside Top-3 AI blunder inspection.
- **14 Animated Board Companions & Focused Mobile Accessibility**: Choose from 14 pixelated animated pet companions ([AnimalAvatar.tsx](src/components/AnimalAvatar.tsx), [BoardCompanion.tsx](src/components/BoardCompanion.tsx)) perched on the board rim with AI-evaluated move feedback, Blitz crunch warnings, combo celebrations, Duel lead-flip/milestone reactions, and interactive pats. Also features zero-FOUC external theme pre-paint, directional merge-collapse-slide animations, floating pill toolbars & shrink-on-scroll sticky headers, mobile push-over board details drawer, swipe-between-tabs & swipe-back navigation, long-press/`Alt` shortcut peeking, structured shimmer skeleton loaders, tabular slashed-zero (`0`) numerals, `aria-live` move announcements, accessible accent ink across all 18 themes, lazy-loaded modals (`ErrorBoundary` + `<Suspense>`), persistent focus outlines, and dialog focus traps.
- **Customization, Audio, Badges & PWA**: 18 curated themes (8 Light, 10 Dark), 4 tile skins (`Numbers`, `2ⁿ Exponents`, `Periodic Elements`, `Cosmic`) including procedural `2^26+` colors, lazy-loaded JSON backup import/export ([backupCodec.ts](src/utils/backupCodec.ts)), **combo-scaled Web Audio pitch** (`soundManager.playMerge(value, comboStreak)` up to `5×` streaks), **15 achievements** (including 3 Daily Streak badges: 3d, 7d, 30d), and an installable PWA shell with 192/512 PNG icons and an accessible **"New update ready"** refresh toast (`game2048:sw-update` + `SKIP_WAITING`).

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

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, lazy-loaded `canvas-confetti` / `SettingsPage` / `LeaderboardModal` / `StatsModal` / `AchievementsModal` / `GmailLoginPage` / `ReplayAndMistakesModal` / `BoardDuelLobby` / `backupCodec` / `practiceDrills`
- **Game / AI Core**: Dependency-free `#![no_std]` Rust → WebAssembly (`rust/engine`) + TypeScript fallback + off-thread Expectimax Web Worker (`aiWorker`)
- **API & Database**: Vercel Node Serverless Functions (`/api/*`), MySQL / TiDB (`mysql2`), optional Upstash Redis REST (distributed rate limiting & atomic Duel / Quick Match CAS)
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
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — Enable shared distributed rate limiting and atomic Lua Compare-And-Swap (CAS) persistence for Live 2-Player Duel rooms and Quick Match queues across serverless instances (when omitted, `/api/scores?duel=1` automatically falls back to the auto-created `duel_rooms` MySQL table with `FOR UPDATE` row locks, or in-process memory for single-instance/local dev). Note: `SESSION_SECRET` signs `HttpOnly` session cookies and derives keyed HMAC-SHA256 Duel slot credentials (falling back to a deterministic key derived from shared persistence credentials if `SESSION_SECRET` is omitted or placeholder).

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
│   │   ├── auth.test.ts            # Email, Workspace, keyed HMAC & session cookie tests
│   │   ├── auth.ts                 # Signed HttpOnly session, OAuth PKCE/nonce & keyed HMAC helpers
│   │   ├── db.test.ts              # Combined metadata query & TiDB-safe DDL tests
│   │   ├── db.ts                   # MySQL/TiDB pool & auto-schema bootstrap
│   │   ├── duelRooms.ts            # Live 2-Player Duel & Quick Match store (Redis CAS, MySQL duel_rooms & local lock)
│   │   ├── googleOAuth.test.ts     # Google OAuth 2.0 PKCE, OIDC nonce & quarantine tests
│   │   ├── googleOAuth.ts          # Google OAuth 2.0 PKCE token exchange & upsert helper
│   │   ├── http.ts                 # Same-origin CSRF, JSON limits & prototype stripping
│   │   ├── httpAndRateLimit.test.ts# CSRF, payload limit & distributed rate-limit tests
│   │   ├── profileService.ts       # Profile sanitization (incl. 15 badges), pruning & transactional merge
│   │   ├── rateLimit.ts            # Per-IP memory & Upstash Redis rate limiter
│   │   ├── replayVerify.ts         # Server-side replay physics, per-turn bounds & spawn verifier
│   │   ├── scoreValidation.ts      # Anti-cheat move/tile/score ceilings & query parsers
│   │   ├── scoresService.ts        # Shared leaderboard/best-score queries (all grids & modes)
│   │   └── testHelpers.ts          # Shared mock Req/Res helpers for API tests
│   ├── _tests/
│   │   ├── hardcoreSecurity.test.ts# Penetration, replay-tampering, CSRF & rate-limit tests
│   │   ├── login.test.ts           # Password signup/login, handle lock & session revocation tests
│   │   ├── profile.test.ts         # Profile sync merge, sanitization & PATCH/DELETE account tests
│   │   └── scoresAndStats.test.ts  # Score ceiling, mandatory Daily replay, Duel CAS/round-guard & stats tests
│   ├── auth/
│   │   ├── google/
│   │   │   └── callback.ts         # GET /api/auth/google/callback (PKCE + OIDC nonce verification)
│   │   ├── google.ts               # GET /api/auth/google (OAuth 2.0 PKCE + nonce redirect)
│   │   ├── login.ts                # POST /api/auth/login
│   │   ├── logout.ts               # POST /api/auth/logout
│   │   └── me.ts                   # GET /api/auth/me (session & oauthProviders state)
│   ├── health.ts                   # GET /api/health
│   ├── profile.ts                  # GET/POST/PATCH/DELETE /api/profile
│   ├── scores.ts                   # GET/POST /api/scores (leaderboards, replay check & ?duel=1 room API)
│   └── stats.ts                    # GET/POST /api/stats
├── db/
│   └── schema.sql                  # MySQL / TiDB schema (incl. mode_scores & duration_seconds)
├── public/
│   ├── pets/                       # 14 companion sprite sheets (barnaby..sunny PNGs)
│   ├── favicon.ico                 # Standard 48x48 2048 tile favicon
│   ├── favicon.svg                 # App SVG icon
│   ├── icon-192.png                # PWA 192x192 PNG icon & Apple touch icon
│   ├── icon-512.png                # PWA 512x512 PNG icon
│   ├── manifest.webmanifest        # PWA manifest
│   ├── og-image.jpg                # 1200x630 social link preview card
│   ├── robots.txt                  # Crawler directives allowing / and blocking /api/
│   ├── sw.js                       # Offline same-origin shell & SKIP_WAITING service worker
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
│   │   │   └── VisualsTab.tsx      # Tile skins, shapes, fonts, companions, audio & high contrast
│   │   ├── AchievementsModal.tsx   # 15-badge shelf modal (lazy)
│   │   ├── AnimalAvatar.tsx        # Sprite-sheet pet renderer with active-guarded probe fallback
│   │   ├── AuthShowcasePanel.tsx   # Interactive 4x4/5x5/6x6 sign-in mode preview panel
│   │   ├── BiggestBlockSign.tsx    # Peak tile showcase & live spawn pool
│   │   ├── Board.tsx               # Touch/pointer grid, status strip, aria-live, companion & D-Pad
│   │   ├── BoardCompanion.tsx      # Board-top pet companion widget, patrol track & reaction bubble
│   │   ├── BoardDuelLobby.tsx      # Lazy-loaded Duel waiting room & Quick Match overlay
│   │   ├── CloudAndAuthFlow.test.tsx # Cross-account replay & Gmail handle-lock tests
│   │   ├── Controls.tsx            # Compact telemetry & Undo/Hint/New + power-ups
│   │   ├── ErrorBoundary.tsx       # Offline/chunk-load safety boundary
│   │   ├── GameFocusLayout.test.tsx# Header, More menu, Practice Drills, PWA toast & focus tests
│   │   ├── GmailLoginPage.tsx      # Email + Password / Google OAuth sign-in & previews (lazy)
│   │   ├── Header.tsx              # Score, Best, mode/Practice popover, UTC countdown & Duel bar
│   │   ├── HighscoresSideCard.tsx  # Top-3 leaderboard card
│   │   ├── LeaderboardModal.tsx    # Global rankings across grids/modes & Yesterday's Daily Top 3 (lazy)
│   │   ├── Modals.tsx              # Confirm Restart, How to Play, Victory, Game Over & Duel Rematch (lazy)
│   │   ├── MoreMenu.tsx            # Landscape-safe secondary actions dropdown & keyboard nav
│   │   ├── OverlayHost.tsx         # Layered modal host (z-50 base dialogs, z-[60] Replay dialogs)
│   │   ├── ReplayAnalytics.test.tsx# Replay Move Mix / SVG sparkline & Yesterday's Daily Podium tests
│   │   ├── ReplayAndMistakesModal.tsx # Checkpointed scrubber, Move Mix + SVG sparkline & mistake review (lazy)
│   │   ├── SettingsPage.test.tsx   # 18 themes, swipe navigation & preferences tests
│   │   ├── SettingsPage.tsx        # Settings, theme search & JSON backup UI (lazy)
│   │   ├── Skeleton.tsx            # Theme-tinted shimmer skeleton loader primitives
│   │   ├── StatsModal.tsx          # Per-grid & per-mode lifetime stats modal (lazy)
│   │   ├── SuspenseOverlays.tsx    # Accessible skeleton fallbacks for lazy modals/pages
│   │   ├── TileView.tsx            # Collapse-merge & GPU-animated tile renderer
│   │   ├── ToastDock.tsx           # Bottom-docked achievement, duel milestone & PWA update toasts
│   │   └── TopUtilityNav.tsx       # Sticky floating-pill workspace utilities bar
│   ├── hooks/
│   │   ├── gameTransitions.ts      # Pure move-commit, replay-window & Blitz-safe Undo transitions
│   │   ├── useBoardCompanion.ts    # AI move evaluation & Blitz/Combo/Duel milestone reactions
│   │   ├── useCloudSync.ts         # Cloud profile hydration, replay ownership & stats sync
│   │   ├── useDuelRoom.ts          # Lazy Duel polling, Quick Match, round-safe sync & Rematch lifecycle
│   │   ├── useGame.test.tsx        # Timer, power-up, undo, Daily streak, combo audio & Practice tests
│   │   ├── useGame.ts              # Game state, worker hints/autoplay, Practice Drills, Blitz/Duel & queue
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
│   │   ├── game.ts                 # Board, tile, mode, PracticeDrillId, Duel, replay & achievement types
│   │   └── settings.ts             # 18 theme IDs, companion IDs & AppSettings types
│   ├── utils/
│   │   ├── achievements.ts         # 15 achievement definitions (incl. Daily streak badges) & evaluator
│   │   ├── aiWorkerClient.ts       # Async Web Worker Expectimax client with lazy sync fallback
│   │   ├── api.ts                  # Client wrappers for /api/* endpoints
│   │   ├── audio.test.ts           # Web Audio & combo-scaled merge pitch tests
│   │   ├── audio.ts                # Web Audio move, combo-scaled merge, win & UI sound engine
│   │   ├── backup.ts               # Lightweight replay sanitization, size fitting & Hall of Fame storage
│   │   ├── backupCodec.ts          # Lazy-loaded JSON backup parser, builder & serializer
│   │   ├── companions.test.tsx     # Companion move evaluation, avatar probe & Duel milestone tests
│   │   ├── companions.ts           # 14 companion definitions, move evaluator & Duel milestone reactions
│   │   ├── contrast.ts             # WCAG luminance, ink & accessible accent helpers
│   │   ├── dialogA11y.ts           # Shared topmost dialog focus-trap & return-focus hook
│   │   ├── duel.ts                 # Deterministic Friend Duel seed & round URL builders
│   │   ├── duelSync.test.tsx       # Duel room merge, lease rotation, round-guard & retry tests
│   │   ├── duelSync.ts             # Tab-scoped Duel credentials, request queue, BroadcastChannel & sync
│   │   ├── engineFuzz.test.ts      # 180-game Wasm/TS parity fuzz & Undo invariant suite
│   │   ├── gameLogic.test.ts       # Core 4x4/6x6 & progressive mode tests
│   │   ├── gameLogic.ts            # Pure-TS board rules & fallback engine
│   │   ├── gameStorage.ts          # Snapshot persistence, Daily streak & round-scoped Duel storage
│   │   ├── haptics.ts              # Mobile vibration helpers
│   │   ├── hintAI.test.ts          # Expectimax depth & direction tests
│   │   ├── hintAI.ts               # Expectimax heuristic AI & Wasm delegation
│   │   ├── newModes.test.ts        # Fibonacci, Arcade, Blitz, Maze & checkpointed replay tests
│   │   ├── oauthErrors.ts          # Safe Map-based OAuth query error mapper
│   │   ├── practiceDrills.ts       # Lazy-loaded curated 4x4 Tactical Practice Drills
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
│   ├── App.tsx                     # Root workspace, menus, lazy modals, Duel/QuickMatch & cloud sync
│   ├── index.css                   # Tailwind v4 layers, zero-FOUC dark fallback & animations
│   └── main.tsx                    # Entry point, Wasm preload & SW registration (`game2048:sw-update`)
├── .env.example                    # Safe environment variable template
├── .nvmrc                          # Pinned Node 24 LTS version for contributors
├── AGENTS.md                       # AI agent instructions & codebase invariants
├── SECURITY.md                     # Private vulnerability reporting & security controls overview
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
