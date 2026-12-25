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
}

export interface UserBestScores {
  best4: number;
  biggest4: number;
  best6: number;
  biggest6: number;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  bestScore: number;
  biggestTile: number;
  moves: number;
  isCurrentUser: boolean;
}
