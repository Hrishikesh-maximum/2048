import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from './db.js';

export interface UserBestScores {
  best4: number;
  biggest4: number;
  best6: number;
  biggest6: number;
}

interface ScoreRow extends RowDataPacket {
  grid_size: number;
  best_score: number;
  biggest_tile: number;
}

export async function fetchUserBestScores(userId: number): Promise<UserBestScores> {
  const pool = await getPool();
  const [rows] = await pool.execute<ScoreRow[]>(
    'SELECT grid_size, best_score, biggest_tile FROM highscores WHERE user_id = ?',
    [userId]
  );

  const summary: UserBestScores = {
    best4: 0,
    biggest4: 2,
    best6: 0,
    biggest6: 2,
  };

  for (const row of rows) {
    if (row.grid_size === 4) {
      summary.best4 = row.best_score;
      summary.biggest4 = row.biggest_tile;
    } else if (row.grid_size === 6) {
      summary.best6 = row.best_score;
      summary.biggest6 = row.biggest_tile;
    }
  }

  return summary;
}
