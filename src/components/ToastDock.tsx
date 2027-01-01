import React from 'react';
import { Award, RefreshCw, Swords, X } from 'lucide-react';
import type { AchievementDefinition } from '../utils/achievements';
import { pickReadableInk } from '../utils/contrast';

interface ToastDockProps {
  achievementToast: AchievementDefinition | null;
  duelToast: string | null;
  swUpdateReady?: boolean;
  onDismissAchievement: () => void;
  onDismissDuel: () => void;
  onApplySwUpdate?: () => void;
  onDismissSwUpdate?: () => void;
}

/**
 * Bottom-docked notification container keeping Score/Best tiles unobstructed.
 */
export const ToastDock: React.FC<ToastDockProps> = ({
  achievementToast,
  duelToast,
  swUpdateReady = false,
  onDismissAchievement,
  onDismissDuel,
  onApplySwUpdate,
  onDismissSwUpdate,
}) => (
  <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-4 z-40 flex flex-col items-center sm:items-end gap-2 pointer-events-none">
    {achievementToast && (
      <div
        className="surface-soft-gradient pointer-events-auto flex items-center gap-2.5 pl-3 pr-1.5 py-2 rounded-2xl max-w-xs w-full sm:w-auto animate-modal-card"
        style={{ boxShadow: 'var(--shadow-colored)' }}
      >
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{
            backgroundColor: achievementToast.badgeColor,
            color: pickReadableInk(achievementToast.badgeColor, '#ffffff', 4.5),
          }}
        >
          <Award size={15} strokeWidth={1.75} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
            Achievement unlocked
          </p>
          <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {achievementToast.title}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismissAchievement}
          className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] shrink-0 cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>
      </div>
    )}

    {duelToast && (
      <div
        className="surface-card pointer-events-auto flex items-center gap-2 pl-3 pr-1.5 py-2 rounded-2xl max-w-xs w-full sm:w-auto animate-modal-card text-xs font-medium"
        style={{ color: 'var(--text-primary)', boxShadow: 'var(--shadow-colored)' }}
      >
        <Swords size={15} strokeWidth={1.6} className="shrink-0" style={{ color: 'var(--accent)' }} />
        <span className="flex-1 min-w-0">{duelToast}</span>
        <button
          type="button"
          onClick={onDismissDuel}
          className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] shrink-0 cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>
      </div>
    )}

    {swUpdateReady && onApplySwUpdate && (
      <div
        role="status"
        aria-live="polite"
        className="surface-card pointer-events-auto flex items-center gap-2 pl-3 pr-1.5 py-2 rounded-2xl max-w-xs w-full sm:w-auto animate-modal-card text-xs font-medium"
        style={{ color: 'var(--text-primary)', boxShadow: 'var(--shadow-colored)' }}
      >
        <RefreshCw size={14} strokeWidth={1.6} className="shrink-0" style={{ color: 'var(--accent)' }} />
        <span className="flex-1 min-w-0">New update ready</span>
        <button
          type="button"
          onClick={onApplySwUpdate}
          className="min-h-11 sm:min-h-0 sm:h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer hover:opacity-90"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
        >
          Refresh
        </button>
        {onDismissSwUpdate && (
          <button
            type="button"
            onClick={onDismissSwUpdate}
            className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] shrink-0 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        )}
      </div>
    )}
  </div>
);
