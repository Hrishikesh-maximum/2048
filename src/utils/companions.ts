import type { Direction, SpawnMode } from '../types/game';
import type { CompanionId } from '../types/settings';
import type { ScoredMoveCandidate } from './hintAI';

export type CompanionMood = 'idle' | 'milestone' | 'good' | 'bad' | 'pat';
export type CompanionBodyType = 'bird-perch' | 'bird-slide' | 'bird-waddle' | 'quadruped-walk';

const BODY_TYPE_MAP: Record<CompanionId, CompanionBodyType> = {
  barnaby: 'bird-perch',
  pebble: 'bird-slide',
  sunny: 'bird-waddle',
  mochi: 'quadruped-walk',
  biscuit: 'quadruped-walk',
  olive: 'quadruped-walk',
  pippin: 'quadruped-walk',
  koa: 'quadruped-walk',
  nori: 'quadruped-walk',
  clover: 'quadruped-walk',
  hazel: 'quadruped-walk',
  maple: 'quadruped-walk',
  miso: 'quadruped-walk',
  bramble: 'quadruped-walk',
};

export function getCompanionBodyType(id: CompanionId): CompanionBodyType {
  return BODY_TYPE_MAP[id];
}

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
  trait: string;
  role: string;
  accentColor: string;
  greeting: string;
  idleLine: string;
  patLine: string;
  milestones: readonly string[];
  goodMoves: readonly string[];
  badMoves: readonly string[];
}

export const COMPANIONS: readonly CompanionCharacter[] = [
  {
    id: 'barnaby',
    name: 'Barnaby',
    species: 'Owl',
    trait: 'Twists head',
    role: 'Wise Strategist',
    accentColor: '#d97706',
    greeting: 'Hoo! Perched up top—keep your highest tile in a corner.',
    idleLine: 'Swiveling to watch your corner chain',
    patLine: 'Hoo-hoo! Gentle feather scritches appreciated.',
    milestones: [
      'Hoo-ray! New {tile} tile forged — keep that stack tidy!',
      'Wise merge! Welcome {tile} to the board.',
      'Splendid craft — {tile} gleams right on cue.',
    ],
    goodMoves: [
      'Clean {dir} slide — sharp board vision!',
      'Thoughtful alignment! Open lanes stayed intact.',
      'Well played — your top corner stays anchored.',
    ],
    badMoves: [
      'Hoo... tricky angle. {bestDir} kept your corner safer.',
      'Careful — sliding {bestDir} avoids boxing small tiles in.',
      'Watch the perch! {bestDir} left far cleaner breathing room.',
    ],
  },
  {
    id: 'mochi',
    name: 'Mochi',
    species: 'Fox',
    trait: 'Jumps joyfully',
    role: 'Quick Trickster',
    accentColor: '#ea580c',
    greeting: 'Ears up! Hopping ready for a slick tile chain.',
    idleLine: 'Bouncing lightly on the board edge',
    patLine: 'Yip! Lucky ear-rub boost activated!',
    milestones: [
      'Yip! Brand-new {tile} unlocked — up and at it!',
      'Foxy leap! {tile} just snapped cleanly into place.',
      'Boom, {tile}! You make this look effortless.',
    ],
    goodMoves: [
      'Smooth {dir}! Quick instincts right there.',
      'Nice pounce! That kept the whole chain flowing.',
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
    trait: 'Belly slides',
    role: 'Cool Tactician',
    accentColor: '#0284c7',
    greeting: 'Waddle up! Stay cool and glide merges into place.',
    idleLine: 'Belly-sliding across the top rim',
    patLine: 'Waddle-waddle! Smooth flippers ready.',
    milestones: [
      'Ice-cool! Fresh {tile} tile on deck!',
      'Crisp precision — hello {tile}!',
      'Frosty streak! That {tile} shines.',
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
    species: 'Dog',
    trait: 'Sniffs around',
    role: 'Loyal Pup',
    accentColor: '#eab308',
    greeting: 'Arf! Sniffing out big merges together!',
    idleLine: 'Sniffing the next merge trail',
    patLine: 'Arf arf! Tail going turbo for belly rubs!',
    milestones: [
      'Woof! {tile} crafted — great merge!',
      'Arf arf! Sniffed out a gleaming {tile}!',
      'Tail wags! {tile} is looking unstoppable.',
    ],
    goodMoves: [
      'Arf! Awesome {dir} — right on the scent!',
      'Good move! Kept the whole pack together cleanly.',
      'Snappy {dir}! Sets up the next tasty merge.',
    ],
    badMoves: [
      'Ruff turn... {bestDir} kept your high tiles safer.',
      'Uh-oh! {bestDir} dodged crowding the corner.',
      'Careful pup — {bestDir} left way better paths.',
    ],
  },
  {
    id: 'olive',
    name: 'Olive',
    species: 'Cat',
    trait: 'Yawns & naps',
    role: 'Sleepy Critic',
    accentColor: '#8b5cf6',
    greeting: 'Mrrrow... curling up here. Keep that corner neat.',
    idleLine: 'Yawning softly on top of the board',
    patLine: 'Prrrr... right behind the ears, please.',
    milestones: [
      'Purr-fect. Woke up for a shiny new {tile}.',
      'Impressive {tile} — worthy of a slow blink.',
      'Sleek work. {tile} approves.',
    ],
    goodMoves: [
      'Clean {dir}. Almost feline grace.',
      'Neat call — not a single wasted cell.',
      'Sharp eye. Back to my catnap cleanly.',
    ],
    badMoves: [
      'Yawn—watch out! {bestDir} kept your corner tidier.',
      'Clumsy paw! {bestDir} spared those empty spaces.',
      'Careful — sliding {bestDir} kept your stack intact.',
    ],
  },
  {
    id: 'pippin',
    name: 'Pippin',
    species: 'Bunny',
    trait: 'Wiggles ears',
    role: 'Nimble Hopper',
    accentColor: '#ec4899',
    greeting: 'Ears perked! Ready to hop through neat chains.',
    idleLine: 'Twitching long ears above the grid',
    patLine: 'Thump-thump! Nose wiggles for ear pats.',
    milestones: [
      'Hop-hooray! Brand-new {tile} sprouted!',
      'Springy merge — welcome {tile}!',
      'Zoom! That {tile} looks super fresh.',
    ],
    goodMoves: [
      'Quick {dir}! Those ears knew it.',
      'Breezy hop — kept empty burrows ready.',
      'Clean {dir} tuck! Setup is spotless.',
    ],
    badMoves: [
      'Oops! {bestDir} kept way more hopping room.',
      'Careful, ears down — {bestDir} avoided a corner jam.',
      'Tight squeeze! Sliding {bestDir} was cleaner.',
    ],
  },
  {
    id: 'koa',
    name: 'Koa',
    species: 'Koala',
    trait: 'Sleepy sway',
    role: 'Zen Lounger',
    accentColor: '#64748b',
    greeting: 'Slow blinks... steady slides build big tiles.',
    idleLine: 'Clinging cozily and swaying gently',
    patLine: 'Mmm... cozy eucalyptus vibes.',
    milestones: [
      'Cozy milestone — fresh {tile} settled nicely!',
      'Calm and steady wins {tile}!',
      'Oh lovely, a gleaming new {tile}.',
    ],
    goodMoves: [
      'Peaceful {dir} — zero panic, pure flow.',
      'Zen call! Everything drifted into order.',
      'Gentle {dir} keeps the board balanced.',
    ],
    badMoves: [
      'Easy there — {bestDir} kept the rhythm calmer.',
      'Watch out — {bestDir} kept low tiles unstuck.',
      'Bit bumpy! {bestDir} preserved nicer lanes.',
    ],
  },
  {
    id: 'nori',
    name: 'Nori',
    species: 'Red Panda',
    trait: 'Waves paw',
    role: 'Cheerful Guide',
    accentColor: '#dc2626',
    greeting: 'Hiya! Waving from the top shelf — let us chain merges!',
    idleLine: 'Waving a friendly paw from the ledge',
    patLine: 'High-paw! Sending cozy panda luck!',
    milestones: [
      'Yay! {tile} just arrived — big paw five!',
      'Superb! {tile} lights up the board.',
      'Bravo! {tile} climbed right up!',
    ],
    goodMoves: [
      'High-paw for {dir}! Awesome spacing.',
      'Great {dir} weave — merges are lined up.',
      'Spot on! Kept the big tiles cozy.',
    ],
    badMoves: [
      'Psst! {bestDir} left much safer escape spots.',
      'Hold up — {bestDir} kept your chain unbroken.',
      'Tough bump! {bestDir} was a cleaner lane.',
    ],
  },
  {
    id: 'sunny',
    name: 'Sunny',
    species: 'Duckling',
    trait: 'Flaps wings',
    role: 'Plucky Spark',
    accentColor: '#f59e0b',
    greeting: 'Quack! Flapping ready for golden 2048 tiles!',
    idleLine: 'Paddling wings happily overhead',
    patLine: 'Quack! Happy wing flutter for pats!',
    milestones: [
      'Quack-tastic! A bright new {tile} hatched!',
      'Splashy merge! Look at {tile} glow.',
      'Wing flaps! {tile} is flying high!',
    ],
    goodMoves: [
      'Zippy {dir}! Right in the sweet spot.',
      'Splash hit! Clean merges waiting next.',
      'Golden {dir} — kept the pond clear!',
    ],
    badMoves: [
      'Quack—careful! {bestDir} kept more space clear.',
      'Ruffled feathers! {bestDir} protected your stack.',
      'Watch the splash! {bestDir} was steadier.',
    ],
  },
  {
    id: 'clover',
    name: 'Clover',
    species: 'Frog',
    trait: 'Ribbit puffs',
    role: 'Pond Tactician',
    accentColor: '#16a34a',
    greeting: 'Ribbit! Perched patiently for leapfrog merges.',
    idleLine: 'Puffing cheek pouches between turns',
    patLine: 'Ribbit! Big hop ready on your command!',
    milestones: [
      'Ribbit! Leaped cleanly to {tile}!',
      'Fresh lilypad — welcome {tile}!',
      'Giant hop! {tile} landed smoothly.',
    ],
    goodMoves: [
      'Snappy {dir}! Pure pond precision.',
      'Clean leap — kept open lilypads free.',
      'Ribbit-approved {dir} setup!',
    ],
    badMoves: [
      'Croak... {bestDir} kept your corner dry.',
      'Watch out — {bestDir} dodged a cramped pond.',
      'Slippery jump! {bestDir} saved more space.',
    ],
  },
  {
    id: 'hazel',
    name: 'Hazel',
    species: 'Hedgehog',
    trait: 'Nose pokes',
    role: 'Careful Scout',
    accentColor: '#b45309',
    greeting: 'Snuffle! Tucked neatly above — watch every edge.',
    idleLine: 'Poking a tiny nose over the ledge',
    patLine: 'Snuffle-boop! Quills tucked nice and soft.',
    milestones: [
      'Ooh, spiky sharp! New {tile} uncovered!',
      'Cozy roll right into {tile}!',
      'Wonderful find — hello {tile}!',
    ],
    goodMoves: [
      'Careful {dir} — safely tucked!',
      'Smart scout! Zero tiny tiles marooned.',
      'Neat {dir} roll into order.',
    ],
    badMoves: [
      'Prickly turn! {bestDir} kept your edge safer.',
      'Watch out — {bestDir} left gentler lanes.',
      'Owie, tight corner! {bestDir} opened space.',
    ],
  },
  {
    id: 'maple',
    name: 'Maple',
    species: 'Squirrel',
    trait: 'Flicks tail',
    role: 'Acorn Collector',
    accentColor: '#9a3412',
    greeting: 'Chitter! Gathering matching tiles like golden acorns.',
    idleLine: 'Nibbling an acorn with tail flicking',
    patLine: 'Chitter! Sharing a lucky golden acorn!',
    milestones: [
      'Stash upgraded! Brand-new {tile}!',
      'Acorn prize! {tile} tucked away safely.',
      'Zippy stash — {tile} shines bright!',
    ],
    goodMoves: [
      'Quick {dir}! Packed the stash neatly.',
      'Nimble {dir} — future merges sorted!',
      'Clean harvest — plenty of open branches.',
    ],
    badMoves: [
      'Dropped a nut! {bestDir} guarded the stash.',
      'Watch out — {bestDir} kept corners clear.',
      'Tangled branches! {bestDir} was much tidier.',
    ],
  },
  {
    id: 'miso',
    name: 'Miso',
    species: 'Otter',
    trait: 'Claps paws',
    role: 'River Optimist',
    accentColor: '#0ea5e9',
    greeting: 'Clap-clap! Floating smoothly along the board rim.',
    idleLine: 'Bobbing and clapping little paws',
    patLine: 'Clap-clap! Cheering every tidy slide!',
    milestones: [
      'Happy claps! You crafted {tile}!',
      'Smooth current right into {tile}!',
      'Splendid {tile} — otter perfection!',
    ],
    goodMoves: [
      'Smooth {dir}! Effortless river flow.',
      'Tidy current — merges glide right together.',
      'Applause for {dir}! Very clean control.',
    ],
    badMoves: [
      'Choppy wave! {bestDir} kept the stream open.',
      'Careful — {bestDir} avoided trapping low tiles.',
      'Watch that eddy! {bestDir} was safer.',
    ],
  },
  {
    id: 'bramble',
    name: 'Bramble',
    species: 'Panda',
    trait: 'Chomps & nods',
    role: 'Chill Guardian',
    accentColor: '#475569',
    greeting: 'Munch... cozy bamboo watch from the top edge.',
    idleLine: 'Nodding warmly while munching',
    patLine: 'Munch-nod! Strong bamboo spirit with you.',
    milestones: [
      'Big bear nod! Welcome {tile}!',
      'Bamboo cheer — new {tile} stacked!',
      'Mighty {tile} achieved cleanly!',
    ],
    goodMoves: [
      'Solid {dir}! Sturdy board balance.',
      'Grand {dir} — top chain looks rock steady.',
      'Approved nod! Plenty of breathing space.',
    ],
    badMoves: [
      'Heavy tumble! {bestDir} kept the stack upright.',
      'Watch out — {bestDir} saved crucial corner space.',
      'Careful step — {bestDir} kept merges open.',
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

export type ContextReactionEvent =
  | { kind: 'blitz-crunch'; secondsLeft: number }
  | { kind: 'combo-fever'; comboStreak: number }
  | { kind: 'duel-overtake'; ahead: boolean }
  | { kind: 'duel-milestone'; tileValue: number }
  | { kind: 'duel-finish'; won: boolean }
  | { kind: 'game-over'; biggestTile: number };

/**
 * Generates contextual companion reactions outside static move scoring —
 * Blitz time crunch, high-combo momentum, Duel lead flips, and run wrap-ups.
 */
export function buildContextReaction(
  companionId: CompanionId,
  event: ContextReactionEvent
): { mood: 'milestone' | 'good' | 'bad'; message: string } {
  const companion = getCompanionById(companionId);
  switch (event.kind) {
    case 'blitz-crunch':
      return {
        mood: 'bad',
        message: `${event.secondsLeft}s left in Blitz — keep chaining merges!`,
      };
    case 'combo-fever':
      return {
        mood: 'good',
        message: `${event.comboStreak}× combo streak! ${companion.name} loves the tempo.`,
      };
    case 'duel-overtake':
      return event.ahead
        ? { mood: 'good', message: `Lead flipped! Ahead now — hold your corner.` }
        : { mood: 'bad', message: `Rival just surged ahead — chase a big merge!` };
    case 'duel-milestone':
      return {
        mood: 'bad',
        message: `Rival just forged ${event.tileValue} — stay sharp!`,
      };
    case 'duel-finish':
      return event.won
        ? { mood: 'milestone', message: `Duel victory locked in! Ready for the next round.` }
        : { mood: 'good', message: `Tough Duel! Hit Rematch to run back a fresh seed.` };
    case 'game-over':
      return {
        mood: 'good',
        message:
          event.biggestTile >= 512
            ? `Strong ${event.biggestTile} run — inspect mistakes or run it back!`
            : `Clean effort! Watch the corner line next round.`,
      };
  }
}
