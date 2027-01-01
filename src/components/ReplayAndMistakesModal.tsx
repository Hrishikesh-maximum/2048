import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Film,
  BrainCircuit,
  ArrowUpRight,
  Snowflake,
  BrickWall,
} from 'lucide-react';
import type {
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  MistakeFinding,
  ReplayEvent,
  SpawnMode,
} from '../types/game';
import type { ThemeDefinition, TileFont, TileShape, TileSkin } from '../types/settings';
import { reconstructReplayFrames } from '../utils/replayFrames';
import { analyzeTopMistakes } from '../utils/replayAndAnalysis';
import { analyzeTopMistakesAsync } from '../utils/aiWorkerClient';
import {
  getBoardShapeClass,
  getTileFontClass,
  getTileShapeClass,
  getTileStyle,
} from '../utils/tileColors';
import { formatTileDisplay } from '../utils/tileSkins';
import { useDialogA11y } from '../utils/dialogA11y';
import { useScrolledPast, useSwipeBack, useSwipeTabs } from '../hooks/useUiGestures';
import { SkeletonLeaderboardRows } from './Skeleton';

const EMPTY_BLOCKED_CELLS: GridCell[] = [];

interface MistakeAnalysisState {
  initialTiles: CompactTileSnapshot[];
  replayEvents: ReplayEvent[];
  gridSize: GridSize;
  spawnMode: SpawnMode;
  blockedCells: GridCell[];
  initialScore: number;
  truncatedMoves: number;
  findings: MistakeFinding[];
}

interface ReplayAndMistakesModalProps {
  isOpen: boolean;
  initialTab?: 'replay' | 'mistakes';
  customTitle?: string;
  onClose: () => void;
  initialTiles: CompactTileSnapshot[];
  initialScore?: number;
  truncatedMoves?: number;
  replayEvents: ReplayEvent[];
  gridSize: GridSize;
  spawnMode: SpawnMode;
  blockedCells?: GridCell[];
  activeTheme: ThemeDefinition;
  tileShape: TileShape;
  tileFont: TileFont;
  tileSkin: TileSkin;
  highContrast: boolean;
}

export const ReplayAndMistakesModal: React.FC<ReplayAndMistakesModalProps> = ({
  isOpen,
  initialTab = 'replay',
  customTitle,
  onClose,
  initialTiles,
  initialScore = 0,
  truncatedMoves = 0,
  replayEvents,
  gridSize,
  spawnMode,
  blockedCells = EMPTY_BLOCKED_CELLS,
  activeTheme,
  tileShape,
  tileFont,
  tileSkin,
  highContrast,
}) => {
  const [tab, setTab] = useState<'replay' | 'mistakes'>(initialTab);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 4 | 8>(2);
  const [inspectedMistake, setInspectedMistake] = useState<MistakeFinding | null>(null);
  const [mistakeAnalysis, setMistakeAnalysis] = useState<MistakeAnalysisState | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const replayTabRef = useRef<HTMLButtonElement>(null);
  const mistakesTabRef = useRef<HTMLButtonElement>(null);
  const isScrolled = useScrolledPast(10, bodyRef);

  useDialogA11y(isOpen, dialogRef);

  const tabSwipeHandlers = useSwipeTabs({
    tabs: ['replay', 'mistakes'] as const,
    activeTab: tab,
    onSelectTab: (nextTab) => {
      if (nextTab === 'mistakes') setIsPlaying(false);
      setTab(nextTab);
    },
    enabled: isOpen,
  });

  useSwipeBack({
    enabled: isOpen,
    onBack: onClose,
    hasPreviousTab: tab === 'mistakes',
    containerRef: dialogRef,
  });

  const frames = useMemo(() => {
    if (!isOpen) return [];
    return reconstructReplayFrames(
      initialTiles,
      replayEvents,
      gridSize,
      spawnMode,
      blockedCells,
      initialScore,
      truncatedMoves
    );
  }, [isOpen, initialTiles, replayEvents, gridSize, spawnMode, blockedCells, initialScore, truncatedMoves]);

  const hasWorkerRuntime = typeof Worker !== 'undefined';

  const hasCurrentAnalysis =
    mistakeAnalysis !== null &&
    mistakeAnalysis.initialTiles === initialTiles &&
    mistakeAnalysis.replayEvents === replayEvents &&
    mistakeAnalysis.gridSize === gridSize &&
    mistakeAnalysis.spawnMode === spawnMode &&
    mistakeAnalysis.blockedCells === blockedCells &&
    mistakeAnalysis.initialScore === initialScore &&
    mistakeAnalysis.truncatedMoves === truncatedMoves;

  const syncFallbackMistakes = useMemo(() => {
    if (!isOpen || tab !== 'mistakes' || hasWorkerRuntime) return null;
    return analyzeTopMistakes(
      initialTiles,
      replayEvents,
      gridSize,
      spawnMode,
      3,
      blockedCells,
      initialScore,
      truncatedMoves
    );
  }, [
    isOpen,
    tab,
    hasWorkerRuntime,
    initialTiles,
    replayEvents,
    gridSize,
    spawnMode,
    blockedCells,
    initialScore,
    truncatedMoves,
  ]);

  useEffect(() => {
    if (!isOpen || tab !== 'mistakes' || !hasWorkerRuntime) return;
    if (hasCurrentAnalysis) return;

    const controller = new AbortController();
    const checkpoint =
      initialScore > 0 || truncatedMoves > 0
        ? { initialScore, truncatedMoves }
        : undefined;
    analyzeTopMistakesAsync(
      initialTiles,
      replayEvents,
      gridSize,
      spawnMode,
      3,
      blockedCells,
      controller.signal,
      checkpoint
    ).then((findings) => {
      if (controller.signal.aborted) return;
      setMistakeAnalysis({
        initialTiles,
        replayEvents,
        gridSize,
        spawnMode,
        blockedCells,
        initialScore,
        truncatedMoves,
        findings,
      });
    });

    return () => controller.abort();
  }, [
    isOpen,
    tab,
    hasWorkerRuntime,
    hasCurrentAnalysis,
    initialTiles,
    replayEvents,
    gridSize,
    spawnMode,
    blockedCells,
    initialScore,
    truncatedMoves,
  ]);

  const isAnalyzingMistakes = tab === 'mistakes' && hasWorkerRuntime && !hasCurrentAnalysis;
  const mistakes = syncFallbackMistakes ?? (hasCurrentAnalysis ? mistakeAnalysis.findings : []);

  const maxFrameIdx = Math.max(0, frames.length - 1);
  const safeFrameIndex = Math.min(frameIndex, maxFrameIdx);

  const moveAnalytics = useMemo(() => {
    const counts: Record<Direction, number> = {
      UP: 0,
      DOWN: 0,
      LEFT: 0,
      RIGHT: 0,
    };
    const scores: number[] = [initialScore];
    for (let i = 0; i < replayEvents.length; i++) {
      const evt = replayEvents[i];
      scores.push(evt.scoreAfter);
      if (evt.kind === 'move') {
        counts[evt.dir] += 1;
      }
    }

    const totalMoves = counts.UP + counts.DOWN + counts.LEFT + counts.RIGHT;
    const directions: Array<{
      dir: Direction;
      symbol: string;
      label: string;
      count: number;
      pct: number;
    }> = [
      {
        dir: 'UP',
        symbol: '↑',
        label: 'Up',
        count: counts.UP,
        pct: totalMoves > 0 ? Math.round((counts.UP / totalMoves) * 100) : 0,
      },
      {
        dir: 'DOWN',
        symbol: '↓',
        label: 'Down',
        count: counts.DOWN,
        pct: totalMoves > 0 ? Math.round((counts.DOWN / totalMoves) * 100) : 0,
      },
      {
        dir: 'LEFT',
        symbol: '←',
        label: 'Left',
        count: counts.LEFT,
        pct: totalMoves > 0 ? Math.round((counts.LEFT / totalMoves) * 100) : 0,
      },
      {
        dir: 'RIGHT',
        symbol: '→',
        label: 'Right',
        count: counts.RIGHT,
        pct: totalMoves > 0 ? Math.round((counts.RIGHT / totalMoves) * 100) : 0,
      },
    ];

    const svgWidth = 240;
    const svgHeight = 44;
    const padX = 6;
    const padY = 6;
    const innerW = svgWidth - padX * 2;
    const innerH = svgHeight - padY * 2;

    let minScore = scores[0] ?? 0;
    let maxScore = scores[0] ?? 0;
    for (let i = 1; i < scores.length; i++) {
      if (scores[i] < minScore) minScore = scores[i];
      if (scores[i] > maxScore) maxScore = scores[i];
    }

    const startScore = scores[0] ?? 0;
    const finalScore = scores[scores.length - 1] ?? 0;
    const span = maxScore - minScore;

    const points =
      scores.length >= 2
        ? scores.map((score, idx) => {
            const x = padX + (idx / (scores.length - 1)) * innerW;
            const y =
              span === 0
                ? maxScore === 0
                  ? svgHeight - padY
                  : padY + innerH / 2
                : padY + (1 - (score - minScore) / span) * innerH;
            return { x, y };
          })
        : [
            { x: padX, y: svgHeight - padY },
            { x: svgWidth - padX, y: svgHeight - padY },
          ];

    const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const baselineY = svgHeight - padY;
    const areaPoints = `${padX.toFixed(1)},${baselineY.toFixed(1)} ${polylinePoints} ${(svgWidth - padX).toFixed(1)},${baselineY.toFixed(1)}`;

    return {
      totalMoves,
      directions,
      startScore,
      finalScore,
      maxScore,
      hasSeries: replayEvents.length > 0,
      svgWidth,
      svgHeight,
      baselineY,
      padX,
      points,
      polylinePoints,
      areaPoints,
    };
  }, [initialScore, replayEvents]);

  useEffect(() => {
    if (!isOpen || tab !== 'replay') return;
    const handleReplayKeys = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('[role="tablist"]')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setInspectedMistake(null);
        setFrameIndex((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setInspectedMistake(null);
        setFrameIndex((p) => Math.min(maxFrameIdx, p + 1));
      } else if (e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT') return;
        e.preventDefault();
        if (maxFrameIdx === 0) return;
        setInspectedMistake(null);
        if (safeFrameIndex >= maxFrameIdx) setFrameIndex(0);
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', handleReplayKeys);
    return () => window.removeEventListener('keydown', handleReplayKeys);
  }, [isOpen, tab, maxFrameIdx, safeFrameIndex]);

  useEffect(() => {
    if (!isOpen || !isPlaying || maxFrameIdx === 0) return;

    const delayMs = Math.round(600 / speedMultiplier);
    const id = setTimeout(() => {
      if (safeFrameIndex >= maxFrameIdx) {
        setIsPlaying(false);
      } else {
        setFrameIndex(safeFrameIndex + 1);
      }
    }, delayMs);

    return () => clearTimeout(id);
  }, [isOpen, isPlaying, safeFrameIndex, maxFrameIdx, speedMultiplier]);

  if (!isOpen) return null;

  const currentFrame = frames[safeFrameIndex] ?? frames[0];
  const activeSparkPoint = moveAnalytics.hasSeries
    ? moveAnalytics.points[Math.min(safeFrameIndex, moveAnalytics.points.length - 1)] ?? null
    : null;
  const boardRadius = getBoardShapeClass(tileShape);
  const cellRadius = getTileShapeClass(tileShape, gridSize);
  const fontClass = getTileFontClass(tileFont);

  const renderTileCell = (r: number, c: number) => {
    const isWall = blockedCells.some((w) => w.row === r && w.col === c);
    if (isWall) {
      return (
        <div
          key={`wall-${r}-${c}`}
          className={`aspect-square ${cellRadius} flex items-center justify-center`}
          style={{
            backgroundColor: activeTheme.isDark
              ? 'rgba(15, 23, 42, 0.85)'
              : 'rgba(68, 64, 60, 0.82)',
            color: activeTheme.isDark
              ? 'rgba(148, 163, 184, 0.7)'
              : 'rgba(231, 229, 228, 0.75)',
          }}
        >
          <BrickWall size={14} strokeWidth={1.5} />
        </div>
      );
    }

    const tile = currentFrame?.tiles.find((t) => t.row === r && t.col === c);
    if (!tile) {
      return (
        <div
          key={`empty-${r}-${c}`}
          className={`aspect-square ${cellRadius}`}
          style={{ backgroundColor: activeTheme.cellBg }}
        />
      );
    }

    const style = getTileStyle(
      tile.value,
      activeTheme.isDark,
      gridSize,
      activeTheme.id,
      highContrast,
      tileSkin === 'numbers' && spawnMode === 'fibonacci' ? 'fibonacci' : spawnMode
    );
    const display = formatTileDisplay(tile.value, tileSkin, spawnMode);
    const fontSize =
      gridSize === 6
        ? display.main.length >= 5
          ? 'text-[10px]'
          : 'text-[11px]'
        : display.main.length >= 5
        ? 'text-[11px]'
        : 'text-xs sm:text-sm';

    return (
      <div
        key={`tile-${r}-${c}`}
        className={`relative aspect-square ${cellRadius} ${fontClass} ${fontSize} flex items-center justify-center font-bold slashed-zero-nums select-none`}
        style={{
          background: style.background,
          color: style.color,
          border: tile.isNew ? `2px solid ${activeTheme.accentFrom}` : style.border,
          boxShadow: tile.frozen ? 'inset 0 0 0 2px #38bdf8' : undefined,
        }}
      >
        <span>{display.main}</span>
        {tile.isNew && (
          <span
            className="absolute bottom-0.5 right-0.5 px-1 rounded text-[10px] font-bold leading-none"
            style={{ backgroundColor: activeTheme.accentFrom, color: activeTheme.isDark ? '#0f172a' : '#ffffff' }}
            title="Newly spawned tile"
          >
            +
          </span>
        )}
        {tile.frozen && (
          <Snowflake size={10} strokeWidth={1.5} className="absolute top-0.5 right-0.5 text-sky-300" />
        )}
        {tile.multiplier === 2 && (
          <span className="absolute top-0.5 left-0.5 text-[10px] font-bold px-1 rounded bg-amber-300 text-stone-950 leading-none">
            2×
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-modal-backdrop"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-md rounded-2xl p-4 sm:p-6 animate-modal-card max-h-[90dvh] flex flex-col"
        style={{ boxShadow: 'var(--modal-shadow)' }}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between transition-[color,opacity] duration-200 ${
            isScrolled ? 'pb-2 mb-2' : 'pb-3 mb-3'
          }`}
          style={{ borderBottom: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {tab === 'replay' ? (
                <Film size={16} strokeWidth={1.5} />
              ) : (
                <BrainCircuit size={16} strokeWidth={1.5} />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                {customTitle || 'Run Replay & AI Review'}
              </h3>
              {!isScrolled && (
                <p className="text-xs slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                  {replayEvents.length} actions · {gridSize}×{gridSize} {spawnMode}
                </p>
              )}
            </div>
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

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Replay views"
          onKeyDown={(e) => {
            const switchTo = (nextTab: 'replay' | 'mistakes') => {
              if (nextTab === 'mistakes') setIsPlaying(false);
              setTab(nextTab);
              (nextTab === 'replay' ? replayTabRef : mistakesTabRef).current?.focus();
            };
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              e.stopPropagation();
              switchTo(tab === 'replay' ? 'mistakes' : 'replay');
            } else if (e.key === 'Home') {
              e.preventDefault();
              e.stopPropagation();
              switchTo('replay');
            } else if (e.key === 'End') {
              e.preventDefault();
              e.stopPropagation();
              switchTo('mistakes');
            }
          }}
          className="surface-raised grid grid-cols-2 gap-1 p-1 rounded-lg mb-3"
        >
          <button
            ref={replayTabRef}
            id="replay-tab-replay"
            type="button"
            role="tab"
            aria-selected={tab === 'replay'}
            aria-controls="replay-panel-replay"
            tabIndex={tab === 'replay' ? 0 : -1}
            onClick={() => setTab('replay')}
            className="flex items-center justify-center gap-2 min-h-11 sm:min-h-0 sm:h-8 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={
              tab === 'replay'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            <Film size={14} strokeWidth={1.5} />
            <span>Match Replay</span>
          </button>
          <button
            ref={mistakesTabRef}
            id="replay-tab-mistakes"
            type="button"
            role="tab"
            aria-selected={tab === 'mistakes'}
            aria-controls="replay-panel-mistakes"
            tabIndex={tab === 'mistakes' ? 0 : -1}
            onClick={() => {
              setIsPlaying(false);
              setTab('mistakes');
            }}
            className="flex items-center justify-center gap-2 min-h-11 sm:min-h-0 sm:h-8 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={
              tab === 'mistakes'
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            <BrainCircuit size={14} strokeWidth={1.5} />
            <span>
              {syncFallbackMistakes !== null || hasCurrentAnalysis
                ? `Mistake Review (${mistakes.length})`
                : 'Mistake Review'}
            </span>
          </button>
        </div>

        {tab === 'replay' ? (
          <div
            ref={bodyRef}
            {...tabSwipeHandlers}
            id="replay-panel-replay"
            role="tabpanel"
            aria-labelledby="replay-tab-replay"
            className="space-y-3 overflow-y-auto pr-1 animate-tab-panel"
          >
            {currentFrame ? (
              <>
                <div className="surface-subtle flex items-center justify-between text-xs px-3 py-2 rounded-xl">
                  <span className="font-medium slashed-zero-nums" style={{ color: 'var(--text-primary)' }}>
                    Move {currentFrame.moveNumber} / {truncatedMoves + maxFrameIdx}
                    <span className="ml-2" style={{ color: 'var(--accent)' }}>
                      {currentFrame.actionLabel}
                    </span>
                  </span>
                  <span
                    className="font-mono font-semibold slashed-zero-nums"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {currentFrame.score.toLocaleString()} pts
                  </span>
                </div>

                {inspectedMistake &&
                  inspectedMistake.moveNumber - truncatedMoves - 1 === safeFrameIndex && (
                  <div className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-primary)' }}>
                      Played <strong className="text-red-500">{inspectedMistake.playedDir}</strong> · AI preferred{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">{inspectedMistake.bestDir}</strong>
                    </span>
                    <span className="font-mono text-xs font-semibold slashed-zero-nums shrink-0" style={{ color: 'var(--accent)' }}>
                      -{inspectedMistake.evalDelta}
                    </span>
                  </div>
                )}

                {/* Mini Replay Board */}
                <div
                  className={`w-full max-w-[280px] mx-auto grid gap-2 p-3 ${boardRadius}`}
                  style={{
                    backgroundColor: activeTheme.boardBg,
                    border: '1px solid var(--border-hairline)',
                    boxShadow: 'var(--card-shadow)',
                    gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: gridSize }).flatMap((_, r) =>
                    Array.from({ length: gridSize }).map((__, c) => renderTileCell(r, c))
                  )}
                </div>

                {/* Timeline Scrubber */}
                <input
                  type="range"
                  min={0}
                  max={maxFrameIdx}
                  value={safeFrameIndex}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setInspectedMistake(null);
                    setFrameIndex(Number(e.target.value));
                  }}
                  aria-label="Replay timeline position"
                  className="touch-range w-full cursor-pointer"
                  style={{ accentColor: activeTheme.accentFrom }}
                />

                {/* Playback Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setInspectedMistake(null);
                        setFrameIndex((p) => Math.max(0, p - 1));
                      }}
                      disabled={safeFrameIndex === 0}
                      className="surface-raised w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"
                      style={{ color: 'var(--text-primary)' }}
                      aria-label="Previous move"
                    >
                      <SkipBack size={16} strokeWidth={1.5} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInspectedMistake(null);
                        if (safeFrameIndex >= maxFrameIdx) {
                          setFrameIndex(0);
                        }
                        setIsPlaying((p) => !p);
                      }}
                      disabled={maxFrameIdx === 0}
                      className="inline-flex items-center gap-2 h-11 sm:h-9 px-4 sm:px-3 rounded-lg text-xs font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-page)',
                      }}
                    >
                      {isPlaying ? <Pause size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setInspectedMistake(null);
                        setFrameIndex((p) => Math.min(maxFrameIdx, p + 1));
                      }}
                      disabled={safeFrameIndex >= maxFrameIdx}
                      className="surface-raised w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"
                      style={{ color: 'var(--text-primary)' }}
                      aria-label="Next move"
                    >
                      <SkipForward size={16} strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="surface-raised inline-flex p-1 rounded-lg">
                    {([1, 2, 4, 8] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setSpeedMultiplier(spd)}
                        className="px-3 sm:px-2 min-h-11 sm:min-h-0 h-11 sm:h-7 rounded-md text-xs font-medium slashed-zero-nums cursor-pointer"
                        style={
                          speedMultiplier === spd
                            ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)' }
                            : { color: 'var(--text-secondary)' }
                        }
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>

                {/* Move Analytics & Score Progression Sparkline */}
                <section
                  aria-label="Move analytics and score progression"
                  className="surface-subtle rounded-xl p-3 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Move Mix
                    </span>
                    <span className="text-xs font-mono slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                      {moveAnalytics.totalMoves} {moveAnalytics.totalMoves === 1 ? 'move' : 'moves'}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {moveAnalytics.directions.map(({ dir, symbol, label, count, pct }) => (
                      <div
                        key={dir}
                        role="group"
                        aria-label={`${label} moves: ${count} (${pct}%)`}
                        className="surface-raised rounded-lg px-2 py-2 text-center space-y-1"
                      >
                        <div className="flex items-center justify-center gap-1 leading-none">
                          <span
                            aria-hidden="true"
                            className="text-xs font-semibold"
                            style={{ color: count > 0 ? 'var(--accent)' : 'var(--text-muted)' }}
                          >
                            {symbol}
                          </span>
                          <span
                            className="font-mono text-xs font-semibold slashed-zero-nums"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {count}
                          </span>
                        </div>
                        <p
                          className="font-mono text-xs leading-none slashed-zero-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {pct}%
                        </p>
                        <div
                          className="h-1 w-full rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--surface-card)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 space-y-1" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Score Progression
                      </span>
                      <span
                        className="font-mono text-xs font-semibold slashed-zero-nums"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {moveAnalytics.hasSeries
                          ? `${moveAnalytics.startScore.toLocaleString()} → ${moveAnalytics.finalScore.toLocaleString()}`
                          : 'No moves recorded yet'}
                      </span>
                    </div>

                    <svg
                      viewBox={`0 0 ${moveAnalytics.svgWidth} ${moveAnalytics.svgHeight}`}
                      className="w-full h-11 overflow-visible"
                      role="img"
                      aria-label={
                        moveAnalytics.hasSeries
                          ? `Score progression from ${moveAnalytics.startScore.toLocaleString()} to ${moveAnalytics.finalScore.toLocaleString()} across ${replayEvents.length} actions, peak ${moveAnalytics.maxScore.toLocaleString()}`
                          : 'Score progression chart: no moves recorded yet'
                      }
                    >
                      <line
                        x1={moveAnalytics.padX}
                        y1={moveAnalytics.baselineY}
                        x2={moveAnalytics.svgWidth - moveAnalytics.padX}
                        y2={moveAnalytics.baselineY}
                        stroke="var(--border-hairline)"
                        strokeWidth="1"
                      />
                      {moveAnalytics.hasSeries ? (
                        <>
                          <polygon fill="var(--accent-soft)" points={moveAnalytics.areaPoints} />
                          <polyline
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={moveAnalytics.polylinePoints}
                          />
                          {activeSparkPoint && (
                            <circle
                              cx={activeSparkPoint.x.toFixed(1)}
                              cy={activeSparkPoint.y.toFixed(1)}
                              r="3.2"
                              fill="var(--accent)"
                              stroke="var(--surface-card)"
                              strokeWidth="1.5"
                            />
                          )}
                        </>
                      ) : (
                        <polyline
                          fill="none"
                          stroke="var(--accent)"
                          strokeOpacity={0.35}
                          strokeWidth="1.5"
                          strokeDasharray="4 4"
                          strokeLinecap="round"
                          points={moveAnalytics.polylinePoints}
                        />
                      )}
                    </svg>

                    {moveAnalytics.hasSeries && (
                      <div
                        className="flex items-center justify-between text-xs font-mono slashed-zero-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span>Start {moveAnalytics.startScore.toLocaleString()}</span>
                        <span>Peak {moveAnalytics.maxScore.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </section>
              </>
            ) : (
              <p className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Make a few moves first to generate a replay timeline
              </p>
            )}
          </div>
        ) : (
          <div
            ref={bodyRef}
            {...tabSwipeHandlers}
            id="replay-panel-mistakes"
            role="tabpanel"
            aria-labelledby="replay-tab-mistakes"
            className="space-y-3 overflow-y-auto pr-1 animate-tab-panel"
          >
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Move review comparing your played direction against the highest-scoring option at key turns
            </p>

            {isAnalyzingMistakes ? (
              <div className="space-y-2">
                <span role="status" className="sr-only">
                  Analyzing key turns…
                </span>
                <SkeletonLeaderboardRows rows={3} />
              </div>
            ) : mistakes.length === 0 ? (
              <div className="surface-subtle py-6 px-4 text-center rounded-xl space-y-1">
                <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                  Clean run — no major blunders
                </p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Play more moves or try larger boards for deeper move review
                </p>
              </div>
            ) : (
              mistakes.map((mistake, idx) => (
                <div
                  key={`${mistake.moveNumber}-${idx}`}
                  className="surface-subtle p-3 rounded-xl flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Move #{mistake.moveNumber}
                      </span>
                      <span className="font-mono text-xs font-medium px-2 py-1 rounded bg-red-500/12 text-red-600 dark:text-red-400 slashed-zero-nums">
                        -{mistake.evalDelta} eval
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Played <span className="font-semibold text-red-500">{mistake.playedDir}</span> · AI preferred{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{mistake.bestDir}</span>
                    </p>
                    <p className="text-xs slashed-zero-nums mt-1" style={{ color: 'var(--text-muted)' }}>
                      Score before turn: {mistake.scoreBefore.toLocaleString()}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setInspectedMistake(mistake);
                      setFrameIndex(Math.max(0, mistake.moveNumber - truncatedMoves - 1));
                      setTab('replay');
                    }}
                    className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 h-11 sm:h-8 px-3 rounded-lg text-xs font-medium shrink-0 hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }}
                  >
                    <span>Inspect</span>
                    <ArrowUpRight size={14} strokeWidth={1.5} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
