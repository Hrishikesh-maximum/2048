import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useGame } from './hooks/useGame';
import { useStats } from './hooks/useStats';
import { useSettings } from './hooks/useSettings';
import { useCloudSync } from './hooks/useCloudSync';
import { useDuelRoom } from './hooks/useDuelRoom';
import { useGameKeyboardShortcuts } from './hooks/useGameKeyboardShortcuts';
import { useToastTimers } from './hooks/useToastTimers';
import { useScrolledPast, useSwipeBack } from './hooks/useUiGestures';
import { useHoldShortcut } from './hooks/useHoldShortcut';
import {
  useBoardCompanion,
  type MoveCommittedContext,
} from './hooks/useBoardCompanion';
import type {
  BestReplayRecord,
  DuelChallenge,
  GameState,
  GridSize,
  SpawnMode,
  UnlockedAchievementsMap,
} from './types/game';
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
  clearBestReplay,
  loadBestReplay,
  maybeSaveBestReplay,
} from './utils/backup';
import { buildDuelShareUrl, generateDuelSeed } from './utils/duel';
import { Header } from './components/Header';
import { Controls } from './components/Controls';
import { Board } from './components/Board';
import { BiggestBlockSign } from './components/BiggestBlockSign';
import { HighscoresSideCard } from './components/HighscoresSideCard';
import { TopUtilityNav } from './components/TopUtilityNav';
import {
  OverlayHost,
  type ActiveBaseModal,
  type ActiveReplayModal,
} from './components/OverlayHost';
import { ToastDock } from './components/ToastDock';
import { SuspenseFallback } from './components/SuspenseOverlays';
import { ChunkErrorBoundary } from './components/ErrorBoundary';

type PracticeDrillIdLocal = 'corner-1024' | 'escape-tight' | 'fibonacci-987';
type UseGameWithPractice = ReturnType<typeof useGame> & {
  gameState: GameState & { isPractice?: boolean };
  startPracticeDrill?: (drillId: PracticeDrillIdLocal) => Promise<void>;
};

const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const GmailLoginPage = lazy(() =>
  import('./components/GmailLoginPage').then((m) => ({ default: m.GmailLoginPage }))
);

async function copyDuelLink(url: string): Promise<boolean> {
  try {
    const { copyShareSummary } = await import('./utils/share');
    return await copyShareSummary(url);
  } catch {
    return false;
  }
}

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

  const [oauthLoginError, setOauthLoginError] = useState<string | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('authError')
  );
  const [isMobileRailOpen, setIsMobileRailOpen] = useState(false);

  const [unlockedAchievements, setUnlockedAchievements] = useState<UnlockedAchievementsMap>(() =>
    loadUnlockedAchievements()
  );
  const [bestReplay, setBestReplay] = useState<BestReplayRecord | null>(() => loadBestReplay());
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
  const isDuelLockedRef = useRef(
    typeof window !== 'undefined' && window.location.search.includes('seed=')
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveBaseModal>(null);
  const [replayModal, setReplayModal] = useState<ActiveReplayModal>(null);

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
  const moveCommittedHandlerRef = useRef<(ctx: MoveCommittedContext) => void>(() => {});
  const handleMoveCommitted = useCallback((ctx: MoveCommittedContext) => {
    moveCommittedHandlerRef.current(ctx);
  }, []);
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
    isLoginOpen || isSettingsOpen || activeModal !== null || replayModal !== null;

  const {
    gameState,
    displayTiles,
    gridSize,
    spawnMode,
    playMode,
    dailyDate,
    dailyStreak,
    duel,
    blockedCells,
    bestScore,
    scorePopups,
    comboStreak,
    blitzBonusSec,
    hintDirection,
    hintReason,
    isAutoPlaying,
    activePowerUpTool,
    swapFirstTileId,
    handleMove,
    undoLastMove,
    resetGame,
    clearLocalSavedData,
    changeGridSize,
    changeSpawnMode,
    startPracticeDrill,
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
    isInteractionLockedRef: isDuelLockedRef,
    currentUserIdRef,
    onWin2048: recordWin2048,
    onGameOverOrReset: recordGameCompleted,
    onProgress: updateLivePeaks,
    onAchievementCheck: handleAchievementCheck,
    onBestReplayCandidate: handleBestReplayCandidate,
    onMoveCommitted: handleMoveCommitted,
  }) as UseGameWithPractice;

  const isPractice = Boolean(gameState.isPractice);

  const companionGameKey = `${playMode}:${playMode === 'daily' ? dailyDate : ''}:${duel?.roundSeed || duel?.seed || ''}:${duel?.round ?? ''}:${gridSize}:${spawnMode}${isPractice ? ':practice' : ''}`;

  const activeLeaderboardMode: LeaderboardMode =
    playMode === 'daily' ? 'daily' : spawnMode;

  const supportsCloudLeaderboard =
    !isPractice && (playMode === 'daily' || playMode === 'standard');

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
    gameInitialScore: gameState.initialScore,
    gameTruncatedMoves: gameState.truncatedMoves,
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

  const duelYourName = user?.displayName || 'Player 1';
  const liveBiggestTile = gameState.tiles.reduce(
    (max, t) => Math.max(max, t.value),
    spawnMode === 'fibonacci' ? 1 : 2
  );

  const handleOpponentJoined = useCallback(
    (oppName: string) => {
      showDuelToast(`${oppName} joined the duel — match started!`);
    },
    [showDuelToast]
  );

  const handleDuelConfigMismatch = useCallback(
    (roomGridSize: GridSize, roomSpawnMode: SpawnMode) => {
      if (!duel) return;
      const alignedDuel: DuelChallenge = {
        ...duel,
        gridSize: roomGridSize,
        spawnMode: roomSpawnMode,
      };
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', buildDuelShareUrl(alignedDuel));
      }
      isDuelLockedRef.current = true;
      startDuel(alignedDuel);
    },
    [duel, startDuel]
  );

  const handleDuelRematchStarted = useCallback(
    (round: number, roundSeed: string) => {
      if (!duel) return;
      const nextDuel: DuelChallenge = {
        ...duel,
        round,
        roundSeed,
      };
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', buildDuelShareUrl(nextDuel));
      }
      isDuelLockedRef.current = false;
      startDuel(nextDuel);
      showDuelToast(`Round ${round} started! Seed ${roundSeed}.`);
    },
    [duel, startDuel, showDuelToast]
  );

  const {
    duelPlayerId,
    duelRoom,
    isDuelWaiting,
    duelRoomError,
    leaveActiveDuelRoom,
    triggerDuelRematch,
    findQuickMatch,
  } = useDuelRoom({
    playMode,
    duel,
    playerName: duelYourName,
    score: gameState.score,
    biggestTile: liveBiggestTile,
    moves: gameState.moves,
    isGameEnded: gameState.isGameOver || Boolean(gameState.timeUp),
    onRoomConfigMismatch: handleDuelConfigMismatch,
    onOpponentJoined: handleOpponentJoined,
    onDuelRematchStarted: handleDuelRematchStarted,
    onErrorToast: showDuelToast,
  });

  const duelOppPlayer =
    playMode === 'duel' && duelRoom
      ? duelRoom.players.find((p) => p.id !== duelPlayerId) ?? null
      : null;
  const duelRoundsAligned =
    !duelRoom?.round || !duel?.round || duelRoom.round === duel.round;
  const duelActiveKey =
    playMode === 'duel' && duel
      ? `${duel.seed}:${duelRoom?.round ?? duel.round ?? 1}`
      : '';
  const duelOppMilestoneRef = useRef<{ key: string; peak: number }>({ key: '', peak: 0 });

  useEffect(() => {
    if (!duelActiveKey) {
      duelOppMilestoneRef.current = { key: '', peak: 0 };
      return;
    }
    if (duelOppMilestoneRef.current.key !== duelActiveKey) {
      duelOppMilestoneRef.current = { key: duelActiveKey, peak: 0 };
    }
    if (!duelOppPlayer || !duelRoundsAligned || isDuelWaiting || duelRoomError) return;
    const tier = duelOppPlayer.biggestTile;
    if (tier < 128) {
      duelOppMilestoneRef.current.peak = 0;
      return;
    }
    if (tier > duelOppMilestoneRef.current.peak) {
      duelOppMilestoneRef.current.peak = tier;
      showDuelToast(`${duelOppPlayer.name} just forged ${tier}!`);
    }
  }, [duelActiveKey, duelOppPlayer, duelRoundsAligned, isDuelWaiting, duelRoomError, showDuelToast]);

  const duelScoreDelta =
    playMode === 'duel' && duelOppPlayer ? gameState.score - duelOppPlayer.score : null;
  const isDuelWon = Boolean(
    playMode === 'duel' &&
      duelRoom &&
      duelRoom.status === 'finished' &&
      duelOppPlayer &&
      gameState.score > duelOppPlayer.score
  );

  const { reaction: companionReaction, notifyMoveCommitted } = useBoardCompanion({
    enabled: settings.companionEnabled,
    companionId: settings.companionCharacter,
    gameKey: companionGameKey,
    moves: gameState.moves,
    tiles: gameState.tiles,
    isBlitz: spawnMode === 'blitz',
    blitzSeconds: gameState.timer,
    isGameOver: gameState.isGameOver,
    duelScoreDelta,
    duelOppBiggestTile: duelRoundsAligned ? duelOppPlayer?.biggestTile : undefined,
    isDuelWon,
  });

  useEffect(() => {
    moveCommittedHandlerRef.current = notifyMoveCommitted;
  }, [notifyMoveCommitted]);

  const isDuelLocked = isDuelWaiting || Boolean(duelRoomError);

  useEffect(() => {
    isDuelLockedRef.current = isDuelLocked;
  }, [isDuelLocked]);

  const oauthErrorSeqRef = useRef(0);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
      oauthErrorSeqRef.current += 1;
      setOauthLoginError(null);
      setIsLoginOpen(false);
      await completeCloudLogin(loggedInUser, remoteBests);
    },
    [completeCloudLogin]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const rawSearch = window.location.search;
    const params = new URLSearchParams(rawSearch);
    if (!params.has('authError')) return;
    params.delete('authError');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
    const requestSeq = ++oauthErrorSeqRef.current;
    void import('./utils/oauthErrors')
      .then(({ parseOAuthQueryError }) => {
        if (oauthErrorSeqRef.current !== requestSeq) return;
        setOauthLoginError(parseOAuthQueryError(rawSearch));
      })
      .catch(() => {
        if (oauthErrorSeqRef.current !== requestSeq) return;
        setOauthLoginError('Google sign-in could not be completed. Please try again.');
      });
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
    oauthErrorSeqRef.current += 1;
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
    oauthErrorSeqRef.current += 1;
    setOauthLoginError(null);
    setIsLoginOpen(false);
    setIsSettingsOpen(false);
    setActiveModal(null);
    setReplayModal(null);
    setIsMobileRailOpen(false);
  }, []);

  const handleOpenReplayModal = useCallback(() => {
    setReplayModal({ kind: 'current' });
  }, []);

  useGameKeyboardShortcuts({
    isAnyOverlayOpen,
    isBoardLocked: isDuelWaiting || Boolean(duelRoomError),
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
      setActiveModal('restart');
    } else {
      resetGame();
    }
  }, [settings.confirmRestart, gameState.score, gameState.moves, resetGame]);

  const handleCopyCurrentDuelLink = useCallback(async (): Promise<boolean> => {
    if (!duel) return false;
    const url = buildDuelShareUrl({
      ...duel,
      challengerName: user?.displayName || duel.challengerName,
    });
    const ok = await copyDuelLink(url);
    showDuelToast(
      ok
        ? `Duel link copied (${duel.seed})! Share it so both players join.`
        : `Share seed ${duel.seed} with your friend to start the duel!`
    );
    return ok;
  }, [duel, user?.displayName, showDuelToast]);

  const quickMatchSeqRef = useRef(0);
  useEffect(() => {
    quickMatchSeqRef.current += 1;
    return () => {
      quickMatchSeqRef.current += 1;
    };
  }, [gridSize, spawnMode, playMode, duel?.seed]);

  const handleExitDuel = useCallback(() => {
    quickMatchSeqRef.current += 1;
    isDuelLockedRef.current = false;
    void leaveActiveDuelRoom();
    exitDuel();
  }, [leaveActiveDuelRoom, exitDuel]);

  const handleChallengeFriend = useCallback(async (): Promise<boolean> => {
    const activeDuel = duel ?? {
      seed: generateDuelSeed(),
      targetScore: 0,
      challengerName: user?.displayName,
      gridSize,
      spawnMode,
    };

    const url = buildDuelShareUrl({
      ...activeDuel,
      challengerName: user?.displayName || activeDuel.challengerName,
    });

    if (!duel) {
      isDuelLockedRef.current = true;
      startDuel(activeDuel);
    }

    const ok = await copyDuelLink(url);
    showDuelToast(
      ok
        ? `Duel link copied (${activeDuel.seed})! Waiting for opponent to join.`
        : `Duel room ready (${activeDuel.seed})! Waiting for opponent to join.`
    );
    return ok;
  }, [duel, user?.displayName, gridSize, spawnMode, startDuel, showDuelToast]);

  const handleQuickMatch = useCallback(async () => {
    const requestSeq = ++quickMatchSeqRef.current;
    const room = await findQuickMatch(gridSize, spawnMode);
    if (!room || quickMatchSeqRef.current !== requestSeq) return;
    isDuelLockedRef.current = true;
    const matchedDuel: DuelChallenge = {
      seed: room.seed,
      round: room.round ?? 1,
      roundSeed: room.roundSeed ?? room.seed,
      targetScore: 0,
      gridSize: room.gridSize,
      spawnMode: room.spawnMode,
    };
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', buildDuelShareUrl(matchedDuel));
    }
    startDuel(matchedDuel);
    showDuelToast(
      room.players.length >= 2
        ? `Matched! Duel room ${room.seed} started.`
        : `Queued for Quick Match (${room.seed}) — waiting for opponent…`
    );
  }, [findQuickMatch, gridSize, spawnMode, startDuel, showDuelToast]);

  const handleExportBackup = useCallback(async () => {
    try {
      const { buildBackupPayload, serializeBackupPayload } = await import('./utils/backupCodec');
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
    async (rawJson: string): Promise<{ ok: boolean; message: string }> => {
      let parseValidatedBackupJson: typeof import('./utils/backupCodec').parseValidatedBackupJson;
      try {
        ({ parseValidatedBackupJson } = await import('./utils/backupCodec'));
      } catch {
        return {
          ok: false,
          message: 'Failed to load backup importer. Please check your connection and try again.',
        };
      }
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
            onOpenStats={() => setActiveModal('stats')}
            onOpenLeaderboard={() => setActiveModal('leaderboard')}
            onOpenHowToPlay={() => setActiveModal('how-to-play')}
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
      <TopUtilityNav
        user={user}
        hasSidebarCards={hasSidebarCards}
        isScrolled={isScrolled}
        soundEnabled={settings.soundEnabled}
        isMoreMenuOpen={isMoreMenuOpen}
        isDarkTheme={activeTheme.isDark}
        hintsEnabled={settings.hintsEnabled}
        isAutoPlaying={isAutoPlaying}
        autoPlayBlocked={autoPlayBlocked}
        unlockedBadgeCount={unlockedBadgeCount}
        signInButtonRef={signInButtonRef}
        settingsButtonRef={settingsButtonRef}
        onSignOut={handleSignOut}
        onOpenLogin={handleOpenLogin}
        onOpenLeaderboard={() => setActiveModal('leaderboard')}
        onToggleSound={toggleSound}
        onOpenSettings={handleOpenSettings}
        onMoreMenuOpenChange={(open) => {
          setIsMoreMenuOpen(open);
          if (open) setIsModeMenuOpen(false);
        }}
        onOpenReplay={() => setReplayModal({ kind: 'current' })}
        onToggleAutoPlay={toggleAutoPlay}
        onOpenStats={() => setActiveModal('stats')}
        onOpenAchievements={() => setActiveModal('achievements')}
        onChallengeFriend={handleChallengeFriend}
        onToggleLightDark={toggleLightDark}
        onOpenHowToPlay={() => setActiveModal('how-to-play')}
      />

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
            dailyStreak={dailyStreak}
            duel={duel}
            duelRoom={duelRoom}
            duelPlayerId={duelPlayerId}
            duelPlayerName={duelYourName}
            duelMoves={gameState.moves}
            duelBiggestTile={biggestTile}
            isPractice={isPractice}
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
            onStartPracticeDrill={startPracticeDrill}
            onToggleDaily={toggleDailyChallenge}
            onChallengeFriend={handleChallengeFriend}
            onQuickMatch={handleQuickMatch}
            onCopyDuelLink={handleCopyCurrentDuelLink}
            onExitDuel={handleExitDuel}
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
            hintReason={hintReason}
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
            companionEnabled={settings.companionEnabled}
            companionCharacter={settings.companionCharacter}
            companionReaction={companionReaction}
            moves={gameState.moves}
            duelWaiting={
              playMode === 'duel' && duel && (isDuelWaiting || duelRoomError)
                ? {
                    seed: duel.seed,
                    yourName: duelYourName,
                    challengerName:
                      duel.challengerName && duel.challengerName !== duelYourName
                        ? duel.challengerName
                        : undefined,
                    gridSize,
                    spawnMode,
                    targetScore: duel.targetScore,
                    error: duelRoomError,
                    onCopyLink: handleCopyCurrentDuelLink,
                    onExitDuel: handleExitDuel,
                  }
                : null
            }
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
                  activeModeLabel={isPractice ? 'Practice' : playMode === 'duel' ? 'Duel' : undefined}
                  onOpenLeaderboard={() => {
                    setIsMobileRailOpen(false);
                    setActiveModal('leaderboard');
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </main>

      <OverlayHost
        activeModal={activeModal}
        onCloseModal={() => setActiveModal(null)}
        onConfirmRestart={resetGame}
        unlockedAchievements={unlockedAchievements}
        stats={stats}
        modeStats={modeStats}
        gridSize={gridSize}
        bestReplay={bestReplay}
        onWatchBestReplay={(target) => setReplayModal({ kind: 'best', record: target })}
        leaderboardGridSize={leaderboardGridSize}
        activeLeaderboardMode={activeLeaderboardMode}
        user={user}
        onOpenLoginFromLeaderboard={() => {
          setActiveModal(null);
          handleOpenLogin();
        }}
        showVictoryDialog={showVictoryDialog}
        onContinuePlaying={continuePlaying}
        onNewGame={resetGame}
        onOpenReplay={() => setReplayModal({ kind: 'current' })}
        onChallengeFriend={handleChallengeFriend}
        onOpenLogin={handleOpenLogin}
        isGameOver={gameState.isGameOver}
        timeUp={Boolean(gameState.timeUp)}
        score={gameState.score}
        bestScore={bestScore}
        biggestTile={biggestTile}
        moves={gameState.moves}
        elapsedSeconds={gameState.elapsedSeconds}
        spawnMode={spawnMode}
        playMode={playMode}
        duelRoom={duelRoom}
        duelPlayerId={duelPlayerId}
        onDuelRematch={triggerDuelRematch}
        onExitDuel={handleExitDuel}
        canUndo={canUndo}
        onUndo={undoLastMove}
        replayModal={replayModal}
        onCloseReplayModal={() => setReplayModal(null)}
        initialTiles={gameState.initialTiles}
        initialScore={gameState.initialScore}
        truncatedMoves={gameState.truncatedMoves}
        replayEvents={gameState.replayEvents}
        blockedCells={blockedCells}
        activeTheme={activeTheme}
        settings={settings}
      />
    </div>
  );
};

export default App;
