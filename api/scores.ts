import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getSessionFromRequest } from './_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from './_lib/db.js';
import {
  getQueryParam,
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from './_lib/http.js';
import { enforceRateLimit } from './_lib/rateLimit.js';
import { fetchUserBestScores } from './_lib/scoresService.js';

interface LeaderboardRow extends RowDataPacket {
  user_id: number;
  display_name: string;
  best_score: number;
  biggest_tile: number;
  moves: number;
  updated_at: Date;
}

function parseGridSize(raw: unknown): 4 | 6 | null {
  if (raw === 4 || raw === '4') return 4;
  if (raw === 6 || raw === '6') return 6;
  return null;
}

function isPowerOfTwo(n: number): boolean {
  return n >= 2 && (n & (n - 1)) === 0;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method === 'GET') {
    const gridSize = parseGridSize(getQueryParam(req, 'gridSize') ?? '4');
    if (!gridSize) {
      sendJson(res, 400, { ok: false, error: 'gridSize must be 4 or 6.' });
      return;
    }

    try {
      const pool = await getPool();
      const session = getSessionFromRequest(req);

      const [rows] = await pool.execute<LeaderboardRow[]>(
        `SELECT h.user_id, u.display_name, h.best_score, h.biggest_tile, h.moves, h.updated_at
         FROM highscores h
         INNER JOIN users u ON u.id = h.user_id
         WHERE h.grid_size = ? AND h.best_score > 0
         ORDER BY h.best_score DESC, h.biggest_tile DESC, h.updated_at ASC
         LIMIT 10`,
        [gridSize]
      );

      const leaderboard = rows.map((row, idx) => ({
        rank: idx + 1,
        displayName: row.display_name,
        bestScore: row.best_score,
        biggestTile: row.biggest_tile,
        moves: row.moves,
        isCurrentUser: Boolean(session && row.user_id === session.userId),
      }));

      const personalBest = session ? await fetchUserBestScores(session.userId) : null;

      sendJson(res, 200, {
        ok: true,
        gridSize,
        leaderboard,
        personalBest,
      });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, {
          ok: false,
          offline: true,
          leaderboard: [],
          error: 'Database is not configured.',
        });
        return;
      }
      console.error('Leaderboard GET error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to load leaderboard.' });
    }
    return;
  }

  if (req.method === 'POST') {
    if (!verifySameOrigin(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    if (!enforceRateLimit(req, res, 'scores-post', 60, 60_000)) return;

    const session = getSessionFromRequest(req);
    if (!session) {
      sendJson(res, 401, { ok: false, error: 'Sign in with Gmail to save highscores.' });
      return;
    }

    let body: {
      gridSize?: unknown;
      score?: unknown;
      biggestTile?: unknown;
      moves?: unknown;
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

    const gridSize = parseGridSize(body.gridSize);
    const score = typeof body.score === 'number' ? Math.floor(body.score) : NaN;
    const biggestTile = typeof body.biggestTile === 'number' ? Math.floor(body.biggestTile) : NaN;
    const moves = typeof body.moves === 'number' ? Math.floor(body.moves) : 0;

    if (
      !gridSize ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100_000_000 ||
      !Number.isFinite(biggestTile) ||
      biggestTile > 1_048_576 ||
      !isPowerOfTwo(biggestTile) ||
      !Number.isFinite(moves) ||
      moves < 0 ||
      moves > 1_000_000
    ) {
      sendJson(res, 400, { ok: false, error: 'Invalid score submission data.' });
      return;
    }

    try {
      const pool = await getPool();

      await pool.execute<ResultSetHeader>(
        `INSERT INTO highscores (user_id, grid_size, best_score, biggest_tile, moves)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           moves = IF(VALUES(best_score) > best_score, VALUES(moves), moves),
           biggest_tile = GREATEST(biggest_tile, VALUES(biggest_tile)),
           best_score = GREATEST(best_score, VALUES(best_score))`,
        [session.userId, gridSize, score, biggestTile, moves]
      );

      const personalBest = await fetchUserBestScores(session.userId);
      sendJson(res, 200, { ok: true, personalBest });
    } catch (err) {
      if (err instanceof DatabaseNotConfiguredError) {
        sendJson(res, 503, { ok: false, offline: true });
        return;
      }
      console.error('Score POST error:', err);
      sendJson(res, 500, { ok: false, error: 'Failed to save highscore.' });
    }
    return;
  }

  methodNotAllowed(res, ['GET', 'POST']);
}
