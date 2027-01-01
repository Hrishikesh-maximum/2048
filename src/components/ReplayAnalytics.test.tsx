import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompactTileSnapshot, ReplayEvent } from '../types/game';
import type { LeaderboardResponse } from '../utils/api';
import { getThemeById } from '../utils/themes';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

async function flushEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Replay Analytics & Yesterday Daily Podium', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    vi.resetModules();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
    vi.doUnmock('../utils/api');
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetModules();
  });

  describe('ReplayAndMistakesModal move analytics & SVG sparkline', () => {
    const baseTiles: CompactTileSnapshot[] = [
      { v: 2, r: 0, c: 0 },
      { v: 2, r: 0, c: 1 },
    ];

    it('renders directional counts, percentages, and accessible SVG score sparkline', async () => {
      const { ReplayAndMistakesModal } = await import('./ReplayAndMistakesModal');
      const replayEvents: ReplayEvent[] = [
        { kind: 'move', dir: 'UP', scoreAfter: 104 },
        { kind: 'move', dir: 'UP', scoreAfter: 112 },
        { kind: 'move', dir: 'UP', scoreAfter: 120 },
        { kind: 'move', dir: 'UP', scoreAfter: 136 },
        { kind: 'move', dir: 'DOWN', scoreAfter: 140 },
        { kind: 'move', dir: 'DOWN', scoreAfter: 164 },
        { kind: 'move', dir: 'LEFT', scoreAfter: 164 },
        { kind: 'move', dir: 'LEFT', scoreAfter: 200 },
        { kind: 'move', dir: 'LEFT', scoreAfter: 248 },
        {
          kind: 'powerup',
          type: 'freeze',
          tilesAfter: [{ v: 8, r: 0, c: 0 }],
          scoreAfter: 248,
        },
        { kind: 'move', dir: 'RIGHT', scoreAfter: 312 },
      ];

      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            onClose={() => undefined}
            initialTiles={baseTiles}
            initialScore={100}
            truncatedMoves={5}
            replayEvents={replayEvents}
            gridSize={4}
            spawnMode="arcade"
            activeTheme={getThemeById('classic-light')}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });

      const analytics = container.querySelector<HTMLElement>(
        'section[aria-label="Move analytics and score progression"]'
      )!;
      expect(analytics).not.toBeNull();
      expect(analytics.textContent).toContain('10 moves');

      expect(analytics.querySelectorAll('[role="group"]')).toHaveLength(4);
      const upChip = analytics.querySelector('[role="group"][aria-label="Up moves: 4 (40%)"]');
      const downChip = analytics.querySelector('[role="group"][aria-label="Down moves: 2 (20%)"]');
      const leftChip = analytics.querySelector('[role="group"][aria-label="Left moves: 3 (30%)"]');
      const rightChip = analytics.querySelector('[role="group"][aria-label="Right moves: 1 (10%)"]');
      expect(upChip?.getAttribute('role')).toBe('group');
      expect(upChip?.getAttribute('aria-label')).toBe('Up moves: 4 (40%)');
      expect(downChip?.getAttribute('role')).toBe('group');
      expect(downChip?.getAttribute('aria-label')).toBe('Down moves: 2 (20%)');
      expect(leftChip?.getAttribute('role')).toBe('group');
      expect(leftChip?.getAttribute('aria-label')).toBe('Left moves: 3 (30%)');
      expect(rightChip?.getAttribute('role')).toBe('group');
      expect(rightChip?.getAttribute('aria-label')).toBe('Right moves: 1 (10%)');
      expect(upChip?.textContent).toContain('↑');
      expect(upChip?.textContent).toContain('4');
      expect(upChip?.textContent).toContain('40%');
      expect(downChip?.textContent).toContain('↓');
      expect(downChip?.textContent).toContain('2');
      expect(downChip?.textContent).toContain('20%');
      expect(leftChip?.textContent).toContain('←');
      expect(leftChip?.textContent).toContain('3');
      expect(leftChip?.textContent).toContain('30%');
      expect(rightChip?.textContent).toContain('→');
      expect(rightChip?.textContent).toContain('1');
      expect(rightChip?.textContent).toContain('10%');

      const svg = analytics.querySelector<SVGSVGElement>('svg[role="img"]')!;
      expect(svg).not.toBeNull();
      const svgLabel = svg.getAttribute('aria-label') ?? '';
      expect(svgLabel).toContain('100');
      expect(svgLabel).toContain('312');

      const polyline = svg.querySelector('polyline')!;
      expect(polyline).not.toBeNull();
      expect(polyline.getAttribute('stroke')).toBe('var(--accent)');
      const rawPoints = polyline.getAttribute('points') ?? '';
      expect(rawPoints).not.toContain('NaN');
      const pointPairs = rawPoints.trim().split(/\s+/);
      expect(pointPairs).toHaveLength(replayEvents.length + 1);

      const initialMarker = svg.querySelector('circle')!;
      expect(initialMarker).not.toBeNull();
      const startCx = initialMarker.getAttribute('cx');

      const nextBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Next move"]')!;
      act(() => {
        nextBtn.click();
      });
      const movedCx = svg.querySelector('circle')?.getAttribute('cx');
      expect(movedCx).not.toBe(startCx);
      expect(analytics.querySelectorAll('.slashed-zero-nums').length).toBeGreaterThanOrEqual(4);
    });

    it('handles empty replayEvents, zero-move powerup runs, and flat scores without NaN', async () => {
      const { ReplayAndMistakesModal } = await import('./ReplayAndMistakesModal');
      const theme = getThemeById('midnight-slate');

      // 1. Empty replayEvents
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            onClose={() => undefined}
            initialTiles={baseTiles}
            initialScore={0}
            replayEvents={[]}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });

      const emptyAnalytics = container.querySelector<HTMLElement>(
        'section[aria-label="Move analytics and score progression"]'
      )!;
      expect(emptyAnalytics).not.toBeNull();
      expect(emptyAnalytics.textContent).toContain('0 moves');
      expect(emptyAnalytics.textContent).toContain('No moves recorded yet');
      expect(emptyAnalytics.textContent).not.toContain('NaN');
      expect(emptyAnalytics.querySelectorAll('[role="group"]')).toHaveLength(4);
      expect(emptyAnalytics.querySelector('[role="group"][aria-label="Up moves: 0 (0%)"]')).not.toBeNull();
      expect(emptyAnalytics.querySelector('[role="group"][aria-label="Down moves: 0 (0%)"]')).not.toBeNull();
      expect(emptyAnalytics.querySelector('[role="group"][aria-label="Left moves: 0 (0%)"]')).not.toBeNull();
      expect(emptyAnalytics.querySelector('[role="group"][aria-label="Right moves: 0 (0%)"]')).not.toBeNull();
      const emptyPoints = emptyAnalytics.querySelector('polyline')?.getAttribute('points') ?? '';
      expect(emptyPoints.length).toBeGreaterThan(0);
      expect(emptyPoints).not.toContain('NaN');

      // 2. Power-up only (0 directional moves) & flat non-zero score
      const powerupOnly: ReplayEvent[] = [
        {
          kind: 'powerup',
          type: 'hammer',
          tilesAfter: [{ v: 2, r: 0, c: 0 }],
          scoreAfter: 500,
        },
      ];
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            onClose={() => undefined}
            initialTiles={baseTiles}
            initialScore={500}
            replayEvents={powerupOnly}
            gridSize={4}
            spawnMode="arcade"
            activeTheme={theme}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });

      const powerupPoints =
        container
          .querySelector('section[aria-label="Move analytics and score progression"] polyline')
          ?.getAttribute('points') ?? '';
      expect(powerupPoints).not.toContain('NaN');
      expect(powerupPoints.trim().split(/\s+/)).toHaveLength(2);
      expect(container.textContent).not.toContain('NaN');
    });
  });

  describe("LeaderboardModal Yesterday's Daily Podium", () => {
    it("computes yesterday's UTC date across midnight, fetches on demand, and renders top 3 podium rows", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-01-01T00:15:00Z'));

      const fetchLeaderboard = vi.fn(
        async (_gridSize: number, _mode?: string, dailyDate?: string): Promise<LeaderboardResponse> => {
          if (dailyDate === '2026-12-31') {
            return {
              ok: true,
              leaderboard: [
                {
                  rank: 1,
                  displayName: 'AlphaAce',
                  bestScore: 18420,
                  biggestTile: 2048,
                  moves: 412,
                  isCurrentUser: false,
                },
                {
                  rank: 2,
                  displayName: 'BetaBot',
                  bestScore: 14100,
                  biggestTile: 1024,
                  moves: 350,
                  isCurrentUser: true,
                },
                {
                  rank: 3,
                  displayName: 'GammaGrid',
                  bestScore: 9800,
                  biggestTile: 512,
                  moves: 280,
                  isCurrentUser: false,
                },
                {
                  rank: 4,
                  displayName: 'DeltaFourth',
                  bestScore: 7200,
                  biggestTile: 512,
                  moves: 240,
                  isCurrentUser: false,
                },
              ],
            };
          }
          return { ok: true, leaderboard: [] };
        }
      );

      vi.doMock('../utils/api', () => ({
        fetchLeaderboard,
      }));

      const { LeaderboardModal } = await import('./LeaderboardModal');

      act(() => {
        root!.render(
          <LeaderboardModal
            isOpen={true}
            onClose={() => undefined}
            initialGridSize={4}
            initialMode="daily"
            user={null}
            onOpenLogin={() => undefined}
          />
        );
      });
      await flushEffects();

      // Today's daily leaderboard fetched immediately; yesterday NOT fetched until toggled
      expect(fetchLeaderboard).toHaveBeenCalledTimes(1);
      expect(fetchLeaderboard).toHaveBeenCalledWith(4, 'daily', '2027-01-01');

      const toggleBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes("Yesterday's Top 3")
      )!;
      expect(toggleBtn).toBeDefined();
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
      expect(toggleBtn.textContent).toContain('2026-12-31');
      expect(container.querySelector('#yesterday-daily-podium')).toBeNull();

      act(() => {
        toggleBtn.click();
      });
      await flushEffects();

      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
      expect(fetchLeaderboard).toHaveBeenCalledTimes(2);
      expect(fetchLeaderboard).toHaveBeenLastCalledWith(4, 'daily', '2026-12-31');

      const podium = container.querySelector('#yesterday-daily-podium')!;
      expect(podium).not.toBeNull();
      expect(podium.textContent).toContain('AlphaAce');
      expect(podium.textContent).toContain('18,420');
      expect(podium.textContent).toContain('BetaBot');
      expect(podium.textContent).toContain('(You)');
      expect(podium.textContent).toContain('14,100');
      expect(podium.textContent).toContain('GammaGrid');
      expect(podium.textContent).toContain('9,800');
      expect(podium.textContent).not.toContain('DeltaFourth');

      // Collapsing and re-expanding cached podium does not re-fetch
      act(() => {
        toggleBtn.click();
      });
      expect(container.querySelector('#yesterday-daily-podium')).toBeNull();
      act(() => {
        toggleBtn.click();
      });
      await flushEffects();
      expect(fetchLeaderboard).toHaveBeenCalledTimes(2);
    });

    it('only shows Yesterday podium in daily mode and handles empty, offline, and retry states', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-03-01T12:00:00Z'));

      let yesterdayAttempt = 0;
      const fetchLeaderboard = vi.fn(
        async (_gridSize: number, _mode?: string, dailyDate?: string): Promise<LeaderboardResponse> => {
          if (dailyDate === '2027-02-28') {
            yesterdayAttempt += 1;
            if (yesterdayAttempt === 1) {
              return { ok: false, leaderboard: [], offline: true };
            }
            return { ok: true, leaderboard: [] };
          }
          return { ok: true, leaderboard: [] };
        }
      );

      vi.doMock('../utils/api', () => ({
        fetchLeaderboard,
      }));

      const { LeaderboardModal } = await import('./LeaderboardModal');

      act(() => {
        root!.render(
          <LeaderboardModal
            isOpen={true}
            onClose={() => undefined}
            initialGridSize={4}
            initialMode="progressive"
            user={null}
            onOpenLogin={() => undefined}
          />
        );
      });
      await flushEffects();

      expect(container.textContent).not.toContain("Yesterday's Top 3");

      // Switch to Daily tab
      const dailyTab = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent === 'Daily'
      )!;
      act(() => {
        dailyTab.click();
      });
      await flushEffects();

      const toggleBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes("Yesterday's Top 3")
      )!;
      expect(toggleBtn.textContent).toContain('2027-02-28');

      // First expand -> offline state
      act(() => {
        toggleBtn.click();
      });
      await flushEffects();
      expect(container.querySelector('#yesterday-daily-podium')?.textContent).toContain(
        "Yesterday's podium unavailable right now"
      );

      // Collapse & re-expand retries when previous fetch was offline -> empty state
      act(() => {
        toggleBtn.click();
      });
      act(() => {
        toggleBtn.click();
      });
      await flushEffects();

      expect(fetchLeaderboard).toHaveBeenLastCalledWith(4, 'daily', '2027-02-28');
      expect(container.querySelector('#yesterday-daily-podium')?.textContent).toContain(
        'No scores recorded for 2027-02-28 yet'
      );
      expect(container.querySelector('#yesterday-daily-podium')?.textContent).not.toContain(
        'No scores recorded for 2027-02-28 yet.'
      );
    });
  });

  describe('Modal polish invariants', () => {
    it('formats Blitz duration cleanly as m:ss in LeaderboardModal and Modals without exclamation hype', async () => {
      const fetchLeaderboard = vi.fn(async (): Promise<LeaderboardResponse> => ({
        ok: true,
        leaderboard: [
          {
            rank: 1,
            displayName: 'BlitzAce',
            bestScore: 12450,
            biggestTile: 1024,
            moves: 1024,
            durationSeconds: 95,
            isCurrentUser: false,
          },
        ],
      }));
      vi.doMock('../utils/api', () => ({ fetchLeaderboard }));

      const { LeaderboardModal } = await import('./LeaderboardModal');
      const { HowToPlayModal, VictoryModal, GameOverModal } = await import('./Modals');

      act(() => {
        root!.render(
          <LeaderboardModal
            isOpen={true}
            onClose={() => undefined}
            initialGridSize={4}
            initialMode="blitz"
            user={null}
            onOpenLogin={() => undefined}
          />
        );
      });
      await flushEffects();
      expect(container.textContent).toContain('1,024 moves · 1:35');

      act(() => {
        root!.render(<HowToPlayModal isOpen={true} onClose={() => undefined} />);
      });
      expect(container.textContent).toContain('Unlock 15 badges');
      const closeBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Close modal"]')!;
      expect(closeBtn.className).toContain('w-11 h-11 sm:w-9 sm:h-9');

      act(() => {
        root!.render(
          <VictoryModal
            isOpen={true}
            score={4096}
            biggestTile={2048}
            moves={1234}
            timer={95}
            gridSize={4}
            spawnMode="progressive"
            playMode="standard"
            onContinue={() => undefined}
            onNewGame={() => undefined}
          />
        );
      });
      expect(container.textContent).toContain('1,234');
      expect(container.textContent).toContain('1:35');

      act(() => {
        root!.render(
          <GameOverModal
            isOpen={true}
            score={2400}
            bestScore={3000}
            biggestTile={512}
            moves={88}
            timer={65}
            gridSize={4}
            spawnMode="progressive"
            playMode="duel"
            duelPlayerId="p1"
            duelRoom={{
              seed: 'DUEL-1',
              round: 1,
              roundSeed: 'DUEL-1',
              gridSize: 4,
              spawnMode: 'progressive',
              status: 'finished',
              createdAt: 1,
              updatedAt: 1,
              players: [
                { id: 'p1', name: 'You', score: 2400, biggestTile: 512, moves: 88, finished: true, lastSeen: 1 },
                { id: 'p2', name: 'Rival', score: 1800, biggestTile: 256, moves: 75, finished: true, lastSeen: 1 },
              ],
            }}
            canUndo={false}
            onUndo={() => undefined}
            onNewGame={() => undefined}
          />
        );
      });
      expect(container.textContent).toContain('Duel Victory');
      expect(container.textContent).not.toContain('Duel Victory!');
      expect(container.textContent).toContain('1:05');

      const { ReplayAndMistakesModal } = await import('./ReplayAndMistakesModal');
      act(() => {
        root!.render(
          <ReplayAndMistakesModal
            isOpen={true}
            initialTab="mistakes"
            onClose={() => undefined}
            initialTiles={[
              { v: 2, r: 0, c: 0 },
              { v: 2, r: 0, c: 1 },
            ]}
            replayEvents={[]}
            gridSize={4}
            spawnMode="progressive"
            activeTheme={getThemeById('classic-light')}
            tileShape="rounded"
            tileFont="sans"
            tileSkin="numbers"
            highContrast={false}
          />
        );
      });
      expect(container.textContent).toContain('Move review comparing your played direction');
      expect(container.textContent).not.toContain('Smart move review');
    });

    it('uses scaleX transform in AchievementsModal, formatted counts in StatsModal, and static status in BoardDuelLobby', async () => {
      const { AchievementsModal } = await import('./AchievementsModal');
      const { StatsModal } = await import('./StatsModal');
      const { BoardDuelLobby } = await import('./BoardDuelLobby');

      act(() => {
        root!.render(
          <AchievementsModal
            isOpen={true}
            onClose={() => undefined}
            unlocked={{ 'hello-16': '2027-01-01T00:00:00.000Z' }}
          />
        );
      });
      expect(container.textContent).toContain('1 of 15 unlocked');
      const progressBar = container.querySelector<HTMLDivElement>('.origin-left.transition-transform');
      expect(progressBar).not.toBeNull();
      expect(progressBar!.style.transform).toContain('scaleX(');

      act(() => {
        root!.render(
          <StatsModal
            isOpen={true}
            onClose={() => undefined}
            stats={{
              4: {
                gamesPlayed: 1234,
                wins2048: 1050,
                bestScore: 54320,
                biggestTile: 4096,
                fastestWinSeconds: 125,
                totalScore: 2468000,
                totalMoves: 9999,
              },
              5: {
                gamesPlayed: 0,
                wins2048: 0,
                bestScore: 0,
                biggestTile: 0,
                fastestWinSeconds: null,
                totalScore: 0,
                totalMoves: 0,
              },
              6: {
                gamesPlayed: 0,
                wins2048: 0,
                bestScore: 0,
                biggestTile: 0,
                fastestWinSeconds: null,
                totalScore: 0,
                totalMoves: 0,
              },
            }}
            initialGridSize={4}
          />
        );
      });
      expect(container.textContent).toContain('54,320');
      expect(container.textContent).toContain('1,234');
      expect(container.textContent).toContain('1,050');
      expect(container.textContent).toContain('2:05');
      expect(container.textContent).toContain('2,000');

      act(() => {
        root!.render(
          <BoardDuelLobby
            seed="DUEL-42"
            yourName="Player 1"
            gridSize={4}
            spawnMode="progressive"
            onCopyLink={() => undefined}
            onExitDuel={() => undefined}
          />
        );
      });
      const lobby = container.querySelector<HTMLDivElement>('[data-testid="duel-waiting-overlay"]')!;
      expect(lobby.className).toContain('max-w-[328px]');
      expect(lobby.querySelector('.animate-pulse')).toBeNull();
    });
  });
});
