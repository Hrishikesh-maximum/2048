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
} from 'lucide-react';
import type {
  DuelChallenge,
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
  duel: DuelChallenge | null;
  showScorePopups?: boolean;
  onModeMenuOpenChange?: (isOpen: boolean) => void;
  onChangeGridSize: (size: GridSize) => void;
  onChangeSpawnMode: (mode: SpawnMode) => void;
  onToggleDaily: () => void;
  onChallengeFriend: () => void;
  onExitDuel?: () => void;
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
  { id: 'arcade', label: 'Arcade', hint: 'Power-ups & 128+', preview: '⚡3', Icon: Zap },
  { id: 'blitz', label: 'Blitz', hint: '2:00 timed rush', preview: '2:00', Icon: Timer },
  { id: 'maze', label: 'Maze', hint: 'Stone wall blocks', preview: '🧱', Icon: BrickWall },
];

export const Header: React.FC<HeaderProps> = ({
  score,
  bestScore,
  scorePopups,
  gridSize,
  spawnMode,
  playMode,
  dailyDate,
  duel,
  showScorePopups = true,
  onModeMenuOpenChange,
  onChangeGridSize,
  onChangeSpawnMode,
  onToggleDaily,
  onChallengeFriend,
  onExitDuel,
}) => {
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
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

  const modeLabel = isDaily
    ? `Daily ${dailyDate.slice(5)}`
    : isDuel
    ? 'Duel'
    : MODE_OPTIONS.find((m) => m.id === spawnMode)?.label ?? 'Modern';

  const activeDescription = isDaily
    ? `Daily seed ${dailyDate} · Target ${winTarget}`
    : isDuel && duel
    ? `Seed ${duel.seed}${duel.challengerName ? ` vs ${duel.challengerName}` : ''}`
    : spawnMode === 'blitz'
    ? 'Countdown · 64+ merges add seconds'
    : `Join matching tiles to reach ${winTarget}`;

  const duelDelta = duel ? score - duel.targetScore : 0;
  const duelProgress =
    duel && duel.targetScore > 0
      ? Math.min(100, Math.round((score / duel.targetScore) * 100))
      : 0;

  return (
    <header className="w-full mb-2.5 space-y-2">
      {/* Primary Row: Title + Floating Mode/Grid Pill (Left) & Aligned Score Boxes (Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="relative min-w-0 flex-1 flex flex-col items-start">
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <h1
              className="text-2xl sm:text-[38px] font-bold tracking-tight leading-none select-none slashed-zero-nums"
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
              className="surface-pill icon-btn-group inline-flex items-center gap-1.5 h-10 sm:h-8 px-3 rounded-full text-xs font-medium max-w-[172px] sm:max-w-none hover:opacity-95 transition-[transform,box-shadow,opacity] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer"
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
                size={13}
                strokeWidth={1.8}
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
                className="surface-card fixed inset-x-0 bottom-0 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl sm:rounded-2xl sm:inset-x-auto sm:bottom-auto sm:pb-3.5 sm:absolute sm:left-0 sm:top-full sm:mt-1.5 [@media(orientation:landscape)_and_(max-height:540px)]:fixed [@media(orientation:landscape)_and_(max-height:540px)]:inset-x-4 [@media(orientation:landscape)_and_(max-height:540px)]:top-3 [@media(orientation:landscape)_and_(max-height:540px)]:bottom-auto [@media(orientation:landscape)_and_(max-height:540px)]:mt-0 [@media(orientation:landscape)_and_(max-height:540px)]:mx-auto [@media(orientation:landscape)_and_(max-height:540px)]:max-w-[420px] [@media(orientation:landscape)_and_(max-height:540px)]:max-h-[calc(100dvh-1.5rem)] z-50 sm:w-[348px] p-4 sm:p-3.5 animate-modal-card sm:animate-grow-menu max-h-[84dvh] overflow-y-auto"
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
                    <X size={18} />
                  </button>
                </div>

                {/* Board Size Segmented Switcher */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Board size
                  </span>
                  <div
                    className="surface-raised inline-flex items-center p-0.5 rounded-lg"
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
                          className={`px-3 sm:px-2.5 h-10 sm:h-7 rounded-md text-xs font-medium slashed-zero-nums whitespace-nowrap transition-colors duration-150 ${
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
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Game mode
                    </p>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Progress auto-saves per mode
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {MODE_OPTIONS.map(({ id, label, hint, preview, Icon }) => {
                      const active = !isDaily && !isDuel && spawnMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onChangeSpawnMode(id);
                            closeModeMenu(true);
                          }}
                          className="icon-btn-group flex items-start gap-2 p-2.5 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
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
                            className="icon-pop w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-raised)',
                              color: active ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            <Icon size={14} strokeWidth={1.7} />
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
                                  size={12}
                                  strokeWidth={2}
                                  className="shrink-0"
                                  style={{ color: 'var(--accent)' }}
                                />
                              ) : (
                                <span
                                  className="text-[11px] font-mono font-medium slashed-zero-nums shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {preview}
                                </span>
                              )}
                            </div>
                            <p
                              className="text-[11px] leading-tight truncate mt-0.5"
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
                      className="col-span-2 flex items-center justify-between gap-2 p-2.5 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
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
                          size={15}
                          strokeWidth={1.6}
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
                          <p className="text-[11px] leading-tight truncate" style={{ color: 'var(--text-muted)' }}>
                            Shared 4×4 seed for {dailyDate}
                          </p>
                        </div>
                      </div>
                      {isDaily && (
                        <Check size={13} strokeWidth={2} style={{ color: 'var(--accent)' }} />
                      )}
                    </button>
                  </div>

                  {/* Separate Seeded Multiplayer Duel Action */}
                  <div className="mt-3 pt-2.5" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        onChallengeFriend();
                        closeModeMenu(true);
                      }}
                      className="w-full flex items-center justify-between gap-2 p-2.5 sm:p-2 rounded-xl text-left transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-raised)]"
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
                          size={15}
                          strokeWidth={1.6}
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
                          <p className="text-[11px] leading-tight truncate" style={{ color: 'var(--text-muted)' }}>
                            Starts seeded race &amp; copies invite link
                          </p>
                        </div>
                      </div>
                      {isDuel && (
                        <Check size={13} strokeWidth={2} style={{ color: 'var(--accent)' }} />
                      )}
                    </button>
                  </div>
              </div>
            </>
          )}

          <p
            className={`text-xs mt-1.5 truncate max-w-full ${
              isDaily || isDuel || spawnMode === 'blitz' ? 'block' : 'hidden sm:block'
            }`}
            style={{ color: 'var(--text-muted)' }}
          >
            {activeDescription}
          </p>
        </div>

        {/* Score & Best Counters */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="surface-card relative flex flex-col items-end justify-center min-w-[68px] sm:min-w-[96px] px-2.5 sm:px-3 py-1.5 rounded-xl">
            <span className="text-[11px] font-medium leading-none" style={{ color: 'var(--text-muted)' }}>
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
            className="surface-card relative flex flex-col items-end justify-center min-w-[68px] sm:min-w-[96px] px-2.5 sm:px-3 py-1.5 rounded-xl transition-shadow duration-200"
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
              className="text-[11px] font-medium leading-none"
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

      {/* Live Friend Ghost Duel Strip (only shown during Duel mode) */}
      {isDuel && duel && (
        <div className="surface-soft-gradient px-3 py-2 rounded-xl text-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--text-primary)' }}
            >
              <Swords size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
              Ghost target:{' '}
              <span className="slashed-zero-nums font-semibold">
                {duel.targetScore > 0 ? duel.targetScore.toLocaleString() : 'Beat your seed'}
              </span>
            </span>
            <div className="flex items-center gap-2">
              {duel.targetScore > 0 && (
                <span
                  className="font-medium slashed-zero-nums whitespace-nowrap"
                  style={{
                    color: duelDelta >= 0 ? '#16a34a' : 'var(--accent)',
                  }}
                >
                  {duelDelta >= 0
                    ? `+${duelDelta.toLocaleString()} ahead`
                    : `${Math.abs(duelDelta).toLocaleString()} to go`}
                </span>
              )}
              {onExitDuel && (
                <button
                  type="button"
                  onClick={onExitDuel}
                  className="w-9 h-9 sm:w-6 sm:h-6 -my-1.5 inline-flex items-center justify-center rounded hover:bg-[var(--surface-raised)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title="Exit Duel Mode"
                  aria-label="Exit Duel Mode"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          {duel.targetScore > 0 && (
            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--surface-raised)' }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${duelProgress}%`,
                  backgroundColor: duelDelta >= 0 ? '#16a34a' : 'var(--accent)',
                }}
              />
            </div>
          )}
        </div>
      )}
    </header>
  );
};
