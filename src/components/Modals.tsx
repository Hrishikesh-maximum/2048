import React, { useRef, useState } from 'react';
import {
  Trophy,
  AlertTriangle,
  RotateCcw,
  Plus,
  HelpCircle,
  X,
  Play,
  Share2,
  Check,
  Film,
  Swords,
  Mail,
} from 'lucide-react';
import type { DuelRoomSnapshot, GridSize, PlayMode, SpawnMode } from '../types/game';
import { getWinTarget } from '../utils/gameLogic';
import { buildShareSummary, copyShareSummary } from '../utils/share';
import { useDialogA11y } from '../utils/dialogA11y';
import { useSwipeBack } from '../hooks/useUiGestures';

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface ModalWrapperProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
}

const ModalWrapper: React.FC<ModalWrapperProps> = ({ isOpen, onClose, children }) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y(isOpen, dialogRef);
  useSwipeBack({
    enabled: Boolean(isOpen && onClose),
    onBack: onClose ?? (() => undefined),
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-modal-backdrop"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-sm sm:max-w-md rounded-2xl p-4 sm:p-6 animate-modal-card max-h-[90dvh] overflow-y-auto"
        style={{ boxShadow: 'var(--modal-shadow)' }}
      >
        {children}
      </div>
    </div>
  );
};

// 1. Confirm Restart Modal
interface ConfirmRestartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmRestartModal: React.FC<ConfirmRestartModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose}>
      <div className="text-center">
        <div
          className="w-12 h-12 mx-auto mb-3 rounded-xl flex items-center justify-center"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <AlertTriangle size={16} strokeWidth={1.5} />
        </div>
        <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>
          Restart game
        </h3>
        <p className="text-xs sm:text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
          Your current board progress and score for this run will be reset
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="surface-raised flex-1 min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg text-sm font-medium hover:opacity-85 transition-opacity cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="flex-1 min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg text-sm font-medium hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] cursor-pointer"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-page)',
            }}
          >
            Restart
          </button>
        </div>
      </div>
    </ModalWrapper>
  );
};

// 2. How to Play Modal
interface HowToPlayModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ isOpen, onClose }) => {
  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose}>
      <div>
        <div
          className="flex items-center justify-between pb-3 mb-4"
          style={{ borderBottom: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center gap-2">
            <HelpCircle size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
            <h3 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              How to play
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-9 sm:h-9 min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close modal"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div
          className="space-y-3 text-xs sm:text-sm leading-relaxed mb-5"
          style={{ color: 'var(--text-secondary)' }}
        >
          <div className="surface-subtle flex items-start gap-3 p-3 rounded-xl">
            <div
              className="w-6 h-6 rounded-md font-mono text-xs font-semibold shrink-0 flex items-center justify-center"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-primary)',
              }}
            >
              1
            </div>
            <div>
              <p className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                Controls, Hint &amp; AI Solver
              </p>
              <p className="text-xs leading-relaxed">
                Slide with <kbd className="keycap">Arrows</kbd> or <kbd className="keycap">WASD</kbd>, touch swipe, mouse drag, or enable the On-Screen D-Pad in Settings. Press <kbd className="keycap">H</kbd> for Hint, <kbd className="keycap">Shift+Space</kbd> for AI Solver (<kbd className="keycap">Space</kbd> stops), <kbd className="keycap">1</kbd>/<kbd className="keycap">2</kbd>/<kbd className="keycap">3</kbd> for Arcade Power-Ups, and <kbd className="keycap">R</kbd> for Replay.
              </p>
            </div>
          </div>

          <div className="surface-subtle flex items-start gap-3 p-3 rounded-xl">
            <div
              className="w-6 h-6 rounded-md font-mono text-xs font-semibold shrink-0 flex items-center justify-center"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-primary)',
              }}
            >
              2
            </div>
            <div>
              <p className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                4×4, 5×5 &amp; 6×6 · 7 solo modes + Duels
              </p>
              <p className="text-xs leading-relaxed">
                Play 7 ranked modes—Modern, Classic, Fibonacci (2584 goal), Arcade (Hammer/Swap/Freeze with ice locks and 2× tiles), Blitz (2:00 countdown with merge bonuses), Maze (stone walls), and Daily Challenge—plus Friend Duels and Practice drills. Fast consecutive merges award Combo bonus points.
              </p>
            </div>
          </div>

          <div className="surface-subtle flex items-start gap-3 p-3 rounded-xl">
            <div
              className="w-6 h-6 rounded-md font-mono text-xs font-semibold shrink-0 flex items-center justify-center"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-primary)',
              }}
            >
              3
            </div>
            <div>
              <p className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                Replays, badges &amp; 18 themes
              </p>
              <p className="text-xs leading-relaxed">
                Challenge friends on your exact seed or inspect run replays and mistake reviews. Unlock 15 badges and customize 18 themes, companions, and tile skins in Settings.
              </p>
            </div>
          </div>
        </div>

        <blockquote
          className="text-xs leading-relaxed mb-4"
          style={{ color: 'var(--text-muted)' }}
        >
          Tip: Keep your peak tile anchored in a corner and build clean chains toward it
        </blockquote>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-11 sm:min-h-0 h-11 sm:h-10 rounded-lg text-sm font-medium whitespace-nowrap hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] cursor-pointer"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
        >
          Start playing
        </button>
      </div>
    </ModalWrapper>
  );
};

// 3. Victory Modal
interface VictoryModalProps {
  isOpen: boolean;
  score: number;
  biggestTile: number;
  moves: number;
  timer: number;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  isLoggedIn?: boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenReplay?: () => void;
  onChallengeFriend?: () => Promise<boolean> | void;
  onOpenLogin?: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  isOpen,
  score,
  biggestTile,
  moves,
  timer,
  gridSize,
  spawnMode,
  playMode,
  isLoggedIn = true,
  onContinue,
  onNewGame,
  onOpenReplay,
  onChallengeFriend,
  onOpenLogin,
}) => {
  const [copied, setCopied] = useState(false);
  const [duelCopied, setDuelCopied] = useState(false);

  const handleShare = async () => {
    const summary = buildShareSummary({
      score,
      biggestTile,
      moves,
      timerSeconds: timer,
      gridSize,
      spawnMode,
      playMode,
    });
    const ok = await copyShareSummary(summary);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDuel = async () => {
    const ok = await onChallengeFriend?.();
    if (ok !== false) {
      setDuelCopied(true);
      setTimeout(() => setDuelCopied(false), 2000);
    }
  };

  const target = getWinTarget(spawnMode);

  return (
    <ModalWrapper isOpen={isOpen}>
      <div className="text-center">
        <div
          className="w-12 h-12 mx-auto mb-3 rounded-xl flex items-center justify-center"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <Trophy size={16} strokeWidth={1.5} />
        </div>

        <h3 className="text-2xl font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
          Reached {target}
        </h3>
        <p className="text-xs sm:text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
          Target tile completed on {gridSize}×{gridSize}. Keep merging or start a fresh run.
        </p>

        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="surface-soft-gradient p-3 rounded-xl">
            <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
              Score
            </span>
            <span
              className="text-base font-semibold slashed-zero-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {score.toLocaleString()}
            </span>
          </div>
          <div className="surface-subtle p-3 rounded-xl">
            <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
              Moves
            </span>
            <span
              className="text-base font-semibold slashed-zero-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {moves.toLocaleString()}
            </span>
          </div>
          <div className="surface-subtle p-3 rounded-xl">
            <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
              Time
            </span>
            <span
              className="text-base font-semibold font-mono slashed-zero-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {formatDuration(timer)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row items-center gap-2">
            <button
              type="button"
              onClick={onContinue}
              className="w-full sm:flex-1 min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg font-medium whitespace-nowrap hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] cursor-pointer flex items-center justify-center gap-2 text-sm"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              <Play size={14} strokeWidth={1.5} />
              <span>Keep Playing</span>
            </button>
            <button
              type="button"
              onClick={onNewGame}
              className="surface-raised w-full sm:flex-1 min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg font-medium hover:opacity-85 active:scale-[0.98] transition-opacity cursor-pointer flex items-center justify-center gap-2 text-sm"
              style={{ color: 'var(--text-primary)' }}
            >
              <Plus size={14} strokeWidth={1.5} />
              <span>New Game</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="surface-subtle min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-primary)' }}
            >
              {copied ? <Check size={14} strokeWidth={1.5} /> : <Share2 size={14} strokeWidth={1.5} />}
              <span>{copied ? 'Copied' : 'Share Score'}</span>
            </button>

            {onChallengeFriend && (
              <button
                type="button"
                onClick={handleDuel}
                className="surface-subtle min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--text-primary)' }}
              >
                {duelCopied ? <Check size={14} strokeWidth={1.5} /> : <Swords size={14} strokeWidth={1.5} />}
                <span>{duelCopied ? 'Link copied' : 'Challenge Friend'}</span>
              </button>
            )}
          </div>

          {onOpenReplay && (
            <button
              type="button"
              onClick={onOpenReplay}
              className="surface-subtle w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Film size={14} strokeWidth={1.5} />
              <span>Watch Replay &amp; Review Mistakes</span>
            </button>
          )}

          {!isLoggedIn && onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="surface-subtle w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--accent)' }}
            >
              <Mail size={14} strokeWidth={1.5} />
              <span>Sign in to save score globally</span>
            </button>
          )}
        </div>
      </div>
    </ModalWrapper>
  );
};

// 4. Game Over Modal
interface GameOverModalProps {
  isOpen: boolean;
  timeUp?: boolean;
  score: number;
  bestScore: number;
  biggestTile: number;
  moves: number;
  timer: number;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  duelRoom?: DuelRoomSnapshot | null;
  duelPlayerId?: string;
  onDuelRematch?: () => Promise<boolean> | void;
  onExitDuel?: () => void;
  isLoggedIn?: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onNewGame: () => void;
  onOpenReplay?: () => void;
  onChallengeFriend?: () => Promise<boolean> | void;
  onOpenLogin?: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  isOpen,
  timeUp = false,
  score,
  bestScore,
  biggestTile,
  moves,
  timer,
  gridSize,
  spawnMode,
  playMode,
  duelRoom = null,
  duelPlayerId,
  onDuelRematch,
  onExitDuel,
  isLoggedIn = true,
  canUndo,
  onUndo,
  onNewGame,
  onOpenReplay,
  onChallengeFriend,
  onOpenLogin,
}) => {
  const [copied, setCopied] = useState(false);
  const [duelCopied, setDuelCopied] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);

  const handleShare = async () => {
    const summary = buildShareSummary({
      score,
      biggestTile,
      moves,
      timerSeconds: timer,
      gridSize,
      spawnMode,
      playMode,
    });
    const ok = await copyShareSummary(summary);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDuel = async () => {
    const ok = await onChallengeFriend?.();
    if (ok !== false) {
      setDuelCopied(true);
      setTimeout(() => setDuelCopied(false), 2000);
    }
  };

  const handleRematch = async () => {
    if (!onDuelRematch || rematchBusy) return;
    setRematchBusy(true);
    try {
      await onDuelRematch();
    } finally {
      setRematchBusy(false);
    }
  };

  const oppPlayer =
    playMode === 'duel' && duelRoom
      ? duelRoom.players.find((p) => p.id !== duelPlayerId) ?? null
      : null;
  const duelFinished = Boolean(
    playMode === 'duel' && duelRoom && duelRoom.players.length >= 2 && duelRoom.status === 'finished'
  );
  const duelHeadline = (() => {
    if (playMode !== 'duel') return timeUp ? "Time's up" : 'Game over';
    if (!oppPlayer) return timeUp ? "Time's up" : 'Duel run complete';
    if (!duelFinished) return 'Run locked in';
    if (score > oppPlayer.score) return 'Duel Victory';
    if (score < oppPlayer.score) return 'Duel Defeat';
    return 'Duel Draw';
  })();

  const duelSubtitle = (() => {
    if (playMode !== 'duel') {
      return timeUp
        ? 'The Blitz 2:00 clock expired'
        : 'No valid merges or slides remain on the board';
    }
    if (!oppPlayer) {
      return timeUp
        ? 'Your Blitz clock finished for this duel'
        : 'Your final duel score is recorded';
    }
    if (!duelFinished) {
      return `Waiting for ${oppPlayer.name} to finish (${oppPlayer.score.toLocaleString()} live)…`;
    }
    return `Final score vs ${oppPlayer.name}: ${score.toLocaleString()} to ${oppPlayer.score.toLocaleString()}`;
  })();

  return (
    <ModalWrapper isOpen={isOpen}>
      <div className="text-center">
        <div
          className="w-12 h-12 mx-auto mb-3 rounded-xl flex items-center justify-center"
          style={{
            backgroundColor: 'var(--surface-raised)',
            border: '1px solid var(--border-hairline)',
            color:
              playMode === 'duel'
                ? 'var(--text-secondary)'
                : 'var(--semantic-negative, #dc2626)',
          }}
        >
          {playMode === 'duel' && duelFinished && oppPlayer && score > oppPlayer.score ? (
            <Trophy size={16} strokeWidth={1.5} />
          ) : playMode === 'duel' ? (
            <Swords size={16} strokeWidth={1.5} />
          ) : (
            <AlertTriangle size={16} strokeWidth={1.5} />
          )}
        </div>

        <h3 className="text-2xl font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
          {duelHeadline}
        </h3>
        <p className="text-xs sm:text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
          {duelSubtitle}
        </p>

        {playMode === 'duel' && oppPlayer && (
          <div className="grid grid-cols-2 gap-2 mb-4 text-left">
            <div className="surface-card p-3 rounded-xl">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                You
              </span>
              <span
                className="block text-base font-semibold slashed-zero-nums mt-1"
                style={{ color: 'var(--text-primary)' }}
              >
                {score.toLocaleString()}
              </span>
            </div>
            <div className="surface-card p-3 rounded-xl text-right">
              <span
                className="block text-xs font-medium truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {oppPlayer.name}
              </span>
              <span
                className="block text-base font-semibold slashed-zero-nums mt-1"
                style={{ color: 'var(--text-primary)' }}
              >
                {oppPlayer.score.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 mb-5">
          <div className="surface-subtle p-3 rounded-xl text-left">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Final score
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {score.toLocaleString()}
            </span>
          </div>

          <div className="surface-soft-gradient p-3 rounded-xl text-left">
            <span className="text-xs" style={{ color: 'var(--accent)' }}>
              Best score
            </span>
            <span
              className="block text-xl font-semibold slashed-zero-nums mt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {bestScore.toLocaleString()}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl text-left flex items-center justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Peak tile</span>
            <span className="font-semibold slashed-zero-nums" style={{ color: 'var(--text-primary)' }}>
              {biggestTile}
            </span>
          </div>

          <div className="surface-subtle p-3 rounded-xl text-left flex items-center justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Time</span>
            <span
              className="font-mono font-semibold slashed-zero-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {formatDuration(timer)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {playMode === 'duel' ? (
            onDuelRematch && (
              <button
                type="button"
                onClick={handleRematch}
                disabled={!duelFinished || Boolean(oppPlayer?.left) || rematchBusy}
                className="w-full min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg font-medium whitespace-nowrap hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[opacity,transform] cursor-pointer flex items-center justify-center gap-2 text-sm"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                }}
              >
                <Swords size={14} strokeWidth={1.5} />
                <span>
                  {rematchBusy
                    ? 'Starting rematch…'
                    : oppPlayer?.left
                      ? 'Opponent Left'
                      : !duelFinished && oppPlayer
                        ? `Waiting for ${oppPlayer.name}…`
                        : `Rematch (Round ${(duelRoom?.round ?? 1) + 1})`}
                </span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onNewGame}
              className="w-full min-h-11 sm:min-h-0 h-11 sm:h-10 px-4 rounded-lg font-medium whitespace-nowrap hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] cursor-pointer flex items-center justify-center gap-2 text-sm"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              <Plus size={14} strokeWidth={1.5} />
              <span>Try Again</span>
            </button>
          )}

          {onOpenReplay && (
            <button
              type="button"
              onClick={onOpenReplay}
              className="surface-raised w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:opacity-85 transition-opacity cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-primary)' }}
            >
              <Film size={14} strokeWidth={1.5} />
              <span>Run Replay &amp; Mistake Review</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="surface-subtle min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-primary)' }}
            >
              {copied ? <Check size={14} strokeWidth={1.5} /> : <Share2 size={14} strokeWidth={1.5} />}
              <span>{copied ? 'Copied' : 'Share Score'}</span>
            </button>

            {onChallengeFriend && (
              <button
                type="button"
                onClick={handleDuel}
                className="surface-subtle min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--text-primary)' }}
              >
                {duelCopied ? <Check size={14} strokeWidth={1.5} /> : <Swords size={14} strokeWidth={1.5} />}
                <span>{duelCopied ? 'Link copied' : 'Challenge Friend'}</span>
              </button>
            )}
          </div>

          {canUndo && playMode !== 'duel' && (
            <button
              type="button"
              onClick={onUndo}
              className="surface-subtle w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw size={14} strokeWidth={1.5} />
              <span>Undo Last Move &amp; Continue</span>
            </button>
          )}

          {playMode === 'duel' && onExitDuel && (
            <button
              type="button"
              onClick={onExitDuel}
              className="surface-subtle w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Exit Duel &amp; Return Home</span>
            </button>
          )}

          {!isLoggedIn && onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="surface-subtle w-full min-h-11 sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg font-medium hover:bg-[var(--surface-raised)] transition-colors cursor-pointer flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--accent)' }}
            >
              <Mail size={14} strokeWidth={1.5} />
              <span>Sign in to save score globally</span>
            </button>
          )}
        </div>
      </div>
    </ModalWrapper>
  );
};
