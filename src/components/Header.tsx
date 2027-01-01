import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Calendar,
  ChevronDown,
  Grid2x2,
  Layers,
  Sigma,
  Zap,
  Swords,
  X,
  Timer,
  BrickWall,
  Check,
  Copy,
  Flame,
  Trophy,
} from 'lucide-react';
import type {
  DuelChallenge,
  DuelRoomSnapshot,
  GridSize,
  PlayMode,
  ScorePopup,
  SpawnMode,
} from '../types/game';
import { getWinTarget } from '../utils/gameLogic';
import { isElementVisible } from '../utils/dialogA11y';

interface HeaderProps {
  score: number;
  bestScore: number;
  scorePopups: ScorePopup[];
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  dailyDate: string;
  dailyStreak?: number;
  duel: DuelChallenge | null;
  duelRoom?: DuelRoomSnapshot | null;
  duelPlayerId?: string;
  duelPlayerName?: string;
  duelMoves?: number;
  duelBiggestTile?: number;
  isPractice?: boolean;
  showScorePopups?: boolean;
  onModeMenuOpenChange?: (isOpen: boolean) => void;
  onChangeGridSize: (size: GridSize) => void;
  onChangeSpawnMode: (mode: SpawnMode) => void;
  onStartPracticeDrill?: (id: 'corner-1024' | 'escape-tight' | 'fibonacci-987') => void;
  onToggleDaily: () => void;
  onChallengeFriend: () => void;
  onQuickMatch?: () => void;
  onCopyDuelLink?: () => Promise<boolean> | void;
  onExitDuel?: () => void;
}

function formatUtcResetCountdown(nowMs: number): string {
  const d = new Date(nowMs);
  const nextUtcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const diffMin = Math.max(0, Math.floor((nextUtcMidnight - nowMs) / 60_000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m UTC`;
}

const MODE_OPTIONS: Array<{
  id: SpawnMode;
  label: string;
  hint: string;
  preview: string;
  Icon: React.FC<{
    size?: number;
    strokeWidth?: number;
    className?: string;
    style?: React.CSSProperties;
  }>;
}> = [
  { id: 'progressive', label: 'Modern', hint: 'Milestone spawns', preview: '128+', Icon: Grid2x2 },
  { id: 'classic', label: 'Classic', hint: '2 & 4 spawns only', preview: '2·4', Icon: Layers },
  { id: 'fibonacci', label: 'Fibonacci', hint: 'Sum pairs to 2584', preview: '1+2', Icon: Sigma },
  { id: 'arcade', label: 'Arcade', hint: 'Power-ups & 128+', preview: '3x', Icon: Zap },
  { id: 'blitz', label: 'Blitz', hint: '2:00 timed rush', preview: '2:00', Icon: Timer },
  { id: 'maze', label: 'Maze', hint: 'Stone wall blocks', preview: 'Walls', Icon: BrickWall },
];

const PRACTICE_DRILLS = [
  ['corner-1024', 'Corner 1024'],
  ['escape-tight', 'Escape Tight'],
  ['fibonacci-987', 'Fib 987'],
] as const;

export const Header: React.FC<HeaderProps> = ({
  score,
  bestScore,
  scorePopups,
  gridSize,
  spawnMode,
  playMode,
  dailyDate,
  dailyStreak = 0,
  duel,
  duelRoom = null,
  duelPlayerId,
  duelPlayerName,
  duelMoves = 0,
  duelBiggestTile = 2,
  isPractice = false,
  showScorePopups = true,
  onModeMenuOpenChange,
  onChangeGridSize,
  onChangeSpawnMode,
  onStartPracticeDrill,
  onToggleDaily,
  onChallengeFriend,
  onQuickMatch,
  onCopyDuelLink,
  onExitDuel,
}) => {
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [duelCopied, setDuelCopied] = useState(false);
  const modeButtonRef = useRef<HTMLButtonElement>(null);
  const modePanelRef = useRef<HTMLDivElement>(null);

  const openModeMenu = useCallback(() => {
    setIsModeMenuOpen(true);
    onModeMenuOpenChange?.(true);
  }, [onModeMenuOpenChange]);

  const closeModeMenu = useCallback(
    (restoreFocus = true) => {
      setIsModeMenuOpen(false);
      onModeMenuOpenChange?.(false);
      if (restoreFocus) {
        modeButtonRef.current?.focus();
      }
    },
    [onModeMenuOpenChange]
  );

  useEffect(() => {
    if (!isModeMenuOpen) return;

    const initialTarget =
      modePanelRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:not([disabled])') ??
      modePanelRef.current?.querySelector<HTMLButtonElement>('[role="group"] button:not([disabled])');
    initialTarget?.focus();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inButton = modeButtonRef.current?.contains(target);
      const inPanel = modePanelRef.current?.contains(target);
      if (!inButton && !inPanel) {
        closeModeMenu(true);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModeMenu(true);
        return;
      }
      if (e.key === 'Tab' && modePanelRef.current) {
        const focusables = Array.from(
          modePanelRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
        ).filter((el) => isElementVisible(el, modePanelRef.current));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !modePanelRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !modePanelRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isModeMenuOpen, closeModeMenu]);

  const isNewBest = score > 0 && score >= bestScore;
  const isDaily = playMode === 'daily';
  const isDuel = playMode === 'duel' && Boolean(duel);
  const winTarget = getWinTarget(spawnMode);

  const mePlayer =
    isDuel && duelRoom
      ? duelRoom.players.find((p) => p.id === duelPlayerId) ?? null
      : null;
  const oppPlayer =
    isDuel && duelRoom
      ? duelRoom.players.find((p) => p.id !== duelPlayerId) ?? null
      : null;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const needsOppHeartbeatTick = Boolean(
    isDuel && oppPlayer && !oppPlayer.finished && !oppPlayer.left
  );

  useEffect(() => {
    if (!needsOppHeartbeatTick && !isDaily) return;
    const immediateId = window.setTimeout(() => setNowMs(Date.now()), 0);
    const id = window.setInterval(
      () => setNowMs(Date.now()),
      needsOppHeartbeatTick ? 5000 : 60_000
    );
    return () => {
      window.clearTimeout(immediateId);
      window.clearInterval(id);
    };
  }, [needsOppHeartbeatTick, isDaily]);

  const oppIdle = Boolean(
    oppPlayer && !oppPlayer.finished && !oppPlayer.left && nowMs - oppPlayer.lastSeen > 15_000
  );

  const modeLabel = isPractice
    ? 'Practice'
    : isDaily
    ? `Daily ${dailyDate.slice(5)}`
    : isDuel
    ? `Duel R${duelRoom?.round ?? duel?.round ?? 1}`
    : MODE_OPTIONS.find((m) => m.id === spawnMode)?.label ?? 'Modern';

  const activeDescription = isPractice
    ? `Practice drill · Unranked (${MODE_OPTIONS.find((m) => m.id === spawnMode)?.label ?? 'Modern'})`
    : isDaily
    ? `${dailyStreak && dailyStreak > 0 ? `${dailyStreak}d streak · ` : ''}Seed ${dailyDate} · Resets in ${formatUtcResetCountdown(nowMs)}`
    : isDuel && duel
    ? `Round ${duelRoom?.round ?? duel.round ?? 1} · Seed ${duel.seed}${duel.challengerName ? ` vs ${duel.challengerName}` : ''}`
    : spawnMode === 'blitz'
    ? 'Countdown · 64+ merges add seconds'
    : `Join matching tiles to reach ${winTarget}`;

  const oppScore = oppPlayer ? oppPlayer.score : duel?.targetScore ?? 0;
  const duelDelta = duel ? score - oppScore : 0;
  const totalDuelScore = score + (oppPlayer ? oppPlayer.score : 0);
  const duelSharePct =
    oppPlayer && totalDuelScore > 0
      ? Math.max(8, Math.min(92, Math.round((score / totalDuelScore) * 100)))
      : 50;
  const duelFinished = Boolean(
    duelRoom && duelRoom.players.length >= 2 && duelRoom.status === 'finished'
  );
  const handleCopyDuel = async () => {
    const ok = await onCopyDuelLink?.();
    if (ok !== false) {
      setDuelCopied(true);
      setTimeout(() => setDuelCopied(false), 1800);
    }
  };

  return (
    <header className="w-full mb-2 space-y-2">
      {/* Primary Row: Title + Floating Mode/Grid Pill (Left) & Aligned Score Boxes (Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="relative min-w-0 flex-1 flex flex-col items-start">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <h1
              className="text-2xl sm:text-[36px] font-semibold leading-none select-none slashed-zero-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              2048
            </h1>

            {/* Floating Pill Trigger that Morphs/Grows Into the Mode Selector Menu */}
            <button
              ref={modeButtonRef}
              type="button"
              onClick={() => (isModeMenuOpen ? closeModeMenu(true) : openModeMenu())}
              aria-haspopup="dialog"
              aria-expanded={isModeMenuOpen}
              aria-label="Choose board size and game mode"
              className="surface-pill inline-flex items-center gap-2 h-10 sm:h-8 px-3 rounded-full text-xs font-medium max-w-[172px] sm:max-w-none hover:opacity-95 transition-[transform,opacity] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer"
              style={{
                color: 'var(--text-primary)',
                borderColor: isModeMenuOpen ? 'var(--accent)' : undefined,
              }}
            >
              <span className="slashed-zero-nums font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                {gridSize}×{gridSize}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="truncate">{modeLabel}</span>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                className={`shrink-0 transition-transform duration-200 ${
                  isModeMenuOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--text-muted)' }}
              />
            </button>
          </div>

          {isModeMenuOpen && (
            <>
              <div
                onClick={() => closeModeMenu(true)}
                className="fixed inset-0 z-40 sm:hidden animate-modal-backdrop"
                style={{ backgroundColor: 'var(--backdrop-scrim)' }}
                aria-hidden="true"
              />
              <div
                ref={modePanelRef}
                role="dialog"
                aria-label="Board size and mode selector"
                className="surface-card fixed inset-x-0 bottom-0 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl sm:rounded-2xl sm:inset-x-auto sm:bottom-auto sm:pb-4 sm:absolute sm:left-0 sm:top-full sm:mt-2 [@media(orientation:landscape)_and_(max-height:540px)]:fixed [@media(orientation:landscape)_and_(max-height:540px)]:inset-x-4 [@media(orientation:landscape)_and_(max-height:540px)]:top-3 [@media(orientation:landscape)_and_(max-height:540px)]:bottom-auto [@media(orientation:landscape)_and_(max-height:540px)]:mt-0 [@media(orientation:landscape)_and_(max-height:540px)]:mx-auto [@media(orientation:landscape)_and_(max-height:540px)]:max-w-[420px] [@media(orientation:landscape)_and_(max-height:540px)]:max-h-[calc(100dvh-1.5rem)] z-50 sm:w-[348px] p-4 animate-modal-card sm:animate-grow-menu max-h-[84dvh] overflow-y-auto"
                style={{ boxShadow: 'var(--modal-shadow)' }}
              >
                <div className="flex items-center justify-between gap-2 mb-3 sm:hidden">
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Choose grid &amp; mode
                  </span>
                  <button
                    type="button"
                    onClick={() => closeModeMenu(true)}
                    className="w-11 h-11 -mr-2 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Close board selector"
                  >
                    <X size={16} strokeWidth={1.5} />
                  </button>
                </div>

                {/* Board Size Segmented Switcher */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Board size
                  </span>
                  <div
                    className="surface-raised inline-flex items-center p-1 rounded-lg"
                    role="group"
                    aria-label="Board size"
                  >
                    {([4, 5, 6] as GridSize[]).map((size) => {
                      const isActive = gridSize === size && !isDaily;
                      const disabled = isDaily && size !== 4;
                      return (
                        <button
                          key={size}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            onChangeGridSize(size);
                            closeModeMenu(true);
                          }}
                          className={`px-3 h-10 sm:h-7 rounded-md text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 ${
                            disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                          }`}
                          style={
                            isActive
                              ? {
                                  backgroundColor: 'var(--text-primary)',
                                  color: 'var(--bg-page)',
                                }
                              : { color: 'var(--text-secondary)' }
                          }
                          aria-pressed={isActive}
                          title={disabled ? 'Daily Challenge uses 4×4' : `Switch to ${size}×${size} grid`}
                        >
                          {size}×{size}
                        </button>
                      );
                    })}
                  </div>
                </div>

                  {/* Game Mode Grid */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Game mode
                    </p>
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Auto-saves per mode
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {MODE_OPTIONS.map(({ id, label, hint, preview, Icon }) => {
                      const active = !isPractice && !isDaily && !isDuel && spawnMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onChangeSpawnMode(id);
                            closeModeMenu(true);
                          }}
                          className="flex items-start gap-2 p-3 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
                          style={
                            active
                              ? {
                                  background: 'var(--soft-gradient)',
                                  border: '1px solid var(--accent)',
                                }
                              : {
                                  backgroundColor: 'var(--surface-subtle)',
                                  border: '1px solid var(--border-hairline)',
                                }
                          }
                        >
                          <span
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-raised)',
                              color: active ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            <Icon size={14} strokeWidth={1.5} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className="text-xs font-semibold truncate whitespace-nowrap"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {label}
                              </span>
                              {active ? (
                                <Check
                                  size={14}
                                  strokeWidth={1.5}
                                  className="shrink-0"
                                  style={{ color: 'var(--accent)' }}
                                />
                              ) : (
                                <span
                                  className="text-xs font-mono font-medium slashed-zero-nums shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {preview}
                                </span>
                              )}
                            </div>
                            <p
                              className="text-xs leading-tight truncate mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {hint}
                            </p>
                          </div>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        onToggleDaily();
                        closeModeMenu(true);
                      }}
                      className="col-span-2 flex items-center justify-between gap-2 p-3 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
                      style={
                        isDaily
                          ? {
                              backgroundColor: 'var(--surface-raised)',
                              border: '1px solid var(--accent)',
                            }
                          : {
                              backgroundColor: 'var(--surface-subtle)',
                              border: '1px solid var(--border-hairline)',
                            }
                      }
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Calendar
                          size={16}
                          strokeWidth={1.5}
                          className="shrink-0"
                          style={{ color: isDaily ? 'var(--accent)' : 'var(--text-muted)' }}
                        />
                        <div className="min-w-0">
                          <span
                            className="text-xs font-semibold block truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Daily Challenge
                          </span>
                          <p className="text-xs leading-tight truncate" style={{ color: 'var(--text-muted)' }}>
                            Shared 4×4 seed for {dailyDate}
                          </p>
                        </div>
                      </div>
                      {isDaily && (
                        <Check size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                      )}
                    </button>
                  </div>

                  {onStartPracticeDrill && (
                    <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                          Practice drills
                        </span>
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Unranked
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {PRACTICE_DRILLS.map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              onStartPracticeDrill(id);
                              closeModeMenu(true);
                            }}
                            className="surface-subtle px-2 py-2 sm:py-1 rounded-xl text-xs font-medium text-center truncate transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Separate Seeded Multiplayer Duel Action */}
                  <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        onChallengeFriend();
                        closeModeMenu(true);
                      }}
                      className="w-full flex items-center justify-between gap-2 p-3 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
                      style={
                        isDuel
                          ? {
                              backgroundColor: 'var(--surface-raised)',
                              border: '1px solid var(--accent)',
                            }
                          : {
                              backgroundColor: 'var(--surface-subtle)',
                              border: '1px solid var(--border-hairline)',
                            }
                      }
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Swords
                          size={16}
                          strokeWidth={1.5}
                          className="shrink-0"
                          style={{ color: isDuel ? 'var(--accent)' : 'var(--text-muted)' }}
                        />
                        <div className="min-w-0">
                          <span
                            className="text-xs font-semibold block truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            Friend Duel
                          </span>
                          <p className="text-xs leading-tight truncate" style={{ color: 'var(--text-muted)' }}>
                            Starts seeded race &amp; copies invite link
                          </p>
                        </div>
                      </div>
                      {isDuel && (
                        <Check size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                      )}
                    </button>

                    {onQuickMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          onQuickMatch();
                          closeModeMenu(true);
                        }}
                        className="mt-2 w-full flex items-center justify-between gap-2 p-3 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Zap
                            size={16}
                            strokeWidth={1.5}
                            className="shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          />
                          <div className="min-w-0">
                            <span
                              className="text-xs font-semibold block truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              Quick Match
                            </span>
                            <p
                              className="text-xs leading-tight truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              Auto-pair into a {gridSize}×{gridSize} Duel room
                            </p>
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
              </div>
            </>
          )}

          <p
            className={`text-xs mt-1 truncate max-w-full ${
              isPractice || isDaily || isDuel || spawnMode === 'blitz' ? 'flex items-center gap-1' : 'hidden sm:block'
            }`}
            style={{ color: 'var(--text-muted)' }}
          >
            {isDaily && dailyStreak > 0 && (
              <Flame size={14} strokeWidth={1.5} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
            )}
            <span className="truncate">{activeDescription}</span>
          </p>
        </div>

        {/* Score & Best Counters */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="surface-card relative flex flex-col items-end justify-center min-w-[72px] sm:min-w-[96px] px-3 py-1 rounded-xl">
            <span className="text-xs font-medium leading-none" style={{ color: 'var(--text-muted)' }}>
              Score
            </span>
            <span
              className="text-base sm:text-lg font-semibold slashed-zero-nums leading-tight mt-0.5"
              style={{ color: 'var(--text-primary)' }}
            >
              {score.toLocaleString()}
            </span>

            {showScorePopups &&
              scorePopups.map((popup) => (
                <span
                  key={popup.id}
                  className="absolute top-1 left-2 text-xs font-semibold slashed-zero-nums pointer-events-none animate-score-float"
                  style={{ color: 'var(--accent)' }}
                >
                  +{popup.value}
                </span>
              ))}
          </div>

          <div
            className="surface-card relative flex flex-col items-end justify-center min-w-[72px] sm:min-w-[96px] px-3 py-1 rounded-xl"
            style={
              isNewBest
                ? {
                    borderColor: 'var(--accent)',
                    boxShadow: 'var(--shadow-colored)',
                    background: 'var(--soft-gradient)',
                  }
                : undefined
            }
            title="Best score for current mode"
          >
            <span
              className="text-xs font-medium leading-none"
              style={{ color: isNewBest ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              Best
            </span>
            <span
              className="text-base sm:text-lg font-semibold slashed-zero-nums leading-tight mt-0.5"
              style={{ color: 'var(--text-primary)' }}
            >
              {bestScore.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Live 2-Player Duel Scoreboard Card (only shown during Duel mode) */}
      {isDuel && duel && (
        <div
          data-testid="duel-scoreboard"
          className="surface-soft-gradient px-3 py-2 rounded-xl text-xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-2 font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              <Swords size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
              <span>2-Player Duel · R{duelRoom?.round ?? duel.round ?? 1}</span>
              <span
                className="font-mono text-xs font-medium px-2 py-0.5 rounded-md"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text-muted)',
                }}
              >
                {duel.seed}
              </span>
            </span>

            <div className="flex items-center gap-1">
              {onCopyDuelLink && (
                <button
                  type="button"
                  onClick={() => void handleCopyDuel()}
                  className="h-7 px-2 inline-flex items-center gap-1 rounded-md text-xs font-medium hover:bg-[var(--surface-raised)] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  title="Copy Duel invite link"
                >
                  {duelCopied ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
                  <span>{duelCopied ? 'Copied' : 'Invite'}</span>
                </button>
              )}
              {onExitDuel && (
                <button
                  type="button"
                  onClick={onExitDuel}
                  className="w-8 h-8 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded-md hover:bg-[var(--surface-raised)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title="Exit Duel Mode"
                  aria-label="Exit Duel Mode"
                >
                  <X size={14} strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2">
            {/* Left: You */}
            <div
              className="surface-card px-3 py-2 rounded-lg min-w-0"
              style={{
                borderColor:
                  oppPlayer && duelDelta > 0
                    ? 'color-mix(in srgb, var(--semantic-positive) 45%, transparent)'
                    : undefined,
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="font-semibold truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {mePlayer?.name || duelPlayerName || 'You'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {(mePlayer?.wins ?? 0) > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded-md text-xs font-semibold slashed-zero-nums"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        color: 'var(--accent)',
                      }}
                    >
                      W:{mePlayer?.wins}
                    </span>
                  )}
                  {duelFinished && duelDelta > 0 && (
                    <Trophy
                      size={14}
                      strokeWidth={1.5}
                      className="shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  )}
                </div>
              </div>
              <div
                className="text-base sm:text-lg font-semibold slashed-zero-nums leading-tight mt-0.5"
                style={{ color: 'var(--text-primary)' }}
              >
                {score.toLocaleString()}
              </div>
              <div
                className="text-xs slashed-zero-nums truncate mt-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Tile {duelBiggestTile} · {duelMoves}m ·{' '}
                {mePlayer?.finished ? 'Done' : oppPlayer ? 'Live' : 'Ready'}
              </div>
            </div>

            {/* Center: Vs + Lead / Status */}
            <div className="flex flex-col items-center justify-center px-1 text-center shrink-0">
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                Vs
              </span>
              {!oppPlayer ? (
                <span
                  className="mt-1 px-2 py-0.5 rounded-lg text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--surface-raised)',
                    color: 'var(--accent)',
                  }}
                >
                  Waiting 1/2
                </span>
              ) : duelFinished ? (
                <span
                  className="mt-1 px-2 py-0.5 rounded-lg text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor:
                      duelDelta > 0
                        ? 'color-mix(in srgb, var(--semantic-positive) 14%, transparent)'
                        : duelDelta < 0
                          ? 'var(--accent-soft)'
                          : 'var(--surface-raised)',
                    color:
                      duelDelta > 0
                        ? 'var(--semantic-positive)'
                        : duelDelta < 0
                          ? 'var(--accent)'
                          : 'var(--text-primary)',
                  }}
                >
                  {duelDelta > 0 ? 'You Won' : duelDelta < 0 ? 'Opp Won' : 'Draw'}
                </span>
              ) : (
                <span
                  className="mt-1 font-semibold slashed-zero-nums whitespace-nowrap text-xs"
                  style={{
                    color:
                      duelDelta > 0
                        ? 'var(--semantic-positive)'
                        : duelDelta < 0
                          ? 'var(--accent)'
                          : 'var(--text-muted)',
                  }}
                >
                  {duelDelta > 0
                    ? `+${duelDelta.toLocaleString()}`
                    : duelDelta < 0
                      ? `-${Math.abs(duelDelta).toLocaleString()}`
                      : 'Tied'}
                </span>
              )}
            </div>

            {/* Right: Opponent */}
            <div
              className="surface-card px-3 py-2 rounded-lg min-w-0 text-right"
              style={{
                borderColor:
                  oppPlayer && duelDelta < 0 ? 'var(--accent)' : undefined,
              }}
            >
              <div className="flex items-center justify-end gap-1">
                <div className="flex items-center gap-1 shrink-0">
                  {duelFinished && duelDelta < 0 && (
                    <Trophy
                      size={14}
                      strokeWidth={1.5}
                      className="shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  )}
                  {(oppPlayer?.wins ?? 0) > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded-md text-xs font-semibold slashed-zero-nums"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        color: 'var(--accent)',
                      }}
                    >
                      W:{oppPlayer?.wins}
                    </span>
                  )}
                </div>
                <span
                  className="font-semibold truncate"
                  style={{ color: oppPlayer ? 'var(--text-primary)' : 'var(--text-muted)' }}
                >
                  {oppPlayer?.name || duel.challengerName || 'Opponent'}
                </span>
              </div>
              <div
                className="text-base sm:text-lg font-semibold slashed-zero-nums leading-tight mt-0.5"
                style={{ color: oppPlayer ? 'var(--text-primary)' : 'var(--text-muted)' }}
              >
                {oppPlayer ? oppPlayer.score.toLocaleString() : '—'}
              </div>
              <div
                className="text-xs slashed-zero-nums truncate mt-0.5"
                style={{ color: oppIdle ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                {oppPlayer
                  ? `Tile ${oppPlayer.biggestTile} · ${oppPlayer.moves}m · ${
                      oppPlayer.left
                        ? 'Left'
                        : oppPlayer.finished
                          ? 'Done'
                          : oppIdle
                            ? 'Idle…'
                            : 'Live'
                    }`
                  : 'Waiting to join…'}
              </div>
            </div>
          </div>

          {oppPlayer && (
            <div
              className="w-full h-1 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--surface-raised)' }}
            >
              <div
                className="w-full h-full origin-left transition-transform duration-300"
                style={{
                  transform: `scaleX(${duelSharePct / 100})`,
                  backgroundColor:
                    duelDelta >= 0 ? 'var(--semantic-positive)' : 'var(--accent)',
                }}
              />
            </div>
          )}
        </div>
      )}
    </header>
  );
};
