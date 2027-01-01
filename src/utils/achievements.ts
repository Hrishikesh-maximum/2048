import type {
  AchievementId,
  GridSize,
  PlayMode,
  SpawnMode,
  UnlockedAchievementsMap,
} from '../types/game';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  badgeColor: string;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'hello-16',
    title: 'Getting Started',
    description: 'Reach a 16 tile on any board.',
    badgeColor: '#f59563',
  },
  {
    id: 'tile-128',
    title: 'Chain Unlocked',
    description: 'Build a 128 tile (unlocks progressive +8 spawns).',
    badgeColor: '#eab308',
  },
  {
    id: 'tile-1024',
    title: 'Knock on Gold',
    description: 'Forge a 1024 tile on the board.',
    badgeColor: '#d97706',
  },
  {
    id: 'win-2048',
    title: '2048 Legend',
    description: 'Reach the 2048 victory tile.',
    badgeColor: '#fbbf24',
  },
  {
    id: 'tile-4096',
    title: 'Endless Explorer',
    description: 'Merge past 2048 and create a 4096 tile.',
    badgeColor: '#8b5cf6',
  },
  {
    id: 'tile-16384',
    title: 'Mythic Crimson',
    description: 'Forge a 16384 tile or higher into the post-8K tiers.',
    badgeColor: '#f43f5e',
  },
  {
    id: 'purist-2048',
    title: 'Pure Strategist',
    description: 'Reach 2048 using 0 Undos and 0 AI Hints.',
    badgeColor: '#10b981',
  },
  {
    id: 'speed-2048',
    title: 'Speedrunner',
    description: 'Reach 2048 in under 3 minutes (180 seconds).',
    badgeColor: '#06b6d4',
  },
  {
    id: 'titan-6x6',
    title: '6×6 Titan',
    description: 'Score 50,000+ points in a 6×6 board run.',
    badgeColor: '#3b82f6',
  },
  {
    id: 'fib-2584',
    title: 'Golden Ratio',
    description: 'Reach the 2584 victory tile in Fibonacci Mode.',
    badgeColor: '#ec4899',
  },
  {
    id: 'arcade-tactician',
    title: 'Arcade Tactician',
    description: 'Deploy a tactical power-up in Arcade Mode.',
    badgeColor: '#f97316',
  },
  {
    id: 'daily-competitor',
    title: 'Daily Challenger',
    description: 'Complete a seeded Daily Challenge run (score 500+).',
    badgeColor: '#6366f1',
  },
  {
    id: 'daily-streak-3',
    title: '3-Day Streak',
    description: 'Play seeded Daily Challenges 3 UTC days in a row.',
    badgeColor: '#f59e0b',
  },
  {
    id: 'daily-streak-7',
    title: 'Weekly Regular',
    description: 'Maintain a 7-day UTC Daily Challenge streak.',
    badgeColor: '#ef4444',
  },
  {
    id: 'daily-streak-30',
    title: 'Monthly Devotee',
    description: 'Sustain a 30-day UTC Daily Challenge streak.',
    badgeColor: '#14b8a6',
  },
];

const STORAGE_KEY_ACHIEVEMENTS = '2048_achievements';

export function loadUnlockedAchievements(): UnlockedAchievementsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ACHIEVEMENTS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: UnlockedAchievementsMap = {};
    const validIds = new Set<string>(ACHIEVEMENTS.map((a) => a.id));
    for (const [k, v] of Object.entries(parsed)) {
      if (validIds.has(k) && typeof v === 'string') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveUnlockedAchievements(map: UnlockedAchievementsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY_ACHIEVEMENTS, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function clearUnlockedAchievements(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_ACHIEVEMENTS);
  } catch {
    // ignore storage errors
  }
}

export interface AchievementCheckContext {
  biggestTile: number;
  score: number;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  timerSeconds: number;
  undosUsed: number;
  hintsUsed: number;
  hasWon: boolean;
  isGameOver: boolean;
  powerUpUsed?: boolean;
  dailyStreak?: number;
}

export function checkNewAchievements(
  alreadyUnlocked: UnlockedAchievementsMap,
  ctx: AchievementCheckContext
): AchievementDefinition[] {
  const candidates: AchievementId[] = [];

  if (ctx.biggestTile >= 16) candidates.push('hello-16');
  if (ctx.biggestTile >= 128) candidates.push('tile-128');
  if (ctx.biggestTile >= 1024) candidates.push('tile-1024');
  if (ctx.biggestTile >= 2048) candidates.push('win-2048');
  if (ctx.biggestTile >= 4096) candidates.push('tile-4096');
  if (ctx.biggestTile >= 16384) candidates.push('tile-16384');

  if (ctx.hasWon && ctx.undosUsed === 0 && ctx.hintsUsed === 0) {
    candidates.push('purist-2048');
  }
  if (ctx.hasWon && ctx.timerSeconds > 0 && ctx.timerSeconds <= 180) {
    candidates.push('speed-2048');
  }
  if (ctx.gridSize === 6 && ctx.score >= 50_000) {
    candidates.push('titan-6x6');
  }
  if (ctx.spawnMode === 'fibonacci' && ctx.biggestTile >= 2584) {
    candidates.push('fib-2584');
  }
  if (ctx.powerUpUsed) {
    candidates.push('arcade-tactician');
  }
  if (ctx.playMode === 'daily' && (ctx.isGameOver || ctx.hasWon) && ctx.score >= 500) {
    candidates.push('daily-competitor');
  }
  const streak =
    typeof ctx.dailyStreak === 'number' && Number.isFinite(ctx.dailyStreak)
      ? ctx.dailyStreak
      : 0;
  if (streak >= 3) candidates.push('daily-streak-3');
  if (streak >= 7) candidates.push('daily-streak-7');
  if (streak >= 30) candidates.push('daily-streak-30');

  return ACHIEVEMENTS.filter(
    (def) => candidates.includes(def.id) && !Object.hasOwn(alreadyUnlocked, def.id)
  );
}
