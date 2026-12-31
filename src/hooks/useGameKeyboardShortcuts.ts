import { useEffect } from 'react';
import type { ActivePowerUpTool, Direction, SpawnMode } from '../types/game';

interface UseGameKeyboardShortcutsOptions {
  isAnyOverlayOpen: boolean;
  isBoardLocked?: boolean;
  isModeMenuOpen: boolean;
  isMoreMenuOpen: boolean;
  isAutoPlaying: boolean;
  activePowerUpTool: ActivePowerUpTool;
  wasdEnabled: boolean;
  hintsEnabled: boolean;
  spawnMode: SpawnMode;
  canUndo: boolean;
  onDismissOverlays: () => void;
  onCancelPowerUp: () => void;
  onMove: (direction: Direction) => void;
  onStopAutoPlay: () => void;
  onUndo: () => void;
  onRequestHint: () => void;
  onToggleAutoPlay: () => void;
  onActivatePowerUp: (type: 'hammer' | 'swap' | 'freeze') => void;
  onToggleSound: () => void;
  onToggleLightDark: () => void;
  onOpenReplay: () => void;
}

/**
 * Binds global gameplay keyboard shortcuts (Arrows, WASD, Undo, Hints, Auto-Pilot, Power-Ups, Replay)
 * while pausing gameplay keys when overlays or menus are open.
 */
export function useGameKeyboardShortcuts({
  isAnyOverlayOpen,
  isBoardLocked = false,
  isModeMenuOpen,
  isMoreMenuOpen,
  isAutoPlaying,
  activePowerUpTool,
  wasdEnabled,
  hintsEnabled,
  spawnMode,
  canUndo,
  onDismissOverlays,
  onCancelPowerUp,
  onMove,
  onStopAutoPlay,
  onUndo,
  onRequestHint,
  onToggleAutoPlay,
  onActivatePowerUp,
  onToggleSound,
  onToggleLightDark,
  onOpenReplay,
}: UseGameKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnyOverlayOpen) {
        if (e.key === 'Escape') {
          onDismissOverlays();
        }
        return;
      }

      if (isBoardLocked || isModeMenuOpen || isMoreMenuOpen) {
        return;
      }

      if (e.key === 'Escape' && activePowerUpTool) {
        e.preventDefault();
        onCancelPowerUp();
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        if ((e.key === 'z' || e.key === 'Z') && canUndo) {
          e.preventDefault();
          onUndo();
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
          if (!wasdEnabled) return;
          direction = 'UP';
          break;
        case 's':
        case 'S':
          if (!wasdEnabled) return;
          direction = 'DOWN';
          break;
        case 'a':
        case 'A':
          if (!wasdEnabled) return;
          direction = 'LEFT';
          break;
        case 'd':
        case 'D':
          if (!wasdEnabled) return;
          direction = 'RIGHT';
          break;
        case 'h':
        case 'H':
          if (!hintsEnabled) return;
          e.preventDefault();
          onRequestHint();
          return;
        case ' ':
          if (!hintsEnabled) return;
          if (document.activeElement?.tagName === 'BUTTON') return;
          if (e.shiftKey || isAutoPlaying) {
            e.preventDefault();
            onToggleAutoPlay();
          }
          return;
        case '1':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            onActivatePowerUp('hammer');
          }
          return;
        case '2':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            onActivatePowerUp('swap');
          }
          return;
        case '3':
          if (spawnMode === 'arcade') {
            e.preventDefault();
            onActivatePowerUp('freeze');
          }
          return;
        case 'm':
        case 'M':
          e.preventDefault();
          onToggleSound();
          return;
        case 't':
        case 'T':
          e.preventDefault();
          onToggleLightDark();
          return;
        case 'r':
        case 'R':
          e.preventDefault();
          onOpenReplay();
          return;
        default:
          return;
      }

      if (direction) {
        e.preventDefault();
        onStopAutoPlay();
        onMove(direction);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAnyOverlayOpen,
    isBoardLocked,
    isModeMenuOpen,
    isMoreMenuOpen,
    isAutoPlaying,
    activePowerUpTool,
    wasdEnabled,
    hintsEnabled,
    spawnMode,
    canUndo,
    onDismissOverlays,
    onCancelPowerUp,
    onMove,
    onStopAutoPlay,
    onUndo,
    onRequestHint,
    onToggleAutoPlay,
    onActivatePowerUp,
    onToggleSound,
    onToggleLightDark,
    onOpenReplay,
  ]);
}
