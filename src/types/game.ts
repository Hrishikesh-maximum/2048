export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type GridSize = 4 | 6;

export type SpawnMode = 'progressive' | 'classic';

export type PlayMode = 'standard' | 'daily';

export interface Tile {
  id: string;
  value: number;
  row: number; // 0 to gridSize - 1
  col: number; // 0 to gridSize - 1
  prevRow?: number;
  prevCol?: number;
  isNew?: boolean;
  isMerged?: boolean;
}

export interface ScorePopup {
  id: string;
  value: number;
}

export interface SavedGameState {
  tiles: Tile[];
  score: number;
  moves: number;
}

export interface GameState {
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  dailyDate: string; // YYYY-MM-DD (UTC)
  rngState: number; // deterministic state used when playMode === 'daily'
  tiles: Tile[];
  score: number;
  bestScore: number;
  moves: number;
  timer: number; // seconds
  isGameOver: boolean;
  hasWon: boolean;
  hasContinued: boolean;
  winRecorded: boolean;
  history: SavedGameState[];
}

export interface ModeStats {
  gamesPlayed: number;
  wins2048: number;
  bestScore: number;
  biggestTile: number;
  fastestWinSeconds: number | null;
  totalScore: number;
  totalMoves: number;
}

export type PlayerStatsMap = {
  4: ModeStats;
  6: ModeStats;
};
