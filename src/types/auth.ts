export type LeaderboardMode =
  | 'progressive'
  | 'classic'
  | 'daily'
  | 'fibonacci'
  | 'arcade'
  | 'blitz'
  | 'maze';

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  hasPassword?: boolean;
  hasGoogleLinked?: boolean;
}

export interface UserBestScores {
  best4: number;
  biggest4: number;
  best6: number;
  biggest6: number;
  modeBests?: Record<string, number>;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  bestScore: number;
  biggestTile: number;
  moves: number;
  durationSeconds?: number;
  isCurrentUser: boolean;
}
