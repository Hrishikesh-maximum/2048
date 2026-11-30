import { useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import type { Direction, GameState, GridSize, SavedGameState, ScorePopup } from '../types/game';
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

function loadGameState(size: GridSize): GameState {
  const best = loadBestScore(size);
  try {
    const raw =
      localStorage.getItem(getStateKey(size)) ??
      (size === 4 ? localStorage.getItem(LEGACY_KEY_STATE) : null);

    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tiles) && parsed.tiles.length > 0) {
        const loadedScore = parsed.score || 0;
        return {
          gridSize: size,
          tiles: parsed.tiles,
          score: loadedScore,
          bestScore: Math.max(best, loadedScore),
          moves: parsed.moves || 0,
          timer: parsed.timer || 0,
          isGameOver: parsed.isGameOver || false,
          hasWon: parsed.hasWon || false,
          hasContinued: parsed.hasContinued || false,
          history: parsed.history || [],
        };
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
    canUndo: gameState.history.length > 0,
  };
}
