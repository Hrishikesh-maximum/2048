import type { GridSize } from '../types/game';
import type { AuthUser, LeaderboardEntry, UserBestScores } from '../types/auth';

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

export async function fetchLeaderboard(gridSize: GridSize): Promise<LeaderboardResponse> {
  try {
    const res = await fetch(`/api/scores?gridSize=${gridSize}`, {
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
