## 🎮 Features

### 1. Game Mechanics
- **4×4 & 6×6 Grid Modes**: Switch seamlessly between the classic **4×4** board and the extended **6×6** board. Each mode starts with 2 initial randomly spawned tiles (2 or 4) and saves its own progress and best score independently.
- **Smooth Controls**:
  - **Keyboard**: Arrow keys (`↑`, `↓`, `←`, `→`) or `WASD` keys.
  - **Mobile**: Touch swipe gestures with scroll-prevention on the board.
  - **Undo Shortcut**: `Ctrl+Z` / `Cmd+Z` (up to 5 moves, with remaining count badge).
- **Accurate Merging**:
  - Tiles merge into their sum when colliding with matching values.
  - Strict 2048 rules: a tile can only merge once per turn.
  - Prevents invalid moves from spawning new tiles or incrementing moves.
- **Progressive Block Spawning**:
  - Starts by spawning `2` and `4` tiles.
  - Gradually unlocks higher spawn blocks at milestones (`128 → +8`, `256 → +16`, `512 → +32`, `1024 → +64`, continuing at `maxTile / 16`).
  - From `512` onward, `2` and lower tiles gradually become less common as higher tiles take over.
- **Victory & Game Over Detection**:
  - Reaching **2048** triggers a victory celebration with fanfare and confetti.
  - Players can choose to **"Keep Playing"** for 4096, 8192, and beyond, or start a new game.
  - Detects game-over when the board is full and no adjacent tiles can merge.

### 2. Gmail Login, MySQL Database & Global Highscores
- **Gmail Sign-In Page**: Enter your `@gmail.com` address and player name to save and sync your highscores, or choose **Continue as Guest** for local-only play.
- **MySQL Leaderboard (`game2048`)**:
  - Persists per-player best scores, biggest block reached, and move counts separately for `4×4` and `6×6` boards in MySQL (`users` and `highscores` tables).
  - Live top highscores preview on both the login page and the side panel, plus a full **Global Highscores** modal.
  - Graceful fallback to `localStorage` whenever the database is offline or unconfigured.
- **Security & Privacy**:
  - Parameterized SQL queries via `mysql2/promise` (SQL injection protection).
  - Strict `@gmail.com` validation, display-name sanitization, and player emails are kept private on the server (never exposed on public leaderboards).
  - HMAC-SHA256 signed `HttpOnly; SameSite=Lax` session cookies.
  - Hardened Vercel HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`).

### 3. User Interface & Themes
- **Biggest Block Side Sign**: Compact side card displaying the live color-matched highest tile, next merge target, Road to 2048 progress bar, and currently spawning blocks.
- **Modern Minimalist Aesthetic**:
  - Rounded corners, recessed board slots, subtle drop shadows, and soft ambient glow.
  - Smooth tile transitions, merge/spawn animations, and backdrop-dismissible modals.
  - Responsive layout adapting from mobile phones to tablets and desktop screens.
- **Themes**:
  - Instant Light & Dark mode toggle with persistent preference in `localStorage`.
- **Exact Color Palette**:
  - `2`: Light cream | `4`: Soft beige | `8`: Light orange | `16`: Orange
  - `32`: Coral | `64`: Red-orange | `128`: Yellow | `256`: Golden yellow
  - `512`: Gold | `1024`: Deep orange | `2048`: Bright golden gradient with glow effect
  - `4096+`: Deep violet / amethyst, cyan, and neon hues with dynamic font scaling.

### 4. Controls & Audio
- **New Game & Restart**: Confirmation modal before restarting an active game.
- **Undo Last Move**, **How to Play**, **Global Highscores**, **Move Counter**, and **Game Timer (`MM:SS`)**.
- **Sound Effects (Web Audio API)**: Synthesized move whoosh, value-scaled merge chimes, C-major victory arpeggio, and game-over chime with mute/unmute toggle.

---

## 🛠️ Tech Stack

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Lucide React (`lucide-react`) + `canvas-confetti`
- **Backend / Serverless API**: Vercel Node Serverless Functions (`/api/*`) + Vite local API dev middleware
- **Database**: MySQL (`mysql2/promise`)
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
The app automatically creates the `game2048` database and tables (`users`, `highscores`) on first API connection, or you can run [db/schema.sql](db/schema.sql) manually.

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
Runs 26 automated unit tests covering 4×4 and 6×6 board mechanics, progressive tile spawning, tile styling, sound state, and Gmail auth/sanitization helpers.

### 5. Build & Deploy on Vercel
```bash
npm run build
```
When deploying to Vercel:
- Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, and `SESSION_SECRET` in **Vercel Project Settings → Environment Variables** pointing to your cloud MySQL instance (e.g., Aiven, TiDB, or Railway).
- `vercel.json` configures Vite builds, `/api/*` serverless routing, asset caching, and security headers automatically.

---
### WEBSITE
http://2048-game-soulbeast.vercel.app

---
## 📁 Project Structure

```
2048/
├── api/
│   ├── _lib/
│   │   ├── auth.test.ts        # Gmail validation & masking tests
│   │   ├── auth.ts             # Signed HttpOnly session cookies & sanitization
│   │   ├── db.ts               # MySQL connection pool & auto-schema setup
│   │   ├── http.ts             # Safe JSON body parser & response helpers
│   │   └── scoresService.ts    # Shared user highscore query helper
│   ├── auth/
│   │   ├── login.ts            # POST /api/auth/login (Gmail sign-in)
│   │   ├── logout.ts           # POST /api/auth/logout
│   │   └── me.ts               # GET /api/auth/me (session check)
│   ├── health.ts               # GET /api/health (MySQL connectivity check)
│   └── scores.ts               # GET/POST /api/scores (leaderboard & sync)
├── db/
│   └── schema.sql              # MySQL database & table definitions
├── public/
│   └── favicon.svg             # 2048 golden icon
├── src/
│   ├── components/
│   │   ├── BiggestBlockSign.tsx# Compact side sign showing peak block & spawns
│   │   ├── Board.tsx           # 4x4 & 6x6 board with swipe gestures
│   │   ├── Controls.tsx        # Action bar (New Game, Restart, Undo, Highscores, etc.)
│   │   ├── GmailLoginPage.tsx  # Gmail sign-in page & live highscores preview
│   │   ├── Header.tsx          # Title, Score, Best Score, 4x4/6x6 switcher, Moves, Timer
│   │   ├── HighscoresSideCard.tsx # Compact top-3 leaderboard side card
│   │   ├── LeaderboardModal.tsx# Full 4x4 & 6x6 global highscores modal
│   │   ├── Modals.tsx          # Restart confirmation, How to Play, Victory, Game Over
│   │   └── TileView.tsx        # Animated tile component with dynamic styles & colors
│   ├── hooks/
│   │   └── useGame.ts          # Game state, timer, localStorage validation, undo history
│   ├── types/
│   │   ├── auth.ts             # Auth user & leaderboard TypeScript types
│   │   └── game.ts             # Game board TypeScript types
│   ├── utils/
│   │   ├── api.ts              # Frontend API client for auth & highscores
│   │   ├── audio.ts            # Web Audio API sound effect synthesizer
│   │   ├── audio.test.ts       # Sound tests
│   │   ├── gameLogic.ts        # Core 2048 sliding, merging, and progressive spawning
│   │   ├── gameLogic.test.ts   # 16 comprehensive 4x4, 6x6 & progressive spawn tests
│   │   ├── tileColors.ts       # Tile color mappings, glows, and responsive typography
│   │   └── tileColors.test.ts  # Tile styling tests
│   ├── App.tsx                 # Main layout, Gmail auth state & score sync
│   ├── index.css               # Tailwind v4 styles & keyframe animations
│   └── main.tsx                # React DOM entrypoint
├── .env.example                # Safe environment variable template
├── index.html
├── package.json
├── tsconfig.json
├── vercel.json                 # Vercel routing, caching & security headers
├── vite.config.ts              # Vite config + local /api middleware
└── vitest.config.ts            # Vitest configuration
```
