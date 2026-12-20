import React from 'react';
import {
  Calendar,
  Grid2x2,
  Layers,
  Sigma,
  Zap,
  Swords,
  X,
  Timer,
  BrickWall,
  Clock,
  Footprints,
} from 'lucide-react';
import type {
  DuelChallenge,
  GridSize,
  PlayMode,
  ScorePopup,
  SpawnMode,
} from '../types/game';
import { getWinTarget } from '../utils/gameLogic';

interface HeaderProps {
  score: number;
  bestScore: number;
  moves: number;
  timer: number;
  blitzBonusSec?: number | null;
  scorePopups: ScorePopup[];
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  dailyDate: string;
  duel: DuelChallenge | null;
  showTimer?: boolean;
  showScorePopups?: boolean;
  onChangeGridSize: (size: GridSize) => void;
  onChangeSpawnMode: (mode: SpawnMode) => void;
  onToggleDaily: () => void;
  onChallengeFriend: () => void;
  onExitDuel?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  score,
  bestScore,
  moves,
  timer,
  blitzBonusSec = null,
  scorePopups,
  gridSize,
  spawnMode,
  playMode,
  dailyDate,
  duel,
  showTimer = true,
  showScorePopups = true,
  onChangeGridSize,
  onChangeSpawnMode,
  onToggleDaily,
  onChallengeFriend,
  onExitDuel,
}) => {
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isNewBest = score > 0 && score >= bestScore;
  const isDaily = playMode === 'daily';
  const isDuel = playMode === 'duel' && Boolean(duel);
  const isBlitz = spawnMode === 'blitz';
  const isBlitzDanger = isBlitz && timer <= 15 && timer > 0;
  const winTarget = getWinTarget(spawnMode);

  const modeLabel = isDaily
    ? 'Daily challenge'
    : isDuel
    ? 'Friend duel'
    : spawnMode === 'classic'
    ? 'Classic'
    : spawnMode === 'fibonacci'
    ? 'Fibonacci'
    : spawnMode === 'arcade'
    ? 'Arcade'
    : spawnMode === 'blitz'
    ? 'Blitz'
    : spawnMode === 'maze'
    ? 'Maze'
    : 'Modern';

  const duelDelta = duel ? score - duel.targetScore : 0;
  const duelProgress =
    duel && duel.targetScore > 0
      ? Math.min(100, Math.round((score / duel.targetScore) * 100))
      : 0;

  return (
    <header className="w-full mb-3 space-y-2.5">
      {/* Title + Score Counters */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight leading-none select-none"
              style={{ color: 'var(--text-primary)' }}
            >
              2048
            </h1>
            <span
              className="text-xs font-medium truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {gridSize}×{gridSize} {modeLabel}
            </span>
          </div>
          <p className="text-xs mt-1 truncate" style={{ color: 'var(--text-secondary)' }}>
            {isDaily
              ? `Daily seed ${dailyDate} · Target ${winTarget}`
              : isDuel && duel
              ? `Seed ${duel.seed}${duel.challengerName ? ` vs ${duel.challengerName}` : ''}`
              : isBlitz
              ? 'Countdown · 64+ merges add seconds'
              : `Join matching tiles to reach ${winTarget}`}
          </p>
        </div>

        {/* Score Boxes */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="surface-card relative flex flex-col items-end justify-center min-w-[84px] sm:min-w-[96px] px-3 py-2 rounded-xl">
            <span className="text-xs leading-none" style={{ color: 'var(--text-muted)' }}>
              Score
            </span>
            <span
              className="text-lg sm:text-xl font-semibold tabular-nums leading-tight mt-0.5"
              style={{ color: 'var(--text-primary)' }}
            >
              {score.toLocaleString()}
            </span>

            {showScorePopups &&
              scorePopups.map((popup) => (
                <span
                  key={popup.id}
                  className="absolute top-1.5 left-2.5 text-xs font-semibold tabular-nums pointer-events-none animate-score-float"
                  style={{ color: 'var(--accent)' }}
                >
                  +{popup.value}
                </span>
              ))}
          </div>

          <div
            className="surface-card relative flex flex-col items-end justify-center min-w-[84px] sm:min-w-[96px] px-3 py-2 rounded-xl"
            style={isNewBest ? { borderColor: 'var(--accent)' } : undefined}
            title="Best score for current mode"
          >
            <span
              className="text-xs leading-none"
              style={{ color: isNewBest ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              Best
            </span>
            <span
              className="text-lg sm:text-xl font-semibold tabular-nums leading-tight mt-0.5"
              style={{ color: 'var(--text-primary)' }}
            >
              {bestScore.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Live Friend Ghost Duel Strip */}
      {isDuel && duel && (
        <div className="surface-card px-3 py-2 rounded-xl text-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
              <Swords size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
              Ghost target:{' '}
              <span className="tabular-nums font-semibold">
                {duel.targetScore > 0 ? duel.targetScore.toLocaleString() : 'Beat your seed'}
              </span>
            </span>
            <div className="flex items-center gap-2">
              {duel.targetScore > 0 && (
                <span
                  className="font-medium tabular-nums"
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
                  className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title="Exit Duel Mode"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
          {duel.targetScore > 0 && (
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-raised)' }}>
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

      {/* Telemetry & Grid Size Row */}
      <div className="surface-card flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs sm:text-sm">
        <div className="flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
          <Footprints size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
          <span className="hidden sm:inline">Moves</span>
          <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {moves}
          </span>
        </div>

        {/* Grid Size Selector (4x4 / 5x5 / 6x6) */}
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
                onClick={() => onChangeGridSize(size)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-colors duration-150 ${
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

        {showTimer || isBlitz ? (
          <div className="relative flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
            <Clock
              size={14}
              strokeWidth={1.6}
              style={{
                color: isBlitzDanger ? '#e5484d' : 'var(--text-muted)',
              }}
            />
            <span className="hidden sm:inline">{isBlitz ? 'Left' : 'Time'}</span>
            <span
              className="font-mono font-medium tabular-nums"
              style={{
                color: isBlitzDanger ? '#e5484d' : 'var(--text-primary)',
              }}
            >
              {formatTime(timer)}
            </span>
            {blitzBonusSec !== null && (
              <span className="absolute -top-4 right-0 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 animate-score-float pointer-events-none">
                +{blitzBonusSec}s
              </span>
            )}
          </div>
        ) : (
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Timer off
          </span>
        )}
      </div>

      {/* Mode Selector Strip */}
      <div className="surface-raised grid grid-cols-4 gap-1 p-1 rounded-xl">
        {(
          [
            {
              id: 'progressive' as const,
              label: 'Modern',
              Icon: Grid2x2,
              title: 'Progressive spawns (128→+8, 256→+16...)',
            },
            {
              id: 'classic' as const,
              label: 'Classic',
              Icon: Layers,
              title: 'Classic 2048 rules: only 2 & 4 spawn',
            },
            {
              id: 'fibonacci' as const,
              label: 'Fib',
              Icon: Sigma,
              title: 'Fibonacci Mode: merge adjacent Fibonacci numbers toward 2584',
            },
            {
              id: 'arcade' as const,
              label: 'Arcade',
              Icon: Zap,
              title: 'Arcade Mode: Hammer/Swap/Freeze power-ups, 2× tiles & Frost hazards',
            },
            {
              id: 'blitz' as const,
              label: 'Blitz',
              Icon: Timer,
              title: 'Blitz Mode: 2:00 countdown where 64+ merges add seconds',
            },
            {
              id: 'maze' as const,
              label: 'Maze',
              Icon: BrickWall,
              title: 'Maze Mode: Navigate permanent stone wall obstacles inside the grid',
            },
          ] as const
        ).map(({ id, label, Icon, title }) => {
          const active = !isDaily && !isDuel && spawnMode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeSpawnMode(id)}
              className="flex items-center justify-center gap-1.5 h-8 px-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
              style={
                active
                  ? {
                      backgroundColor: 'var(--surface-card)',
                      color: 'var(--text-primary)',
                      boxShadow: 'var(--card-shadow)',
                      border: '1px solid var(--border-hairline)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
              title={title}
            >
              <Icon
                size={13}
                strokeWidth={1.6}
                className="shrink-0"
                style={active ? { color: 'var(--accent)' } : { color: 'var(--text-muted)' }}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onToggleDaily}
          className="flex items-center justify-center gap-1.5 h-8 px-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
          style={
            isDaily
              ? {
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                }
              : { color: 'var(--text-secondary)' }
          }
          title="Play today's seeded Daily Challenge board"
        >
          <Calendar size={13} strokeWidth={1.6} className="shrink-0" />
          <span className="truncate">Daily</span>
        </button>

        <button
          type="button"
          onClick={onChallengeFriend}
          className="flex items-center justify-center gap-1.5 h-8 px-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
          style={
            isDuel
              ? {
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-page)',
                }
              : { color: 'var(--text-secondary)' }
          }
          title="Start or copy a seeded Friend Ghost Duel URL"
        >
          <Swords size={13} strokeWidth={1.6} className="shrink-0" />
          <span className="truncate">Duel</span>
        </button>
      </div>
    </header>
  );
};
