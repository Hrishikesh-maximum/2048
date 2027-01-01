import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as aiWorkerClient from './aiWorkerClient';
import {
  COMPANIONS,
  buildContextReaction,
  buildMilestoneReactionMessage,
  evaluateMoveForCompanion,
  getCompanionBodyType,
  isValidCompanionId,
} from './companions';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../hooks/useSettings';
import { useBoardCompanion, type MoveCommittedContext } from '../hooks/useBoardCompanion';
import { BoardCompanion } from '../components/BoardCompanion';
import { AnimalAvatar } from '../components/AnimalAvatar';
import type { CompanionId } from '../types/settings';
import type { Tile } from '../types/game';

describe('Animal Companions & Move Feedback', () => {
  it('provides 12+ uniquely named animal companions with bird vs sideways 4-legged classification', () => {
    expect(COMPANIONS.length).toBeGreaterThanOrEqual(12);
    expect(COMPANIONS).toHaveLength(14);
    const names = COMPANIONS.map((c) => c.name);
    expect(new Set(names).size).toBe(14);
    expect(names.slice(0, 5)).toEqual(['Barnaby', 'Mochi', 'Pebble', 'Biscuit', 'Olive']);
    for (const c of COMPANIONS) {
      expect(isValidCompanionId(c.id)).toBe(true);
      expect(c.trait.length).toBeGreaterThan(2);
    }
    expect(getCompanionBodyType('barnaby')).toBe('bird-perch');
    expect(getCompanionBodyType('pebble')).toBe('bird-slide');
    expect(getCompanionBodyType('sunny')).toBe('bird-waddle');
    expect(getCompanionBodyType('olive')).toBe('quadruped-walk');
    expect(getCompanionBodyType('mochi')).toBe('quadruped-walk');
    expect(getCompanionBodyType('biscuit')).toBe('quadruped-walk');
    expect(isValidCompanionId('unknown-pet')).toBe(false);
    expect(isValidCompanionId('__proto__')).toBe(false);
  });

  it('sanitizes companion settings with defaults and rejects invalid animal IDs', () => {
    const valid = sanitizeSettings(
      { companionEnabled: false, companionCharacter: 'maple' },
      DEFAULT_SETTINGS
    );
    expect(valid.companionEnabled).toBe(false);
    expect(valid.companionCharacter).toBe('maple');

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

  describe('useBoardCompanion lifecycle & live region rendering', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot> | null = null;
    let latestNotify: ((ctx: MoveCommittedContext) => void) | null = null;
    let latestMood = 'idle';
    let latestMessage = '';

    function CompanionHookHarness({
      enabled,
      companionId,
      gameKey,
      moves,
      tiles,
      isBlitz = false,
      blitzSeconds = 0,
      isGameOver = false,
      duelScoreDelta = null,
      duelOppBiggestTile,
      isDuelWon = false,
    }: {
      enabled: boolean;
      companionId: CompanionId;
      gameKey: string;
      moves: number;
      tiles: Tile[];
      isBlitz?: boolean;
      blitzSeconds?: number;
      isGameOver?: boolean;
      duelScoreDelta?: number | null;
      duelOppBiggestTile?: number;
      isDuelWon?: boolean;
    }) {
      const { reaction, notifyMoveCommitted } = useBoardCompanion({
        enabled,
        companionId,
        gameKey,
        moves,
        tiles,
        isBlitz,
        blitzSeconds,
        isGameOver,
        duelScoreDelta,
        duelOppBiggestTile,
        isDuelWon,
      });
      latestNotify = notifyMoveCommitted;
      latestMood = reaction?.mood ?? 'idle';
      latestMessage = reaction?.message ?? '';
      return (
        <BoardCompanion
          companionId={companionId}
          reaction={reaction}
          moves={moves}
        />
      );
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

    it('clears stored reaction on reset so stale messages cannot reappear on Move 1', async () => {
      const baseTiles: Tile[] = [
        { id: 'a', value: 16, row: 0, col: 0 },
        { id: 'b', value: 16, row: 0, col: 1 },
      ];

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            gameKey="standard::4:progressive"
            moves={5}
            tiles={baseTiles}
          />
        );
      });

      const statusEl = container.querySelector('[role="status"]');
      expect(statusEl).not.toBeNull();
      expect(statusEl?.getAttribute('aria-atomic')).toBe('true');

      // Petting the seated animal responds with its personality pat line
      const petBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Pet Olive (Cat)"]');
      expect(petBtn).not.toBeNull();
      await act(async () => {
        petBtn!.click();
      });
      expect(statusEl?.textContent).toContain('Prrrr');

      // Wait out temporary pat highlight before testing idle patrol resume after reset
      await act(async () => {
        vi.advanceTimersByTime(3300);
      });

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            gameKey="standard::4:progressive"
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
      expect(
        container.querySelector('[data-pet-id="olive"].pet-pose-milestone .pet-accent-pop')
      ).not.toBeNull();
      const spriteLayer = container.querySelector<HTMLElement>('.pet-sprite-sheet');
      expect(spriteLayer?.style.backgroundImage).toContain('/pets/olive.png');
      expect(spriteLayer?.className).toContain('pet-sprite-celebrate');
      expect(container.querySelector('.pet-patrol-walk')).toBeNull();

      // Restart before 6.5s fade timer expires -> reaction clears immediately
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            gameKey="standard::4:progressive"
            moves={0}
            tiles={[{ id: 'n1', value: 2, row: 0, col: 0 }]}
          />
        );
      });
      expect(latestMood).toBe('idle');
      expect(container.querySelector('.pet-patrol-walk')).not.toBeNull();
      expect(container.querySelector('.pet-sprite-gait')).not.toBeNull();

      // Advancing to move 1 of the new run does NOT resurrect old move 6 reaction
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="olive"
            gameKey="standard::4:progressive"
            moves={1}
            tiles={[{ id: 'n2', value: 4, row: 0, col: 0 }]}
          />
        );
      });
      expect(latestMood).toBe('idle');
    });

    it('resets peak floor when switching between Standard and Daily games while preserving Undo floor within the same game', async () => {
      // Standard game already reached 128
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="mochi"
            gameKey="standard::4:progressive"
            moves={20}
            tiles={[{ id: 's1', value: 128, row: 0, col: 0 }]}
          />
        );
      });

      // Switch to Daily game with peak 32 and fewer moves (10 < 20)
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="mochi"
            gameKey="daily:2026-12-31:4:progressive"
            moves={10}
            tiles={[{ id: 'd1', value: 32, row: 0, col: 0 }]}
          />
        );
      });

      // Creating 64 in Daily MUST celebrate even though Standard had 128
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="mochi"
            gameKey="daily:2026-12-31:4:progressive"
            moves={11}
            tiles={[{ id: 'd2', value: 64, row: 0, col: 0 }]}
          />
        );
        latestNotify?.({
          beforeTiles: [{ id: 'd1', value: 32, row: 0, col: 0 }],
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
          mergedCount: 1,
          highestMergedTile: 64,
          biggestTile: 64,
          comboStreak: 1,
          moveNumber: 11,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });

      expect(latestMood).toBe('milestone');
      expect(latestMessage).toContain('64');

      // Undo within same Daily game clears stale banner cleanly while keeping peak 64 floor
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="mochi"
            gameKey="daily:2026-12-31:4:progressive"
            moves={10}
            tiles={[{ id: 'd1', value: 32, row: 0, col: 0 }]}
          />
        );
      });
      expect(latestMood).toBe('idle');

      // Re-reaching 64 via Undo cannot re-celebrate 64
      await act(async () => {
        latestNotify?.({
          beforeTiles: [{ id: 'd1', value: 32, row: 0, col: 0 }],
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
          mergedCount: 1,
          highestMergedTile: 64,
          biggestTile: 64,
          comboStreak: 1,
          moveNumber: 11,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });
      expect(latestMood).toBe('idle');
    });

    it('emits Blitz crunch, Duel lead flip, and Game Over contextual reactions and renders AnimalAvatar offline fallback', async () => {
      // 1. Blitz <= 15s urgency
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="sunny"
            gameKey="standard::4:blitz"
            moves={12}
            tiles={[{ id: 't1', value: 64, row: 0, col: 0 }]}
            isBlitz={true}
            blitzSeconds={14}
          />
        );
      });
      expect(latestMood).toBe('bad');
      expect(latestMessage).toContain('14s left in Blitz');

      // 2. Duel lead flip from trailing (-100) to leading (+250)
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="koa"
            gameKey="duel::DUEL-1:4:progressive"
            moves={5}
            tiles={[{ id: 't2', value: 64, row: 0, col: 0 }]}
            duelScoreDelta={-100}
          />
        );
      });
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="koa"
            gameKey="duel::DUEL-1:4:progressive"
            moves={8}
            tiles={[{ id: 't3', value: 128, row: 0, col: 0 }]}
            duelScoreDelta={250}
          />
        );
      });
      expect(latestMood).toBe('good');
      expect(latestMessage).toContain('Lead flipped');

      // 3. AnimalAvatar renders paw fallback cleanly when sprite sheet probe fails to load,
      //    clears failedId when a later probe succeeds via onload, and cleans up on unmount
      const origImage = globalThis.Image;
      const probes: Array<{
        onload: (() => void) | null;
        onerror: (() => void) | null;
        src: string;
      }> = [];
      vi.stubGlobal(
        'Image',
        function MockProbeImage() {
          const probe = {
            onload: null as (() => void) | null,
            onerror: null as (() => void) | null,
            src: '',
          };
          probes.push(probe);
          return probe;
        } as unknown as typeof Image
      );
      try {
        await act(async () => {
          root!.render(<AnimalAvatar id="barnaby" />);
        });
        expect(probes).toHaveLength(1);
        await act(async () => {
          probes[0]?.onerror?.();
        });
        expect(container.textContent).toContain('🐾');

        // Switch to a different companion whose probe succeeds -> clears failedId
        await act(async () => {
          root!.render(<AnimalAvatar id="olive" />);
        });
        expect(probes).toHaveLength(2);
        expect(probes[0]?.onload).toBeNull();
        expect(probes[0]?.onerror).toBeNull();
        await act(async () => {
          probes[1]?.onload?.();
        });
        expect(container.textContent).not.toContain('🐾');

        // Switching back to barnaby does not show stale fallback while probing
        await act(async () => {
          root!.render(<AnimalAvatar id="barnaby" />);
        });
        expect(container.textContent).not.toContain('🐾');

        // Unmount cleans up both onload and onerror handlers
        await act(async () => {
          root!.unmount();
        });
        root = null;
        expect(probes[2]?.onload).toBeNull();
        expect(probes[2]?.onerror).toBeNull();
      } finally {
        vi.stubGlobal('Image', origImage);
      }
    });

    it('cancels in-flight move evaluation before showing Blitz crunch and Duel lead-flip reactions', async () => {
      let resolveEval!: (candidates: Array<{ dir: 'LEFT' | 'RIGHT'; score: number }>) => void;
      let capturedSignal: AbortSignal | undefined;
      vi.spyOn(aiWorkerClient, 'scoreCandidateMovesAsync').mockImplementation(
        (_tiles, _size, _mode, _blocked, signal) => {
          capturedSignal = signal;
          return new Promise((resolve) => {
            resolveEval = resolve;
          });
        }
      );

      // 1. Start in Blitz with >15s at move 1, then advance to move 6 so cooldown is satisfied
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="sunny"
            gameKey="standard::4:blitz"
            moves={1}
            tiles={[{ id: 't1', value: 16, row: 0, col: 0 }]}
            isBlitz={true}
            blitzSeconds={30}
          />
        );
      });
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="sunny"
            gameKey="standard::4:blitz"
            moves={6}
            tiles={[{ id: 't1', value: 16, row: 0, col: 0 }]}
            isBlitz={true}
            blitzSeconds={30}
          />
        );
      });
      await act(async () => {
        latestNotify?.({
          beforeTiles: [{ id: 't1', value: 16, row: 0, col: 0 }],
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'blitz',
          blockedCells: [],
          mergedCount: 0,
          highestMergedTile: 0,
          biggestTile: 16,
          comboStreak: 0,
          moveNumber: 6,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });
      expect(capturedSignal?.aborted).toBe(false);

      // Blitz crunch arrives -> aborts in-flight evaluation and shows crunch message
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="sunny"
            gameKey="standard::4:blitz"
            moves={6}
            tiles={[{ id: 't1', value: 16, row: 0, col: 0 }]}
            isBlitz={true}
            blitzSeconds={12}
          />
        );
      });
      expect(capturedSignal?.aborted).toBe(true);
      expect(latestMessage).toContain('12s left in Blitz');

      // Resolving the stale evaluation must not overwrite Blitz crunch
      await act(async () => {
        resolveEval([
          { dir: 'LEFT', score: 10 },
          { dir: 'RIGHT', score: 90 },
        ]);
        await Promise.resolve();
      });
      expect(latestMessage).toContain('12s left in Blitz');

      // 2. Duel lead-flip also aborts an in-flight evaluation
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="koa"
            gameKey="duel::DUEL-2:4:progressive"
            moves={1}
            tiles={[{ id: 'd1', value: 32, row: 0, col: 0 }]}
            duelScoreDelta={-50}
          />
        );
      });
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="koa"
            gameKey="duel::DUEL-2:4:progressive"
            moves={12}
            tiles={[{ id: 'd1', value: 32, row: 0, col: 0 }]}
            duelScoreDelta={-50}
          />
        );
      });
      await act(async () => {
        latestNotify?.({
          beforeTiles: [{ id: 'd1', value: 32, row: 0, col: 0 }],
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
          mergedCount: 0,
          highestMergedTile: 0,
          biggestTile: 32,
          comboStreak: 0,
          moveNumber: 12,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });
      expect(capturedSignal?.aborted).toBe(false);

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="koa"
            gameKey="duel::DUEL-2:4:progressive"
            moves={12}
            tiles={[{ id: 'd1', value: 32, row: 0, col: 0 }]}
            duelScoreDelta={150}
          />
        );
      });
      expect(capturedSignal?.aborted).toBe(true);
      expect(latestMessage).toContain('Lead flipped');

      await act(async () => {
        resolveEval([
          { dir: 'LEFT', score: 10 },
          { dir: 'RIGHT', score: 90 },
        ]);
        await Promise.resolve();
      });
      expect(latestMessage).toContain('Lead flipped');
    });

    it('reacts to Duel opponent milestone crossings (>= 128), cancels pending move evaluation, and resets across rounds', async () => {
      const direct = buildContextReaction('barnaby', { kind: 'duel-milestone', tileValue: 512 });
      expect(direct.mood).toBe('bad');
      expect(direct.message).toContain('512');

      let resolveEval!: (candidates: Array<{ dir: 'LEFT' | 'RIGHT'; score: number }>) => void;
      let capturedSignal: AbortSignal | undefined;
      vi.spyOn(aiWorkerClient, 'scoreCandidateMovesAsync').mockImplementation(
        (_tiles, _size, _mode, _blocked, signal) => {
          capturedSignal = signal;
          return new Promise((resolve) => {
            resolveEval = resolve;
          });
        }
      );

      // Start Duel Round 1 at move 1, then advance to move 6 so move-eval cooldown is satisfied
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1:1:4:progressive"
            moves={1}
            tiles={[{ id: 'm1', value: 32, row: 0, col: 0 }]}
            duelOppBiggestTile={64}
          />
        );
      });
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1:1:4:progressive"
            moves={6}
            tiles={[{ id: 'm1', value: 32, row: 0, col: 0 }]}
            duelOppBiggestTile={64}
          />
        );
      });
      expect(latestMood).toBe('idle');

      // Kick off an in-flight move evaluation
      await act(async () => {
        latestNotify?.({
          beforeTiles: [{ id: 'm1', value: 32, row: 0, col: 0 }],
          direction: 'LEFT',
          gridSize: 4,
          spawnMode: 'progressive',
          blockedCells: [],
          mergedCount: 0,
          highestMergedTile: 0,
          biggestTile: 32,
          comboStreak: 0,
          moveNumber: 6,
          fromAutoPlay: false,
          isGameOver: false,
        });
      });
      expect(capturedSignal?.aborted).toBe(false);

      // Opponent crosses 128 -> aborts pending eval and shows duel-milestone reaction
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1:1:4:progressive"
            moves={6}
            tiles={[{ id: 'm1', value: 32, row: 0, col: 0 }]}
            duelOppBiggestTile={128}
          />
        );
      });
      expect(capturedSignal?.aborted).toBe(true);
      expect(latestMood).toBe('bad');
      expect(latestMessage).toContain('128');

      // Stale evaluation resolving afterwards must not clobber opponent milestone
      await act(async () => {
        resolveEval([
          { dir: 'LEFT', score: 10 },
          { dir: 'RIGHT', score: 90 },
        ]);
        await Promise.resolve();
      });
      expect(latestMessage).toContain('128');

      // Opponent advancing to 256 triggers another milestone reaction
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1:1:4:progressive"
            moves={7}
            tiles={[{ id: 'm1', value: 32, row: 0, col: 0 }]}
            duelOppBiggestTile={256}
          />
        );
      });
      expect(latestMessage).toContain('256');

      // Switching to Round 2 resets tracking so 128 triggers again in Round 2 (even at moves=0)
      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1-R2:2:4:progressive"
            moves={0}
            tiles={[{ id: 'm2', value: 2, row: 0, col: 0 }]}
            duelOppBiggestTile={2}
          />
        );
      });
      expect(latestMood).toBe('idle');

      await act(async () => {
        root!.render(
          <CompanionHookHarness
            enabled={true}
            companionId="barnaby"
            gameKey="duel::DUEL-M1-R2:2:4:progressive"
            moves={0}
            tiles={[{ id: 'm2', value: 2, row: 0, col: 0 }]}
            duelOppBiggestTile={128}
          />
        );
      });
      expect(latestMood).toBe('bad');
      expect(latestMessage).toContain('128');
    });
  });
});
