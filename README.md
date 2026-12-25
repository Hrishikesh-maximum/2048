# 2048

A modern, responsive 2048 puzzle game built with React, TypeScript, Tailwind CSS, and a `#![no_std]` Rust → WebAssembly core, with optional MySQL/TiDB cloud leaderboards and profile sync.

**Live:** https://2048-online-leaderboard.vercel.app/

## Features

- **Play Immediately (Zero Login Gate)**: Opens directly onto the live `4×4` board with offline `localStorage` persistence. Optional `@gmail.com` sign-in is available anytime from the top bar, Settings, or end-of-game prompts for cloud leaderboards and profile sync.
- **Grids & Modes**: Switch between **4×4**, **5×5**, and **6×6** boards across **Modern (Progressive)**, **Classic**, **Fibonacci**, **Arcade** (Hammer, Swap, Freeze power-ups, ice locks, `2×` tiles), **Blitz** (2:00 timed run with merge time bonuses), **Maze** (stone blockers), **Daily Challenge**, and seeded **Friend Duels**.
- **Hybrid Rust/Wasm Core & AI**: Stack-allocated `#![no_std]` Rust WebAssembly (`14.1 kB` raw / `6.75 kB` gzipped) accelerates board moves, game-over checks, Expectimax **Hint** & **AI Auto-Pilot**, and **Match Replay & Mistake Review**, with identical TypeScript fallback.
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

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, lazy-loaded `canvas-confetti` / `SettingsPage` / `LeaderboardModal`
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

Or pass a single `DATABASE_URL` connection string. Tables are created automatically on first API connection, or manually via [db/schema.sql](db/schema.sql).

### 3. Scripts

```bash
npm run dev         # Start Vite dev server with local /api/* endpoints
npm run build:wasm  # Recompile rust/engine -> src/wasm/game2048_engine.wasm (only needed after Rust edits)
npm run test        # Run Vitest unit, Wasm parity, UI, and security tests
npm run lint        # Run oxlint
npm run build       # Type-check and build production bundle into dist/
```

### 4. Deploy on Vercel

1. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true` (or `DATABASE_URL`), and a strong `SESSION_SECRET` in **Vercel Project Settings → Environment Variables**.
2. Deploy with Vercel (`vercel.json` configures the Vite build, `/api/*` functions, and security headers). If self-hosting behind another reverse proxy, set `TRUST_PROXY=true`.

## Project Structure

```text
2048/
├── api/
│   ├── _lib/
│   │   ├── auth.test.ts            # Gmail validation & masking tests
│   │   ├── auth.ts                 # Signed HttpOnly session cookies & sanitization
│   │   ├── db.ts                   # MySQL/TiDB pool & auto-schema bootstrap
│   │   ├── http.ts                 # Same-origin CSRF, JSON limits & prototype stripping
│   │   ├── rateLimit.ts            # Per-IP sliding-window rate limiter
│   │   ├── scoresService.ts        # Shared leaderboard/best-score queries
│   │   └── security.test.ts        # SQLi, CSRF, auth & rate-limit security suite
│   ├── auth/
│   │   ├── login.ts                # POST /api/auth/login
│   │   ├── logout.ts               # POST /api/auth/logout
│   │   └── me.ts                   # GET /api/auth/me
│   ├── health.ts                   # GET /api/health
│   ├── profile.ts                  # GET/POST /api/profile
│   ├── scores.ts                   # GET/POST /api/scores
│   └── stats.ts                    # GET/POST /api/stats
├── db/
│   └── schema.sql                  # MySQL / TiDB schema definitions
├── public/
│   ├── favicon.svg                 # App icon
│   ├── manifest.webmanifest        # PWA manifest
│   └── sw.js                       # Offline shell service worker
├── rust/
│   └── engine/
│       ├── Cargo.toml              # Dependency-free cdylib config
│       ├── Cargo.lock
│       └── src/
│           └── lib.rs              # #![no_std] move & Expectimax Wasm engine
├── src/
│   ├── components/
│   │   ├── AchievementsModal.tsx   # 12-badge shelf modal
│   │   ├── BiggestBlockSign.tsx    # Peak tile showcase & live spawn pool
│   │   ├── Board.tsx               # Touch/pointer grid, status strip & D-Pad
│   │   ├── Controls.tsx            # Compact telemetry & Undo/Hint/New + power-ups
│   │   ├── ErrorBoundary.tsx       # Offline/chunk-load safety boundary
│   │   ├── GameFocusLayout.test.tsx# Header, More menu, focus & board UI tests
│   │   ├── GmailLoginPage.tsx      # Optional Gmail sign-in & live mode previews
│   │   ├── Header.tsx              # Score, Best, grid/mode popover & Duel bar
│   │   ├── HighscoresSideCard.tsx  # Top-3 leaderboard card
│   │   ├── LeaderboardModal.tsx    # Full Progressive, Classic & Daily rankings (lazy)
│   │   ├── Modals.tsx              # Confirm Restart, How to Play, Victory & Game Over
│   │   ├── ReplayAndMistakesModal.tsx # Move scrubber & Expectimax blunder review
│   │   ├── SettingsPage.test.tsx   # 18 themes & preferences integration tests
│   │   ├── SettingsPage.tsx        # Settings, theme search & JSON backup UI (lazy)
│   │   ├── StatsModal.tsx          # Per-grid lifetime stats modal
│   │   └── TileView.tsx            # GPU-animated tile renderer
│   ├── hooks/
│   │   ├── useGame.test.tsx        # Timer, power-up, undo & replay hook tests
│   │   ├── useGame.ts              # Game state, AI autoplay, Blitz/Duel & replay
│   │   ├── useSettings.ts          # Theme CSS vars & preferences state
│   │   └── useStats.ts             # Per-grid stats tracking & cloud sync
│   ├── types/
│   │   ├── auth.ts                 # Auth user & leaderboard types
│   │   ├── game.ts                 # Board, tile, mode, replay & achievement types
│   │   └── settings.ts             # 18 theme IDs & AppSettings types
│   ├── utils/
│   │   ├── achievements.ts         # 12 achievement definitions & evaluator
│   │   ├── api.ts                  # Client wrappers for /api/* endpoints
│   │   ├── audio.test.ts           # Web Audio synthesizer tests
│   │   ├── audio.ts                # Web Audio move/merge/win sound engine
│   │   ├── backup.ts               # Validated JSON backup & Hall of Fame replay
│   │   ├── contrast.ts             # WCAG luminance, ink & accessible accent helpers
│   │   ├── dialogA11y.ts           # Shared dialog focus-trap & return-focus hook
│   │   ├── duel.ts                 # Deterministic Friend Duel seed links
│   │   ├── gameLogic.test.ts       # Core 4x4/6x6 & progressive mode tests
│   │   ├── gameLogic.ts            # Pure-TS board rules & fallback engine
│   │   ├── haptics.ts              # Mobile vibration helpers
│   │   ├── hintAI.test.ts          # Expectimax depth & direction tests
│   │   ├── hintAI.ts               # Expectimax heuristic AI & Wasm delegation
│   │   ├── newModes.test.ts        # Fibonacci, Arcade, Blitz, Maze & replay tests
│   │   ├── replayAndAnalysis.ts    # Replay reconstruction & Top-3 blunders
│   │   ├── share.ts                # Share card text builder & clipboard helper
│   │   ├── themes.test.ts          # Theme & settings sanitization tests
│   │   ├── themes.ts               # 18 light/dark theme palettes
│   │   ├── tileColors.test.ts      # Tile tier & post-8192 color scaling tests
│   │   ├── tileColors.ts           # Tile styles & WCAG luminance contrast helper
│   │   ├── tileSkins.ts            # Numbers, Exponents, Elements & Cosmic labels
│   │   ├── wasmEngine.test.ts      # Rust/Wasm vs TypeScript parity & fuzz tests
│   │   └── wasmEngine.ts           # WebAssembly loader & zero-alloc FFI bridge
│   ├── wasm/
│   │   └── game2048_engine.wasm    # Precompiled Wasm binary bundled by Vite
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
