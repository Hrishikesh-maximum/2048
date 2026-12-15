import { useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import type { Direction, GameState, GridSize, SavedGameState, ScorePopup, Tile } from '../types/game';
import {
  initializeBoard,
  moveBoard,
  spawnRandomTile,
  canMakeAnyMove,
  hasWinningTile,
} from '../utils/gameLogic';
import { soundManager } from '../utils/audio';

const STORAGE_KEY_GRID_SIZE = '2048_grid_size';
const LEGACY_KEY_BEST = '2048_best_score';
const LEGACY_KEY_STATE = '2048_game_state';

function getBestKey(size: GridSize): string {
  return `2048_best_score_${size}`;
}

function getStateKey(size: GridSize): string {
  return `2048_game_state_${size}`;
}

function loadBestScore(size: GridSize): number {
  try {
    const saved = localStorage.getItem(getBestKey(size));
    if (saved !== null) return parseInt(saved, 10) || 0;
    if (size === 4) {
      const legacy = localStorage.getItem(LEGACY_KEY_BEST);
      if (legacy !== null) return parseInt(legacy, 10) || 0;
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

function isValidTile(tile: unknown, size: GridSize): tile is Tile {
  if (!tile || typeof tile !== 'object') return false;
  const candidate = tile as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.value === 'number' &&
    Number.isFinite(candidate.value) &&
    candidate.value >= 2 &&
    typeof candidate.row === 'number' &&
    Number.isInteger(candidate.row) &&
    candidate.row >= 0 &&
    candidate.row < size &&
    typeof candidate.col === 'number' &&
    Number.isInteger(candidate.col) &&
    candidate.col >= 0 &&
    candidate.col < size
  );
}

function loadGameState(size: GridSize): GameState {
  const best = loadBestScore(size);
  try {
    const raw =
      localStorage.getItem(getStateKey(size)) ??
      (size === 4 ? localStorage.getItem(LEGACY_KEY_STATE) : null);

    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tiles) && parsed.tiles.length > 0) {
        const validTiles = parsed.tiles.filter((t: unknown) => isValidTile(t, size));
        if (validTiles.length > 0) {
          const loadedScore =
            typeof parsed.score === 'number' && Number.isFinite(parsed.score) && parsed.score >= 0
              ? parsed.score
              : 0;
          const loadedMoves =
            typeof parsed.moves === 'number' && Number.isFinite(parsed.moves) && parsed.moves >= 0
              ? parsed.moves
              : 0;
          const loadedTimer =
            typeof parsed.timer === 'number' && Number.isFinite(parsed.timer) && parsed.timer >= 0
              ? parsed.timer
              : 0;
          const validHistory = Array.isArray(parsed.history)
            ? parsed.history.filter(
                (entry: unknown): entry is SavedGameState =>
                  Boolean(entry) &&
                  typeof entry === 'object' &&
                  Array.isArray((entry as SavedGameState).tiles) &&
                  (entry as SavedGameState).tiles.every((t) => isValidTile(t, size)) &&
                  typeof (entry as SavedGameState).score === 'number' &&
                  typeof (entry as SavedGameState).moves === 'number'
              )
            : [];

          return {
            gridSize: size,
            tiles: validTiles,
            score: loadedScore,
            bestScore: Math.max(best, loadedScore),
            moves: loadedMoves,
            timer: loadedTimer,
            isGameOver: Boolean(parsed.isGameOver),
            hasWon: Boolean(parsed.hasWon),
            hasContinued: Boolean(parsed.hasContinued),
            history: validHistory,
          };
        }
      }
    }
  } catch (e) {
    console.error('Failed to load saved game state', e);
  }

  return {
    gridSize: size,
    tiles: initializeBoard(size),
    score: 0,
    bestScore: best,
    moves: 0,
    timer: 0,
    isGameOver: false,
    hasWon: false,
    hasContinued: false,
    history: [],
  };
}

function loadInitialGridSize(): GridSize {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_GRID_SIZE);
    return saved === '6' ? 6 : 4;
  } catch {
    return 4;
  }
}

export function useGame(soundEnabled: boolean) {
  // Sound manager sync
  useEffect(() => {
    soundManager.setMuted(!soundEnabled);
  }, [soundEnabled]);

  const [gameState, setGameState] = useState<GameState>(() =>
    loadGameState(loadInitialGridSize())
  );
  const [scorePopups, setScorePopups] = useState<ScorePopup[]>([]);

  const isMovingRef = useRef(false);
  const moveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingMove = useCallback(() => {
    if (moveTimeoutRef.current !== null) {
      clearTimeout(moveTimeoutRef.current);
      moveTimeoutRef.current = null;
    }
    isMovingRef.current = false;
  }, []);

  // Cleanup pending move timeout on unmount
  useEffect(() => {
    return () => {
      if (moveTimeoutRef.current !== null) {
        clearTimeout(moveTimeoutRef.current);
      }
    };
  }, []);

  // Timer interval: increments every second if game is active and not over
  useEffect(() => {
    if (gameState.isGameOver || (gameState.hasWon && !gameState.hasContinued)) {
      return;
    }

    const interval = setInterval(() => {
      setGameState((prev) => {
        if (prev.moves === 0 && prev.timer === 0) return prev;
        return {
          ...prev,
          timer: prev.timer + 1,
        };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [gameState.isGameOver, gameState.hasWon, gameState.hasContinued]);

  // Save state and best score to localStorage whenever gameState changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_GRID_SIZE, String(gameState.gridSize));
      localStorage.setItem(getBestKey(gameState.gridSize), gameState.bestScore.toString());
      localStorage.setItem(
        getStateKey(gameState.gridSize),
        JSON.stringify({
          tiles: gameState.tiles,
          score: gameState.score,
          moves: gameState.moves,
          timer: gameState.timer,
          isGameOver: gameState.isGameOver,
          hasWon: gameState.hasWon,
          hasContinued: gameState.hasContinued,
          history: gameState.history.slice(-5),
        })
      );
    } catch (e) {
      console.error('Failed to save game state', e);
    }
  }, [gameState]);

  // Handle a move in a given direction
  const handleMove = useCallback(
    (direction: Direction) => {
      if (isMovingRef.current) return;
      if (gameState.isGameOver) return;
      if (gameState.hasWon && !gameState.hasContinued) return;

      const size = gameState.gridSize;
      const result = moveBoard(gameState.tiles, direction, size);

      if (!result.hasMoved) {
        return;
      }

      isMovingRef.current = true;

      if (result.mergedCount > 0) {
        const highestVal = result.tiles.reduce(
          (max, t) => (t.isMerged && t.value > max ? t.value : max),
          0
        );
        soundManager.playMerge(highestVal || 4);
      } else {
        soundManager.playMove();
      }

      if (result.scoreGained > 0) {
        const popupId = `score-${Date.now()}-${Math.random()}`;
        setScorePopups((prev) => [...prev, { id: popupId, value: result.scoreGained }]);
        setTimeout(() => {
          setScorePopups((prev) => prev.filter((p) => p.id !== popupId));
        }, 800);
      }

      const previousStateSnapshot: SavedGameState = {
        tiles: gameState.tiles,
        score: gameState.score,
        moves: gameState.moves,
      };

      const newScore = gameState.score + result.scoreGained;
      const newMoves = gameState.moves + 1;

      moveTimeoutRef.current = setTimeout(() => {
        moveTimeoutRef.current = null;
        const spawnedTile = spawnRandomTile(result.tiles, size);
        const updatedTiles = spawnedTile ? [...result.tiles, spawnedTile] : result.tiles;

        const won = !gameState.hasWon && !gameState.hasContinued && hasWinningTile(updatedTiles);
        const gameOver = !canMakeAnyMove(updatedTiles, size);

        if (won) {
          soundManager.playWin();
          confetti({
            particleCount: 120,
            spread: 80,
            origin: { y: 0.5 },
            colors: ['#f59e0b', '#fbbf24', '#fcd34d', '#ea580c', '#38bdf8'],
          });
        } else if (gameOver) {
          soundManager.playGameOver();
        }

        setGameState((prev) => ({
          ...prev,
          tiles: updatedTiles,
          score: newScore,
          bestScore: Math.max(prev.bestScore, newScore),
          moves: newMoves,
          isGameOver: gameOver,
          hasWon: won ? true : prev.hasWon,
          history: [...prev.history.slice(-4), previousStateSnapshot],
        }));

        isMovingRef.current = false;
      }, 110);
    },
    [gameState]
  );

  // Undo Last Move
  const undoLastMove = useCallback(() => {
    if (gameState.history.length === 0) return;
    clearPendingMove();
    soundManager.playClick();

    const lastHistory = gameState.history[gameState.history.length - 1];
    const newHistory = gameState.history.slice(0, -1);

    setGameState((prev) => ({
      ...prev,
      tiles: lastHistory.tiles,
      score: lastHistory.score,
      moves: lastHistory.moves,
      isGameOver: false,
      history: newHistory,
    }));
  }, [gameState.history, clearPendingMove]);

  // Restart / New Game
  const resetGame = useCallback(() => {
    clearPendingMove();
    soundManager.playClick();
    setGameState((prev) => ({
      gridSize: prev.gridSize,
      tiles: initializeBoard(prev.gridSize),
      score: 0,
      bestScore: prev.bestScore,
      moves: 0,
      timer: 0,
      isGameOver: false,
      hasWon: false,
      hasContinued: false,
      history: [],
    }));
    setScorePopups([]);
  }, [clearPendingMove]);

  // Switch between 4x4 and 6x6
  const changeGridSize = useCallback(
    (newSize: GridSize) => {
      if (newSize === gameState.gridSize) return;
      clearPendingMove();
      soundManager.playClick();
      setGameState(loadGameState(newSize));
      setScorePopups([]);
    },
    [gameState.gridSize, clearPendingMove]
  );

  // Continue playing after reaching 2048
  const continuePlaying = useCallback(() => {
    soundManager.playClick();
    setGameState((prev) => ({
      ...prev,
      hasContinued: true,
    }));
  }, []);

  // Merge a remote best score (e.g. from MySQL) into local storage & active state
  const mergeRemoteBestScores = useCallback((remoteBest4: number, remoteBest6: number) => {
    try {
      const local4 = loadBestScore(4);
      const local6 = loadBestScore(6);
      const merged4 = Math.max(local4, remoteBest4);
      const merged6 = Math.max(local6, remoteBest6);
      localStorage.setItem(getBestKey(4), merged4.toString());
      localStorage.setItem(getBestKey(6), merged6.toString());

      setGameState((prev) => {
        const mergedActive = prev.gridSize === 4 ? merged4 : merged6;
        if (mergedActive <= prev.bestScore) return prev;
        return {
          ...prev,
          bestScore: mergedActive,
        };
      });
    } catch (e) {
      console.error('Failed to merge remote best scores', e);
    }
  }, []);

  return {
    gameState,
    gridSize: gameState.gridSize,
    bestScore: gameState.bestScore,
    scorePopups,
    handleMove,
    undoLastMove,
    resetGame,
    changeGridSize,
    continuePlaying,
    mergeRemoteBestScores,
    canUndo: gameState.history.length > 0,
    undoCount: gameState.history.length,
  };
}
