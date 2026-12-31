import type { Direction, SpawnMode } from '../types/game';
import type { CompanionId } from '../types/settings';
import type { ScoredMoveCandidate } from './hintAI';

export type CompanionMood = 'idle' | 'milestone' | 'good' | 'bad';

export interface CompanionReaction {
  id: number;
  mood: CompanionMood;
  message: string;
  moveNumber: number;
}

export interface CompanionCharacter {
  id: CompanionId;
  name: string;
  species: string;
  role: string;
  accentColor: string;
  greeting: string;
  idleLine: string;
  milestones: readonly string[];
  goodMoves: readonly string[];
  badMoves: readonly string[];
}

export const COMPANIONS: readonly CompanionCharacter[] = [
  {
    id: 'barnaby',
    name: 'Barnaby',
    species: 'Owl',
    role: 'Wise Strategist',
    accentColor: '#d97706',
    greeting: 'Hoo! Anchor your highest tile cleanly in one corner.',
    idleLine: 'Watching your corner chain',
    milestones: [
      'Hoo-ray! New {tile} tile forged — keep that stack tidy!',
      'Wise merge! Welcome {tile} to the board.',
      'Splendid build — {tile} is glowing right on schedule.',
    ],
    goodMoves: [
      'Clean {dir} slide — sharp board vision!',
      'Thoughtful alignment! You preserved open lanes.',
      'Well played — your highest tiles stay anchored.',
    ],
    badMoves: [
      'Hoo... tricky angle. {bestDir} kept your corner safer.',
      'Careful — sliding {bestDir} avoids boxing small tiles in.',
      'Watch that corner! {bestDir} left far cleaner breathing room.',
    ],
  },
  {
    id: 'mochi',
    name: 'Mochi',
    species: 'Fox',
    role: 'Quick Trickster',
    accentColor: '#ea580c',
    greeting: 'Ears up! Let us weave a slick tile chain.',
    idleLine: 'Ready for a slick merge',
    milestones: [
      'Yip! Brand-new {tile} unlocked — keep that streak rolling!',
      'Foxy craft! {tile} just snapped into place.',
      'Boom, {tile}! You make this look effortless.',
    ],
    goodMoves: [
      'Smooth {dir}! Quick instincts right there.',
      'Nice find! That kept the whole chain flowing.',
      'Clever sweep — plenty of space left to maneuver.',
    ],
    badMoves: [
      'Whoa! {bestDir} kept that big stack much tidier.',
      'Oof, tight pinch — {bestDir} would have saved open cells.',
      'Sneaky trap! Sliding {bestDir} kept your merges lined up.',
    ],
  },
  {
    id: 'pebble',
    name: 'Pebble',
    species: 'Penguin',
    role: 'Cool Tactician',
    accentColor: '#0284c7',
    greeting: 'Stay cool and glide merges into place.',
    idleLine: 'Keeping lanes frost-clear',
    milestones: [
      'Ice-cool! Fresh {tile} tile on deck!',
      'Crisp precision — hello {tile}!',
      'Frosty streak! That {tile} looks sharp.',
    ],
    goodMoves: [
      'Crisp {dir}! Cleanest glide on the board.',
      'Cool head! You kept escape lanes wide open.',
      'Tidy slide — smooth rhythm all around.',
    ],
    badMoves: [
      'Thin ice! Sliding {bestDir} kept way more breathing room.',
      'Brr, choppy turn — {bestDir} protected the anchor.',
      'Slippery spot! {bestDir} avoided trapping low tiles.',
    ],
  },
  {
    id: 'biscuit',
    name: 'Biscuit',
    species: 'Shiba',
    role: 'Cheerful Pup',
    accentColor: '#eab308',
    greeting: 'Arf! Ready to fetch a shiny 2048!',
    idleLine: 'Wagging for your next combo',
    milestones: [
      'Woof! {tile} crafted — great merge!',
      'Arf arf! A gleaming new {tile} tile!',
      'Tail wags! {tile} is looking unstoppable.',
    ],
    goodMoves: [
      'Arf! Awesome {dir} — right where it belongs!',
      'Good move! Kept the whole pack together cleanly.',
      'Snappy {dir}! That sets up the next big merge.',
    ],
    badMoves: [
      'Ruff turn... {bestDir} kept your high tiles safer.',
      'Uh-oh! {bestDir} dodged crowding the corner.',
      'Careful pup — {bestDir} left way better merge paths.',
    ],
  },
  {
    id: 'olive',
    name: 'Olive',
    species: 'Cat',
    role: 'Sharp Critic',
    accentColor: '#8b5cf6',
    greeting: 'Meow. Keep that corner tidy, please.',
    idleLine: 'Inspecting your paw work',
    milestones: [
      'Purr-fect. A shiny new {tile} on the shelf.',
      'Impressive {tile} — you earned a slow blink.',
      'Sleek work. {tile} approves.',
    ],
    goodMoves: [
      'Clean {dir}. Almost feline precision.',
      'Neat call — not a single wasted cell.',
      'Sharp eye. That line stayed remarkably orderly.',
    ],
    badMoves: [
      'Hiss — {bestDir} kept your corner out of trouble.',
      'Clumsy paw! {bestDir} spared those empty spaces.',
      'Careful — sliding {bestDir} kept your stack intact.',
    ],
  },
] as const;

const COMPANION_MAP = new Map<CompanionId, CompanionCharacter>(
  COMPANIONS.map((c) => [c.id, c])
);

export function isValidCompanionId(val: unknown): val is CompanionId {
  return typeof val === 'string' && COMPANION_MAP.has(val as CompanionId);
}

export function getCompanionById(id: CompanionId): CompanionCharacter {
  return COMPANION_MAP.get(id) ?? COMPANIONS[0];
}

const DIR_LABELS: Record<Direction, string> = {
  UP: 'Up',
  DOWN: 'Down',
  LEFT: 'Left',
  RIGHT: 'Right',
};

function pickTemplate(templates: readonly string[], seed: number): string {
  return templates[Math.abs(seed) % templates.length] ?? templates[0];
}

function formatLine(
  template: string,
  vars: { tile?: number; dir?: Direction; bestDir?: Direction }
): string {
  return template
    .replaceAll('{tile}', vars.tile !== undefined ? String(vars.tile) : '')
    .replaceAll('{dir}', vars.dir ? DIR_LABELS[vars.dir] : '')
    .replaceAll('{bestDir}', vars.bestDir ? DIR_LABELS[vars.bestDir] : '');
}

export function buildMilestoneReactionMessage(
  companionId: CompanionId,
  tileValue: number,
  moveNumber: number
): string {
  const c = getCompanionById(companionId);
  return formatLine(pickTemplate(c.milestones, tileValue + moveNumber), {
    tile: tileValue,
  });
}

export function getMilestoneThreshold(spawnMode: SpawnMode): number {
  return spawnMode === 'fibonacci' ? 34 : 32;
}

export const COMPANION_COOLDOWN_MOVES = 4;
export const COMPANION_COMBO_COOLDOWN_MOVES = 3;
export const COMPANION_BAD_MOVE_DELTA = 8.0;
export const COMPANION_STANDOUT_DELTA = 5.0;

export interface MoveEvaluationInput {
  companionId: CompanionId;
  playedDir: Direction;
  candidates: ScoredMoveCandidate[];
  moveNumber: number;
  movesSinceReaction: number;
  mergedCount: number;
  highestMergedTile: number;
  comboStreak: number;
}

/**
 * Evaluates a completed manual move using scored AI candidates and decides
 * whether the companion should praise, warn, or stay respectfully quiet.
 */
export function evaluateMoveForCompanion(
  input: MoveEvaluationInput
): { mood: 'good' | 'bad'; message: string } | null {
  const {
    companionId,
    playedDir,
    candidates,
    moveNumber,
    movesSinceReaction,
    mergedCount,
    highestMergedTile,
    comboStreak,
  } = input;

  if (moveNumber < 4 || candidates.length < 2) {
    return null;
  }

  const best = candidates[0];
  const played = candidates.find((c) => c.dir === playedDir);
  if (!played) return null;

  const companion = getCompanionById(companionId);
  const loss = best.score - played.score;

  // Catches genuine strategic blunders or lethal traps without nitpicking close ties
  const walkedIntoDeadEnd = played.score < -5000 && best.score > -5000;
  if (
    movesSinceReaction >= COMPANION_COOLDOWN_MOVES &&
    (walkedIntoDeadEnd || (best.dir !== playedDir && loss >= COMPANION_BAD_MOVE_DELTA))
  ) {
    return {
      mood: 'bad',
      message: formatLine(pickTemplate(companion.badMoves, moveNumber), {
        dir: playedDir,
        bestDir: best.dir,
      }),
    };
  }

  const secondBest = candidates[1];
  const leadMargin = secondBest ? best.score - secondBest.score : 0;
  const bigBurst = comboStreak >= 3 || mergedCount >= 2 || highestMergedTile >= 64;
  const minGap = bigBurst ? COMPANION_COMBO_COOLDOWN_MOVES : COMPANION_COOLDOWN_MOVES;

  if (movesSinceReaction < minGap) {
    return null;
  }

  const foundClearBest = best.dir === playedDir && leadMargin >= COMPANION_STANDOUT_DELTA;
  const periodicSteadyPlay =
    loss <= 0.15 && movesSinceReaction >= COMPANION_COOLDOWN_MOVES * 2;

  if (
    (best.dir === playedDir && (foundClearBest || bigBurst)) ||
    (loss <= 1.2 && bigBurst) ||
    periodicSteadyPlay
  ) {
    return {
      mood: 'good',
      message: formatLine(pickTemplate(companion.goodMoves, moveNumber + mergedCount), {
        dir: playedDir,
        bestDir: best.dir,
      }),
    };
  }

  return null;
}
