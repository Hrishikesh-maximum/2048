import type { GridSize, PlayMode, SpawnMode } from '../types/game';

export function buildShareSummary(params: {
  score: number;
  biggestTile: number;
  moves: number;
  timerSeconds: number;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  playMode: PlayMode;
}): string {
  const mins = Math.floor(params.timerSeconds / 60);
  const secs = params.timerSeconds % 60;
  const timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  const modeLabel =
    params.playMode === 'daily'
      ? 'Daily Challenge'
      : params.playMode === 'duel'
      ? 'Friend Duel'
      : params.spawnMode === 'classic'
      ? 'Classic'
      : params.spawnMode === 'fibonacci'
      ? 'Fibonacci'
      : params.spawnMode === 'arcade'
      ? 'Arcade'
      : params.spawnMode === 'blitz'
      ? 'Blitz 2:00'
      : params.spawnMode === 'maze'
      ? 'Maze'
      : 'Progressive';
  const url =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://2048-online-leaderboard.vercel.app';

  return [
    `🎮 2048 Modern (${params.gridSize}×${params.gridSize} • ${modeLabel})`,
    `🏆 Score: ${params.score.toLocaleString()} | Peak Tile: ${params.biggestTile}`,
    `⏱️ Time: ${timeStr} | Moves: ${params.moves}`,
    `Play: ${url}`,
  ].join('\n');
}

export async function copyShareSummary(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy textarea copy
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
  } catch {
    // ignore
  }

  return false;
}
