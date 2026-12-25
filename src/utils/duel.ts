import type { DuelChallenge, GridSize, SpawnMode } from '../types/game';

const CODE_WORDS = ['NOVA', 'APEX', 'GOLD', 'CUBE', 'FLUX', 'PEAK', 'SOLAR', 'SPARK'];

export function generateDuelSeed(): string {
  const prefix = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

function sanitizeSeed(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleaned.length < 3 || cleaned.length > 24) return null;
  return cleaned;
}

function sanitizeChallenger(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (code < 32 || (code >= 127 && code <= 159)) return false;
      if (
        (code >= 0x200b && code <= 0x200f) ||
        (code >= 0x2028 && code <= 0x202f) ||
        (code >= 0x2060 && code <= 0x206f) ||
        code === 0xfeff
      ) {
        return false;
      }
      return ch !== '<' && ch !== '>';
    })
    .join('')
    .trim()
    .slice(0, 32);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function parseDuelFromSearch(search: string): DuelChallenge | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const seed = sanitizeSeed(params.get('seed'));
    if (!seed) return null;

    const rawTarget = Number.parseInt(params.get('target') || '0', 10);
    const targetScore = Number.isFinite(rawTarget) && rawTarget > 0 ? Math.min(rawTarget, 100_000_000) : 0;

    const rawGrid = params.get('grid');
    const gridSize: GridSize = rawGrid === '5' ? 5 : rawGrid === '6' ? 6 : 4;
    const rawMode = params.get('mode');
    const spawnMode: SpawnMode =
      rawMode === 'classic' ||
      rawMode === 'fibonacci' ||
      rawMode === 'arcade' ||
      rawMode === 'blitz' ||
      rawMode === 'maze'
        ? rawMode
        : 'progressive';

    return {
      seed,
      targetScore,
      challengerName: sanitizeChallenger(params.get('by')),
      gridSize,
      spawnMode,
    };
  } catch {
    return null;
  }
}

export function buildDuelShareUrl(duel: DuelChallenge): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://2048-online-leaderboard.vercel.app';

  const params = new URLSearchParams({
    seed: duel.seed,
    grid: String(duel.gridSize),
    mode: duel.spawnMode,
  });

  if (duel.targetScore > 0) {
    params.set('target', String(duel.targetScore));
  }
  if (duel.challengerName) {
    params.set('by', duel.challengerName.slice(0, 32));
  }

  return `${origin}/?${params.toString()}`;
}
