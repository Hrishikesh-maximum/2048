import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  buildClearSessionCookie,
  getSessionFromRequest,
  verifySessionCredentials,
} from './_lib/auth.js';
import { DatabaseNotConfiguredError, getPool } from './_lib/db.js';
import {
  getQueryParam,
  methodNotAllowed,
  readJsonBody,
  requireJsonContentType,
  sendJson,
  verifySameOrigin,
} from './_lib/http.js';
import { enforceDistributedRateLimit } from './_lib/rateLimit.js';
import { handleDuelRoomRequest } from './_lib/duelRooms.js';
import { verifySubmittedReplay } from './_lib/replayVerify.js';
import { fetchUserBestScores } from './_lib/scoresService.js';
import {
  getMaxScoreForSubmission,
  getMinimumMovesForTile,
  isValidTileForMode,
  isWithinAllowedDailyWindow,
  parseDateKey,
  parseGridSize,
  parseMode,
  usesNormalizedModeTable,
} from './_lib/scoreValidation.js';

interface LeaderboardRow extends RowDataPacket {
  user_id: number;
  display_name: string;
  best_score: number;
  biggest_tile: number;
  moves: number;
  duration_seconds?: number | null;
  updated_at: Date;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const duelQuery = getQueryParam(req, 'duel');
  if (duelQuery !== null) {
    await handleDuelRoomRequest(req, res, duelQuery);
    return;
  }

  if (req.method === 'GET') {
    if (!(await enforceDistributedRateLimit(req, res, 'scores-get', 120, 60_000))) return;

    const gridSize = parseGridSize(getQueryParam(req, 'gridSize') ?? '4');
    const mode = parseMode(getQueryParam(req, 'mode'));
    const dailyParam = getQueryParam(req, 'daily');
    const dailyDate = dailyParam ? parseDateKey(dailyParam) : new Date().toISOString().slice(0, 10);

    if (!gridSize || !mode || (mode === 'daily' && !dailyDate)) {
      sendJson(res, 400, { ok: false, error: 'Invalid query parameters.' });
      return;
    }

    try {
      const pool = await getPool();
      const rawSession = getSessionFromRequest(req);
      const session =
        rawSession && (await verifySessionCredentials(pool, rawSession)) ? rawSession : null;

      let rows: LeaderboardRow[] = [];

      if (usesNormalizedModeTable(gridSize, mode)) {
        const [modeRows] = await pool.execute<LeaderboardRow[]>(
          `SELECT m.user_id, u.display_name, m.best_score, m.biggest_tile, m.moves, m.duration_seconds, m.updated_at
           FROM mode_scores m
           INNER JOIN users u ON u.id = m.user_id
           WHERE m.mode = ? AND m.grid_size = ? AND m.challenge_date = ? AND m.best_score > 0
           ORDER BY m.best_score DESC, m.biggest_tile DESC, m.updated_at ASC
           LIMIT 10`,
          [mode, gridSize, mode === 'daily' ? dailyDate || '' : '']
        );
        rows = modeRows;
      } else if (mode === 'daily') {
        const [dailyRows] = await pool.execute<LeaderboardRow[]>(
          `SELECT d.user_id, u.display_name, d.best_score, d.biggest_tile, d.moves, d.updated_at
           FROM daily_scores d
           INNER JOIN users u ON u.id = d.user_id
           WHERE d.challenge_date = ? AND d.best_score > 0
           ORDER BY d.best_score DESC, d.biggest_tile DESC, d.updated_at ASC
           LIMIT 10`,
          [dailyDate]
        );
        rows = dailyRows;
      } else {
        const table = mode === 'classic' ? 'classic_scores' : 'highscores';
        const [modeRows] = await pool.execute<LeaderboardRow[]>(
          `SELECT h.user_id, u.display_name, h.best_score, h.biggest_tile, h.moves, h.updated_at
           FROM ${table} h
           INNER JOIN users u ON u.id = h.user_id
           WHERE h.grid_size = ? AND h.best_score > 0
           ORDER BY h.best_score DESC, h.biggest_tile DESC, h.updated_at ASC
           LIMIT 10`,
          [gridSize]
        );
        rows = modeRows;
      }

      const leaderboard = rows.map((row, idx) => ({
        rank: idx + 1,
        displayName: row.display_name,
        bestScore: row.best_score,
        biggestTile: row.biggest_tile,
        moves: row.moves,
        ...(mode === 'blitz' && typeof row.duration_seconds === 'number'
          ? { durationSeconds: Number(row.duration_seconds) }
          : {}),
        isCurrentUser: Boolean(session && row.user_id === session.userId),
      }));

      const personalBest = session ? await fetchUserBestScores(session.userId) : null;

      sendJson(res, 200, {
        ok: true,
        gridSize,
        mode,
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
    if (!(await enforceDistributedRateLimit(req, res, 'scores-post', 60, 60_000))) return;

    const session = getSessionFromRequest(req);
    if (!session) {
      sendJson(res, 401, { ok: false, error: 'Sign in with Gmail to save highscores.' });
      return;
    }

    let body: {
      gridSize?: unknown;
      mode?: unknown;
      dailyDate?: unknown;
      score?: unknown;
      biggestTile?: unknown;
      moves?: unknown;
      durationSeconds?: unknown;
      replay?: unknown;
    };

    try {
      body = await readJsonBody(req, 192 * 1024);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        error: isTooLarge ? 'Payload too large.' : 'Invalid JSON body.',
      });
      return;
    }

    const gridSize = parseGridSize(body.gridSize);
    const mode = parseMode(body.mode);
    const hasExplicitDailyDate = body.dailyDate !== undefined && body.dailyDate !== null;
    const dailyDate =
      mode === 'daily'
        ? hasExplicitDailyDate
          ? parseDateKey(body.dailyDate)
          : new Date().toISOString().slice(0, 10)
        : null;
    const score = typeof body.score === 'number' ? Math.floor(body.score) : NaN;
    const biggestTile = typeof body.biggestTile === 'number' ? Math.floor(body.biggestTile) : NaN;
    const moves = typeof body.moves === 'number' ? Math.floor(body.moves) : 0;
    const hasDuration = body.durationSeconds !== undefined && body.durationSeconds !== null;
    const durationSeconds = hasDuration
      ? typeof body.durationSeconds === 'number'
        ? Math.floor(body.durationSeconds)
        : NaN
      : undefined;

    if (
      !gridSize ||
      !mode ||
      (mode === 'daily' && (!dailyDate || !isWithinAllowedDailyWindow(dailyDate))) ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100_000_000 ||
      (score > 0 && moves <= 0) ||
      (score > 0 && biggestTile < (mode === 'fibonacci' ? 2 : 4)) ||
      (biggestTile >= 8 && score < biggestTile) ||
      !Number.isFinite(biggestTile) ||
      biggestTile > 134_217_728 ||
      !isValidTileForMode(biggestTile, mode, gridSize) ||
      !Number.isFinite(moves) ||
      moves < 0 ||
      moves > (mode === 'blitz' ? 25_000 : 1_000_000) ||
      (hasDuration &&
        (!Number.isFinite(durationSeconds) ||
          durationSeconds! < 0 ||
          durationSeconds! > (mode === 'blitz' ? 1800 : 1_000_000))) ||
      (mode === 'blitz' &&
        hasDuration &&
        moves > Math.max(25, durationSeconds! * 25 + 15)) ||
      moves < getMinimumMovesForTile(biggestTile, mode) ||
      score > getMaxScoreForSubmission(moves, biggestTile, mode) ||
      (mode === 'daily' && body.replay === undefined) ||
      (body.replay !== undefined &&
        !verifySubmittedReplay({
          rawReplay: body.replay,
          gridSize,
          mode,
          dailyDate,
          claimedScore: score,
          claimedBiggestTile: biggestTile,
          claimedMoves: moves,
        }))
    ) {
      sendJson(res, 400, { ok: false, error: 'Invalid score submission data.' });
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

      if (usesNormalizedModeTable(gridSize, mode)) {
        const persistedDuration =
          mode === 'blitz' && hasDuration && durationSeconds !== undefined ? durationSeconds : null;
        await pool.execute<ResultSetHeader>(
          `INSERT INTO mode_scores (user_id, mode, grid_size, challenge_date, best_score, biggest_tile, moves, duration_seconds)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             duration_seconds = IF(VALUES(best_score) > best_score, VALUES(duration_seconds), duration_seconds),
             moves = IF(VALUES(best_score) > best_score, VALUES(moves), moves),
             biggest_tile = GREATEST(biggest_tile, VALUES(biggest_tile)),
             best_score = GREATEST(best_score, VALUES(best_score))`,
          [
            session.userId,
            mode,
            gridSize,
            mode === 'daily' ? dailyDate || '' : '',
            score,
            biggestTile,
            moves,
            persistedDuration,
          ]
        );
      } else if (mode === 'daily') {
        await pool.execute<ResultSetHeader>(
          `INSERT INTO daily_scores (user_id, challenge_date, best_score, biggest_tile, moves)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             moves = IF(VALUES(best_score) > best_score, VALUES(moves), moves),
             biggest_tile = GREATEST(biggest_tile, VALUES(biggest_tile)),
             best_score = GREATEST(best_score, VALUES(best_score))`,
          [session.userId, dailyDate, score, biggestTile, moves]
        );
      } else {
        const table = mode === 'classic' ? 'classic_scores' : 'highscores';
        await pool.execute<ResultSetHeader>(
          `INSERT INTO ${table} (user_id, grid_size, best_score, biggest_tile, moves)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             moves = IF(VALUES(best_score) > best_score, VALUES(moves), moves),
             biggest_tile = GREATEST(biggest_tile, VALUES(biggest_tile)),
             best_score = GREATEST(best_score, VALUES(best_score))`,
          [session.userId, gridSize, score, biggestTile, moves]
        );
      }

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
