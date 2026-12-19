## 🎮 Features

### 1. Game Mechanics
- **4×4 & 6×6 Grid Modes**: Switch seamlessly between the classic **4×4** board and the extended **6×6** board. Each mode starts with 2 initial randomly spawned tiles (2 or 4) and saves its own progress and best score independently.
- **Progressive vs. Classic Modes**:
  - **Progressive**: Starts by spawning `2` and `4`, then unlocks higher spawn blocks at milestones (`128 → +8`, `256 → +16`, `512 → +32`, `1024 → +64`, continuing at `maxTile / 16`), while gradually making `2` and lower tiles rarer from `512` onward.
  - **Classic**: Traditional 2048 rules where only `2` and `4` tiles spawn, tracked on its own leaderboard (`classic_scores`).
- **Daily Challenge**: Play today's deterministic seeded `4×4` board (`YYYY-MM-DD`) so every player faces the exact same tile sequence and competes on the **Daily Top 10** leaderboard (`daily_scores`).
- **Smart Move Hint (`H`)**: Expectimax heuristic AI (`getBestMoveHint`) suggests the strongest next move with a clickable hint indicator above the board.
- **Smooth Controls & Haptics**:
  - **Keyboard**: Arrow keys (`↑`, `↓`, `←`, `→`), `WASD`, `H` (Hint), and `Ctrl+Z` / `Cmd+Z` (Undo up to 5 moves in standard modes).
  - **Mobile**: Touch swipe gestures with scroll-prevention on the board and subtle haptic feedback (`navigator.vibrate`) on merges and milestones.
- **Victory & Game Over Detection**:
  - Reaching **2048** triggers a victory celebration with fanfare and confetti, with **"Keep Playing"** for 4096, 8192, and beyond.
  - Detects game-over when the board is full and no adjacent tiles can merge.

### 2. Gmail Login, MySQL Database, Stats & Leaderboards
- **Gmail Sign-In Page**: Enter your `@gmail.com` address and player name to save and sync your highscores and lifetime stats, or choose **Continue as Guest** for local-only play.
- **MySQL Leaderboards & Stats (`game2048`)**:
  - Persists per-player scores separately for **Progressive** (`highscores`), **Classic** (`classic_scores`), and **Daily Challenge** (`daily_scores`), plus lifetime **Player Statistics** (`player_stats`: games played, 2048 wins, win rate, fastest 2048 time, average score, and peak tile).
  - Live top highscores preview on the login page and side panel, plus full **Global Highscores** and **Player Statistics** modals.
  - Graceful fallback to `localStorage` whenever the database is offline or unconfigured.
- **Shareable Result Cards**: One-click **Share Score** / **Share My Stats** buttons on Victory, Game Over, and Statistics modals copy a formatted summary card to your clipboard.
- **Security & Privacy**:
  - Parameterized SQL queries via `mysql2/promise` (SQL injection protection).
  - Strict `@gmail.com` validation, display-name sanitization, and player emails kept private on the server (never exposed on public leaderboards).
  - HMAC-SHA256 signed `HttpOnly; SameSite=Lax` session cookies, same-origin CSRF checks, `Content-Type` enforcement, 16 KB JSON payload limits, and recursive depth-limited (`≤ 6`) prototype-pollution key stripping across nested objects and arrays.
  - Per-IP sliding-window rate limiting across auth, leaderboard, and stats endpoints (`GET` & `POST`), with spoof-resistant client IP resolution (`VERCEL=1` edge headers, or self-hosted `TRUST_PROXY=true` with private/loopback peer verification, `TRUST_PROXY_HOPS`, and explicit `TRUST_PROXY_HEADER=x-real-ip` opt-in).
  - Strict server-side score & stat bounds validation (including ±1 UTC day window and `moves > 0` check for scored runs).
  - Hardened Vercel HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`).

### 3. User Interface, 18 Themes, Settings Page & PWA
- **18 Curated Themes (8 Light + 10 Dark)**:
  - **Light Themes**: Classic Warm, Sakura Blossom, Ocean Breeze, Matcha Zen, Lavender Dream, Nordic Frost, Peach Sorbet, and Desert Sand.
  - **Dark Themes**: Midnight Slate, Cyberpunk Neon, Emerald Forest, Synthwave 84, Volcanic Ember, Dracula Velvet, Royal Amethyst, Espresso Roast, Arctic Aurora, and Retro Terminal.
- **Full Settings Page (`SettingsPage`)**: Dedicated 4-tab customization experience (**Themes**, **Gameplay**, **Visuals & Audio**, **Data & Shortcuts**) with live mini-board theme preview, theme search & **"Surprise Me"** randomizer, plus working toggles persisted in `localStorage`:
  - **Gameplay**: Auto-Continue Past 2048, Confirm Before Restart, Smart AI Hints (`H`), WASD controls toggle, Tile Animations toggle, Celebration Confetti toggle, Animation Speed (`Snappy / Normal / Smooth`), and Touch Swipe Sensitivity (`Low / Medium / High`).
  - **Visuals & Audio**: Sound Effects, Master Sound Volume slider (`10%–100%`) with Test Chime, Haptic Vibration, Tile Corner Shape (`Sharp / Rounded / Pill`), Tile Typography (`Sans / Mono / Serif`), High-Contrast Tile Borders, Ambient Glow Aura, Game Timer (`MM:SS`) visibility, Score Popups, Biggest Block & Top Highscores side card toggles, and Footer Controls tip.
  - **Data & Shortcuts**: Keyboard shortcut cheat sheet, JSON save backup export, safe local score/board clear, and one-click Reset to Defaults.
- **Biggest Block Side Sign**: Compact side card displaying the live color-matched highest tile, next merge target, Road to 2048 progress bar, and currently spawning blocks.
- **Installable PWA**: Includes `manifest.webmanifest` and an offline shell service worker (`sw.js`) so players can install 2048 to their home screen without caching `/api/*` requests.
- **Exact Classic Color Palette** *(default light/dark presets)*:
  - `2`: Light cream | `4`: Soft beige | `8`: Light orange | `16`: Orange
  - `32`: Coral | `64`: Red-orange | `128`: Yellow | `256`: Golden yellow
  - `512`: Gold | `1024`: Deep orange | `2048`: Bright golden gradient with glow effect
  - `4096` / `8192`: Deep violet/amethyst & cyan gradients; **every block after `8192`** (`16384` ruby, `32768` emerald, `65536` cobalt, `131072` magenta, `262144` inferno orange, `524288` teal, `1048576` indigo, and golden-angle gradients beyond) gets its own unique gradient & multi-digit typography scaling.

### 4. Controls & Audio
- **New Game & Restart** (with active-game confirmation modal), **Undo**, **Hint**, **Stats**, **Global Highscores**, **How to Play**, **Move Counter**, and **Game Timer (`MM:SS`)**.
- **Sound Effects (Web Audio API)**: Synthesized move whoosh, value-scaled merge chimes, C-major victory arpeggio, and game-over chime with mute/unmute toggle.

---

## 🛠️ Tech Stack

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Lucide React (`lucide-react`) + `canvas-confetti` + PWA (`manifest.webmanifest` / `sw.js`)
- **Backend / Serverless API**: Vercel Node Serverless Functions (`/api/*`) + Vite local API dev middleware
- **Database**: MySQL (`mysql2/promise` — local MySQL or TiDB Cloud Serverless)
- **Audio & Storage**: Web Audio API + `localStorage`
- **Testing & Linting**: Vitest (`vitest`) + `oxlint`

---

## 🚀 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure MySQL Environment Variables
Copy `.env.example` to `.env` and fill in your MySQL credentials (`.env` is gitignored):
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=game2048
DB_SSL=false
SESSION_SECRET=replace_with_a_long_random_secret_string
```
The app automatically creates the `game2048` database and tables (`users`, `highscores`, `classic_scores`, `daily_scores`, `player_stats`) on first API connection, or you can run [db/schema.sql](db/schema.sql) manually.

### 3. Run Development Server
```bash
npm run dev
```
Open `http://localhost:5173` in your browser (serves both the React frontend and `/api/*` MySQL endpoints).

### 4. Run Test Suite & Linter
```bash
npm run test
npm run lint
```
Runs 46 automated unit, UI & security tests covering 4×4 and 6×6 board mechanics, Classic/Progressive spawning, Daily Challenge determinism, Hint AI, 18 curated themes, Settings Page interactions & sanitization, tile styling (including unique post-8192 high-tile colors), sound state, Gmail validation, and API CSRF/rate-limit/proxy-spoofing/SQLi hardening.

### 5. Build & Deploy on Vercel
```bash
npm run build
```
When deploying to Vercel:
- Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, and `SESSION_SECRET` (or `DATABASE_URL` + `SESSION_SECRET`) in **Vercel Project Settings → Environment Variables** pointing to your cloud MySQL instance (e.g., TiDB Cloud Serverless, Aiven, or Railway).
- `vercel.json` configures Vite builds, `/api/*` serverless routing, asset caching, and security headers automatically.
- If self-hosting behind another reverse proxy instead of Vercel, set `TRUST_PROXY=true` (and optionally `TRUST_PROXY_HOPS` or `TRUST_PROXY_HEADER=x-real-ip` only if your proxy guarantees overwriting `X-Real-IP`).

---
### WEBSITE
http://2048-game-soulbeast.vercel.app

---
## 📁 Project Structure

```
2048/
├── api/
│   ├── _lib/
│   │   ├── auth.test.ts          # Gmail validation & masking tests
│   │   ├── auth.ts               # Signed HttpOnly session cookies & sanitization
│   │   ├── db.ts                 # MySQL/TiDB connection pool & auto-schema setup
│   │   ├── http.ts               # Safe JSON parser, CSRF/Origin & Content-Type checks
│   │   ├── rateLimit.ts          # Per-IP sliding-window rate limiter
│   │   ├── scoresService.ts      # Shared user highscore query helper
│   │   └── security.test.ts      # SQLi, XSS, CSRF, token & rate-limit security tests
│   ├── auth/
│   │   ├── login.ts              # POST /api/auth/login (Gmail sign-in)
│   │   ├── logout.ts             # POST /api/auth/logout
│   │   └── me.ts                 # GET /api/auth/me (session check)
│   ├── health.ts                 # GET /api/health (MySQL connectivity check)
│   ├── scores.ts                 # GET/POST /api/scores (Progressive, Classic & Daily)
│   └── stats.ts                  # GET/POST /api/stats (Player lifetime statistics)
├── db/
│   └── schema.sql                # MySQL database & table definitions
├── public/
│   ├── favicon.svg               # 2048 golden icon
│   ├── manifest.webmanifest      # PWA install manifest
│   └── sw.js                     # Offline shell service worker
├── src/
│   ├── components/
│   │   ├── BiggestBlockSign.tsx  # Compact side sign showing peak block & spawns
│   │   ├── Board.tsx             # 4x4 & 6x6 board with swipe gestures & hint pill
│   │   ├── Controls.tsx          # Action bar (New, Restart, Undo, Hint, Stats, Trophy...)
│   │   ├── GmailLoginPage.tsx    # Gmail sign-in page & live highscores preview
│   │   ├── Header.tsx            # Score, Best, 4x4/6x6 & Progressive/Classic/Daily modes
│   │   ├── HighscoresSideCard.tsx# Compact top-3 leaderboard side card
│   │   ├── LeaderboardModal.tsx  # Full Progressive, Classic & Daily highscores modal
│   │   ├── Modals.tsx            # Restart, How to Play, Victory & Game Over (+ Share)
│   │   ├── SettingsPage.test.tsx # SettingsPage & 18-theme DOM integration tests
│   │   ├── SettingsPage.tsx      # Full Settings page (18 themes, gameplay, visuals & data)
│   │   ├── StatsModal.tsx        # Player lifetime statistics modal (+ Share)
│   │   └── TileView.tsx          # Animated tile component with dynamic styles & colors
│   ├── hooks/
│   │   ├── useGame.ts            # Game state, Daily RNG, timer, hints, undo & storage
│   │   ├── useSettings.ts        # Theme application, settings persistence & sanitization
│   │   └── useStats.ts           # Lifetime stats tracking & MySQL sync
│   ├── types/
│   │   ├── auth.ts               # Auth user & leaderboard TypeScript types
│   │   ├── game.ts               # Game board & stats TypeScript types
│   │   └── settings.ts           # 18-theme IDs, palettes & AppSettings types
│   ├── utils/
│   │   ├── api.ts                # Frontend API client for auth, scores & stats
│   │   ├── audio.ts              # Web Audio API sound effect synthesizer
│   │   ├── audio.test.ts         # Sound tests
│   │   ├── gameLogic.ts          # Sliding, merging, Daily PRNG & progressive/classic spawns
│   │   ├── gameLogic.test.ts     # 18 comprehensive 4x4, 6x6, Classic & Daily tests
│   │   ├── haptics.ts            # Mobile vibration feedback helpers
│   │   ├── hintAI.ts             # Expectimax heuristic move suggestion engine
│   │   ├── hintAI.test.ts        # Smart hint AI tests
│   │   ├── share.ts              # Clipboard summary builder & copy helper
│   │   ├── themes.ts             # 18 curated light/dark themes & CSS variable engine
│   │   ├── themes.test.ts        # Themes & settings sanitization tests
│   │   ├── tileColors.ts         # Tile color mappings, shapes, typography & glows
│   │   └── tileColors.test.ts    # Tile styling tests
│   ├── App.tsx                   # Main layout, Gmail auth state, stats & score sync
│   ├── index.css                 # Tailwind v4 styles & keyframe animations
│   └── main.tsx                  # React DOM entrypoint & PWA service worker registration
├── .env.example                  # Safe environment variable template
├── index.html
├── package.json
├── tsconfig.json
├── vercel.json                   # Vercel routing, caching & security headers
├── vite.config.ts                # Vite config + local /api middleware
└── vitest.config.ts              # Vitest configuration
```
