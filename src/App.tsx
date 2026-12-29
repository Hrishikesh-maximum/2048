import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import {
  Mail,
  LogOut,
  UserCheck,
  Trophy,
  Volume2,
  VolumeX,
  Settings,
  ChevronDown,
  X,
} from 'lucide-react';
import { useGame } from './hooks/useGame';
import { useStats } from './hooks/useStats';
import { useSettings } from './hooks/useSettings';
import { useCloudSync } from './hooks/useCloudSync';
import { useGameKeyboardShortcuts } from './hooks/useGameKeyboardShortcuts';
import { useToastTimers } from './hooks/useToastTimers';
import { useScrolledPast, useSwipeBack } from './hooks/useUiGestures';
import { useHoldShortcut } from './hooks/useHoldShortcut';
import type {
  BestReplayRecord,
  GridCell,
  GridSize,
  UnlockedAchievementsMap,
} from './types/game';

const EMPTY_BLOCKED_CELLS: GridCell[] = [];
import type { AuthUser, LeaderboardMode, UserBestScores } from './types/auth';
import type { CloudProfileData } from './utils/api';
import {
  checkNewAchievements,
  clearUnlockedAchievements,
  loadUnlockedAchievements,
  saveUnlockedAchievements,
  type AchievementCheckContext,
} from './utils/achievements';
import {
  applyMergedExtraBests,
  buildBackupPayload,
  clearBestReplay,
  loadBestReplay,
  maybeSaveBestReplay,
  parseValidatedBackupJson,
  serializeBackupPayload,
} from './utils/backup';
import { buildDuelShareUrl, generateDuelSeed } from './utils/duel';
import { parseOAuthQueryError } from './utils/oauthErrors';
import { copyShareSummary } from './utils/share';
import { Header } from './components/Header';
import { Controls } from './components/Controls';
import { Board } from './components/Board';
import { BiggestBlockSign } from './components/BiggestBlockSign';
import { HighscoresSideCard } from './components/HighscoresSideCard';
import { MoreMenu } from './components/MoreMenu';
import { ToastDock } from './components/ToastDock';
import { ModalSuspenseFallback, SuspenseFallback } from './components/SuspenseOverlays';
import { ChunkErrorBoundary } from './components/ErrorBoundary';

const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const LeaderboardModal = lazy(() =>
  import('./components/LeaderboardModal').then((m) => ({ default: m.LeaderboardModal }))
);
const GmailLoginPage = lazy(() =>
  import('./components/GmailLoginPage').then((m) => ({ default: m.GmailLoginPage }))
);
const StatsModal = lazy(() =>
  import('./components/StatsModal').then((m) => ({ default: m.StatsModal }))
);
const AchievementsModal = lazy(() =>
  import('./components/AchievementsModal').then((m) => ({ default: m.AchievementsModal }))
);
const ReplayAndMistakesModal = lazy(() =>
  import('./components/ReplayAndMistakesModal').then((m) => ({
    default: m.ReplayAndMistakesModal,
  }))
);
const ConfirmRestartModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.ConfirmRestartModal }))
);
const HowToPlayModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.HowToPlayModal }))
);
const VictoryModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.VictoryModal }))
);
const GameOverModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.GameOverModal }))
);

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

  const [oauthLoginError, setOauthLoginError] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : parseOAuthQueryError(window.location.search)
  );
  const [isLoginOpen, setIsLoginOpen] = useState<boolean>(() => Boolean(oauthLoginError));
  const [isMobileRailOpen, setIsMobileRailOpen] = useState(false);

  const [unlockedAchievements, setUnlockedAchievements] = useState<UnlockedAchievementsMap>(() =>
    loadUnlockedAchievements()
  );
  const [bestReplay, setBestReplay] = useState<BestReplayRecord | null>(() => loadBestReplay());
  const [selectedWatchReplay, setSelectedWatchReplay] = useState<BestReplayRecord | null>(null);
  const [waitingSwWorker, setWaitingSwWorker] = useState<ServiceWorker | null>(null);
  const {
    achievementToast,
    duelToast,
    showAchievementToasts,
    dismissAchievementToast,
    showDuelToast,
    dismissDuelToast,
  } = useToastTimers();
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);

  const [isConfirmRestartOpen, setIsConfirmRestartOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false);
  const [isReplayOpen, setIsReplayOpen] = useState(false);
  const [isBestReplayOpen, setIsBestReplayOpen] = useState(false);

  useEffect(() => {
    const onSwUpdate = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker>).detail ?? null;
      if (worker) setWaitingSwWorker(worker);
    };
    window.addEventListener('game2048:sw-update', onSwUpdate);
    return () => window.removeEventListener('game2048:sw-update', onSwUpdate);
  }, []);

  const {
    stats,
    modeStats,
    recordWin2048,
    recordGameCompleted,
    updateLivePeaks,
    mergeRemoteStats,
    mergeRemoteModeStats,
    resetLocalStats,
  } = useStats();

  const unlockedRef = useRef<UnlockedAchievementsMap>(unlockedAchievements);
  useEffect(() => {
    unlockedRef.current = unlockedAchievements;
  }, [unlockedAchievements]);

  const handleAchievementCheck = useCallback(
    (ctx: AchievementCheckContext) => {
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
      showAchievementToasts(newlyUnlocked);
    },
    [showAchievementToasts]
  );

  const currentUserIdRef = useRef<number | undefined>(undefined);
  const handleBestReplayCandidate = useCallback((candidate: BestReplayRecord) => {
    const activeUserId = currentUserIdRef.current;
    if (
      candidate.ownerUserId !== undefined &&
      activeUserId !== undefined &&
      candidate.ownerUserId !== activeUserId
    ) {
      return;
    }
    const ownerUserId = candidate.ownerUserId ?? activeUserId;
    const stampedCandidate: BestReplayRecord =
      ownerUserId !== undefined ? { ...candidate, ownerUserId } : candidate;
    const updated = maybeSaveBestReplay(stampedCandidate);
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
    currentUserIdRef,
    onWin2048: recordWin2048,
    onGameOverOrReset: recordGameCompleted,
    onProgress: updateLivePeaks,
    onAchievementCheck: handleAchievementCheck,
    onBestReplayCandidate: handleBestReplayCandidate,
  });

  const activeLeaderboardMode: LeaderboardMode =
    playMode === 'daily' ? 'daily' : spawnMode;

  const supportsCloudLeaderboard = playMode === 'daily' || playMode === 'standard';

  const leaderboardGridSize: GridSize = playMode === 'daily' ? 4 : gridSize;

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
      if (profile.modeStats) {
        mergeRemoteModeStats(profile.modeStats);
      }
    },
    [applySettingsSnapshot, reloadActiveBestFromStorage, mergeRemoteStats, mergeRemoteModeStats]
  );

  const {
    user,
    googleOAuthEnabled,
    sideLeaderboard,
    dbOffline,
    handleLoginSuccess: completeCloudLogin,
    updateAccountState,
    clearDeletedSession,
    signOutUser,
    resetSyncCursor,
  } = useCloudSync({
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
    gameScore: gameState.score,
    gameTiles: gameState.tiles,
    gameMoves: gameState.moves,
    gameElapsedSeconds: gameState.elapsedSeconds,
    gameInitialTiles: gameState.initialTiles,
    gameReplayEvents: gameState.replayEvents,
    isDaily: playMode === 'daily',
    isGameEnded: gameState.isGameOver || Boolean(gameState.timeUp) || gameState.hasWon,
    mergeRemoteBestScores,
    mergeRemoteStats,
    applyCloudProfile,
  });

  useEffect(() => {
    currentUserIdRef.current = user?.id;
  }, [user?.id]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
      setOauthLoginError(null);
      setIsLoginOpen(false);
      await completeCloudLogin(loggedInUser, remoteBests);
    },
    [completeCloudLogin]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('authError')) return;
    params.delete('authError');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, []);

  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const signInButtonRef = useRef<HTMLButtonElement>(null);
  const railToggleRef = useRef<HTMLButtonElement>(null);
  const returnFocusToRef = useRef<'settings' | 'login' | null>(null);
  const isScrolled = useScrolledPast(16);
  const { showShortcutBadges, heldControl, setHeldControl } = useHoldShortcut(
    !isAnyOverlayOpen && !isModeMenuOpen && !isMoreMenuOpen
  );

  useSwipeBack({
    enabled: isMobileRailOpen && !isAnyOverlayOpen,
    onBack: () => {
      setIsMobileRailOpen(false);
      railToggleRef.current?.focus();
    },
  });

  useEffect(() => {
    if (!isMobileRailOpen || isAnyOverlayOpen) return;
    const onDrawerEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMobileRailOpen(false);
        railToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onDrawerEsc);
    return () => window.removeEventListener('keydown', onDrawerEsc);
  }, [isMobileRailOpen, isAnyOverlayOpen]);

  const handleCloseLogin = useCallback(() => {
    setOauthLoginError(null);
    setIsLoginOpen(false);
  }, []);

  const handleSignOut = useCallback(async () => {
    stopAutoPlay();
    setIsMoreMenuOpen(false);
    await signOutUser();
  }, [stopAutoPlay, signOutUser]);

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

  const dismissAllOverlays = useCallback(() => {
    setIsLoginOpen(false);
    setIsSettingsOpen(false);
    setIsConfirmRestartOpen(false);
    setIsHowToPlayOpen(false);
    setIsLeaderboardOpen(false);
    setIsStatsOpen(false);
    setIsAchievementsOpen(false);
    setIsReplayOpen(false);
    setIsBestReplayOpen(false);
    setIsMobileRailOpen(false);
  }, []);

  const handleOpenReplayModal = useCallback(() => {
    setIsReplayOpen(true);
  }, []);

  useGameKeyboardShortcuts({
    isAnyOverlayOpen,
    isModeMenuOpen,
    isMoreMenuOpen,
    isAutoPlaying,
    activePowerUpTool,
    wasdEnabled: settings.wasdEnabled,
    hintsEnabled: settings.hintsEnabled,
    spawnMode,
    canUndo,
    onDismissOverlays: dismissAllOverlays,
    onCancelPowerUp: cancelPowerUp,
    onMove: handleMove,
    onStopAutoPlay: stopAutoPlay,
    onUndo: undoLastMove,
    onRequestHint: requestHint,
    onToggleAutoPlay: toggleAutoPlay,
    onActivatePowerUp: activatePowerUp,
    onToggleSound: toggleSound,
    onToggleLightDark: toggleLightDark,
    onOpenReplay: handleOpenReplayModal,
  });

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
    showDuelToast(
      ok
        ? `Duel link copied (${activeDuel.seed})! Share it to race this exact seed.`
        : `Duel started with seed ${activeDuel.seed}!`
    );
    return ok;
  }, [duel, gameState.score, user?.displayName, gridSize, spawnMode, startDuel, showDuelToast]);

  const handleExportBackup = useCallback(() => {
    try {
      const payload = buildBackupPayload(
        settings,
        stats,
        unlockedAchievements,
        bestReplay,
        modeStats
      );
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
  }, [settings, stats, unlockedAchievements, bestReplay, modeStats]);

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
      if (data.modeStats) {
        mergeRemoteModeStats(data.modeStats);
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
    [applySettingsSnapshot, mergeRemoteStats, mergeRemoteModeStats, reloadActiveBestFromStorage]
  );

  const handleClearLocalScores = useCallback(() => {
    clearLocalSavedData();
    resetLocalStats();
    clearUnlockedAchievements();
    clearBestReplay();
    setUnlockedAchievements({});
    setBestReplay(null);
    resetSyncCursor();
  }, [clearLocalSavedData, resetLocalStats, resetSyncCursor]);

  if (isSettingsOpen) {
    return (
      <ChunkErrorBoundary onReset={() => setIsSettingsOpen(false)}>
        <Suspense fallback={<SuspenseFallback label="Loading settings…" />}>
          <SettingsPage
            settings={settings}
            activeTheme={activeTheme}
            user={user}
            googleOAuthEnabled={googleOAuthEnabled}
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
            onAccountUpdated={updateAccountState}
            onAccountDeleted={clearDeletedSession}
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
      <ChunkErrorBoundary onReset={handleCloseLogin}>
        <Suspense fallback={<SuspenseFallback label="Loading sign in…" />}>
          <GmailLoginPage
            isDarkTheme={activeTheme.isDark}
            themeId={activeTheme.id}
            googleOAuthEnabled={googleOAuthEnabled}
            initialError={oauthLoginError}
            onToggleTheme={toggleLightDark}
            onOpenSettings={handleOpenSettings}
            onLoginSuccess={handleLoginSuccess}
            onPlayAsGuest={handleCloseLogin}
          />
        </Suspense>
      </ChunkErrorBoundary>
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
  const showVictoryDialog =
    gameState.hasWon && !gameState.hasContinued && !settings.autoContinue2048;

  const boardAnnouncement = (() => {
    if (isAutoPlaying) return '';
    if (gameState.isGameOver) {
      return gameState.timeUp
        ? `Time up. Final score ${gameState.score}, peak tile ${biggestTile}.`
        : `Game over. Final score ${gameState.score}, peak tile ${biggestTile}.`;
    }
    if (showVictoryDialog) {
      return `Reached target tile ${biggestTile}! Score ${gameState.score}.`;
    }
    if (activePowerUpTool === 'hammer') return 'Hammer armed. Select a tile to smash or thaw ice.';
    if (activePowerUpTool === 'swap') {
      return swapFirstTileId
        ? 'First tile selected. Choose a second tile to swap.'
        : 'Swap armed. Choose the first tile.';
    }
    if (gameState.freezeActive) return 'Spawn shield active for your next move.';
    if (gameState.moves > 0) {
      return `Move ${gameState.moves}: score ${gameState.score}, peak tile ${biggestTile}.`;
    }
    return '';
  })();

  return (
    <div
      className="relative min-h-dvh flex flex-col items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5 transition-colors duration-200 overflow-x-clip"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      <ToastDock
        achievementToast={achievementToast}
        duelToast={duelToast}
        swUpdateReady={Boolean(waitingSwWorker)}
        onDismissAchievement={dismissAchievementToast}
        onDismissDuel={dismissDuelToast}
        onApplySwUpdate={() => {
          waitingSwWorker?.postMessage({ type: 'SKIP_WAITING' });
          setWaitingSwWorker(null);
        }}
        onDismissSwUpdate={() => setWaitingSwWorker(null)}
      />

      {/* Sticky Floating Pill Utility Strip (shrinks cleanly on scroll; buttons always on one line) */}
      <nav
        aria-label="Workspace utilities"
        className={`surface-pill sticky top-2 z-30 w-full mx-auto mb-2.5 flex items-center justify-between gap-2 text-xs rounded-full transition-[padding,box-shadow] duration-200 ${
          isScrolled ? 'px-3 py-1' : 'px-3.5 py-1.5'
        } ${hasSidebarCards ? 'max-w-[500px] md:max-w-[780px]' : 'max-w-[500px]'}`}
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
            <div className="flex items-center gap-1.5 min-w-0" style={{ color: 'var(--text-muted)' }}>
              <Mail size={13} strokeWidth={1.6} className="shrink-0" />
              <span className="truncate">Guest mode</span>
            </div>
          )}

          <button
            ref={signInButtonRef}
            type="button"
            onClick={user ? handleSignOut : handleOpenLogin}
            className="icon-btn-group inline-flex items-center gap-1 min-h-10 sm:min-h-0 px-2 -ml-1 sm:px-1.5 sm:ml-0 rounded-full text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] transition-colors shrink-0 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {user ? (
              <>
                <LogOut size={12} strokeWidth={1.6} className="icon-nudge-left" />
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
            className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Global Highscores"
            aria-label="Global Highscores"
          >
            <Trophy size={16} strokeWidth={1.6} className="icon-pop" />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: settings.soundEnabled ? 'var(--text-secondary)' : '#e5484d' }}
            title={settings.soundEnabled ? 'Mute sound (M)' : 'Enable sound (M)'}
            aria-label={settings.soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {settings.soundEnabled ? (
              <Volume2 size={16} strokeWidth={1.6} className="icon-pop" />
            ) : (
              <VolumeX size={16} strokeWidth={1.6} className="icon-pop" />
            )}
          </button>

          <button
            ref={settingsButtonRef}
            type="button"
            onClick={handleOpenSettings}
            className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            title="Settings & 18 Themes"
            aria-label="Open Settings"
          >
            <Settings size={16} strokeWidth={1.6} className="icon-spin" />
          </button>

          <MoreMenu
            isOpen={isMoreMenuOpen}
            onOpenChange={(open) => {
              setIsMoreMenuOpen(open);
              if (open) setIsModeMenuOpen(false);
            }}
            isDarkTheme={activeTheme.isDark}
            hintsEnabled={settings.hintsEnabled}
            isAutoPlaying={isAutoPlaying}
            autoPlayBlocked={autoPlayBlocked}
            unlockedBadgeCount={unlockedBadgeCount}
            onOpenReplay={() => setIsReplayOpen(true)}
            onToggleAutoPlay={toggleAutoPlay}
            onOpenStats={() => setIsStatsOpen(true)}
            onOpenAchievements={() => setIsAchievementsOpen(true)}
            onChallengeFriend={handleChallengeFriend}
            onToggleLightDark={toggleLightDark}
            onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
          />
        </div>
      </nav>

      {/* Main Centered Game Board + Optional Side Rail / Push-Over Mobile Drawer */}
      <main
        className={`game-main relative w-full mx-auto my-auto grid grid-cols-1 gap-4 items-start ${
          hasSidebarCards
            ? 'max-w-[500px] md:max-w-[780px] md:grid-cols-[minmax(0,500px)_252px] md:gap-x-7 md:gap-y-0'
            : 'max-w-[500px]'
        }`}
      >
        {/* Row 1, Col 1: Header + Controls */}
        <div
          className={`game-main-controls relative ${
            isModeMenuOpen ? 'z-40' : 'z-20'
          } min-w-0 w-full transition-[transform,opacity] duration-200 ${
            isMobileRailOpen && !isModeMenuOpen ? 'max-md:-translate-x-2 max-md:opacity-90' : ''
          }`}
        >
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
              if (open) {
                setIsMoreMenuOpen(false);
                setIsMobileRailOpen(false);
              }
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
            showShortcutBadges={showShortcutBadges}
            heldControl={heldControl}
            onHoldShortcutPreview={setHeldControl}
          />
        </div>

        {/* Row 1, Col 2 Spacer on desktop so Side Rail aligns cleanly with the top of the Grid */}
        {hasSidebarCards && <div className="game-main-spacer hidden md:block" aria-hidden="true" />}

        {/* Row 2, Col 1: Primary 2048 Game Board */}
        <div
          className={`game-main-board relative z-10 min-w-0 w-full transition-[transform,opacity] duration-200 ${
            isMobileRailOpen && !isModeMenuOpen ? 'max-md:-translate-x-2 max-md:opacity-90' : ''
          }`}
        >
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
            boardAnnouncement={boardAnnouncement}
          />

          {settings.showKeyboardHint && (
            <>
              <p
                className="sm:hidden mt-2 text-center text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {spawnMode === 'arcade'
                  ? 'Swipe tiles to move · Hold power-up buttons to peek shortcuts'
                  : 'Swipe to move · Hold buttons or ? for shortcuts'}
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
                  <kbd className="keycap">Alt</kbd>
                  <span>Shortcuts</span>
                </span>
              </p>
            </>
          )}
        </div>

        {/* Row 2, Col 2: Push-Over Mobile Drawer (< md) & Inline Side Rail (md+) */}
        {hasSidebarCards && (
          <aside
            className={`game-main-rail relative ${
              isMobileRailOpen ? 'z-40 md:z-10' : 'z-10'
            } min-w-0 w-full flex flex-col gap-3`}
          >
            <button
              ref={railToggleRef}
              type="button"
              onClick={() => {
                setIsModeMenuOpen(false);
                setIsMoreMenuOpen(false);
                setIsMobileRailOpen((o) => !o);
              }}
              aria-expanded={isMobileRailOpen}
              className="surface-pill md:hidden w-full min-h-11 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="truncate slashed-zero-nums">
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
                className={`shrink-0 transition-transform duration-200 ${
                  isMobileRailOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--text-muted)' }}
              />
            </button>

            {isMobileRailOpen && (
              <div
                onClick={() => {
                  setIsMobileRailOpen(false);
                  railToggleRef.current?.focus();
                }}
                className="fixed inset-0 z-40 md:hidden animate-modal-backdrop"
                style={{ backgroundColor: 'var(--backdrop-scrim)' }}
                aria-hidden="true"
              />
            )}

            <div
              className={
                isMobileRailOpen
                  ? 'surface-card fixed inset-y-0 right-0 z-50 w-[min(86vw,320px)] p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto animate-drawer-in flex flex-col gap-3 md:static md:inset-auto md:z-auto md:w-full md:p-0 md:bg-transparent md:border-0 md:shadow-none md:overflow-visible md:animate-none'
                  : 'hidden md:flex flex-col gap-3 w-full'
              }
              style={isMobileRailOpen ? { boxShadow: 'var(--modal-shadow)' } : undefined}
            >
              {isMobileRailOpen && (
                <div
                  className="flex md:hidden items-center justify-between gap-2 pb-2"
                  style={{ borderBottom: '1px solid var(--border-hairline)' }}
                >
                  <div>
                    <p className="text-sm font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                      Board Snapshot
                    </p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Swipe right to close
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileRailOpen(false);
                      railToggleRef.current?.focus();
                    }}
                    className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Close board snapshot drawer"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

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
                  activeModeLabel={playMode === 'duel' ? 'Duel' : undefined}
                  onOpenLeaderboard={() => {
                    setIsMobileRailOpen(false);
                    setIsLeaderboardOpen(true);
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </main>

      {/* Modals */}
      {isConfirmRestartOpen && (
        <ChunkErrorBoundary onReset={() => setIsConfirmRestartOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsConfirmRestartOpen(false)}
                label="Loading Dialog"
              />
            }
          >
            <ConfirmRestartModal
              isOpen={isConfirmRestartOpen}
              onClose={() => setIsConfirmRestartOpen(false)}
              onConfirm={resetGame}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isHowToPlayOpen && (
        <ChunkErrorBoundary onReset={() => setIsHowToPlayOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsHowToPlayOpen(false)}
                label="Loading Guide"
              />
            }
          >
            <HowToPlayModal
              isOpen={isHowToPlayOpen}
              onClose={() => setIsHowToPlayOpen(false)}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isStatsOpen && (
        <ChunkErrorBoundary onReset={() => setIsStatsOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsStatsOpen(false)}
                label="Loading Statistics"
              />
            }
          >
            <StatsModal
              isOpen={isStatsOpen}
              onClose={() => setIsStatsOpen(false)}
              stats={stats}
              modeStats={modeStats}
              initialGridSize={gridSize}
              bestReplay={bestReplay}
              onWatchBestReplay={(target) => {
                setSelectedWatchReplay(target ?? bestReplay);
                setIsBestReplayOpen(true);
              }}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isAchievementsOpen && (
        <ChunkErrorBoundary onReset={() => setIsAchievementsOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsAchievementsOpen(false)}
                label="Loading Achievements"
              />
            }
          >
            <AchievementsModal
              isOpen={isAchievementsOpen}
              onClose={() => setIsAchievementsOpen(false)}
              unlocked={unlockedAchievements}
            />
          </Suspense>
        </ChunkErrorBoundary>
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

      {showVictoryDialog && (
        <ChunkErrorBoundary onReset={continuePlaying}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={continuePlaying}
                label="Loading Victory Summary"
              />
            }
          >
            <VictoryModal
              isOpen={showVictoryDialog}
              score={gameState.score}
              biggestTile={biggestTile}
              moves={gameState.moves}
              timer={gameState.elapsedSeconds}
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
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {gameState.isGameOver && (
        <ChunkErrorBoundary onReset={resetGame}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={resetGame}
                label="Loading Game Summary"
              />
            }
          >
            <GameOverModal
              isOpen={gameState.isGameOver}
              timeUp={Boolean(gameState.timeUp)}
              score={gameState.score}
              bestScore={bestScore}
              biggestTile={biggestTile}
              moves={gameState.moves}
              timer={gameState.elapsedSeconds}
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
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isReplayOpen && (
        <ChunkErrorBoundary onReset={() => setIsReplayOpen(false)}>
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => setIsReplayOpen(false)}
                label="Loading Replay"
                zIndexClass="z-[60]"
              />
            }
          >
            <ReplayAndMistakesModal
              isOpen={isReplayOpen}
              onClose={() => setIsReplayOpen(false)}
              initialTiles={gameState.initialTiles}
              initialScore={gameState.initialScore}
              truncatedMoves={gameState.truncatedMoves}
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
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isBestReplayOpen && (selectedWatchReplay ?? bestReplay) && (
        <ChunkErrorBoundary
          onReset={() => {
            setIsBestReplayOpen(false);
            setSelectedWatchReplay(null);
          }}
        >
          <Suspense
            fallback={
              <ModalSuspenseFallback
                onClose={() => {
                  setIsBestReplayOpen(false);
                  setSelectedWatchReplay(null);
                }}
                label="Loading Replay"
                zIndexClass="z-[60]"
              />
            }
          >
            <ReplayAndMistakesModal
              isOpen={isBestReplayOpen}
              customTitle="Hall of Fame — Best Run Replay"
              onClose={() => {
                setIsBestReplayOpen(false);
                setSelectedWatchReplay(null);
              }}
              initialTiles={(selectedWatchReplay ?? bestReplay)!.initialTiles}
              initialScore={(selectedWatchReplay ?? bestReplay)!.initialScore}
              truncatedMoves={(selectedWatchReplay ?? bestReplay)!.truncatedMoves}
              replayEvents={(selectedWatchReplay ?? bestReplay)!.replayEvents}
              gridSize={(selectedWatchReplay ?? bestReplay)!.gridSize}
              spawnMode={(selectedWatchReplay ?? bestReplay)!.spawnMode}
              blockedCells={(selectedWatchReplay ?? bestReplay)!.blockedCells ?? EMPTY_BLOCKED_CELLS}
              activeTheme={activeTheme}
              tileShape={settings.tileShape}
              tileFont={settings.tileFont}
              tileSkin={settings.tileSkin}
              highContrast={settings.highContrastTiles}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}
    </div>
  );
};

export default App;
