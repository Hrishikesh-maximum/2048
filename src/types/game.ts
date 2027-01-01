export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type GridSize = 4 | 5 | 6;

export type SpawnMode =
  | 'progressive'
  | 'classic'
  | 'fibonacci'
  | 'arcade'
  | 'blitz'
  | 'maze';

export type PlayMode = 'standard' | 'daily' | 'duel';

export type PracticeDrillId = 'corner-1024' | 'escape-tight' | 'fibonacci-987';

export interface GridCell {
  row: number;
  col: number;
}

export interface Tile {
  id: string;
  value: number;
  row: number; // 0 to gridSize - 1
  col: number; // 0 to gridSize - 1
  prevRow?: number;
  prevCol?: number;
  isNew?: boolean;
  isMerged?: boolean;
  frozen?: boolean;
  multiplier?: 2;
}

export interface PowerUpCharges {
  hammer: number;
  swap: number;
  freeze: number;
}

export type ActivePowerUpTool = 'hammer' | 'swap' | null;

export interface CompactTileSnapshot {
  v: number;
  r: number;
  c: number;
  f?: 1;
  m?: 2;
}

export type ReplayEvent =
  | {
      kind: 'move';
      dir: Direction;
      spawn?: CompactTileSnapshot;
      scoreAfter: number;
    }
  | {
      kind: 'powerup';
      type: 'hammer' | 'swap' | 'freeze';
      tilesAfter: CompactTileSnapshot[];
      scoreAfter: number;
    };

export interface BestReplayRecord {
  score: number;
  biggestTile: number;
  moves: number;
  timerSeconds: number;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  blockedCells?: GridCell[];
  initialTiles: CompactTileSnapshot[];
  initialScore?: number;
  truncatedMoves?: number;
  replayEvents: ReplayEvent[];
  recordedAt: string;
  ownerUserId?: number;
}

export interface DuelChallenge {
  seed: string;
  round?: number;
  roundSeed?: string;
  targetScore: number;
  challengerName?: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
}

export interface DuelRoomPlayer {
  id: string;
  name: string;
  score: number;
  biggestTile: number;
  moves: number;
  wins?: number;
  finished: boolean;
  left?: boolean;
  lastSeen: number;
}

export interface DuelRoomSnapshot {
  seed: string;
  round?: number;
  roundSeed?: string;
  lastRoundWinnerId?: string | null;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  status: 'waiting' | 'active' | 'finished';
  version?: number;
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  players: DuelRoomPlayer[];
}

export interface MistakeFinding {
  moveNumber: number;
  playedDir: Direction;
  bestDir: Direction;
  evalDelta: number;
  scoreBefore: number;
  tilesBefore: CompactTileSnapshot[];
}

export type AchievementId =
  | 'hello-16'
  | 'tile-128'
  | 'tile-1024'
  | 'win-2048'
  | 'tile-4096'
  | 'tile-16384'
  | 'purist-2048'
  | 'speed-2048'
  | 'titan-6x6'
  | 'fib-2584'
  | 'arcade-tactician'
  | 'daily-competitor'
  | 'daily-streak-3'
  | 'daily-streak-7'
  | 'daily-streak-30';

export interface UnlockedAchievementsMap {
  [id: string]: string; // ISO timestamp
}

export interface ScorePopup {
  id: string;
  value: number;
}

export interface SavedGameState {
  tiles: Tile[];
  score: number;
  moves: number;
  powerUps?: PowerUpCharges;
  freezeActive?: boolean;
  blitzBonusSec?: number;
  powerUpMilestoneMax?: number;
}

export interface GameState {
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  dailyDate: string; // YYYY-MM-DD (UTC)
  duel: DuelChallenge | null;
  rngState: number; // deterministic state used in daily & duel modes
  blockedCells: GridCell[];
  tiles: Tile[];
  score: number;
  bestScore: number;
  moves: number;
  timer: number; // elapsed seconds, or remaining seconds in Blitz mode
  elapsedSeconds: number; // real elapsed play seconds (independent of Blitz bonuses)
  isGameOver: boolean;
  timeUp?: boolean;
  timeUpRecorded?: boolean;
  hasWon: boolean;
  hasContinued: boolean;
  winRecorded: boolean;
  undosUsed: number;
  hintsUsed: number;
  powerUps: PowerUpCharges;
  freezeActive: boolean;
  powerUpMilestoneMax: number;
  initialTiles: CompactTileSnapshot[];
  initialScore?: number;
  truncatedMoves?: number;
  replayEvents: ReplayEvent[];
  history: SavedGameState[];
  ownerUserId?: number;
  isPractice?: boolean;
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
  5?: ModeStats;
  6: ModeStats;
};
