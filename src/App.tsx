import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Mail, LogOut, UserCheck } from 'lucide-react';
import { useGame } from './hooks/useGame';
import { useStats } from './hooks/useStats';
import { useSettings } from './hooks/useSettings';
import type { Direction } from './types/game';
import type { AuthUser, LeaderboardEntry, LeaderboardMode, UserBestScores } from './types/auth';
import {
  fetchLeaderboard,
  fetchPlayerStats,
  fetchSession,
  logoutSession,
  submitHighscore,
  syncPlayerStats,
} from './utils/api';
import { Header } from './components/Header';
import { Controls } from './components/Controls';
import { Board } from './components/Board';
import { BiggestBlockSign } from './components/BiggestBlockSign';
import { HighscoresSideCard } from './components/HighscoresSideCard';
import { GmailLoginPage } from './components/GmailLoginPage';
import { LeaderboardModal } from './components/LeaderboardModal';
import { StatsModal } from './components/StatsModal';
import { SettingsPage } from './components/SettingsPage';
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
    setThemeId,
    toggleLightDark,
    toggleSound,
    resetSettings,
  } = useSettings();

  const [user, setUser] = useState<AuthUser | null>(null);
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

  const [isConfirmRestartOpen, setIsConfirmRestartOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const {
    stats,
    recordWin2048,
    recordGameCompleted,
    updateLivePeaks,
    mergeRemoteStats,
    resetLocalStats,
  } = useStats();

  const isAnyOverlayOpen =
    isSettingsOpen ||
    isConfirmRestartOpen ||
    isHowToPlayOpen ||
    isLeaderboardOpen ||
    isStatsOpen;

  const {
    gameState,
    gridSize,
    spawnMode,
    playMode,
    dailyDate,
    bestScore,
    scorePopups,
    hintDirection,
    handleMove,
    undoLastMove,
    resetGame,
    clearLocalSavedData,
    changeGridSize,
    changeSpawnMode,
    toggleDailyChallenge,
    requestHint,
    continuePlaying,
    mergeRemoteBestScores,
    canUndo,
    undoCount,
  } = useGame({
    soundEnabled: settings.soundEnabled,
    soundVolume: settings.soundVolume,
    hapticsEnabled: settings.hapticsEnabled,
    animationsEnabled: settings.animationsEnabled,
    animationSpeed: settings.animationSpeed,
    confettiEnabled: settings.confettiEnabled,
    autoContinue2048: settings.autoContinue2048,
    isPaused: isAnyOverlayOpen,
    onWin2048: recordWin2048,
    onGameOverOrReset: recordGameCompleted,
    onProgress: updateLivePeaks,
  });

  const activeLeaderboardMode: LeaderboardMode =
    playMode === 'daily' ? 'daily' : spawnMode;

  // Check existing Gmail session & remote stats on initial load
  useEffect(() => {
    let cancelled = false;
    fetchSession().then(async (res) => {
      if (cancelled) return;
      if (res.user) {
        setUser(res.user);
        if (res.bestScores) {
          mergeRemoteBestScores(res.bestScores.best4, res.bestScores.best6);
        }
        const statsRes = await fetchPlayerStats();
        if (!cancelled && statsRes.ok && statsRes.stats) {
          mergeRemoteStats(statsRes.stats);
        }
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mergeRemoteBestScores, mergeRemoteStats]);

  const refreshLeaderboard = useCallback(async () => {
    const res = await fetchLeaderboard(gridSize, activeLeaderboardMode, dailyDate);
    setSideLeaderboard(res.leaderboard || []);
    setDbOffline(Boolean(res.offline));
  }, [gridSize, activeLeaderboardMode, dailyDate]);

  useEffect(() => {
    if (!authChecked) return;
    if (!user && !isGuest) return;
    let cancelled = false;
    fetchLeaderboard(gridSize, activeLeaderboardMode, dailyDate).then((res) => {
      if (cancelled) return;
      setSideLeaderboard(res.leaderboard || []);
      setDbOffline(Boolean(res.offline));
    });
    return () => {
      cancelled = true;
    };
  }, [authChecked, user, isGuest, gridSize, activeLeaderboardMode, dailyDate]);

  // Debounced sync of highscores to MySQL when signed in
  const lastSyncedRef = useRef<{
    score: number;
    biggestTile: number;
    gridSize: number;
    mode: LeaderboardMode;
  }>({
    score: 0,
    biggestTile: 2,
    gridSize: 4,
    mode: 'progressive',
  });

  useEffect(() => {
    if (!user) return;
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
        gridSize,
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

  // Debounced sync of personal stats to MySQL when signed in
  useEffect(() => {
    if (!user) return;
    const currentStats = stats[gridSize];
    if (currentStats.gamesPlayed === 0 && currentStats.bestScore === 0) return;

    const timer = setTimeout(() => {
      syncPlayerStats(gridSize, currentStats);
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, stats, gridSize]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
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
      const statsRes = await fetchPlayerStats();
      if (statsRes.ok && statsRes.stats) {
        mergeRemoteStats(statsRes.stats);
      }
    },
    [mergeRemoteBestScores, mergeRemoteStats, gridSize, activeLeaderboardMode]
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
  }, [user]);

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
        }
        return;
      }

      if (showLoginPage) return;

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
        case 'z':
        case 'Z':
          if ((e.ctrlKey || e.metaKey) && canUndo) {
            e.preventDefault();
            undoLastMove();
            return;
          }
          break;
        default:
          return;
      }

      if (direction) {
        e.preventDefault();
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
    handleMove,
    undoLastMove,
    requestHint,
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

  const handleExportBackup = useCallback(() => {
    try {
      const storageDump: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('2048_')) {
          const val = localStorage.getItem(key);
          if (val !== null) storageDump[key] = val;
        }
      }
      const payload = {
        exportedAt: new Date().toISOString(),
        settings,
        stats,
        localData: storageDump,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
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
  }, [settings, stats]);

  const handleClearLocalScores = useCallback(() => {
    clearLocalSavedData();
    resetLocalStats();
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
        className="min-h-screen flex items-center justify-center text-sm font-semibold"
        style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
      >
        Loading 2048...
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
        ambientGlowEnabled={settings.ambientGlowEnabled}
        onToggleTheme={toggleLightDark}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLoginSuccess={handleLoginSuccess}
        onPlayAsGuest={handlePlayAsGuest}
      />
    );
  }

  const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 2);
  const hasSidebarCards = settings.showBiggestBlockCard || settings.showHighscoresCard;

  return (
    <div
      className="relative min-h-screen flex flex-col items-center justify-between p-3 sm:p-5 transition-colors duration-300 overflow-x-hidden"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* Subtle Ambient Background Glow */}
      {settings.ambientGlowEnabled && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div
            className="absolute -top-32 left-1/2 -translate-x-1/2 w-[680px] h-[340px] rounded-full blur-3xl transition-colors duration-300"
            style={{ background: 'var(--ambient-glow)' }}
          />
        </div>
      )}

      {/* Main Centered Game + Compact Side Sign Layout */}
      <main
        className={`relative z-10 w-full mx-auto my-auto grid grid-cols-1 gap-4 items-start ${
          hasSidebarCards
            ? 'max-w-[480px] md:max-w-[700px] md:grid-cols-[minmax(0,460px)_208px] md:gap-x-5 md:gap-y-0'
            : 'max-w-[480px] md:max-w-[460px]'
        }`}
      >
        {/* Row 1, Col 1: Account Bar + Header + Controls */}
        <div className="w-full">
          {/* Compact Gmail Account Strip */}
          <div className="mb-2.5 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-stone-200/80 dark:border-slate-800 text-xs shadow-xs">
            {user ? (
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck size={14} className="text-emerald-500 shrink-0" />
                <span className="font-bold text-stone-800 dark:text-slate-100 truncate">
                  {user.displayName}
                </span>
                <span className="hidden sm:inline text-[11px] text-stone-400 dark:text-slate-500 truncate">
                  ({user.email})
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400">
                <Mail size={13} />
                <span className="font-semibold">Guest Mode (Local)</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSwitchToLogin}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition shrink-0 cursor-pointer"
            >
              {user ? (
                <>
                  <LogOut size={11} />
                  <span>Sign Out</span>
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
            scorePopups={scorePopups}
            gridSize={gridSize}
            spawnMode={spawnMode}
            playMode={playMode}
            dailyDate={dailyDate}
            showTimer={settings.showTimer}
            showScorePopups={settings.showScorePopups}
            onChangeGridSize={changeGridSize}
            onChangeSpawnMode={changeSpawnMode}
            onToggleDaily={toggleDailyChallenge}
          />

          <Controls
            onNewGame={handleNewGameClick}
            onRestartClick={handleRestartClick}
            onUndo={undoLastMove}
            canUndo={canUndo}
            undoCount={undoCount}
            isDaily={playMode === 'daily'}
            hintsEnabled={settings.hintsEnabled}
            onHint={requestHint}
            onOpenStats={() => setIsStatsOpen(true)}
            onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            soundEnabled={settings.soundEnabled}
            onToggleSound={toggleSound}
            isDarkTheme={activeTheme.isDark}
            themeName={activeTheme.name}
            onToggleTheme={toggleLightDark}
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
            hintDirection={hintDirection}
            onMove={handleMove}
            themeId={activeTheme.id}
            highContrast={settings.highContrastTiles}
            tileShape={settings.tileShape}
            tileFont={settings.tileFont}
            animationsEnabled={settings.animationsEnabled}
            swipeSensitivity={settings.swipeSensitivity}
          />
        </div>

        {/* Row 2, Col 2: Compact Biggest Block Sign + Top Highscores */}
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
                animationsEnabled={settings.animationsEnabled}
              />
            )}

            {settings.showHighscoresCard && (
              <HighscoresSideCard
                entries={sideLeaderboard}
                gridSize={gridSize}
                mode={activeLeaderboardMode}
                offline={dbOffline}
                onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
              />
            )}
          </aside>
        )}

        {/* Row 3, Col 1: Subtle swipe/keyboard hint below board */}
        {settings.showKeyboardHint && (
          <p className="md:col-start-1 mt-2 text-center text-xs text-stone-500 dark:text-slate-400 font-medium">
            Swipe or use{' '}
            <span className="font-semibold text-stone-700 dark:text-slate-300">
              {settings.wasdEnabled ? 'Arrows / WASD' : 'Arrow Keys'}
            </span>
            {settings.hintsEnabled && (
              <>
                {' '}
                • Press <span className="font-semibold text-stone-700 dark:text-slate-300">H</span> for Hint
              </>
            )}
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
        />
      )}

      {isLeaderboardOpen && (
        <LeaderboardModal
          isOpen={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          initialGridSize={gridSize}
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
      />

      <GameOverModal
        isOpen={gameState.isGameOver}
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
      />
    </div>
  );
};

export default App;
