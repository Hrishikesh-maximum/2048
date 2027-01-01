import React, { useState } from 'react';
import { Check, Copy, LogOut, Swords } from 'lucide-react';
import type { GridSize, SpawnMode } from '../types/game';

export interface BoardDuelWaitingProps {
  seed: string;
  yourName: string;
  challengerName?: string;
  gridSize: GridSize;
  spawnMode: SpawnMode;
  targetScore?: number;
  error?: string | null;
  onCopyLink: () => Promise<boolean> | void;
  onExitDuel: () => void;
}

export const BoardDuelLobby: React.FC<BoardDuelWaitingProps> = ({
  seed,
  yourName,
  challengerName,
  gridSize,
  spawnMode,
  targetScore,
  error,
  onCopyLink,
  onExitDuel,
}) => {
  const [duelLinkCopied, setDuelLinkCopied] = useState(false);

  const handleCopyWaitingLink = async () => {
    const ok = await onCopyLink();
    if (ok !== false) {
      setDuelLinkCopied(true);
      setTimeout(() => setDuelLinkCopied(false), 2000);
    }
  };

  return (
    <div
      role="region"
      aria-label="Duel Lobby"
      data-testid="duel-waiting-overlay"
      className="surface-card w-full max-w-[328px] rounded-2xl p-4 sm:p-5 border text-center space-y-3"
      style={{
        borderColor: 'var(--border-hairline)',
        boxShadow: 'var(--card-shadow)',
      }}
    >
      <div className="flex flex-col items-center gap-2">
        <span
          className="w-10 h-10 rounded-xl inline-flex items-center justify-center"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <Swords size={16} strokeWidth={1.5} />
        </span>
        <h2
          className="text-base sm:text-lg font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {error ? 'Duel Room Full' : 'Waiting for Opponent'}
        </h2>
        <p className="text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
          {error
            ? error
            : seed.startsWith('QM-')
              ? 'Matched into open queue. Starts automatically when another player queues.'
              : 'Share the link below. The match starts automatically once both players join.'}
        </p>
      </div>

      <div className="space-y-2 text-left">
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
          style={{
            backgroundColor: 'var(--surface-subtle)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <span className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {yourName || 'You'}
          </span>
          <span
            className="inline-flex items-center gap-1 font-medium shrink-0"
            style={{ color: 'var(--semantic-positive, #16a34a)' }}
          >
            <span className="w-2 h-2 rounded-full bg-current" />
            Joined
          </span>
        </div>

        <div
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
          style={{
            backgroundColor: 'var(--surface-subtle)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <span className="truncate" style={{ color: 'var(--text-muted)' }}>
            {challengerName
              ? `Waiting for ${challengerName}…`
              : 'Waiting for 2nd player…'}
          </span>
          <span
            className="inline-flex items-center gap-1 font-medium shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            <span className="w-2 h-2 rounded-full bg-current" />
            Pending
          </span>
        </div>
      </div>

      <div
        className="text-xs font-medium slashed-zero-nums"
        style={{ color: 'var(--text-muted)' }}
      >
        Seed {seed} · {gridSize}×{gridSize} {spawnMode}
        {targetScore && targetScore > 0 ? ` · Target ${targetScore.toLocaleString()}` : ''}
      </div>

      <div className="flex items-center gap-2 pt-1">
        {!error && (
          <button
            type="button"
            onClick={() => void handleCopyWaitingLink()}
            className="flex-1 min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer hover:opacity-90 active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-page)',
            }}
          >
            {duelLinkCopied ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
            <span>{duelLinkCopied ? 'Link Copied' : 'Copy Invite Link'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onExitDuel}
          className="surface-raised min-h-11 sm:min-h-0 h-11 sm:h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer hover:opacity-90"
          style={{ color: 'var(--text-primary)' }}
        >
          <LogOut size={14} strokeWidth={1.5} />
          <span>Cancel</span>
        </button>
      </div>
    </div>
  );
};
