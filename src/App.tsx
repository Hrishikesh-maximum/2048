import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import {
  Mail,
  LogOut,
  UserCheck,
  Award,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Settings,
  MoreHorizontal,
  Film,
  Bot,
  Square,
  BarChart3,
  Sun,
  Moon,
  HelpCircle,
  X,
  ChevronDown,
} from 'lucide-react';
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
import { StatsModal } from './components/StatsModal';
import { AchievementsModal } from './components/AchievementsModal';
import { ReplayAndMistakesModal } from './components/ReplayAndMistakesModal';
import { ChunkErrorBoundary } from './components/ErrorBoundary';
import { pickReadableInk } from './utils/contrast';
import { useDialogA11y } from './utils/dialogA11y';

const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const LeaderboardModal = lazy(() =>
  import('./components/LeaderboardModal').then((m) => ({ default: m.LeaderboardModal }))
);
import {
  ConfirmRestartModal,
  HowToPlayModal,
  VictoryModal,
  GameOverModal,
} from './components/Modals';

const SuspenseFallback: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div
    role="status"
    className="min-h-dvh flex items-center justify-center text-xs font-medium"
    style={{ background: 'var(--bg-page)', color: 'var(--text-muted)' }}
  >
    <span className="surface-card px-4 py-2 rounded-xl">{label}</span>
  </div>
);

const ModalSuspenseFallback: React.FC<{ onClose: () => void; label?: string }> = ({
  onClose,
  label = 'Loading…',
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, dialogRef);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="surface-card px-5 py-3 rounded-xl text-xs font-medium outline-none flex items-center gap-2.5"
        style={{ color: 'var(--text-muted)', boxShadow: 'var(--modal-shadow)' }}
      >
        <span role="status">{label}</span>
        <button
          type="button"
          onClick={onClose}
          className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};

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
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isMobileRailOpen, setIsMobileRailOpen] = useState(false);

  const [sideLeaderboard, setSideLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dbOffline, setDbOffline] = useState(false);

  const [unlockedAchievements, setUnlockedAchievements] = useState<UnlockedAchievementsMap>(() =>
    loadUnlockedAchievements()
  );
  const [bestReplay, setBestReplay] = useState<BestReplayRecord | null>(() => loadBestReplay());
  const [achievementToast, setAchievementToast] = useState<AchievementDefinition | null>(null);
  const [duelToast, setDuelToast] = useState<string | null>(null);
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const morePanelRef = useRef<HTMLDivElement>(null);

  const closeMoreMenu = useCallback((restoreFocus = true) => {
    setIsMoreMenuOpen(false);
    if (restoreFocus) {
      moreButtonRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!isMoreMenuOpen) return;

    const items = Array.from(
      morePanelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
    );
    items[0]?.focus();

    const handlePointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        closeMoreMenu(true);
      }
    };
    const handleMenuEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMoreMenu(true);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleMenuEsc);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleMenuEsc);
    };
  }, [isMoreMenuOpen, closeMoreMenu]);

  const handleMoreMenuKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const items = Array.from(
        morePanelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
      );
      if (items.length === 0) return;

      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx === -1 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
        items[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMoreMenu(true);
      }
    },
    [closeMoreMenu]
  );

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
    isLoginOpen ||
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
    displayTiles,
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
    cancelPowerUp,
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
      setIsLoginOpen(false);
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

  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const signInButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusToRef = useRef<'settings' | 'login' | null>(null);

  const handleCloseLogin = useCallback(() => {
    setIsLoginOpen(false);
  }, []);

  const handleSignOut = useCallback(async () => {
    activeLoginSeqRef.current += 1;
    stopAutoPlay();
    setIsMoreMenuOpen(false);
    setHydratedUserId(null);
    if (user) {
      await logoutSession();
      setUser(null);
    }
  }, [user, stopAutoPlay]);

  const handleOpenLogin = useCallback(() => {
    stopAutoPlay();
    setIsMoreMenuOpen(false);
    returnFocusToRef.current = 'login';
    setIsLoginOpen(true);
  }, [stopAutoPlay]);

  const handleOpenSettings = useCallback(() => {
    if (!isLoginOpen) {
      returnFocusToRef.current = 'settings';
    }
    setIsSettingsOpen(true);
  }, [isLoginOpen]);

  useEffect(() => {
    if (isSettingsOpen || isLoginOpen) return;
    const target = returnFocusToRef.current;
    if (!target) return;
    returnFocusToRef.current = null;
    if (target === 'settings') {
      settingsButtonRef.current?.focus();
    } else if (target === 'login') {
      signInButtonRef.current?.focus();
    }
  }, [isSettingsOpen, isLoginOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnyOverlayOpen) {
        if (e.key === 'Escape') {
          setIsLoginOpen(false);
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

      if (isModeMenuOpen || isMoreMenuOpen) {
        return;
      }

      if (e.key === 'Escape' && activePowerUpTool) {
        e.preventDefault();
        cancelPowerUp();
        return;
      }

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
          if (e.shiftKey || isAutoPlaying) {
            e.preventDefault();
            toggleAutoPlay();
          }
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
    isAnyOverlayOpen,
    isModeMenuOpen,
    isMoreMenuOpen,
    isAutoPlaying,
    activePowerUpTool,
    cancelPowerUp,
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

  if (isSettingsOpen) {
    return (
      <ChunkErrorBoundary onReset={() => setIsSettingsOpen(false)}>
        <Suspense fallback={<SuspenseFallback label="Loading settings…" />}>
          <SettingsPage
            settings={settings}
            activeTheme={activeTheme}
            user={user}
            backLabel={isLoginOpen ? 'Back to Sign In' : 'Back to Game'}
            showGameShortcuts={!isLoginOpen}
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
              if (user) {
                void handleSignOut();
              } else {
                handleOpenLogin();
              }
            }}
            onOpenStats={() => setIsStatsOpen(true)}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
            onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
          />
        </Suspense>
      </ChunkErrorBoundary>
    );
  }

  if (isLoginOpen) {
    return (
      <GmailLoginPage
        isDarkTheme={activeTheme.isDark}
        themeId={activeTheme.id}
        onToggleTheme={toggleLightDark}
        onOpenSettings={handleOpenSettings}
        onLoginSuccess={handleLoginSuccess}
        onPlayAsGuest={handleCloseLogin}
      />
    );
  }

  const biggestTile = gameState.tiles.reduce(
    (max, t) => Math.max(max, t.value),
    spawnMode === 'fibonacci' ? 1 : 2
  );
  const hasSidebarCards =
    settings.showBiggestBlockCard || settings.showHighscoresCard;
  const unlockedBadgeCount = Object.keys(unlockedAchievements).length;
  const autoPlayBlocked = playMode === 'daily' || playMode === 'duel';

  return (
    <div
      className="relative min-h-dvh flex flex-col items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5 transition-colors duration-200 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Achievement & Duel Toasts (docked at bottom so top Score/Best boxes are never covered) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-4 z-40 flex flex-col items-center sm:items-end gap-2 pointer-events-none">
        {achievementToast && (
          <div className="surface-card pointer-events-auto flex items-center gap-2.5 pl-3 pr-1.5 py-2 rounded-xl max-w-xs w-full sm:w-auto animate-modal-card">
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: achievementToast.badgeColor,
                color: pickReadableInk(achievementToast.badgeColor, '#ffffff', 4.5),
              }}
            >
              <Award size={15} strokeWidth={1.75} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                Achievement unlocked
              </p>
              <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {achievementToast.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAchievementToast(null)}
              className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded hover:bg-[var(--surface-raised)] shrink-0 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {duelToast && (
          <div
            className="surface-card pointer-events-auto flex items-center gap-2 pl-3 pr-1.5 py-2 rounded-xl max-w-xs w-full sm:w-auto animate-modal-card text-xs font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            <Swords size={15} strokeWidth={1.6} className="shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="flex-1 min-w-0">{duelToast}</span>
            <button
              type="button"
              onClick={() => setDuelToast(null)}
              className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded hover:bg-[var(--surface-raised)] shrink-0 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Quiet Top Utility Strip (separate from the game board so the grid stays the focal point) */}
      <nav
        aria-label="Workspace utilities"
        className={`relative z-30 w-full mx-auto mb-2.5 pb-2 flex items-center justify-between gap-2 text-xs ${
          hasSidebarCards ? 'max-w-[500px] md:max-w-[780px]' : 'max-w-[500px]'
        }`}
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {user ? (
            <div className="flex items-center gap-1.5 min-w-0">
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
              <span>Guest mode</span>
            </div>
          )}

          <button
            ref={signInButtonRef}
            type="button"
            onClick={user ? handleSignOut : handleOpenLogin}
            className="inline-flex items-center gap-1 min-h-10 sm:min-h-0 px-2 -ml-2 sm:px-0 sm:ml-0 text-xs font-medium hover:underline transition-opacity shrink-0 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {user ? (
              <>
                <LogOut size={12} strokeWidth={1.6} />
                <span>Sign out</span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsLeaderboardOpen(true)}
            className="inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Global Highscores"
            aria-label="Global Highscores"
          >
            <Trophy size={16} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            className="inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: settings.soundEnabled ? 'var(--text-secondary)' : '#e5484d' }}
            title={settings.soundEnabled ? 'Mute sound (M)' : 'Enable sound (M)'}
            aria-label={settings.soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {settings.soundEnabled ? (
              <Volume2 size={16} strokeWidth={1.6} />
            ) : (
              <VolumeX size={16} strokeWidth={1.6} />
            )}
          </button>

          <button
            ref={settingsButtonRef}
            type="button"
            onClick={handleOpenSettings}
            className="inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Settings & 18 Themes"
            aria-label="Open Settings"
          >
            <Settings size={16} strokeWidth={1.6} />
          </button>

          <div ref={moreMenuRef} className="relative">
            <button
              ref={moreButtonRef}
              type="button"
              onClick={() => (isMoreMenuOpen ? closeMoreMenu(true) : setIsMoreMenuOpen(true))}
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              aria-label="More options"
              title="Stats, Achievements, Replay, AI & Help"
              className="relative inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{
                backgroundColor: isMoreMenuOpen ? 'var(--surface-raised)' : undefined,
                color: 'var(--text-primary)',
              }}
            >
              <MoreHorizontal size={16} strokeWidth={1.6} />
              {(isAutoPlaying || unlockedBadgeCount > 0) && (
                <span
                  className="absolute top-2 right-2 sm:top-1.5 sm:right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>

            {isMoreMenuOpen && (
              <>
                <div
                  onClick={() => closeMoreMenu(true)}
                  className="fixed inset-0 z-40 bg-black/40 sm:hidden animate-modal-backdrop"
                  aria-hidden="true"
                />
                <div
                  ref={morePanelRef}
                  role="menu"
                  aria-label="Game menu"
                  onKeyDown={handleMoreMenuKeyDown}
                  className="surface-card fixed inset-x-0 bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-2xl sm:rounded-2xl sm:inset-x-auto sm:bottom-auto sm:pb-1.5 sm:absolute sm:right-0 sm:top-full sm:mt-1.5 z-50 sm:w-56 p-2 sm:p-1.5 animate-modal-card max-h-[82dvh] overflow-y-auto"
                  style={{ boxShadow: 'var(--modal-shadow)' }}
                >
                  <div className="flex items-center justify-between gap-2 px-2 pb-1.5 mb-1 sm:hidden" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Menu
                    </span>
                    <button
                      type="button"
                      onClick={() => closeMoreMenu(true)}
                      className="w-11 h-11 -mr-1 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label="Close menu"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(false);
                      setIsReplayOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      <Film size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      <span>Run Replay &amp; Mistakes</span>
                    </span>
                    <kbd className="keycap hidden sm:inline-flex">R</kbd>
                  </button>

                  {settings.hintsEnabled && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={autoPlayBlocked}
                      onClick={() => {
                        closeMoreMenu(true);
                        toggleAutoPlay();
                      }}
                      className={`w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium focus:bg-[var(--surface-raised)] focus:outline-none transition-colors ${
                        autoPlayBlocked
                          ? 'opacity-45 cursor-not-allowed'
                          : 'hover:bg-[var(--surface-raised)] cursor-pointer'
                      }`}
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <span className="inline-flex items-center gap-2.5 sm:gap-2">
                        {isAutoPlaying ? (
                          <Square size={14} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Bot size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                        )}
                        <span>{isAutoPlaying ? 'Stop AI Auto-Pilot' : 'AI Auto-Pilot'}</span>
                      </span>
                      <kbd className="keycap hidden sm:inline-flex">Shift+Space</kbd>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(false);
                      setIsStatsOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      <BarChart3 size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      <span>Player Statistics</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(false);
                      setIsAchievementsOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      <Award size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      <span>Achievements</span>
                    </span>
                    <span className="font-mono text-xs sm:text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {unlockedBadgeCount}/12
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(true);
                      handleChallengeFriend();
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      <Swords size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      <span>Challenge Friend (Duel)</span>
                    </span>
                  </button>

                  <div className="my-1" style={{ borderTop: '1px solid var(--border-hairline)' }} />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(true);
                      toggleLightDark();
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      {activeTheme.isDark ? (
                        <Sun size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      ) : (
                        <Moon size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      )}
                      <span>{activeTheme.isDark ? 'Switch to Light' : 'Switch to Dark'}</span>
                    </span>
                    <kbd className="keycap hidden sm:inline-flex">T</kbd>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu(false);
                      setIsHowToPlayOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] focus:outline-none transition-colors cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2.5 sm:gap-2">
                      <HelpCircle size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                      <span>How to Play</span>
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Main Centered Game Board + Optional Side Rail Layout */}
      <main
        className={`game-main relative z-10 w-full mx-auto my-auto grid grid-cols-1 gap-4 items-start ${
          hasSidebarCards
            ? 'max-w-[500px] md:max-w-[780px] md:grid-cols-[minmax(0,500px)_252px] md:gap-x-7 md:gap-y-0'
            : 'max-w-[500px]'
        }`}
      >
        {/* Row 1, Col 1: Header (Title, Mode Pill, Score/Best) + Play Bar (Moves/Time, Hint/Undo/New) */}
        <div className="game-main-controls w-full">
          <Header
            score={gameState.score}
            bestScore={bestScore}
            scorePopups={scorePopups}
            gridSize={gridSize}
            spawnMode={spawnMode}
            playMode={playMode}
            dailyDate={dailyDate}
            duel={duel}
            showScorePopups={settings.showScorePopups}
            onModeMenuOpenChange={(open) => {
              setIsModeMenuOpen(open);
              if (open) setIsMoreMenuOpen(false);
            }}
            onChangeGridSize={changeGridSize}
            onChangeSpawnMode={changeSpawnMode}
            onToggleDaily={toggleDailyChallenge}
            onChallengeFriend={handleChallengeFriend}
            onExitDuel={exitDuel}
          />

          <Controls
            moves={gameState.moves}
            timer={gameState.timer}
            blitzBonusSec={blitzBonusSec}
            showTimer={settings.showTimer}
            onNewGame={handleNewGameClick}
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
            powerUps={gameState.powerUps}
            freezeActive={gameState.freezeActive}
            activePowerUpTool={activePowerUpTool}
            onActivatePowerUp={activatePowerUp}
          />
        </div>

        {/* Row 1, Col 2 Spacer on desktop so Side Rail aligns cleanly with the top of the Grid */}
        {hasSidebarCards && <div className="game-main-spacer hidden md:block" aria-hidden="true" />}

        {/* Row 2, Col 1: Primary 2048 Game Board */}
        <div className="game-main-board w-full">
          <Board
            tiles={displayTiles}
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
            onCancelPowerUp={cancelPowerUp}
          />

          {settings.showKeyboardHint && (
            <>
              <p
                className="sm:hidden mt-2 text-center text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {spawnMode === 'arcade'
                  ? 'Swipe tiles to move · Tap Hammer or Swap above to target'
                  : 'Swipe anywhere on the board to slide tiles'}
              </p>

              <p
                className="hidden sm:flex mt-2.5 text-center text-xs flex-wrap items-center justify-center gap-x-2 gap-y-1"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <kbd className="keycap">{settings.wasdEnabled ? 'Arrows / WASD' : 'Arrows'}</kbd>
                </span>
                {settings.hintsEnabled && (
                  <span className="inline-flex items-center gap-1">
                    <kbd className="keycap">H</kbd>
                    <span>Hint</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <kbd className="keycap">Ctrl+Z</kbd>
                  <span>Undo</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="keycap">R</kbd>
                  <span>Replay</span>
                </span>
              </p>
            </>
          )}
        </div>

        {/* Row 2, Col 2: Compact Secondary Side Rail (collapsible summary on mobile, full cards on desktop) */}
        {hasSidebarCards && (
          <aside className="game-main-rail w-full flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setIsMobileRailOpen((o) => !o)}
              aria-expanded={isMobileRailOpen}
              className="surface-card md:hidden w-full min-h-11 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="truncate tabular-nums">
                {settings.showBiggestBlockCard && <>Peak {biggestTile}</>}
                {settings.showBiggestBlockCard && settings.showHighscoresCard && ' · '}
                {settings.showHighscoresCard &&
                  (sideLeaderboard[0]
                    ? `Top #1 ${sideLeaderboard[0].bestScore.toLocaleString()}`
                    : 'Highscores')}
              </span>
              <ChevronDown
                size={15}
                strokeWidth={1.75}
                className={`shrink-0 transition-transform duration-150 ${
                  isMobileRailOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--text-muted)' }}
              />
            </button>

            <div className={`${isMobileRailOpen ? 'flex' : 'hidden'} md:flex flex-col gap-3 w-full`}>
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
                  isLocalOnlyMode={!supportsCloudLeaderboard}
                  activeModeLabel={
                    gridSize === 5
                      ? '5×5'
                      : spawnMode === 'fibonacci'
                      ? 'Fibonacci'
                      : spawnMode === 'arcade'
                      ? 'Arcade'
                      : spawnMode === 'blitz'
                      ? 'Blitz'
                      : spawnMode === 'maze'
                      ? 'Maze'
                      : undefined
                  }
                  onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
                />
              )}
            </div>
          </aside>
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
        <ChunkErrorBoundary onReset={() => setIsLeaderboardOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsLeaderboardOpen(false)}
                label="Loading Global Highscores"
              />
            }
          >
            <LeaderboardModal
              isOpen={isLeaderboardOpen}
              onClose={() => setIsLeaderboardOpen(false)}
              initialGridSize={leaderboardGridSize}
              initialMode={activeLeaderboardMode}
              user={user}
              onOpenLogin={() => {
                setIsLeaderboardOpen(false);
                handleOpenLogin();
              }}
            />
          </Suspense>
        </ChunkErrorBoundary>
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
        isLoggedIn={Boolean(user)}
        onContinue={continuePlaying}
        onNewGame={resetGame}
        onOpenReplay={() => setIsReplayOpen(true)}
        onChallengeFriend={handleChallengeFriend}
        onOpenLogin={handleOpenLogin}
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
        isLoggedIn={Boolean(user)}
        canUndo={canUndo}
        onUndo={undoLastMove}
        onNewGame={resetGame}
        onOpenReplay={() => setIsReplayOpen(true)}
        onChallengeFriend={handleChallengeFriend}
        onOpenLogin={handleOpenLogin}
      />
    </div>
  );
};

export default App;
