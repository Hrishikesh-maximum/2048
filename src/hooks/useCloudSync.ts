import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  BestReplayRecord,
  CompactTileSnapshot,
  GridSize,
  ModeStats,
  PlayerStatsMap,
  ReplayEvent,
  Tile,
} from '../types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode, UserBestScores } from '../types/auth';
import type { AppSettings } from '../types/settings';
import {
  fetchCloudProfile,
  fetchLeaderboard,
  fetchPlayerStats,
  fetchSession,
  logoutSession,
  submitHighscore,
  syncCloudProfile,
  syncPlayerStats,
  type CloudProfileData,
} from '../utils/api';
import { applyMergedExtraBests, collectExtraModeBests } from '../utils/backup';
import { getBestKey } from '../utils/gameStorage';

interface UseCloudSyncOptions {
  settings: AppSettings;
  unlockedAchievements: Record<string, string>;
  stats: PlayerStatsMap;
  modeStats?: Record<string, ModeStats>;
  bestScore: number;
  bestReplay: BestReplayRecord | null;
  gridSize: GridSize;
  leaderboardGridSize: GridSize;
  activeLeaderboardMode: LeaderboardMode;
  dailyDate: string;
  supportsCloudLeaderboard: boolean;
  gameScore: number;
  gameTiles: Tile[];
  gameMoves: number;
  gameElapsedSeconds: number;
  gameInitialTiles?: CompactTileSnapshot[];
  gameInitialScore?: number;
  gameTruncatedMoves?: number;
  gameReplayEvents?: ReplayEvent[];
  isDaily: boolean;
  isGameEnded?: boolean;
  mergeRemoteBestScores: (
    best4: number,
    best6: number,
    modeBests?: Record<string, number>
  ) => void;
  mergeRemoteStats: (remote: Partial<PlayerStatsMap>) => void;
  applyCloudProfile: (profile: CloudProfileData | null | undefined) => void;
}

const MAX_SCORES_REQUEST_BYTES = 192 * 1024;

function fitsScoresBodyLimit(payload: object): boolean {
  try {
    return new TextEncoder().encode(JSON.stringify(payload)).length <= MAX_SCORES_REQUEST_BYTES;
  } catch {
    return false;
  }
}

function getRemoteBestForReplay(
  remoteBests: UserBestScores | undefined,
  replay: BestReplayRecord
): number {
  if (!remoteBests) return 0;
  const key = getBestKey(replay.gridSize, replay.spawnMode, 'standard', '', null);
  const modeBest = remoteBests.modeBests?.[key];
  if (typeof modeBest === 'number' && modeBest > 0) {
    return modeBest;
  }
  if (replay.spawnMode !== 'progressive') return 0;
  if (replay.gridSize === 4) return remoteBests.best4;
  if (replay.gridSize === 6) return remoteBests.best6;
  return 0;
}

/**
 * Coordinates session restore, hydration-gated cloud profile sync, per-grid stats sync,
 * and coherent active-run highscore submissions without mixing stale local bests.
 */
export function useCloudSync({
  settings,
  unlockedAchievements,
  stats,
  modeStats,
  bestScore,
  bestReplay,
  gridSize,
  leaderboardGridSize,
  activeLeaderboardMode,
  dailyDate,
  supportsCloudLeaderboard,
  gameScore,
  gameTiles,
  gameMoves,
  gameElapsedSeconds,
  gameInitialTiles,
  gameInitialScore = 0,
  gameTruncatedMoves = 0,
  gameReplayEvents,
  isDaily,
  isGameEnded = false,
  mergeRemoteBestScores,
  mergeRemoteStats,
  applyCloudProfile,
}: UseCloudSyncOptions) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<number | null>(null);
  const [statsHydratedUserId, setStatsHydratedUserId] = useState<number | null>(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState<boolean>(() =>
    Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim())
  );
  const [sideLeaderboard, setSideLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dbOffline, setDbOffline] = useState(false);

  const userRef = useRef<AuthUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const activeLoginSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const signingOutSeqRef = useRef<number | null>(null);
  const statsRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsHydratingSeqRef = useRef<number | null>(null);
  const lastStatsRetryAtRef = useRef(0);
  const reconciledReplayKeysRef = useRef(new Set<string>());
  const inFlightReplayKeysRef = useRef(new Set<string>());
  const bestReplayRef = useRef(bestReplay);
  useEffect(() => {
    bestReplayRef.current = bestReplay;
  }, [bestReplay]);

  const clearStatsRetryTimer = useCallback(() => {
    if (statsRetryTimerRef.current !== null) {
      clearTimeout(statsRetryTimerRef.current);
      statsRetryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearStatsRetryTimer();
    };
  }, [clearStatsRetryTimer]);

  const lastSyncedRef = useRef<{
    score: number;
    biggestTile: number;
    gridSize: GridSize;
    mode: LeaderboardMode;
  }>({
    score: 0,
    biggestTile: 2,
    gridSize: 4,
    mode: 'progressive',
  });

  const refreshLeaderboard = useCallback(async () => {
    const res = await fetchLeaderboard(leaderboardGridSize, activeLeaderboardMode, dailyDate);
    setSideLeaderboard(res.leaderboard || []);
    setDbOffline(Boolean(res.offline));
  }, [leaderboardGridSize, activeLeaderboardMode, dailyDate]);

  useEffect(() => {
    let cancelled = false;
    fetchLeaderboard(leaderboardGridSize, activeLeaderboardMode, dailyDate).then((res) => {
      if (cancelled) return;
      setSideLeaderboard(res.leaderboard || []);
      setDbOffline(Boolean(res.offline));
    });
    return () => {
      cancelled = true;
    };
  }, [leaderboardGridSize, activeLeaderboardMode, dailyDate]);

  const reconcileBestReplayOnAuth = useCallback(
    async (remoteBests: UserBestScores | undefined, loggedInUserId: number, seq: number) => {
      const replay = bestReplayRef.current;
      if (!replay || replay.score <= 0 || replay.moves <= 0) {
        return;
      }
      if (replay.ownerUserId !== undefined && replay.ownerUserId !== loggedInUserId) {
        return;
      }

      const replayKey = `${loggedInUserId}:${replay.spawnMode}:${replay.gridSize}:${replay.score}:${replay.recordedAt}`;
      if (
        reconciledReplayKeysRef.current.has(replayKey) ||
        inFlightReplayKeysRef.current.has(replayKey)
      ) {
        return;
      }

      const remoteFloor = getRemoteBestForReplay(remoteBests, replay);
      if (replay.score <= remoteFloor) {
        reconciledReplayKeysRef.current.add(replayKey);
        return;
      }

      inFlightReplayKeysRef.current.add(replayKey);
      try {
        const res = await submitHighscore({
          gridSize: replay.gridSize,
          mode: replay.spawnMode,
          score: replay.score,
          biggestTile: replay.biggestTile,
          moves: replay.moves,
          ...(replay.spawnMode === 'blitz' ? { durationSeconds: replay.timerSeconds } : {}),
        });
        if (res.ok) {
          reconciledReplayKeysRef.current.add(replayKey);
          if (res.personalBest?.modeBests) {
            applyMergedExtraBests(res.personalBest.modeBests);
          }
          if (seq === activeLoginSeqRef.current) {
            refreshLeaderboard();
          }
        }
      } finally {
        inFlightReplayKeysRef.current.delete(replayKey);
      }
    },
    [refreshLeaderboard]
  );

  const hydrateStatsWithRetry = useCallback(
    (targetUserId: number, seq: number): Promise<void> => {
      const runAttempt = async (retryAttempt: number): Promise<void> => {
        if (!isMountedRef.current || seq !== activeLoginSeqRef.current) return;
        if (statsHydratingSeqRef.current === seq) return;

        statsHydratingSeqRef.current = seq;
        lastStatsRetryAtRef.current = Date.now();
        const statsRes = await fetchPlayerStats();
        if (statsHydratingSeqRef.current === seq) {
          statsHydratingSeqRef.current = null;
        }

        if (
          !isMountedRef.current ||
          seq !== activeLoginSeqRef.current ||
          !userRef.current ||
          userRef.current.id !== targetUserId
        ) {
          return;
        }

        if (statsRes.ok) {
          if (statsRes.stats) {
            mergeRemoteStats(statsRes.stats);
          }
          setStatsHydratedUserId(targetUserId);
          return;
        }

        if (retryAttempt < 2) {
          clearStatsRetryTimer();
          statsRetryTimerRef.current = setTimeout(() => {
            statsRetryTimerRef.current = null;
            void runAttempt(retryAttempt + 1);
          }, retryAttempt === 0 ? 2000 : 5000);
        }
      };

      return runAttempt(0);
    },
    [clearStatsRetryTimer, mergeRemoteStats]
  );

  useEffect(() => {
    let cancelled = false;
    const seq = ++activeLoginSeqRef.current;
    clearStatsRetryTimer();
    fetchSession().then(async (res) => {
      if (cancelled || seq !== activeLoginSeqRef.current) return;
      if (res.oauthProviders && typeof res.oauthProviders.google === 'boolean') {
        setGoogleOAuthEnabled(res.oauthProviders.google);
      }
      if (res.user) {
        signingOutSeqRef.current = null;
        setHydratedUserId(null);
        setStatsHydratedUserId(null);
        userRef.current = res.user;
        setUser(res.user);
        if (res.bestScores) {
          mergeRemoteBestScores(
            res.bestScores.best4,
            res.bestScores.best6,
            res.bestScores.modeBests
          );
        }
        const [, profileRes] = await Promise.all([
          hydrateStatsWithRetry(res.user.id, seq),
          fetchCloudProfile(),
        ]);
        if (cancelled || seq !== activeLoginSeqRef.current) return;
        if (profileRes.ok) {
          if (profileRes.profile) {
            applyCloudProfile(profileRes.profile);
          }
          setHydratedUserId(res.user.id);
        }
        void reconcileBestReplayOnAuth(res.bestScores, res.user.id, seq);
      } else {
        setHydratedUserId(null);
        setStatsHydratedUserId(null);
      }
    });
    return () => {
      cancelled = true;
      clearStatsRetryTimer();
    };
  }, [
    mergeRemoteBestScores,
    hydrateStatsWithRetry,
    applyCloudProfile,
    reconcileBestReplayOnAuth,
    clearStatsRetryTimer,
  ]);

  // Debounced sync of active run highscores (never submits unbacked guest bestScore at moves=1)
  useEffect(() => {
    if (!user || !supportsCloudLeaderboard) return;
    if (gameScore <= 0 || gameMoves <= 0) return;

    const biggestTile = gameTiles.reduce((max, t) => Math.max(max, t.value), 2);
    const prev = lastSyncedRef.current;
    if (
      prev.gridSize === gridSize &&
      prev.mode === activeLeaderboardMode &&
      prev.score >= gameScore &&
      prev.biggestTile >= biggestTile
    ) {
      return;
    }

    const debounceMs = isDaily && !isGameEnded ? 2500 : 600;
    const timer = setTimeout(() => {
      const basePayload = {
        gridSize: leaderboardGridSize,
        mode: activeLeaderboardMode,
        dailyDate: isDaily ? dailyDate : undefined,
        score: gameScore,
        biggestTile,
        moves: gameMoves,
        ...(activeLeaderboardMode === 'blitz'
          ? { durationSeconds: Math.max(0, Math.floor(gameElapsedSeconds)) }
          : {}),
      };
      const hasUncheckpointedStart =
        gameInitialScore === 0 &&
        gameTruncatedMoves === 0 &&
        Boolean(gameInitialTiles) &&
        gameInitialTiles!.length === 2 &&
        gameInitialTiles!.every(
          (t) =>
            !t.f &&
            !t.m &&
            Number.isInteger(t.v) &&
            t.v >= 1 &&
            Number.isInteger(t.r) &&
            t.r >= 0 &&
            t.r < leaderboardGridSize &&
            Number.isInteger(t.c) &&
            t.c >= 0 &&
            t.c < leaderboardGridSize
        );
      const hasCompatibleEvents =
        Boolean(gameReplayEvents) &&
        gameReplayEvents!.length >= 1 &&
        gameReplayEvents!.length <= (isDaily ? 3500 : 1500) &&
        gameReplayEvents!.every(
          (e) => e.kind === 'move' || (activeLeaderboardMode === 'arcade' && e.kind === 'powerup')
        ) &&
        gameReplayEvents!.filter((e) => e.kind === 'move').length === gameMoves &&
        gameReplayEvents![gameReplayEvents!.length - 1]?.scoreAfter === gameScore;
      const candidateReplay =
        hasUncheckpointedStart && hasCompatibleEvents
          ? {
              initialTiles: gameInitialTiles!,
              replayEvents: gameReplayEvents!,
            }
          : undefined;
      const payloadWithReplay = candidateReplay
        ? { ...basePayload, replay: candidateReplay }
        : basePayload;
      const finalPayload =
        candidateReplay && fitsScoresBodyLimit(payloadWithReplay)
          ? payloadWithReplay
          : basePayload;

      submitHighscore(finalPayload).then((res) => {
        if (res.ok) {
          lastSyncedRef.current = {
            score: gameScore,
            biggestTile,
            gridSize,
            mode: activeLeaderboardMode,
          };
          refreshLeaderboard();
        }
      });
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [
    user,
    supportsCloudLeaderboard,
    leaderboardGridSize,
    gameScore,
    gameTiles,
    gameMoves,
    gameElapsedSeconds,
    gameInitialTiles,
    gameInitialScore,
    gameTruncatedMoves,
    gameReplayEvents,
    gridSize,
    activeLeaderboardMode,
    isDaily,
    isGameEnded,
    dailyDate,
    refreshLeaderboard,
  ]);

  // Debounced sync of active grid personal stats (gated on completed hydration, retrying transient failures)
  useEffect(() => {
    if (!user) return;
    const currentStats = stats[gridSize];
    if (!currentStats || (currentStats.gamesPlayed === 0 && currentStats.bestScore === 0)) return;
    if (statsHydratedUserId !== user.id) {
      if (Date.now() - lastStatsRetryAtRef.current >= 10_000) {
        void hydrateStatsWithRetry(user.id, activeLoginSeqRef.current);
      }
      return;
    }

    const timer = setTimeout(() => {
      syncPlayerStats(gridSize, currentStats);
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, statsHydratedUserId, stats, gridSize, hydrateStatsWithRetry]);

  // Debounced cloud sync of Settings, Achievements, Extra Bests & Mode Stats
  useEffect(() => {
    if (!user || hydratedUserId !== user.id) return;
    const timer = setTimeout(() => {
      syncCloudProfile({
        settings: settings as unknown as Record<string, unknown>,
        achievements: unlockedAchievements,
        extraBests: collectExtraModeBests(),
        ...(modeStats && Object.keys(modeStats).length > 0 ? { modeStats } : {}),
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [user, hydratedUserId, settings, unlockedAchievements, modeStats, bestScore]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
      const seq = ++activeLoginSeqRef.current;
      clearStatsRetryTimer();
      signingOutSeqRef.current = null;
      setHydratedUserId(null);
      setStatsHydratedUserId(null);
      userRef.current = loggedInUser;
      setUser(loggedInUser);
      mergeRemoteBestScores(
        remoteBests.best4,
        remoteBests.best6,
        remoteBests.modeBests
      );
      lastSyncedRef.current = {
        score: 0,
        biggestTile: 2,
        gridSize,
        mode: activeLeaderboardMode,
      };
      const [, profileRes] = await Promise.all([
        hydrateStatsWithRetry(loggedInUser.id, seq),
        fetchCloudProfile(),
      ]);
      if (seq !== activeLoginSeqRef.current) return;
      if (profileRes.ok) {
        if (profileRes.profile) {
          applyCloudProfile(profileRes.profile);
        }
        setHydratedUserId(loggedInUser.id);
      }
      void reconcileBestReplayOnAuth(remoteBests, loggedInUser.id, seq);
    },
    [
      clearStatsRetryTimer,
      mergeRemoteBestScores,
      hydrateStatsWithRetry,
      applyCloudProfile,
      gridSize,
      activeLeaderboardMode,
      reconcileBestReplayOnAuth,
    ]
  );

  const signOutUser = useCallback(async () => {
    const signOutSeq = ++activeLoginSeqRef.current;
    clearStatsRetryTimer();
    statsHydratingSeqRef.current = null;
    signingOutSeqRef.current = signOutSeq;
    setHydratedUserId(null);
    setStatsHydratedUserId(null);
    if (userRef.current) {
      await logoutSession();
      if (activeLoginSeqRef.current === signOutSeq) {
        userRef.current = null;
        setUser(null);
      }
    }
  }, [clearStatsRetryTimer]);

  const resetSyncCursor = useCallback(() => {
    lastSyncedRef.current = {
      score: 0,
      biggestTile: 2,
      gridSize: 4,
      mode: 'progressive',
    };
  }, []);

  const clearDeletedSession = useCallback(() => {
    activeLoginSeqRef.current += 1;
    clearStatsRetryTimer();
    statsHydratingSeqRef.current = null;
    signingOutSeqRef.current = null;
    setHydratedUserId(null);
    setStatsHydratedUserId(null);
    userRef.current = null;
    setUser(null);
    lastSyncedRef.current = {
      score: 0,
      biggestTile: 2,
      gridSize: 4,
      mode: 'progressive',
    };
  }, [clearStatsRetryTimer]);

  const updateAccountState = useCallback(
    (updatedUser: AuthUser, remoteBests?: UserBestScores) => {
      const currentUser = userRef.current;
      if (
        !currentUser ||
        currentUser.id !== updatedUser.id ||
        currentUser.email !== updatedUser.email ||
        signingOutSeqRef.current === activeLoginSeqRef.current
      ) {
        return;
      }
      setUser((prev) => {
        if (!prev || prev.id !== updatedUser.id || prev.email !== updatedUser.email) {
          return prev;
        }
        const next = { ...prev, ...updatedUser };
        userRef.current = next;
        return next;
      });
      if (remoteBests) {
        mergeRemoteBestScores(
          remoteBests.best4,
          remoteBests.best6,
          remoteBests.modeBests
        );
      }
    },
    [mergeRemoteBestScores]
  );

  return {
    user,
    googleOAuthEnabled,
    sideLeaderboard,
    dbOffline,
    handleLoginSuccess,
    updateAccountState,
    clearDeletedSession,
    signOutUser,
    resetSyncCursor,
  };
}
