import { useState, useCallback, useEffect } from 'react';
import type { GridSize, ModeStats, PlayerStatsMap, SpawnMode } from '../types/game';

const STORAGE_KEY_STATS = '2048_player_stats';
const STORAGE_KEY_MODE_STATS = '2048_mode_stats';
const VALID_MODES = new Set<string>([
  'progressive',
  'classic',
  'fibonacci',
  'arcade',
  'blitz',
  'maze',
]);

export function createEmptyModeStats(): ModeStats {
  return {
    gamesPlayed: 0,
    wins2048: 0,
    bestScore: 0,
    biggestTile: 2,
    fastestWinSeconds: null,
    totalScore: 0,
    totalMoves: 0,
  };
}

function createInitialStats(): PlayerStatsMap {
  return {
    4: createEmptyModeStats(),
    5: createEmptyModeStats(),
    6: createEmptyModeStats(),
  };
}

function sanitizeModeStats(raw: unknown): ModeStats {
  const empty = createEmptyModeStats();
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  return {
    gamesPlayed: typeof obj.gamesPlayed === 'number' && obj.gamesPlayed >= 0 ? Math.floor(obj.gamesPlayed) : 0,
    wins2048: typeof obj.wins2048 === 'number' && obj.wins2048 >= 0 ? Math.floor(obj.wins2048) : 0,
    bestScore: typeof obj.bestScore === 'number' && obj.bestScore >= 0 ? Math.floor(obj.bestScore) : 0,
    biggestTile: typeof obj.biggestTile === 'number' && obj.biggestTile >= 2 ? Math.floor(obj.biggestTile) : 2,
    fastestWinSeconds:
      typeof obj.fastestWinSeconds === 'number' && obj.fastestWinSeconds >= 0
        ? Math.floor(obj.fastestWinSeconds)
        : null,
    totalScore: typeof obj.totalScore === 'number' && obj.totalScore >= 0 ? Math.floor(obj.totalScore) : 0,
    totalMoves: typeof obj.totalMoves === 'number' && obj.totalMoves >= 0 ? Math.floor(obj.totalMoves) : 0,
  };
}

function loadStats(): PlayerStatsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STATS);
    if (!raw) return createInitialStats();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      4: sanitizeModeStats(parsed['4']),
      5: sanitizeModeStats(parsed['5']),
      6: sanitizeModeStats(parsed['6']),
    };
  } catch {
    return createInitialStats();
  }
}

function loadModeStats(): Record<string, ModeStats> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MODE_STATS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, ModeStats> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const [gStr, mode] = k.split(':');
      if ((gStr === '4' || gStr === '5' || gStr === '6') && VALID_MODES.has(mode)) {
        out[k] = sanitizeModeStats(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function useStats() {
  const [stats, setStats] = useState<PlayerStatsMap>(() => loadStats());
  const [modeStats, setModeStats] = useState<Record<string, ModeStats>>(() => loadModeStats());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(stats));
    } catch (e) {
      console.error('Failed to save player stats', e);
    }
  }, [stats]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MODE_STATS, JSON.stringify(modeStats));
    } catch (e) {
      console.error('Failed to save mode stats', e);
    }
  }, [modeStats]);

  const recordWin2048 = useCallback(
    (
      gridSize: GridSize,
      timerSeconds: number,
      score: number,
      biggestTile: number,
      spawnMode?: SpawnMode
    ) => {
      const updateBucket = (curr: ModeStats): ModeStats => ({
        ...curr,
        wins2048: curr.wins2048 + 1,
        fastestWinSeconds:
          curr.fastestWinSeconds === null
            ? timerSeconds
            : Math.min(curr.fastestWinSeconds, timerSeconds),
        bestScore: Math.max(curr.bestScore, score),
        biggestTile: Math.max(curr.biggestTile, biggestTile),
      });

      setStats((prev) => ({
        ...prev,
        [gridSize]: updateBucket(prev[gridSize] ?? createEmptyModeStats()),
      }));
      if (spawnMode) {
        const key = `${gridSize}:${spawnMode}`;
        setModeStats((prev) => ({
          ...prev,
          [key]: updateBucket(prev[key] ?? createEmptyModeStats()),
        }));
      }
    },
    []
  );

  const recordGameCompleted = useCallback(
    (
      gridSize: GridSize,
      score: number,
      biggestTile: number,
      moves: number,
      spawnMode?: SpawnMode
    ) => {
      if (moves <= 0) return;
      const updateBucket = (curr: ModeStats): ModeStats => ({
        ...curr,
        gamesPlayed: curr.gamesPlayed + 1,
        totalScore: curr.totalScore + score,
        totalMoves: curr.totalMoves + moves,
        bestScore: Math.max(curr.bestScore, score),
        biggestTile: Math.max(curr.biggestTile, biggestTile),
      });

      setStats((prev) => ({
        ...prev,
        [gridSize]: updateBucket(prev[gridSize] ?? createEmptyModeStats()),
      }));
      if (spawnMode) {
        const key = `${gridSize}:${spawnMode}`;
        setModeStats((prev) => ({
          ...prev,
          [key]: updateBucket(prev[key] ?? createEmptyModeStats()),
        }));
      }
    },
    []
  );

  const updateLivePeaks = useCallback(
    (gridSize: GridSize, score: number, biggestTile: number, spawnMode?: SpawnMode) => {
      setStats((prev) => {
        const curr = prev[gridSize] ?? createEmptyModeStats();
        if (score <= curr.bestScore && biggestTile <= curr.biggestTile) {
          return prev;
        }
        return {
          ...prev,
          [gridSize]: {
            ...curr,
            bestScore: Math.max(curr.bestScore, score),
            biggestTile: Math.max(curr.biggestTile, biggestTile),
          },
        };
      });
      if (spawnMode) {
        const key = `${gridSize}:${spawnMode}`;
        setModeStats((prev) => {
          const curr = prev[key] ?? createEmptyModeStats();
          if (score <= curr.bestScore && biggestTile <= curr.biggestTile) {
            return prev;
          }
          return {
            ...prev,
            [key]: {
              ...curr,
              bestScore: Math.max(curr.bestScore, score),
              biggestTile: Math.max(curr.biggestTile, biggestTile),
            },
          };
        });
      }
    },
    []
  );

  const mergeModeStatBucket = (a: ModeStats, b: ModeStats): ModeStats => ({
    gamesPlayed: Math.max(a.gamesPlayed, b.gamesPlayed),
    wins2048: Math.max(a.wins2048, b.wins2048),
    bestScore: Math.max(a.bestScore, b.bestScore),
    biggestTile: Math.max(a.biggestTile, b.biggestTile),
    fastestWinSeconds:
      a.fastestWinSeconds === null
        ? b.fastestWinSeconds
        : b.fastestWinSeconds === null
        ? a.fastestWinSeconds
        : Math.min(a.fastestWinSeconds, b.fastestWinSeconds),
    totalScore: Math.max(a.totalScore, b.totalScore),
    totalMoves: Math.max(a.totalMoves, b.totalMoves),
  });

  const mergeRemoteStats = useCallback((remote: Partial<PlayerStatsMap>) => {
    setStats((prev) => ({
      4: mergeModeStatBucket(prev[4], sanitizeModeStats(remote[4])),
      5: mergeModeStatBucket(prev[5] ?? createEmptyModeStats(), sanitizeModeStats(remote[5])),
      6: mergeModeStatBucket(prev[6], sanitizeModeStats(remote[6])),
    }));
  }, []);

  const mergeRemoteModeStats = useCallback((remote: Record<string, ModeStats>) => {
    setModeStats((prev) => {
      const next: Record<string, ModeStats> = { ...prev };
      let changed = false;
      for (const [k, rawVal] of Object.entries(remote)) {
        const [gStr, mode] = k.split(':');
        if ((gStr !== '4' && gStr !== '5' && gStr !== '6') || !VALID_MODES.has(mode)) continue;
        const sanitized = sanitizeModeStats(rawVal);
        const merged = prev[k] ? mergeModeStatBucket(prev[k], sanitized) : sanitized;
        next[k] = merged;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const resetLocalStats = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY_STATS);
      localStorage.removeItem(STORAGE_KEY_MODE_STATS);
    } catch {
      // ignore
    }
    setStats(createInitialStats());
    setModeStats({});
  }, []);

  return {
    stats,
    modeStats,
    recordWin2048,
    recordGameCompleted,
    updateLivePeaks,
    mergeRemoteStats,
    mergeRemoteModeStats,
    resetLocalStats,
  };
}
