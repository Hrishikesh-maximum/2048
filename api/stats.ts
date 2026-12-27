import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildClearSessionCookie,
  getSessionFromRequest,
  verifySessionCredentials,
} from './_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from './_lib/db.js';
import {
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from './_lib/http.js';
import { enforceDistributedRateLimit } from './_lib/rateLimit.js';

interface StatsRow extends RowDataPacket {
  grid_size: number;
  games_played: number;
  wins_2048: number;
  fastest_win_seconds: number | null;
  total_score: number;
  total_moves: number;
  best_score: number;
  biggest_tile: number;
}

function emptyModeStats() {
  return {
    gamesPlayed: 0,
    wins2048: 0,
    fastestWinSeconds: null as number | null,
    totalScore: 0,
    totalMoves: 0,
    bestScore: 0,
    biggestTile: 2,
  };
}

function isPowerOfTwo(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 2 && Number.isInteger(Math.log2(n));
}

const VALID_FIBONACCI_TILES = (() => {
  const set = new Set<number>();
  let a = 1;
  let b = 2;
  while (b <= 134_217_728) {
    set.add(b);
    const next = a + b;
    a = b;
    b = next;
  }
  return set;
})();

function isValidStatsBiggestTile(n: number): boolean {
  return (
    Number.isSafeInteger(n) &&
    n >= 2 &&
    n <= 134_217_728 &&
    (isPowerOfTwo(n) || VALID_FIBONACCI_TILES.has(n))
  );
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const session = getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sign in with Gmail to access stats.' });
    return;
  }

  if (req.method === 'GET') {
    if (!(await enforceDistributedRateLimit(req, res, 'stats-get', 60, 60_000))) return;
    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }
      const [rows] = await pool.execute<StatsRow[]>(
        `SELECT grid_size, games_played, wins_2048, fastest_win_seconds,
                total_score, total_moves, best_score, biggest_tile
         FROM player_stats
         WHERE user_id = ?`,
        [session.userId]
      );

      const stats = {
        4: emptyModeStats(),
        5: emptyModeStats(),
        6: emptyModeStats(),
      };

      for (const row of rows) {
        if (row.grid_size === 4 || row.grid_size === 5 || row.grid_size === 6) {
          stats[row.grid_size] = {
            gamesPlayed: Number(row.games_played) || 0,
            wins2048: Number(row.wins_2048) || 0,
            fastestWinSeconds:
              row.fastest_win_seconds === null ? null : Number(row.fastest_win_seconds),
            totalScore: Number(row.total_score) || 0,
            totalMoves: Number(row.total_moves) || 0,
            bestScore: Number(row.best_score) || 0,
            biggestTile: Number(row.biggest_tile) || 2,
          };
        }
      }

      sendJson(res, 200, { ok: true, stats });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Stats GET error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to load player stats.' });
    }
    return;
  }

  if (req.method === 'POST') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!(await enforceDistributedRateLimit(req, res, 'stats-post', 40, 60_000))) return;

    let body: {
      gridSize?: unknown;
      gamesPlayed?: unknown;
      wins2048?: unknown;
      fastestWinSeconds?: unknown;
      totalScore?: unknown;
      totalMoves?: unknown;
      bestScore?: unknown;
      biggestTile?: unknown;
    };

    try {
      body = await readJsonBody(req);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        error: isTooLarge ? 'Payload too large.' : 'Invalid JSON body.',
      });
      return;
    }

    const gridSize =
      body.gridSize === 4 ? 4 : body.gridSize === 5 ? 5 : body.gridSize === 6 ? 6 : null;
    const gamesPlayed = typeof body.gamesPlayed === 'number' ? Math.floor(body.gamesPlayed) : NaN;
    const wins2048 = typeof body.wins2048 === 'number' ? Math.floor(body.wins2048) : NaN;
    const fastestWinSeconds =
      body.fastestWinSeconds === null
        ? null
        : typeof body.fastestWinSeconds === 'number'
        ? Math.floor(body.fastestWinSeconds)
        : NaN;
    const totalScore = typeof body.totalScore === 'number' ? Math.floor(body.totalScore) : NaN;
    const totalMoves = typeof body.totalMoves === 'number' ? Math.floor(body.totalMoves) : NaN;
    const bestScore = typeof body.bestScore === 'number' ? Math.floor(body.bestScore) : NaN;
    const biggestTile = typeof body.biggestTile === 'number' ? Math.floor(body.biggestTile) : NaN;

    // Up to 6 active modes + 1 Daily board per grid can hold unfinished wins before gamesPlayed/totalMoves update
    const MAX_ACTIVE_UNFINISHED_MODES = 7;

    if (
      !gridSize ||
      !Number.isFinite(gamesPlayed) ||
      gamesPlayed < 0 ||
      gamesPlayed > 1_000_000 ||
      !Number.isFinite(wins2048) ||
      wins2048 < 0 ||
      wins2048 > 1_000_000 ||
      wins2048 > gamesPlayed + MAX_ACTIVE_UNFINISHED_MODES ||
      (fastestWinSeconds !== null &&
        (wins2048 <= 0 ||
          !Number.isFinite(fastestWinSeconds) ||
          fastestWinSeconds < 0 ||
          fastestWinSeconds > 1_000_000)) ||
      (wins2048 > 0 && biggestTile < 2048) ||
      !Number.isFinite(totalScore) ||
      totalScore < 0 ||
      totalScore > 10_000_000_000 ||
      !Number.isFinite(totalMoves) ||
      totalMoves < 0 ||
      totalMoves > 100_000_000 ||
      (gamesPlayed > 0 && totalMoves < gamesPlayed) ||
      (wins2048 > MAX_ACTIVE_UNFINISHED_MODES &&
        totalMoves < (wins2048 - MAX_ACTIVE_UNFINISHED_MODES) * 30) ||
      !Number.isFinite(bestScore) ||
      bestScore < 0 ||
      bestScore > 100_000_000 ||
      !Number.isFinite(biggestTile) ||
      biggestTile > 134_217_728 ||
      !isValidStatsBiggestTile(biggestTile)
    ) {
      sendJson(res, 400, { ok: false, error: 'Invalid player stats payload.' });
      return;
    }

    try {
      const pool = await getPool();
      if (!(await verifySessionCredentials(pool, session))) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Sign in again to continue.' },
          { 'Set-Cookie': buildClearSessionCookie(req) }
        );
        return;
      }
      await pool.execute<ResultSetHeader>(
        `INSERT INTO player_stats
           (user_id, grid_size, games_played, wins_2048, fastest_win_seconds, total_score, total_moves, best_score, biggest_tile)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           games_played = GREATEST(games_played, VALUES(games_played)),
           wins_2048 = GREATEST(wins_2048, VALUES(wins_2048)),
           fastest_win_seconds = CASE
             WHEN fastest_win_seconds IS NULL THEN VALUES(fastest_win_seconds)
             WHEN VALUES(fastest_win_seconds) IS NULL THEN fastest_win_seconds
             ELSE LEAST(fastest_win_seconds, VALUES(fastest_win_seconds))
           END,
           total_score = GREATEST(total_score, VALUES(total_score)),
           total_moves = GREATEST(total_moves, VALUES(total_moves)),
           best_score = GREATEST(best_score, VALUES(best_score)),
           biggest_tile = GREATEST(biggest_tile, VALUES(biggest_tile))`,
        [
          session.userId,
          gridSize,
          gamesPlayed,
          wins2048,
          fastestWinSeconds,
          totalScore,
          totalMoves,
          bestScore,
          biggestTile,
        ]
      );

      sendJson(res, 200, { ok: true });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Stats POST error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to save player stats.' });
    }
    return;
  }

  methodNotAllowed(res, ['GET', 'POST']);
}
