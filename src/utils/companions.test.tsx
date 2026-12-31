import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  COMPANIONS,
  buildMilestoneReactionMessage,
  evaluateMoveForCompanion,
  isValidCompanionId,
} from './companions';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../hooks/useSettings';
import { useBoardCompanion, type MoveCommittedContext } from '../hooks/useBoardCompanion';
import type { CompanionId } from '../types/settings';
import type { Tile } from '../types/game';

describe('Animal Companions & Move Feedback', () => {
  it('provides 5 uniquely named animal companions and validates IDs cleanly', () => {
    expect(COMPANIONS).toHaveLength(5);
    const names = COMPANIONS.map((c) => c.name);
    expect(names).toEqual(['Barnaby', 'Mochi', 'Pebble', 'Biscuit', 'Olive']);
    for (const c of COMPANIONS) {
      expect(isValidCompanionId(c.id)).toBe(true);
    }
    expect(isValidCompanionId('unknown-pet')).toBe(false);
    expect(isValidCompanionId('__proto__')).toBe(false);
  });

  it('sanitizes companion settings with defaults and rejects invalid animal IDs', () => {
    const valid = sanitizeSettings(
      { companionEnabled: false, companionCharacter: 'mochi' },
      DEFAULT_SETTINGS
    );
    expect(valid.companionEnabled).toBe(false);
    expect(valid.companionCharacter).toBe('mochi');

    const invalid = sanitizeSettings(
      { companionEnabled: 'yes', companionCharacter: 'dragon' },
      DEFAULT_SETTINGS
    );
    expect(invalid.companionEnabled).toBe(true);
    expect(invalid.companionCharacter).toBe('barnaby');
  });

  it('builds milestone appreciation messages and stays quiet on routine moves', () => {
    const milestoneMsg = buildMilestoneReactionMessage('olive', 512, 42);
    expect(milestoneMsg).toContain('512');

    // Too early (< 4 moves) -> silent
    expect(
      evaluateMoveForCompanion({
        companionId: 'barnaby',
        playedDir: 'LEFT',
        candidates: [
          { dir: 'LEFT', score: 30 },
          { dir: 'RIGHT', score: 20 },
        ],
        moveNumber: 2,
        movesSinceReaction: 2,
        mergedCount: 0,
        highestMergedTile: 0,
        comboStreak: 0,
      })
    ).toBeNull();

    // Cooldown (< 4 moves since last reaction, no big burst) -> silent
    expect(
      evaluateMoveForCompanion({
        companionId: 'barnaby',
        playedDir: 'RIGHT',
        candidates: [
          { dir: 'LEFT', score: 45 },
          { dir: 'RIGHT', score: 20 },
        ],
        moveNumber: 10,
        movesSinceReaction: 2,
        mergedCount: 0,
        highestMergedTile: 0,
        comboStreak: 0,
      })
    ).toBeNull();

    // Minor tiebreak difference (delta < 8, no standout lead) -> silent
    expect(
      evaluateMoveForCompanion({
        companionId: 'mochi',
        playedDir: 'UP',
        candidates: [
          { dir: 'LEFT', score: 40 },
          { dir: 'UP', score: 38.5 },
        ],
        moveNumber: 12,
        movesSinceReaction: 5,
        mergedCount: 1,
        highestMergedTile: 8,
        comboStreak: 1,
      })
    ).toBeNull();

    // Standout optimal move -> appreciative message
    const good = evaluateMoveForCompanion({
      companionId: 'biscuit',
      playedDir: 'LEFT',
      candidates: [
        { dir: 'LEFT', score: 52 },
        { dir: 'RIGHT', score: 41 },
      ],
      moveNumber: 14,
      movesSinceReaction: 5,
      mergedCount: 1,
      highestMergedTile: 16,
      comboStreak: 1,
    });
    expect(good?.mood).toBe('good');
    expect(good?.message).toContain('Left');

    // Genuine blunder (delta >= 8) -> warns cleanly
    const bad = evaluateMoveForCompanion({
      companionId: 'pebble',
      playedDir: 'DOWN',
      candidates: [
        { dir: 'UP', score: 56 },
        { dir: 'DOWN', score: 42 },
      ],
      moveNumber: 19,
      movesSinceReaction: 4,
      mergedCount: 0,
      highestMergedTile: 0,
      comboStreak: 0,
    });
    expect(bad?.mood).toBe('bad');
    expect(bad?.message).toContain('Up');
  });

  describe('useBoardCompanion hook throttling & milestone behavior', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot> | null = null;
    let latestNotify: ((ctx: MoveCommittedContext) => void) | null = null;
    let latestMood = 'idle';
    let latestMessage = '';

    function CompanionHookHarness({
      enabled,
      companionId,
      moves,
      tiles,
    }: {
      enabled: boolean;
      companionId: CompanionId;
      moves: number;
      tiles: Tile[];
    }) {
      const { reaction, notifyMoveCommitted } = useBoardCompanion({
        enabled,
        companionId,
        gridSize: 4,
        spawnMode: 'progressive',
        moves,
        tiles,
      });
      latestNotify = notifyMoveCommitted;
      latestMood = reaction?.mood ?? 'idle';
      latestMessage = reaction?.message ?? '';
      return null;
    }

    beforeEach(() => {
      vi.useFakeTimers();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
      vi.useRealTimers();
    });

    it('celebrates a new tile milestone cleanly, suppresses routine moves immediately afterward, and hides on disable', async () => {
      const baseTiles: Tile[] = [
        { id: 'a', value: 16, row: 0, col: 0 },
        { id: 'b', value: 16, row: 0, col: 1 },
      ];

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            moves={5}
            tiles={baseTiles}
          />
        );
      });

      expect(latestMood).toBe('idle');

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            moves={6}
            tiles={[{ id: 'c', value: 32, row: 0, col: 0 }]}
          />
        );
        latestNotify?.({
          beforeTiles: baseTiles,
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
          mergedCount: 1,
          highestMergedTile: 32,
          biggestTile: 32,
          comboStreak: 1,
          moveNumber: 6,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });

      expect(latestMood).toBe('milestone');
      expect(latestMessage).toContain('32');

      // Disabling hides the active reaction immediately
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={false}
            companionId="olive"
            moves={6}
            tiles={[{ id: 'c', value: 32, row: 0, col: 0 }]}
          />
        );
      });
      expect(latestMood).toBe('idle');
    });
  });
});
