import React, { Suspense, lazy } from 'react';
import type {
  BestReplayRecord,
  CompactTileSnapshot,
  DuelRoomSnapshot,
  GridCell,
  GridSize,
  ModeStats,
  PlayerStatsMap,
  PlayMode,
  ReplayEvent,
  SpawnMode,
  UnlockedAchievementsMap,
} from '../types/game';
import type { AuthUser, LeaderboardMode } from '../types/auth';
import type { AppSettings, ThemeDefinition } from '../types/settings';
import { ModalSuspenseFallback } from './SuspenseOverlays';
import { ChunkErrorBoundary } from './ErrorBoundary';

const EMPTY_BLOCKED_CELLS: GridCell[] = [];

const LeaderboardModal = lazy(() =>
  import('./LeaderboardModal').then((m) => ({ default: m.LeaderboardModal }))
);
const StatsModal = lazy(() =>
  import('./StatsModal').then((m) => ({ default: m.StatsModal }))
);
const AchievementsModal = lazy(() =>
  import('./AchievementsModal').then((m) => ({ default: m.AchievementsModal }))
);
const ReplayAndMistakesModal = lazy(() =>
  import('./ReplayAndMistakesModal').then((m) => ({
    default: m.ReplayAndMistakesModal,
  }))
);
const ConfirmRestartModal = lazy(() =>
  import('./Modals').then((m) => ({ default: m.ConfirmRestartModal }))
);
const HowToPlayModal = lazy(() =>
  import('./Modals').then((m) => ({ default: m.HowToPlayModal }))
);
const VictoryModal = lazy(() =>
  import('./Modals').then((m) => ({ default: m.VictoryModal }))
);
const GameOverModal = lazy(() =>
  import('./Modals').then((m) => ({ default: m.GameOverModal }))
);

export type ActiveBaseModal =
  | 'restart'
  | 'how-to-play'
  | 'leaderboard'
  | 'stats'
  | 'achievements'
  | null;

export type ActiveReplayModal =
  | null
  | { kind: 'current' }
  | { kind: 'best'; record: BestReplayRecord | null };

interface OverlayHostProps {
  activeModal: ActiveBaseModal;
  onCloseModal: () => void;
  onConfirmRestart: () => void;

  unlockedAchievements: UnlockedAchievementsMap;
  stats: PlayerStatsMap;
  modeStats: Record<string, ModeStats>;
  gridSize: GridSize;
  bestReplay: BestReplayRecord | null;
  onWatchBestReplay: (target: BestReplayRecord | null) => void;

  leaderboardGridSize: GridSize;
  activeLeaderboardMode: LeaderboardMode;
  user: AuthUser | null;
  onOpenLoginFromLeaderboard: () => void;

  showVictoryDialog: boolean;
  onContinuePlaying: () => void;
  onNewGame: () => void;
  onOpenReplay: () => void;
  onChallengeFriend: () => Promise<boolean> | void;
  onOpenLogin: () => void;

  isGameOver: boolean;
  timeUp: boolean;
  score: number;
  bestScore: number;
  biggestTile: number;
  moves: number;
  elapsedSeconds: number;
  spawnMode: SpawnMode;
  playMode: PlayMode;
  duelRoom?: DuelRoomSnapshot | null;
  duelPlayerId?: string;
  onDuelRematch?: () => Promise<boolean> | void;
  onExitDuel?: () => void;
  canUndo: boolean;
  onUndo: () => void;

  replayModal: ActiveReplayModal;
  onCloseReplayModal: () => void;
  initialTiles: CompactTileSnapshot[];
  initialScore?: number;
  truncatedMoves?: number;
  replayEvents: ReplayEvent[];
  blockedCells: GridCell[];

  activeTheme: ThemeDefinition;
  settings: AppSettings;
}

/**
 * Centralized overlay host rendering all lazy modal dialogs in guaranteed layer order:
 * - Mutually exclusive base dialogs (`ConfirmRestart`, `HowToPlay`, `Stats`, `Achievements`, `Leaderboard`)
 *   plus end-of-game dialogs (`Victory`, `GameOver`) sit at `z-50`.
 * - Secondary review dialogs (`Replay` & `Hall of Fame Replay`) render last at `z-[60]`
 *   so they stack cleanly above end-of-game or stats dialogs.
 */
export const OverlayHost: React.FC<OverlayHostProps> = ({
  activeModal,
  onCloseModal,
  onConfirmRestart,
  stats,
  unlockedAchievements,
  modeStats,
  gridSize,
  bestReplay,
  onWatchBestReplay,
  leaderboardGridSize,
  activeLeaderboardMode,
  user,
  onOpenLoginFromLeaderboard,
  showVictoryDialog,
  onContinuePlaying,
  onNewGame,
  onOpenReplay,
  onChallengeFriend,
  onOpenLogin,
  isGameOver,
  timeUp,
  score,
  bestScore,
  biggestTile,
  moves,
  elapsedSeconds,
  spawnMode,
  playMode,
  duelRoom = null,
  duelPlayerId,
  onDuelRematch,
  onExitDuel,
  canUndo,
  onUndo,
  replayModal,
  onCloseReplayModal,
  initialTiles,
  initialScore,
  truncatedMoves,
  replayEvents,
  blockedCells,
  activeTheme,
  settings,
}) => {
  const bestReplaySource = replayModal?.kind === 'best' ? (replayModal.record ?? bestReplay) : null;

  return (
    <>
      {activeModal === 'restart' && (
        <ChunkErrorBoundary onReset={onCloseModal}>
          <Suspense fallback={<ModalSuspenseFallback onClose={onCloseModal} label="Loading Dialog" />}>
            <ConfirmRestartModal
              isOpen={true}
              onClose={onCloseModal}
              onConfirm={onConfirmRestart}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {activeModal === 'how-to-play' && (
        <ChunkErrorBoundary onReset={onCloseModal}>
          <Suspense fallback={<ModalSuspenseFallback onClose={onCloseModal} label="Loading Guide" />}>
            <HowToPlayModal isOpen={true} onClose={onCloseModal} />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {activeModal === 'stats' && (
        <ChunkErrorBoundary onReset={onCloseModal}>
          <Suspense fallback={<ModalSuspenseFallback onClose={onCloseModal} label="Loading Statistics" />}>
            <StatsModal
              isOpen={true}
              onClose={onCloseModal}
              stats={stats}
              modeStats={modeStats}
              initialGridSize={gridSize}
              bestReplay={bestReplay}
              onWatchBestReplay={(target) => onWatchBestReplay(target ?? bestReplay)}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {activeModal === 'achievements' && (
        <ChunkErrorBoundary onReset={onCloseModal}>
          <Suspense fallback={<ModalSuspenseFallback onClose={onCloseModal} label="Loading Achievements" />}>
            <AchievementsModal
              isOpen={true}
              onClose={onCloseModal}
              unlocked={unlockedAchievements}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {activeModal === 'leaderboard' && (
        <ChunkErrorBoundary onReset={onCloseModal}>
          <Suspense
            fallback={<ModalSuspenseFallback onClose={onCloseModal} label="Loading Global Highscores" />}
          >
            <LeaderboardModal
              isOpen={true}
              onClose={onCloseModal}
              initialGridSize={leaderboardGridSize}
              initialMode={activeLeaderboardMode}
              user={user}
              onOpenLogin={onOpenLoginFromLeaderboard}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {showVictoryDialog && (
        <ChunkErrorBoundary onReset={onContinuePlaying}>
          <Suspense
            fallback={<ModalSuspenseFallback onClose={onContinuePlaying} label="Loading Victory Summary" />}
          >
            <VictoryModal
              isOpen={showVictoryDialog}
              score={score}
              biggestTile={biggestTile}
              moves={moves}
              timer={elapsedSeconds}
              gridSize={gridSize}
              spawnMode={spawnMode}
              playMode={playMode}
              isLoggedIn={Boolean(user)}
              onContinue={onContinuePlaying}
              onNewGame={onNewGame}
              onOpenReplay={onOpenReplay}
              onChallengeFriend={onChallengeFriend}
              onOpenLogin={onOpenLogin}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {isGameOver && (
        <ChunkErrorBoundary onReset={onNewGame}>
          <Suspense fallback={<ModalSuspenseFallback onClose={onNewGame} label="Loading Game Summary" />}>
            <GameOverModal
              isOpen={isGameOver}
              timeUp={timeUp}
              score={score}
              bestScore={bestScore}
              biggestTile={biggestTile}
              moves={moves}
              timer={elapsedSeconds}
              gridSize={gridSize}
              spawnMode={spawnMode}
              playMode={playMode}
              duelRoom={duelRoom}
              duelPlayerId={duelPlayerId}
              onDuelRematch={onDuelRematch}
              onExitDuel={onExitDuel}
              isLoggedIn={Boolean(user)}
              canUndo={canUndo}
              onUndo={onUndo}
              onNewGame={onNewGame}
              onOpenReplay={onOpenReplay}
              onChallengeFriend={onChallengeFriend}
              onOpenLogin={onOpenLogin}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {replayModal?.kind === 'current' && (
        <ChunkErrorBoundary onReset={onCloseReplayModal}>
          <Suspense
            fallback={
              <ModalSuspenseFallback onClose={onCloseReplayModal} label="Loading Replay" zIndexClass="z-[60]" />
            }
          >
            <ReplayAndMistakesModal
              isOpen={true}
              onClose={onCloseReplayModal}
              initialTiles={initialTiles}
              initialScore={initialScore}
              truncatedMoves={truncatedMoves}
              replayEvents={replayEvents}
              gridSize={gridSize}
              spawnMode={spawnMode}
              blockedCells={blockedCells}
              activeTheme={activeTheme}
              tileShape={settings.tileShape}
              tileFont={settings.tileFont}
              tileSkin={settings.tileSkin}
              highContrast={settings.highContrastTiles}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {replayModal?.kind === 'best' && bestReplaySource && (
        <ChunkErrorBoundary onReset={onCloseReplayModal}>
          <Suspense
            fallback={
              <ModalSuspenseFallback onClose={onCloseReplayModal} label="Loading Replay" zIndexClass="z-[60]" />
            }
          >
            <ReplayAndMistakesModal
              isOpen={true}
              customTitle="Hall of Fame — Best Run Replay"
              onClose={onCloseReplayModal}
              initialTiles={bestReplaySource.initialTiles}
              initialScore={bestReplaySource.initialScore}
              truncatedMoves={bestReplaySource.truncatedMoves}
              replayEvents={bestReplaySource.replayEvents}
              gridSize={bestReplaySource.gridSize}
              spawnMode={bestReplaySource.spawnMode}
              blockedCells={bestReplaySource.blockedCells ?? EMPTY_BLOCKED_CELLS}
              activeTheme={activeTheme}
              tileShape={settings.tileShape}
              tileFont={settings.tileFont}
              tileSkin={settings.tileSkin}
              highContrast={settings.highContrastTiles}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}
    </>
  );
};
