# 2048

A modern, responsive 2048 puzzle game built with React, TypeScript, and Tailwind CSS, with optional MySQL/TiDB cloud leaderboards and profile sync.

**Live:** http://2048-online-leaderboard.vercel.app

## Features

- **Grids & Modes**: Play on **4×4**, **5×5**, or **6×6** boards across **Progressive** (higher spawn tiles unlock as your peak tile grows), **Classic**, **Fibonacci**, **Arcade** (Hammer, Swap, Freeze power-ups, ice locks, `2×` tiles), **Blitz** (2:00 timed run with merge time bonuses), **Maze** (stone blockers), **Daily Challenge**, and seeded **Friend Duels**.
- **Gameplay Tools**: Undo (up to 5 moves), Expectimax **Hint** & **AI Auto-Pilot**, **Combo Fever** merge streaks, **Match Replay & Mistake Review**, **12 Achievements**, Web Audio sound effects, and mobile swipe / optional on-screen D-Pad controls.
- **Customization**: Dedicated **Settings** view with **18 themes** (8 Light, 10 Dark), tile skins (`Numbers`, `2ⁿ Exponents`, `Periodic Elements`, `Cosmic`), corner shapes, typography, speed/audio controls, and JSON backup import/export.
- **Accounts & Sync**: Optional `@gmail.com` sign-in (or Guest local play) backed by MySQL/TiDB for Progressive, Classic, and Daily leaderboards, lifetime stats, and cloud settings/profile sync — falling back to `localStorage` when offline.
- **PWA**: Installable offline shell (`public/manifest.webmanifest`, `public/sw.js`).

## Controls

| Action | Input |
| --- | --- |
| Move tiles | `Arrow keys`, `WASD`, Touch swipe, or On-screen D-Pad |
| Undo last move | `Ctrl+Z` / `Cmd+Z` |
| Hint / AI Auto-Pilot | `H` / `Space` |
| Arcade power-ups | `1` (Hammer), `2` (Swap), `3` (Freeze) |
| Mute / Light-Dark / Replay | `M` / `T` / `R` |
| Close modal | `Esc` |

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `canvas-confetti`
- **Game / AI Core**: Hybrid **Rust → WebAssembly** engine (`rust/engine`) with TypeScript fallback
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
