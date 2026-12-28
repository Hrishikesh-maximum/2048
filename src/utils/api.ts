import type { CompactTileSnapshot, GridSize, ModeStats, PlayerStatsMap, ReplayEvent } from '../types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode, UserBestScores } from '../types/auth';

export interface SessionResponse {
  ok: boolean;
  user: AuthUser | null;
  bestScores?: UserBestScores;
  oauthProviders?: {
    google: boolean;
  };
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

async function parseApiJson<T extends { ok: boolean }>(res: Response): Promise<T> {
  const data = (await res.json()) as T;
  if (!res.ok) {
    return { ...data, ok: false };
  }
  return data;
}

export async function fetchSession(): Promise<SessionResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
    });
    return await parseApiJson<SessionResponse>(res);
  } catch {
    return { ok: false, user: null, offline: true };
  }
}

export async function loginWithGmail(
  email: string,
  displayName?: string,
  passwordAuth?: {
    mode: 'login' | 'signup';
    password: string;
  }
): Promise<SessionResponse> {
  try {
    const trimmedDisplayName = displayName?.trim();
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        email,
        ...(trimmedDisplayName ? { displayName: trimmedDisplayName } : {}),
        ...(passwordAuth
          ? { mode: passwordAuth.mode, password: passwordAuth.password }
          : {}),
      }),
    });
    return await parseApiJson<SessionResponse>(res);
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
    return await parseApiJson<LeaderboardResponse>(res);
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
  durationSeconds?: number;
  replay?: {
    initialTiles: CompactTileSnapshot[];
    replayEvents: ReplayEvent[];
  };
}): Promise<{ ok: boolean; personalBest?: UserBestScores; offline?: boolean }> {
  try {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return await parseApiJson<{
      ok: boolean;
      personalBest?: UserBestScores;
      offline?: boolean;
    }>(res);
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
    return await parseApiJson<{
      ok: boolean;
      stats?: PlayerStatsMap;
      offline?: boolean;
    }>(res);
  } catch {
    return { ok: false, offline: true };
  }
}

export interface CloudProfileData {
  settings?: Record<string, unknown>;
  achievements: Record<string, string>;
  extraBests: Record<string, number>;
  stats5?: ModeStats;
  modeStats?: Record<string, ModeStats>;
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
    return await parseApiJson<{
      ok: boolean;
      profile?: CloudProfileData | null;
      offline?: boolean;
    }>(res);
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
    return await parseApiJson<{
      ok: boolean;
      profile?: CloudProfileData;
      offline?: boolean;
    }>(res);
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
    return await parseApiJson<{ ok: boolean; offline?: boolean }>(res);
  } catch {
    return { ok: false, offline: true };
  }
}

export async function updateAccountCredentials(payload: {
  displayName?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<{ ok: boolean; user?: AuthUser; error?: string; offline?: boolean }> {
  try {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return await parseApiJson<{ ok: boolean; user?: AuthUser; error?: string; offline?: boolean }>(res);
  } catch {
    return {
      ok: false,
      offline: true,
      error: 'Unable to reach server. Please check your connection.',
    };
  }
}

export async function deleteCloudAccount(payload: {
  currentPassword?: string;
  confirmDelete?: boolean;
}): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await fetch('/api/profile', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return await parseApiJson<{ ok: boolean; error?: string; offline?: boolean }>(res);
  } catch {
    return {
      ok: false,
      offline: true,
      error: 'Unable to reach server. Please check your connection.',
    };
  }
}
