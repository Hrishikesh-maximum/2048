import type { GridSize, ModeStats, PlayerStatsMap } from '../types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode, UserBestScores } from '../types/auth';

export interface SessionResponse {
  ok: boolean;
  user: AuthUser | null;
  bestScores?: UserBestScores;
  offline?: boolean;
  error?: string;
}

export interface LeaderboardResponse {
  ok: boolean;
  gridSize?: GridSize;
  mode?: LeaderboardMode;
  leaderboard: LeaderboardEntry[];
  personalBest?: UserBestScores | null;
  offline?: boolean;
  error?: string;
}

export async function fetchSession(): Promise<SessionResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
    });
    return (await res.json()) as SessionResponse;
  } catch {
    return { ok: false, user: null, offline: true };
  }
}

export async function loginWithGmail(
  email: string,
  displayName: string
): Promise<SessionResponse> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, displayName }),
    });
    return (await res.json()) as SessionResponse;
  } catch {
    return {
      ok: false,
      user: null,
      offline: true,
      error: 'Unable to reach server. Please check your connection.',
    };
  }
}

export async function logoutSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // ignore network errors on logout
  }
}

export async function fetchLeaderboard(
  gridSize: GridSize,
  mode: LeaderboardMode = 'progressive',
  dailyDate?: string
): Promise<LeaderboardResponse> {
  try {
    const params = new URLSearchParams({
      gridSize: String(gridSize),
      mode,
    });
    if (mode === 'daily' && dailyDate) {
      params.set('daily', dailyDate);
    }
    const res = await fetch(`/api/scores?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    });
    return (await res.json()) as LeaderboardResponse;
  } catch {
    return { ok: false, leaderboard: [], offline: true };
  }
}

export async function submitHighscore(payload: {
  gridSize: GridSize;
  mode: LeaderboardMode;
  dailyDate?: string;
  score: number;
  biggestTile: number;
  moves: number;
}): Promise<{ ok: boolean; personalBest?: UserBestScores; offline?: boolean }> {
  try {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      ok: boolean;
      personalBest?: UserBestScores;
      offline?: boolean;
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function fetchPlayerStats(): Promise<{
  ok: boolean;
  stats?: PlayerStatsMap;
  offline?: boolean;
}> {
  try {
    const res = await fetch('/api/stats', {
      method: 'GET',
      credentials: 'include',
    });
    return (await res.json()) as {
      ok: boolean;
      stats?: PlayerStatsMap;
      offline?: boolean;
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface CloudProfileData {
  settings?: Record<string, unknown>;
  achievements: Record<string, string>;
  extraBests: Record<string, number>;
  stats5?: ModeStats;
}

export async function fetchCloudProfile(): Promise<{
  ok: boolean;
  profile?: CloudProfileData | null;
  offline?: boolean;
}> {
  try {
    const res = await fetch('/api/profile', {
      method: 'GET',
      credentials: 'include',
    });
    return (await res.json()) as {
      ok: boolean;
      profile?: CloudProfileData | null;
      offline?: boolean;
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function syncCloudProfile(payload: CloudProfileData): Promise<{
  ok: boolean;
  profile?: CloudProfileData;
  offline?: boolean;
}> {
  try {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      ok: boolean;
      profile?: CloudProfileData;
      offline?: boolean;
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function syncPlayerStats(
  gridSize: GridSize,
  stats: ModeStats
): Promise<{ ok: boolean; offline?: boolean }> {
  try {
    const res = await fetch('/api/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ gridSize, ...stats }),
    });
    return (await res.json()) as { ok: boolean; offline?: boolean };
  } catch {
    return { ok: false, offline: true };
  }
}
