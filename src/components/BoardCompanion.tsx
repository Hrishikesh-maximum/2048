import React, { useEffect, useRef, useState } from 'react';
import type { CompanionId } from '../types/settings';
import {
  getCompanionBodyType,
  getCompanionById,
  type CompanionMood,
  type CompanionReaction,
} from '../utils/companions';
import { AnimalAvatar } from './AnimalAvatar';

interface BoardCompanionProps {
  companionId: CompanionId;
  reaction: CompanionReaction | null;
  moves: number;
  animationsEnabled?: boolean;
}

const MOOD_BADGES: Record<
  'milestone' | 'good' | 'bad' | 'pat',
  { label: string; color: string; bg: string }
> = {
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
  pat: {
    label: 'Happy',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
  },
};

export const BoardCompanion: React.FC<BoardCompanionProps> = ({
  companionId,
  reaction,
  moves,
  animationsEnabled = true,
}) => {
  const character = getCompanionById(companionId);
  const [patInfo, setPatInfo] = useState<{ id: CompanionId; until: number } | null>(null);
  const [patBounce, setPatBounce] = useState(false);
  const bounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPatted = patInfo !== null && patInfo.id === companionId;

  useEffect(() => {
    if (!isPatted) return;
    const t = setTimeout(() => {
      setPatInfo(null);
      setPatBounce(false);
    }, 3200);
    return () => clearTimeout(t);
  }, [isPatted]);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current !== null) {
        clearTimeout(bounceTimerRef.current);
      }
    };
  }, []);

  const effectiveMood: CompanionMood = reaction
    ? reaction.mood
    : isPatted
      ? 'pat'
      : 'idle';

  const badge = effectiveMood === 'idle' ? null : MOOD_BADGES[effectiveMood];
  const displayText = reaction
    ? reaction.message
    : isPatted
      ? character.patLine
      : moves === 0
        ? character.greeting
        : character.idleLine;

  const bodyType = getCompanionBodyType(character.id);
  const patrolClass =
    !animationsEnabled || effectiveMood !== 'idle'
      ? ''
      : bodyType === 'quadruped-walk'
        ? 'pet-patrol-walk'
        : bodyType === 'bird-slide'
          ? 'pet-patrol-slide'
          : bodyType === 'bird-waddle'
            ? 'pet-patrol-hop'
            : '';

  const handlePatPet = () => {
    setPatInfo({ id: companionId, until: Date.now() + 3200 });
    setPatBounce(true);
    if (bounceTimerRef.current !== null) {
      clearTimeout(bounceTimerRef.current);
    }
    bounceTimerRef.current = setTimeout(() => {
      bounceTimerRef.current = null;
      setPatBounce(false);
    }, 550);
  };

  return (
    <div
      className="board-companion relative z-20 w-full px-1 -mb-2 flex items-end gap-2 pointer-events-none"
      data-testid="board-companion"
      data-companion-id={character.id}
      data-companion-mood={effectiveMood}
    >
      {/* Top-of-board walking track so 4-legged animals patrol sideways along the rim */}
      <div className="relative shrink-0 w-[96px] sm:w-[132px] flex items-end justify-start overflow-visible">
        <div className={patrolClass}>
          <button
            type="button"
            onClick={handlePatPet}
            aria-label={`Pet ${character.name} (${character.species})`}
            title={`${character.name} (${character.species} · ${character.trait}) — Click to pet`}
            className={`pointer-events-auto relative flex items-end justify-center overflow-visible cursor-pointer bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 rounded-lg transition-transform ${
              animationsEnabled && (patBounce || effectiveMood === 'milestone')
                ? 'pet-pat-hop'
                : ''
            }`}
            style={{
              filter: 'drop-shadow(0 4px 6px rgba(0, 0, 0, 0.28))',
            }}
          >
            <AnimalAvatar
              id={character.id}
              width={84}
              height={68}
              animate={animationsEnabled}
              pose={effectiveMood}
              className="w-[72px] h-[60px] sm:w-[84px] sm:h-[68px]"
            />
          </button>
        </div>
      </div>

      {/* Speech bubble cleanly beside the walking track */}
      <div
        className="pointer-events-auto relative flex-1 min-w-0 mb-3 px-3 py-2 rounded-xl border transition-colors"
        style={{
          backgroundColor: 'var(--surface-card)',
          borderColor:
            effectiveMood === 'milestone' || effectiveMood === 'good' || effectiveMood === 'pat'
              ? 'color-mix(in srgb, var(--accent) 45%, var(--border-hairline))'
              : 'var(--border-hairline)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <span
          aria-hidden="true"
          className="absolute -left-[5px] bottom-3 w-2 h-2 rotate-45 border-l border-b"
          style={{
            backgroundColor: 'var(--surface-card)',
            borderColor:
              effectiveMood === 'milestone' || effectiveMood === 'good' || effectiveMood === 'pat'
                ? 'color-mix(in srgb, var(--accent) 45%, var(--border-hairline))'
                : 'var(--border-hairline)',
          }}
        />

        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-xs font-semibold leading-tight shrink-0"
              style={{ color: 'var(--text-primary)' }}
            >
              {character.name}
            </span>
            {badge && (
              <span
                className="px-2 py-0.5 rounded-lg text-xs font-medium leading-none shrink-0"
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
            className="text-xs sm:text-[13px] leading-snug line-clamp-2 mt-0.5"
            style={{
              color: reaction || isPatted ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
            title={displayText}
          >
            {displayText}
          </p>
        </div>
      </div>
    </div>
  );
};
