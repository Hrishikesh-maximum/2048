import React from 'react';
import { X } from 'lucide-react';
import type { CompanionId } from '../types/settings';
import { getCompanionById, type CompanionReaction } from '../utils/companions';
import { AnimalAvatar } from './AnimalAvatar';

interface BoardCompanionProps {
  companionId: CompanionId;
  reaction: CompanionReaction | null;
  moves: number;
  animationsEnabled?: boolean;
  onClose: () => void;
}

const MOOD_BADGES: Record<'milestone' | 'good' | 'bad', { label: string; color: string; bg: string }> = {
  milestone: {
    label: 'New Tile',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
  },
  good: {
    label: 'Nice Move',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
  },
  bad: {
    label: 'Watch Out',
    color: 'var(--text-primary)',
    bg: 'var(--surface-raised)',
  },
};

export const BoardCompanion: React.FC<BoardCompanionProps> = ({
  companionId,
  reaction,
  moves,
  animationsEnabled = true,
  onClose,
}) => {
  const character = getCompanionById(companionId);
  const mood = reaction?.mood ?? 'idle';
  const badge = mood === 'idle' ? null : MOOD_BADGES[mood];
  const displayText = reaction
    ? reaction.message
    : moves === 0
      ? character.greeting
      : character.idleLine;

  return (
    <div
      className="board-companion relative w-full mb-1.5 flex items-end gap-2"
      data-testid="board-companion"
      data-companion-id={character.id}
      data-companion-mood={mood}
    >
      {/* Full-body animated animal sitting directly on top of the board shelf */}
      <div
        className={`shrink-0 flex items-end justify-center px-0.5 pb-0.5 border-b-2 overflow-visible ${
          animationsEnabled && (mood === 'milestone' || mood === 'good')
            ? 'animate-tile-merge'
            : ''
        }`}
        style={{
          borderColor: 'var(--border-hairline)',
        }}
        title={`${character.name} (${character.species} · ${character.trait})`}
      >
        <AnimalAvatar
          id={character.id}
          width={48}
          height={40}
          animate={animationsEnabled}
        />
      </div>

      {/* Speech bubble pill beside the seated companion */}
      <div
        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl flex items-center gap-2 border transition-colors"
        style={{
          backgroundColor: 'var(--surface-card)',
          borderColor:
            mood === 'milestone' || mood === 'good'
              ? 'var(--accent)'
              : 'var(--border-hairline)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="text-xs font-bold leading-tight shrink-0"
              style={{ color: 'var(--text-primary)' }}
            >
              {character.name}
            </span>
            <span
              className="text-xs truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {character.species}
            </span>
            {badge && (
              <span
                className="px-1.5 py-0.5 rounded-full text-[11px] font-semibold leading-none shrink-0"
                style={{
                  color: badge.color,
                  backgroundColor: badge.bg,
                }}
              >
                {badge.label}
              </span>
            )}
          </div>
          <p
            role="status"
            aria-atomic="true"
            className="text-xs leading-snug truncate mt-0.5"
            style={{
              color: reaction ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
            title={displayText}
          >
            {displayText}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${character.name} companion`}
          title={`Close companion (re-enable ${character.name} in Settings)`}
          className="shrink-0 flex items-center justify-center min-h-[44px] min-w-[44px] -my-2 -mr-1.5 sm:min-h-[32px] sm:min-w-[32px] sm:my-0 sm:mr-0 rounded-lg opacity-75 hover:opacity-100 transition-opacity"
          style={{ color: 'var(--text-muted)' }}
        >
          <X size={15} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
};
