import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Mail, LogOut, UserCheck, Award, Swords } from 'lucide-react';
import { useGame } from './hooks/useGame';
import { useStats } from './hooks/useStats';
import { useSettings } from './hooks/useSettings';
import type {
  BestReplayRecord,
  Direction,
  GridSize,
  UnlockedAchievementsMap,
} from './types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode, UserBestScores } from './types/auth';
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
} from './utils/api';
import {
  checkNewAchievements,
  clearUnlockedAchievements,
  loadUnlockedAchievements,
  saveUnlockedAchievements,
  type AchievementCheckContext,
  type AchievementDefinition,
} from './utils/achievements';
import {
  applyMergedExtraBests,
  buildBackupPayload,
  clearBestReplay,
  collectExtraModeBests,
  loadBestReplay,
  maybeSaveBestReplay,
  parseValidatedBackupJson,
  serializeBackupPayload,
} from './utils/backup';
import { buildDuelShareUrl, generateDuelSeed } from './utils/duel';
import { copyShareSummary } from './utils/share';
import { Header } from './components/Header';
import { Controls } from './components/Controls';
import { Board } from './components/Board';
import { BiggestBlockSign } from './components/BiggestBlockSign';
import { HighscoresSideCard } from './components/HighscoresSideCard';
import { GmailLoginPage } from './components/GmailLoginPage';
import { LeaderboardModal } from './components/LeaderboardModal';
import { StatsModal } from './components/StatsModal';
import { SettingsPage } from './components/SettingsPage';
import { AchievementsModal } from './components/AchievementsModal';
import { ReplayAndMistakesModal } from './components/ReplayAndMistakesModal';
import {
  ConfirmRestartModal,
  HowToPlayModal,
  VictoryModal,
  GameOverModal,
} from './components/Modals';

const STORAGE_KEY_GUEST = '2048_guest_mode';

export const App: React.FC = () => {
  const {
    settings,
    activeTheme,
    updateSetting,
    applySettingsSnapshot,
    setThemeId,
    toggleLightDark,
    toggleSound,
    resetSettings,
  } = useSettings();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<number | null>(null);
  const activeLoginSeqRef = useRef(0);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY_GUEST) === 'true';
    } catch {
      return false;
    }
  });
  const [authChecked, setAuthChecked] = useState(false);

  const [sideLeaderboard, setSideLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dbOffline, setDbOffline] = useState(false);

  const [unlockedAchievements, setUnlockedAchievements] = useState<UnlockedAchievementsMap>(() =>
    loadUnlockedAchievements()
  );
  const [bestReplay, setBestReplay] = useState<BestReplayRecord | null>(() => loadBestReplay());
  const [achievementToast, setAchievementToast] = useState<AchievementDefinition | null>(null);
  const [duelToast, setDuelToast] = useState<string | null>(null);

  const [isConfirmRestartOpen, setIsConfirmRestartOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false);
  const [isReplayOpen, setIsReplayOpen] = useState(false);
  const [isBestReplayOpen, setIsBestReplayOpen] = useState(false);

  const {
    stats,
    recordWin2048,
    recordGameCompleted,
    updateLivePeaks,
    mergeRemoteStats,
    resetLocalStats,
  } = useStats();

  const unlockedRef = useRef<UnlockedAchievementsMap>(unlockedAchievements);
  useEffect(() => {
    unlockedRef.current = unlockedAchievements;
  }, [unlockedAchievements]);

  const handleAchievementCheck = useCallback((ctx: AchievementCheckContext) => {
    const newlyUnlocked = checkNewAchievements(unlockedRef.current, ctx);
    if (newlyUnlocked.length === 0) return;

    const nowIso = new Date().toISOString();
    const updated = { ...unlockedRef.current };
    for (const def of newlyUnlocked) {
      updated[def.id] = nowIso;
    }
    unlockedRef.current = updated;
    setUnlockedAchievements(updated);
    saveUnlockedAchievements(updated);
    setAchievementToast(newlyUnlocked[0]);
    setTimeout(() => {
      setAchievementToast((curr) => (curr?.id === newlyUnlocked[0].id ? null : curr));
    }, 3500);
  }, []);

  const handleBestReplayCandidate = useCallback((candidate: BestReplayRecord) => {
    const updated = maybeSaveBestReplay(candidate);
    if (updated) {
      setBestReplay(updated);
    }
  }, []);

  const isAnyOverlayOpen =
    isSettingsOpen ||
    isConfirmRestartOpen ||
    isHowToPlayOpen ||
    isLeaderboardOpen ||
    isStatsOpen ||
    isAchievementsOpen ||
    isReplayOpen ||
    isBestReplayOpen;

  const {
    gameState,
    gridSize,
    spawnMode,
    playMode,
    dailyDate,
    duel,
    blockedCells,
    bestScore,
    scorePopups,
    comboStreak,
    blitzBonusSec,
    hintDirection,
    isAutoPlaying,
    activePowerUpTool,
    swapFirstTileId,
    handleMove,
    undoLastMove,
    resetGame,
    clearLocalSavedData,
    changeGridSize,
    changeSpawnMode,
    toggleDailyChallenge,
    startDuel,
    exitDuel,
    activatePowerUp,
    handleTileClick,
    requestHint,
    toggleAutoPlay,
    stopAutoPlay,
    continuePlaying,
    mergeRemoteBestScores,
    reloadActiveBestFromStorage,
    canUndo,
    undoCount,
  } = useGame({
    soundEnabled: settings.soundEnabled,
    soundVolume: settings.soundVolume,
    hapticsEnabled: settings.hapticsEnabled,
    animationsEnabled: settings.animationsEnabled,
    animationSpeed: settings.animationSpeed,
    autoPlaySpeed: settings.autoPlaySpeed,
    confettiEnabled: settings.confettiEnabled,
    autoContinue2048: settings.autoContinue2048,
    isPaused: isAnyOverlayOpen,
    onWin2048: recordWin2048,
    onGameOverOrReset: recordGameCompleted,
    onProgress: updateLivePeaks,
    onAchievementCheck: handleAchievementCheck,
    onBestReplayCandidate: handleBestReplayCandidate,
  });

  const activeLeaderboardMode: LeaderboardMode =
    playMode === 'daily' ? 'daily' : spawnMode === 'classic' ? 'classic' : 'progressive';

  const supportsCloudLeaderboard =
    (gridSize === 4 || gridSize === 6) &&
    (playMode === 'daily' ||
      (playMode === 'standard' && (spawnMode === 'progressive' || spawnMode === 'classic')));

  const leaderboardGridSize: 4 | 6 = gridSize === 6 ? 6 : 4;

  const applyCloudProfile = useCallback(
    (profile: CloudProfileData | null | undefined) => {
      if (!profile) return;
      if (profile.settings) {
        applySettingsSnapshot(profile.settings);
      }
      if (profile.achievements && Object.keys(profile.achievements).length > 0) {
        const merged = { ...unlockedRef.current, ...profile.achievements };
        unlockedRef.current = merged;
        setUnlockedAchievements(merged);
        saveUnlockedAchievements(merged);
      }
      if (profile.extraBests) {
        applyMergedExtraBests(profile.extraBests);
        reloadActiveBestFromStorage();
      }
      if (profile.stats5) {
        mergeRemoteStats({ 5: profile.stats5 });
      }
    },
    [applySettingsSnapshot, reloadActiveBestFromStorage, mergeRemoteStats]
  );

  // Check existing Gmail session, remote stats & cloud profile on initial load
  useEffect(() => {
    let cancelled = false;
    const seq = ++activeLoginSeqRef.current;
    fetchSession().then(async (res) => {
      if (cancelled || seq !== activeLoginSeqRef.current) return;
      if (res.user) {
        setHydratedUserId(null);
        setUser(res.user);
        if (res.bestScores) {
          mergeRemoteBestScores(res.bestScores.best4, res.bestScores.best6);
        }
        const [statsRes, profileRes] = await Promise.all([
          fetchPlayerStats(),
          fetchCloudProfile(),
        ]);
        if (cancelled || seq !== activeLoginSeqRef.current) return;
        if (statsRes.ok && statsRes.stats) {
          mergeRemoteStats(statsRes.stats);
        }
        if (profileRes.ok) {
          if (profileRes.profile) {
            applyCloudProfile(profileRes.profile);
          }
          setHydratedUserId(res.user.id);
        }
      } else {
        setHydratedUserId(null);
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mergeRemoteBestScores, mergeRemoteStats, applyCloudProfile]);

  const refreshLeaderboard = useCallback(async () => {
    const res = await fetchLeaderboard(leaderboardGridSize, activeLeaderboardMode, dailyDate);
    setSideLeaderboard(res.leaderboard || []);
    setDbOffline(Boolean(res.offline));
  }, [leaderboardGridSize, activeLeaderboardMode, dailyDate]);

  useEffect(() => {
    if (!authChecked) return;
    if (!user && !isGuest) return;
    let cancelled = false;
    fetchLeaderboard(leaderboardGridSize, activeLeaderboardMode, dailyDate).then((res) => {
      if (cancelled) return;
      setSideLeaderboard(res.leaderboard || []);
      setDbOffline(Boolean(res.offline));
    });
    return () => {
      cancelled = true;
    };
  }, [authChecked, user, isGuest, leaderboardGridSize, activeLeaderboardMode, dailyDate]);

  // Debounced sync of highscores to MySQL when signed in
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

  useEffect(() => {
    if (!user || !supportsCloudLeaderboard) return;
    const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 2);
    const currentScore =
      playMode === 'daily' ? gameState.score : Math.max(gameState.score, bestScore);

    if (currentScore <= 0 || gameState.moves <= 0) return;

    const prev = lastSyncedRef.current;
    if (
      prev.gridSize === gridSize &&
      prev.mode === activeLeaderboardMode &&
      prev.score >= currentScore &&
      prev.biggestTile >= biggestTile
    ) {
      return;
    }

    const timer = setTimeout(() => {
      submitHighscore({
        gridSize: leaderboardGridSize,
        mode: activeLeaderboardMode,
        dailyDate: playMode === 'daily' ? dailyDate : undefined,
        score: currentScore,
        biggestTile,
        moves: gameState.moves,
      }).then((res) => {
        if (res.ok) {
          lastSyncedRef.current = {
            score: currentScore,
            biggestTile,
            gridSize,
            mode: activeLeaderboardMode,
          };
          refreshLeaderboard();
        }
      });
    }, 600);

    return () => clearTimeout(timer);
  }, [
    user,
    supportsCloudLeaderboard,
    leaderboardGridSize,
    gameState.score,
    gameState.tiles,
    gameState.moves,
    bestScore,
    gridSize,
    activeLeaderboardMode,
    playMode,
    dailyDate,
    refreshLeaderboard,
  ]);

  // Debounced sync of 4x4 & 6x6 personal stats to MySQL when signed in
  useEffect(() => {
    if (!user || (gridSize !== 4 && gridSize !== 6)) return;
    const currentStats = stats[gridSize];
    if (currentStats.gamesPlayed === 0 && currentStats.bestScore === 0) return;

    const timer = setTimeout(() => {
      syncPlayerStats(gridSize, currentStats);
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, stats, gridSize]);

  // Debounced cloud sync of Settings, Achievements, 5x5 Stats & Special Mode Highscores
  useEffect(() => {
    if (!user || hydratedUserId !== user.id) return;
    const timer = setTimeout(() => {
      syncCloudProfile({
        settings: settings as unknown as Record<string, unknown>,
        achievements: unlockedAchievements,
        extraBests: collectExtraModeBests(),
        stats5: stats[5],
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [user, hydratedUserId, settings, unlockedAchievements, stats, bestScore]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
      const seq = ++activeLoginSeqRef.current;
      setHydratedUserId(null);
      setUser(loggedInUser);
      setIsGuest(false);
      try {
        sessionStorage.removeItem(STORAGE_KEY_GUEST);
      } catch {
        // ignore
      }
      mergeRemoteBestScores(remoteBests.best4, remoteBests.best6);
      lastSyncedRef.current = {
        score: 0,
        biggestTile: 2,
        gridSize,
        mode: activeLeaderboardMode,
      };
      const [statsRes, profileRes] = await Promise.all([
        fetchPlayerStats(),
        fetchCloudProfile(),
      ]);
      if (seq !== activeLoginSeqRef.current) return;
      if (statsRes.ok && statsRes.stats) {
        mergeRemoteStats(statsRes.stats);
      }
      if (profileRes.ok) {
        if (profileRes.profile) {
          applyCloudProfile(profileRes.profile);
        }
        setHydratedUserId(loggedInUser.id);
      }
    },
    [mergeRemoteBestScores, mergeRemoteStats, applyCloudProfile, gridSize, activeLeaderboardMode]
  );

  const handlePlayAsGuest = useCallback(() => {
    setIsGuest(true);
    try {
      sessionStorage.setItem(STORAGE_KEY_GUEST, 'true');
    } catch {
      // ignore
    }
  }, []);

  const handleSwitchToLogin = useCallback(async () => {
    activeLoginSeqRef.current += 1;
    stopAutoPlay();
    setHydratedUserId(null);
    if (user) {
      await logoutSession();
      setUser(null);
    }
    setIsGuest(false);
    try {
      sessionStorage.removeItem(STORAGE_KEY_GUEST);
    } catch {
      // ignore
    }
  }, [user, stopAutoPlay]);

  const showLoginPage = authChecked && !user && !isGuest;

  useEffect(() => {
    if (showLoginPage && !isSettingsOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnyOverlayOpen) {
        if (e.key === 'Escape') {
          setIsSettingsOpen(false);
          setIsConfirmRestartOpen(false);
          setIsHowToPlayOpen(false);
          setIsLeaderboardOpen(false);
          setIsStatsOpen(false);
          setIsAchievementsOpen(false);
          setIsReplayOpen(false);
          setIsBestReplayOpen(false);
        }
        return;
      }

      if (showLoginPage) return;
      if (e.ctrlKey || e.metaKey) {
        if ((e.key === 'z' || e.key === 'Z') && canUndo) {
          e.preventDefault();
          undoLastMove();
        }
        return;
      }

      let direction: Direction | null = null;

      switch (e.key) {
        case 'ArrowUp':
          direction = 'UP';
          break;
        case 'ArrowDown':
          direction = 'DOWN';
          break;
        case 'ArrowLeft':
          direction = 'LEFT';
          break;
        case 'ArrowRight':
          direction = 'RIGHT';
          break;
        case 'w':
        case 'W':
          if (!settings.wasdEnabled) return;
          direction = 'UP';
          break;
        case 's':
        case 'S':
          if (!settings.wasdEnabled) return;
          direction = 'DOWN';
          break;
        case 'a':
        case 'A':
          if (!settings.wasdEnabled) return;
          direction = 'LEFT';
          break;
        case 'd':
        case 'D':
          if (!settings.wasdEnabled) return;
          direction = 'RIGHT';
          break;
        case 'h':
        case 'H':
          if (!settings.hintsEnabled) return;
          e.preventDefault();
          requestHint();
          return;
        case ' ':
          if (!settings.hintsEnabled) return;
          if (document.activeElement?.tagName === 'BUTTON') return;
          e.preventDefault();
          toggleAutoPlay();
          return;
        case '1':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            activatePowerUp('hammer');
          }
          return;
        case '2':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            activatePowerUp('swap');
          }
          return;
        case '3':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            activatePowerUp('freeze');
          }
          return;
        case 'm':
        case 'M':
          e.preventDefault();
          toggleSound();
          return;
        case 't':
        case 'T':
          e.preventDefault();
          toggleLightDark();
          return;
        case 'r':
        case 'R':
          e.preventDefault();
          setIsReplayOpen(true);
          return;
        default:
          return;
      }

      if (direction) {
        e.preventDefault();
        stopAutoPlay();
        handleMove(direction);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showLoginPage,
    isSettingsOpen,
    isAnyOverlayOpen,
    settings.wasdEnabled,
    settings.hintsEnabled,
    spawnMode,
    handleMove,
    undoLastMove,
    requestHint,
    toggleAutoPlay,
    stopAutoPlay,
    activatePowerUp,
    toggleSound,
    toggleLightDark,
    canUndo,
  ]);

  const handleRestartClick = useCallback(() => {
    if (settings.confirmRestart && (gameState.score > 0 || gameState.moves > 0)) {
      setIsConfirmRestartOpen(true);
    } else {
      resetGame();
    }
  }, [settings.confirmRestart, gameState.score, gameState.moves, resetGame]);

  const handleNewGameClick = useCallback(() => {
    if (settings.confirmRestart && (gameState.score > 0 || gameState.moves > 0)) {
      setIsConfirmRestartOpen(true);
    } else {
      resetGame();
    }
  }, [settings.confirmRestart, gameState.score, gameState.moves, resetGame]);

  const handleChallengeFriend = useCallback(async (): Promise<boolean> => {
    const activeDuel = duel ?? {
      seed: generateDuelSeed(),
      targetScore: gameState.score,
      challengerName: user?.displayName,
      gridSize,
      spawnMode,
    };

    const url = buildDuelShareUrl({
      ...activeDuel,
      targetScore: gameState.score > 0 ? gameState.score : activeDuel.targetScore,
      challengerName: user?.displayName || activeDuel.challengerName,
    });

    if (!duel) {
      startDuel(activeDuel);
    }

    const ok = await copyShareSummary(url);
    setDuelToast(
      ok
        ? `Duel link copied (${activeDuel.seed})! Share it to race this exact seed.`
        : `Duel started with seed ${activeDuel.seed}!`
    );
    setTimeout(() => setDuelToast(null), 3500);
    return ok;
  }, [duel, gameState.score, user?.displayName, gridSize, spawnMode, startDuel]);

  const handleExportBackup = useCallback(() => {
    try {
      const payload = buildBackupPayload(settings, stats, unlockedAchievements, bestReplay);
      const serialized = serializeBackupPayload(payload);
      const blob = new Blob([serialized], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `2048-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Failed to export backup', e);
    }
  }, [settings, stats, unlockedAchievements, bestReplay]);

  const handleImportBackup = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      const parsed = parseValidatedBackupJson(rawJson);
      if ('error' in parsed) {
        return { ok: false, message: parsed.error };
      }
      const { data } = parsed;
      if (data.settings) {
        applySettingsSnapshot(data.settings);
      }
      if (data.achievements && Object.keys(data.achievements).length > 0) {
        const merged = { ...unlockedRef.current, ...data.achievements };
        unlockedRef.current = merged;
        setUnlockedAchievements(merged);
        saveUnlockedAchievements(merged);
      }
      if (data.stats) {
        mergeRemoteStats(data.stats);
      }
      if (data.extraBests) {
        applyMergedExtraBests(data.extraBests);
        reloadActiveBestFromStorage();
      }
      if (data.bestReplay) {
        const savedReplay = maybeSaveBestReplay(data.bestReplay);
        if (savedReplay) setBestReplay(savedReplay);
      }
      return { ok: true, message: 'Backup restored cleanly (settings, stats & badges merged).' };
    },
    [applySettingsSnapshot, mergeRemoteStats, reloadActiveBestFromStorage]
  );

  const handleClearLocalScores = useCallback(() => {
    clearLocalSavedData();
    resetLocalStats();
    clearUnlockedAchievements();
    clearBestReplay();
    setUnlockedAchievements({});
    setBestReplay(null);
    lastSyncedRef.current = {
      score: 0,
      biggestTile: 2,
      gridSize,
      mode: activeLeaderboardMode,
    };
  }, [clearLocalSavedData, resetLocalStats, gridSize, activeLeaderboardMode]);

  if (!authChecked) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm font-medium"
        style={{ background: 'var(--bg-page)', color: 'var(--text-secondary)' }}
      >
        Loading
      </div>
    );
  }

  if (isSettingsOpen) {
    return (
      <SettingsPage
        settings={settings}
        activeTheme={activeTheme}
        user={user}
        backLabel={showLoginPage ? 'Back to Sign In' : 'Back to Game'}
        showGameShortcuts={!showLoginPage}
        onClose={() => setIsSettingsOpen(false)}
        onSelectTheme={setThemeId}
        onToggleLightDark={toggleLightDark}
        onUpdateSetting={updateSetting}
        onResetSettings={resetSettings}
        onClearLocalScores={handleClearLocalScores}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onOpenLogin={() => {
          setIsSettingsOpen(false);
          handleSwitchToLogin();
        }}
        onOpenStats={() => setIsStatsOpen(true)}
        onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
        onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
      />
    );
  }

  if (showLoginPage) {
    return (
      <GmailLoginPage
        isDarkTheme={activeTheme.isDark}
        onToggleTheme={toggleLightDark}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLoginSuccess={handleLoginSuccess}
        onPlayAsGuest={handlePlayAsGuest}
      />
    );
  }

  const biggestTile = gameState.tiles.reduce(
    (max, t) => Math.max(max, t.value),
    spawnMode === 'fibonacci' ? 1 : 2
  );
  const hasSidebarCards =
    settings.showBiggestBlockCard || settings.showHighscoresCard || settings.showKeyboardHint;
  const unlockedBadgeCount = Object.keys(unlockedAchievements).length;

  return (
    <div
      className="relative min-h-screen flex flex-col items-center justify-between p-4 sm:p-6 transition-colors duration-200 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Achievement & Duel Toasts */}
      <div className="fixed top-4 right-4 z-40 flex flex-col gap-2 max-w-xs pointer-events-none">
        {achievementToast && (
          <div className="surface-card pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl animate-modal-card">
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: achievementToast.badgeColor }}
            >
              <Award size={15} strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                Achievement unlocked
              </p>
              <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {achievementToast.title}
              </p>
            </div>
          </div>
        )}

        {duelToast && (
          <div
            className="surface-card pointer-events-auto flex items-center gap-2 px-3.5 py-2.5 rounded-xl animate-modal-card text-xs font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            <Swords size={15} strokeWidth={1.6} className="shrink-0" style={{ color: 'var(--accent)' }} />
            <span>{duelToast}</span>
          </div>
        )}
      </div>

      {/* Main Centered Game + Side Rail Layout */}
      <main
        className={`relative z-10 w-full mx-auto my-auto grid grid-cols-1 gap-4 items-start ${
          hasSidebarCards
            ? 'max-w-[480px] md:max-w-[772px] md:grid-cols-[minmax(0,480px)_268px] md:gap-x-6 md:gap-y-0'
            : 'max-w-[480px]'
        }`}
      >
        {/* Row 1, Col 1: Account Strip + Header + Controls */}
        <div className="w-full">
          {/* Quiet Account Line */}
          <div
            className="mb-3 pb-2 flex items-center justify-between gap-2 text-xs"
            style={{ borderBottom: '1px solid var(--border-hairline)' }}
          >
            {user ? (
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck size={14} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {user.displayName}
                </span>
                <span className="hidden sm:inline truncate" style={{ color: 'var(--text-muted)' }}>
                  {user.email}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <Mail size={13} strokeWidth={1.6} />
                <span>Guest mode · Local storage</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSwitchToLogin}
              className="inline-flex items-center gap-1 text-xs font-medium hover:underline transition-opacity shrink-0 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {user ? (
                <>
                  <LogOut size={12} strokeWidth={1.6} />
                  <span>Sign out</span>
                </>
              ) : (
                <span>Sign in with Gmail</span>
              )}
            </button>
          </div>

          <Header
            score={gameState.score}
            bestScore={bestScore}
            moves={gameState.moves}
            timer={gameState.timer}
            blitzBonusSec={blitzBonusSec}
            scorePopups={scorePopups}
            gridSize={gridSize}
            spawnMode={spawnMode}
            playMode={playMode}
            dailyDate={dailyDate}
            duel={duel}
            showTimer={settings.showTimer}
            showScorePopups={settings.showScorePopups}
            onChangeGridSize={changeGridSize}
            onChangeSpawnMode={changeSpawnMode}
            onToggleDaily={toggleDailyChallenge}
            onChallengeFriend={handleChallengeFriend}
            onExitDuel={exitDuel}
          />

          <Controls
            onNewGame={handleNewGameClick}
            onRestartClick={handleRestartClick}
            onUndo={undoLastMove}
            canUndo={canUndo}
            undoCount={undoCount}
            isDaily={playMode === 'daily'}
            isDuel={playMode === 'duel'}
            spawnMode={spawnMode}
            hintsEnabled={settings.hintsEnabled}
            onHint={requestHint}
            isAutoPlaying={isAutoPlaying}
            onToggleAutoPlay={toggleAutoPlay}
            onOpenStats={() => setIsStatsOpen(true)}
            onOpenAchievements={() => setIsAchievementsOpen(true)}
            achievementCount={unlockedBadgeCount}
            onChallengeFriend={handleChallengeFriend}
            onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
            onOpenReplay={() => setIsReplayOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            soundEnabled={settings.soundEnabled}
            onToggleSound={toggleSound}
            isDarkTheme={activeTheme.isDark}
            themeName={activeTheme.name}
            onToggleTheme={toggleLightDark}
            powerUps={gameState.powerUps}
            freezeActive={gameState.freezeActive}
            activePowerUpTool={activePowerUpTool}
            onActivatePowerUp={activatePowerUp}
          />
        </div>

        {/* Row 1, Col 2 Spacer on desktop */}
        {hasSidebarCards && <div className="hidden md:block" aria-hidden="true" />}

        {/* Row 2, Col 1: 2048 Game Board */}
        <div className="w-full">
          <Board
            tiles={gameState.tiles}
            isDark={activeTheme.isDark}
            gridSize={gridSize}
            spawnMode={spawnMode}
            blockedCells={blockedCells}
            comboStreak={comboStreak}
            hintDirection={hintDirection}
            onMove={(dir) => {
              stopAutoPlay();
              handleMove(dir);
            }}
            themeId={activeTheme.id}
            highContrast={settings.highContrastTiles}
            ambientGlow={settings.ambientGlowEnabled}
            tileShape={settings.tileShape}
            tileFont={settings.tileFont}
            tileSkin={settings.tileSkin}
            animationsEnabled={settings.animationsEnabled}
            swipeSensitivity={settings.swipeSensitivity}
            showDPad={settings.showDPad}
            activePowerUpTool={activePowerUpTool}
            swapFirstTileId={swapFirstTileId}
            freezeActive={gameState.freezeActive}
            onTileClick={handleTileClick}
            onCancelPowerUp={() => {
              if (activePowerUpTool) activatePowerUp(activePowerUpTool);
            }}
          />
        </div>

        {/* Row 2, Col 2: Side Rail (Peak Tile, Top Highscores, Shortcuts Keycaps) */}
        {hasSidebarCards && (
          <aside className="w-full flex flex-col gap-3">
            {settings.showBiggestBlockCard && (
              <BiggestBlockSign
                tiles={gameState.tiles}
                isDark={activeTheme.isDark}
                gridSize={gridSize}
                spawnMode={spawnMode}
                playMode={playMode}
                themeId={activeTheme.id}
                highContrast={settings.highContrastTiles}
                tileShape={settings.tileShape}
                tileFont={settings.tileFont}
                tileSkin={settings.tileSkin}
                animationsEnabled={settings.animationsEnabled}
              />
            )}

            {settings.showHighscoresCard && (
              <HighscoresSideCard
                entries={sideLeaderboard}
                gridSize={leaderboardGridSize}
                mode={activeLeaderboardMode}
                offline={dbOffline}
                onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
              />
            )}

            {settings.showKeyboardHint && (
              <section
                aria-label="Keyboard shortcuts"
                className="surface-card hidden md:block w-full rounded-2xl p-4"
              >
                <p className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>
                  Shortcuts
                </p>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>Slide tiles</span>
                    <kbd className="keycap">
                      {settings.wasdEnabled ? 'Arrows / WASD' : 'Arrows'}
                    </kbd>
                  </div>
                  {settings.hintsEnabled && (
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-secondary)' }}>Hint · AI</span>
                      <span className="flex items-center gap-1">
                        <kbd className="keycap">H</kbd>
                        <kbd className="keycap">Space</kbd>
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>Replay · Mute · Theme</span>
                    <span className="flex items-center gap-1">
                      <kbd className="keycap">R</kbd>
                      <kbd className="keycap">M</kbd>
                      <kbd className="keycap">T</kbd>
                    </span>
                  </div>
                </div>
              </section>
            )}
          </aside>
        )}

        {/* Mobile Keyboard & Swipe Note below board */}
        {settings.showKeyboardHint && (
          <p
            className="md:hidden mt-1 text-center text-xs flex flex-wrap items-center justify-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Swipe or</span>
            <kbd className="keycap">{settings.wasdEnabled ? 'Arrows / WASD' : 'Arrows'}</kbd>
            {settings.hintsEnabled && <kbd className="keycap">H Hint</kbd>}
            <kbd className="keycap">R Replay</kbd>
          </p>
        )}
      </main>

      {/* Modals */}
      <ConfirmRestartModal
        isOpen={isConfirmRestartOpen}
        onClose={() => setIsConfirmRestartOpen(false)}
        onConfirm={resetGame}
      />

      <HowToPlayModal
        isOpen={isHowToPlayOpen}
        onClose={() => setIsHowToPlayOpen(false)}
      />

      {isStatsOpen && (
        <StatsModal
          isOpen={isStatsOpen}
          onClose={() => setIsStatsOpen(false)}
          stats={stats}
          initialGridSize={gridSize}
          bestReplay={bestReplay}
          onWatchBestReplay={() => setIsBestReplayOpen(true)}
        />
      )}

      {isAchievementsOpen && (
        <AchievementsModal
          isOpen={isAchievementsOpen}
          onClose={() => setIsAchievementsOpen(false)}
          unlocked={unlockedAchievements}
        />
      )}

      {isReplayOpen && (
        <ReplayAndMistakesModal
          isOpen={isReplayOpen}
          onClose={() => setIsReplayOpen(false)}
          initialTiles={gameState.initialTiles}
          replayEvents={gameState.replayEvents}
          gridSize={gridSize}
          spawnMode={spawnMode}
          blockedCells={blockedCells}
          activeTheme={activeTheme}
          tileShape={settings.tileShape}
          tileFont={settings.tileFont}
          tileSkin={settings.tileSkin}
          highContrast={settings.highContrastTiles}
        />
      )}

      {isBestReplayOpen && bestReplay && (
        <ReplayAndMistakesModal
          isOpen={isBestReplayOpen}
          customTitle="Hall of Fame — Best Run Replay"
          onClose={() => setIsBestReplayOpen(false)}
          initialTiles={bestReplay.initialTiles}
          replayEvents={bestReplay.replayEvents}
          gridSize={bestReplay.gridSize}
          spawnMode={bestReplay.spawnMode}
          blockedCells={bestReplay.blockedCells ?? []}
          activeTheme={activeTheme}
          tileShape={settings.tileShape}
          tileFont={settings.tileFont}
          tileSkin={settings.tileSkin}
          highContrast={settings.highContrastTiles}
        />
      )}

      {isLeaderboardOpen && (
        <LeaderboardModal
          isOpen={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          initialGridSize={leaderboardGridSize}
          initialMode={activeLeaderboardMode}
          user={user}
          onOpenLogin={handleSwitchToLogin}
        />
      )}

      <VictoryModal
        isOpen={gameState.hasWon && !gameState.hasContinued && !settings.autoContinue2048}
        score={gameState.score}
        biggestTile={biggestTile}
        moves={gameState.moves}
        timer={gameState.timer}
        gridSize={gridSize}
        spawnMode={spawnMode}
        playMode={playMode}
        onContinue={continuePlaying}
        onNewGame={resetGame}
        onOpenReplay={() => setIsReplayOpen(true)}
        onChallengeFriend={handleChallengeFriend}
      />

      <GameOverModal
        isOpen={gameState.isGameOver}
        timeUp={Boolean(gameState.timeUp)}
        score={gameState.score}
        bestScore={bestScore}
        biggestTile={biggestTile}
        moves={gameState.moves}
        timer={gameState.timer}
        gridSize={gridSize}
        spawnMode={spawnMode}
        playMode={playMode}
        canUndo={canUndo}
        onUndo={undoLastMove}
        onNewGame={resetGame}
        onOpenReplay={() => setIsReplayOpen(true)}
        onChallengeFriend={handleChallengeFriend}
      />
    </div>
  );
};

export default App;
