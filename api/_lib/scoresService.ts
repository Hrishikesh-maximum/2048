import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from './db.js';

export interface UserBestScores {
  best4: number;
  biggest4: number;
  best6: number;
  biggest6: number;
  modeBests?: Record<string, number>;
}

interface ScoreRow extends RowDataPacket {
  grid_size: number;
  best_score: number;
  biggest_tile: number;
}

interface ClassicScoreRow extends RowDataPacket {
  grid_size: number;
  classic_best: number;
}

interface ModeScoreRow extends RowDataPacket {
  mode: string;
  grid_size: number;
  challenge_date: string;
  best_score: number;
}

interface DailyScoreRow extends RowDataPacket {
  challenge_date: string;
  daily_best: number;
}

function getStorageKeyForMode(
  mode: string,
  gridSize: number,
  challengeDate: string
): string | null {
  if (mode === 'daily' && /^\d{4}-\d{2}-\d{2}$/.test(challengeDate)) {
    return `2048_daily_best_${challengeDate}`;
  }
  if (gridSize !== 4 && gridSize !== 5 && gridSize !== 6) return null;
  if (mode === 'progressive') return `2048_best_score_${gridSize}`;
  if (mode === 'classic') return `2048_best_score_${gridSize}_classic`;
  if (mode === 'fibonacci') return `2048_fib_best_${gridSize}`;
  if (mode === 'arcade') return `2048_arcade_best_${gridSize}`;
  if (mode === 'blitz') return `2048_blitz_best_${gridSize}`;
  if (mode === 'maze') return `2048_maze_best_${gridSize}`;
  return null;
}

function mergeModeBest(target: Record<string, number>, key: string | null, score: number): void {
  if (!key || !Number.isFinite(score) || score <= 0) return;
  const val = Math.floor(score);
  if ((target[key] ?? 0) < val) {
    target[key] = val;
  }
}

export async function fetchUserBestScores(userId: number): Promise<UserBestScores> {
  const pool = await getPool();
  const modeBests: Record<string, number> = {};

  const [rows] = await pool.execute<ScoreRow[]>(
    'SELECT grid_size, best_score, biggest_tile FROM highscores WHERE user_id = ?',
    [userId]
  );

  const summary: UserBestScores = {
    best4: 0,
    biggest4: 2,
    best6: 0,
    biggest6: 2,
    modeBests,
  };

  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row.grid_size === 4) {
        summary.best4 = row.best_score;
        summary.biggest4 = row.biggest_tile;
        mergeModeBest(modeBests, '2048_best_score_4', row.best_score);
      } else if (row.grid_size === 6) {
        summary.best6 = row.best_score;
        summary.biggest6 = row.biggest_tile;
        mergeModeBest(modeBests, '2048_best_score_6', row.best_score);
      }
    }
  }

  const [classicRows, modeRows, dailyRows] = await Promise.all([
    pool.execute<ClassicScoreRow[]>(
      'SELECT grid_size, best_score AS classic_best FROM classic_scores WHERE user_id = ?',
      [userId]
    ),
    pool.execute<ModeScoreRow[]>(
      'SELECT mode, grid_size, challenge_date, best_score FROM mode_scores WHERE user_id = ?',
      [userId]
    ),
    pool.execute<DailyScoreRow[]>(
      'SELECT challenge_date, best_score AS daily_best FROM daily_scores WHERE user_id = ? ORDER BY challenge_date DESC LIMIT 10',
      [userId]
    ),
  ]);

  if (Array.isArray(classicRows[0])) {
    for (const row of classicRows[0]) {
      if ((row.grid_size === 4 || row.grid_size === 6) && typeof row.classic_best === 'number') {
        mergeModeBest(modeBests, `2048_best_score_${row.grid_size}_classic`, row.classic_best);
      }
    }
  }

  if (Array.isArray(modeRows[0])) {
    for (const row of modeRows[0]) {
      if (typeof row.mode === 'string' && typeof row.best_score === 'number') {
        mergeModeBest(
          modeBests,
          getStorageKeyForMode(row.mode, row.grid_size, row.challenge_date),
          row.best_score
        );
      }
    }
  }

  if (Array.isArray(dailyRows[0])) {
    for (const row of dailyRows[0]) {
      if (
        typeof row.challenge_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.challenge_date) &&
        typeof row.daily_best === 'number'
      ) {
        mergeModeBest(modeBests, `2048_daily_best_${row.challenge_date}`, row.daily_best);
      }
    }
  }

  return summary;
}
