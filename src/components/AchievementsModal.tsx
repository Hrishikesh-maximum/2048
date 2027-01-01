import React, { useRef } from 'react';
import { Award, X, Lock, CheckCircle2 } from 'lucide-react';
import type { UnlockedAchievementsMap } from '../types/game';
import { ACHIEVEMENTS } from '../utils/achievements';
import { useDialogA11y } from '../utils/dialogA11y';
import { useScrolledPast, useSwipeBack } from '../hooks/useUiGestures';

interface AchievementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  unlocked: UnlockedAchievementsMap;
}

export const AchievementsModal: React.FC<AchievementsModalProps> = ({
  isOpen,
  onClose,
  unlocked,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isScrolled = useScrolledPast(10, listRef);

  useDialogA11y(isOpen, dialogRef);
  useSwipeBack({
    enabled: isOpen,
    onBack: onClose,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const unlockedCount = ACHIEVEMENTS.filter((a) => Object.hasOwn(unlocked, a.id)).length;
  const progressRatio = ACHIEVEMENTS.length > 0 ? unlockedCount / ACHIEVEMENTS.length : 0;
  const percent = Math.round(progressRatio * 100);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-modal-backdrop"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-md rounded-2xl p-4 sm:p-6 animate-modal-card max-h-[88dvh] flex flex-col"
        style={{ boxShadow: 'var(--modal-shadow)' }}
      >
        <div
          className={`flex items-center justify-between transition-[color,opacity] duration-200 ${
            isScrolled ? 'pb-2 mb-2' : 'pb-3 mb-3'
          }`}
          style={{ borderBottom: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Award size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-base font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                Achievements
              </h3>
              <p className="text-xs slashed-zero-nums" style={{ color: 'var(--text-muted)' }}>
                {unlockedCount} of {ACHIEVEMENTS.length} unlocked ({percent}%)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-9 sm:h-9 min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close achievements"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Progress Bar */}
        <div
          className="w-full h-2 rounded-full overflow-hidden mb-4"
          style={{ backgroundColor: 'var(--surface-raised)' }}
        >
          <div
            className="w-full h-full rounded-full origin-left transition-transform duration-300"
            style={{
              transform: `scaleX(${progressRatio})`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>

        {/* Badges List */}
        <div ref={listRef} className="flex-1 overflow-y-auto space-y-2 pr-1">
          {ACHIEVEMENTS.map((badge) => {
            const unlockedAt = unlocked[badge.id];
            const isUnlocked = Boolean(unlockedAt);
            return (
              <div
                key={badge.id}
                className={`surface-subtle flex items-start justify-between gap-3 p-3 rounded-xl ${
                  isUnlocked ? '' : 'opacity-70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-1"
                    style={{
                      backgroundColor: 'var(--surface-raised)',
                      border: '1px solid var(--border-hairline)',
                      color: isUnlocked ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {isUnlocked ? (
                      <Award size={16} strokeWidth={1.5} />
                    ) : (
                      <Lock size={16} strokeWidth={1.5} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {badge.title}
                    </p>
                    <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-muted)' }}>
                      {badge.description}
                    </p>
                  </div>
                </div>

                {isUnlocked && (
                  <div className="flex flex-col items-end shrink-0">
                    <CheckCircle2
                      size={16}
                      strokeWidth={1.5}
                      style={{ color: 'var(--semantic-positive, #16a34a)' }}
                    />
                    <span
                      className="text-xs font-mono slashed-zero-nums mt-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {unlockedAt.slice(0, 10)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
