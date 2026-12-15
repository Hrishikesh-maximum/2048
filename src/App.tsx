import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Mail, LogOut, UserCheck } from 'lucide-react';
import { useGame } from './hooks/useGame';
import type { Direction } from './types/game';
import type { AuthUser, LeaderboardEntry, UserBestScores } from './types/auth';
import {
  fetchLeaderboard,
  fetchSession,
  logoutSession,
  submitHighscore,
} from './utils/api';
import { Header } from './components/Header';
import { Controls } from './components/Controls';
import { Board } from './components/Board';
import { BiggestBlockSign } from './components/BiggestBlockSign';
import { HighscoresSideCard } from './components/HighscoresSideCard';
import { GmailLoginPage } from './components/GmailLoginPage';
import { LeaderboardModal } from './components/LeaderboardModal';
import {
  ConfirmRestartModal,
  HowToPlayModal,
  VictoryModal,
  GameOverModal,
} from './components/Modals';

const STORAGE_KEY_THEME = '2048_theme';
const STORAGE_KEY_SOUND = '2048_sound_enabled';
const STORAGE_KEY_GUEST = '2048_guest_mode';

export const App: React.FC = () => {
  // Theme state (light / dark)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'dark';
    }
  });

  // Sound toggle state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SOUND);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Auth & Login Page state
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY_GUEST) === 'true';
    } catch {
      return false;
    }
  });
  const [authChecked, setAuthChecked] = useState(false);

  // Leaderboard state for side preview
  const [sideLeaderboard, setSideLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dbOffline, setDbOffline] = useState(false);

  // Modals state
  const [isConfirmRestartOpen, setIsConfirmRestartOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);

  // Sync theme class to document element
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch (e) {
      console.error('Failed to save theme', e);
    }
  }, [theme]);

  // Sync sound toggle to storage
  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY_SOUND, next.toString());
      } catch (e) {
        console.error('Failed to save sound preference', e);
      }
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Main game hook
  const {
    gameState,
    gridSize,
    bestScore,
    scorePopups,
    handleMove,
    undoLastMove,
    resetGame,
    changeGridSize,
    continuePlaying,
    mergeRemoteBestScores,
    canUndo,
    undoCount,
  } = useGame(soundEnabled);

  // Check existing Gmail session on initial load
  useEffect(() => {
    let cancelled = false;
    fetchSession().then((res) => {
      if (cancelled) return;
      if (res.user) {
        setUser(res.user);
        if (res.bestScores) {
          mergeRemoteBestScores(res.bestScores.best4, res.bestScores.best6);
        }
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mergeRemoteBestScores]);

  // Refresh side leaderboard whenever gridSize, user, or authChecked changes
  const refreshLeaderboard = useCallback(async () => {
    const res = await fetchLeaderboard(gridSize);
    setSideLeaderboard(res.leaderboard || []);
    setDbOffline(Boolean(res.offline));
  }, [gridSize]);

  useEffect(() => {
    if (!authChecked) return;
    if (!user && !isGuest) return;
    let cancelled = false;
    fetchLeaderboard(gridSize).then((res) => {
      if (cancelled) return;
      setSideLeaderboard(res.leaderboard || []);
      setDbOffline(Boolean(res.offline));
    });
    return () => {
      cancelled = true;
    };
  }, [authChecked, user, isGuest, gridSize]);

  // Debounced sync of highscores to MySQL when signed in
  const lastSyncedRef = useRef<{ score: number; biggestTile: number; gridSize: number }>({
    score: 0,
    biggestTile: 2,
    gridSize: 4,
  });

  useEffect(() => {
    if (!user) return;
    const biggestTile = gameState.tiles.reduce((max, t) => Math.max(max, t.value), 2);
    const currentScore = Math.max(gameState.score, bestScore);

    if (currentScore <= 0) return;

    const prev = lastSyncedRef.current;
    if (
      prev.gridSize === gridSize &&
      prev.score >= currentScore &&
      prev.biggestTile >= biggestTile
    ) {
      return;
    }

    const timer = setTimeout(() => {
      lastSyncedRef.current = {
        score: currentScore,
        biggestTile,
        gridSize,
      };
      submitHighscore({
        gridSize,
        score: currentScore,
        biggestTile,
        moves: gameState.moves,
      }).then((res) => {
        if (res.ok) {
          refreshLeaderboard();
        }
      });
    }, 600);

    return () => clearTimeout(timer);
  }, [user, gameState.score, gameState.tiles, gameState.moves, bestScore, gridSize, refreshLeaderboard]);

  const handleLoginSuccess = useCallback(
    (loggedInUser: AuthUser, remoteBests: UserBestScores) => {
      setUser(loggedInUser);
      setIsGuest(false);
      try {
        sessionStorage.removeItem(STORAGE_KEY_GUEST);
      } catch {
        // ignore
      }
      mergeRemoteBestScores(remoteBests.best4, remoteBests.best6);
      lastSyncedRef.current = { score: 0, biggestTile: 2, gridSize };
    },
    [mergeRemoteBestScores, gridSize]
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

  // Keyboard navigation (active only while in the game view)
  const showLoginPage = authChecked && !user && !isGuest;

  useEffect(() => {
    if (showLoginPage) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isConfirmRestartOpen || isHowToPlayOpen || isLeaderboardOpen) {
        if (e.key === 'Escape') {
          setIsConfirmRestartOpen(false);
          setIsHowToPlayOpen(false);
          setIsLeaderboardOpen(false);
        }
        return;
      }

      let direction: Direction | null = null;

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          direction = 'UP';
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          direction = 'DOWN';
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          direction = 'LEFT';
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          direction = 'RIGHT';
          break;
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
    handleMove,
    undoLastMove,
    canUndo,
    isConfirmRestartOpen,
    isHowToPlayOpen,
    isLeaderboardOpen,
  ]);

  const handleRestartClick = useCallback(() => {
    if (gameState.score > 0 || gameState.moves > 0) {
      setIsConfirmRestartOpen(true);
    } else {
      resetGame();
    }
  }, [gameState.score, gameState.moves, resetGame]);

  const handleNewGameClick = useCallback(() => {
    if (gameState.score > 0 || gameState.moves > 0) {
      setIsConfirmRestartOpen(true);
    } else {
      resetGame();
    }
  }, [gameState.score, gameState.moves, resetGame]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8ef] dark:bg-[#090e1a] text-stone-500 dark:text-slate-400 text-sm font-semibold">
        Loading 2048...
      </div>
    );
  }

  if (showLoginPage) {
    return (
      <GmailLoginPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onLoginSuccess={handleLoginSuccess}
        onPlayAsGuest={handlePlayAsGuest}
      />
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-between p-3 sm:p-5 bg-[#faf8ef] dark:bg-[#090e1a] text-stone-800 dark:text-slate-100 transition-colors duration-300 overflow-x-hidden">
      {/* Subtle Ambient Background Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[680px] h-[340px] rounded-full bg-amber-400/12 dark:bg-amber-500/8 blur-3xl" />
      </div>

      {/* Main Centered Game + Compact Side Sign Layout */}
      <main className="relative z-10 w-full max-w-[480px] md:max-w-[700px] mx-auto my-auto grid grid-cols-1 md:grid-cols-[minmax(0,460px)_208px] gap-4 md:gap-x-5 md:gap-y-0 items-start">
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
            onChangeGridSize={changeGridSize}
          />

          <Controls
            onNewGame={handleNewGameClick}
            onRestartClick={handleRestartClick}
            onUndo={undoLastMove}
            canUndo={canUndo}
            undoCount={undoCount}
            onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
            soundEnabled={soundEnabled}
            onToggleSound={toggleSound}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        </div>

        {/* Row 1, Col 2 Spacer on desktop */}
        <div className="hidden md:block" aria-hidden="true" />

        {/* Row 2, Col 1: 2048 Game Board */}
        <div className="w-full">
          <Board
            tiles={gameState.tiles}
            isDark={theme === 'dark'}
            gridSize={gridSize}
            onMove={handleMove}
          />
        </div>

        {/* Row 2, Col 2: Compact Biggest Block Sign + Top Highscores */}
        <aside className="w-full flex flex-col gap-3">
          <BiggestBlockSign
            tiles={gameState.tiles}
            isDark={theme === 'dark'}
            gridSize={gridSize}
          />

          <HighscoresSideCard
            entries={sideLeaderboard}
            gridSize={gridSize}
            offline={dbOffline}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
          />
        </aside>

        {/* Row 3, Col 1: Subtle swipe/keyboard hint below board */}
        <p className="md:col-start-1 mt-2 text-center text-xs text-stone-500 dark:text-slate-400 font-medium">
          Swipe on screen or use{' '}
          <span className="font-semibold text-stone-700 dark:text-slate-300">
            Arrow Keys / WASD
          </span>{' '}
          to slide and merge tiles.
        </p>
      </main>

      {/* Footer */}
      <footer className="relative z-10 mt-6 mb-1 text-center text-xs text-stone-400 dark:text-slate-600">
        <p>Classic 2048 Number Puzzle • Built with React, TypeScript & MySQL</p>
      </footer>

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

      {isLeaderboardOpen && (
        <LeaderboardModal
          isOpen={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          initialGridSize={gridSize}
          user={user}
          onOpenLogin={handleSwitchToLogin}
        />
      )}

      <VictoryModal
        isOpen={gameState.hasWon && !gameState.hasContinued}
        score={gameState.score}
        moves={gameState.moves}
        timer={gameState.timer}
        onContinue={continuePlaying}
        onNewGame={resetGame}
      />

      <GameOverModal
        isOpen={gameState.isGameOver}
        score={gameState.score}
        bestScore={bestScore}
        moves={gameState.moves}
        timer={gameState.timer}
        canUndo={canUndo}
        onUndo={undoLastMove}
        onNewGame={resetGame}
      />
    </div>
  );
};

export default App;
