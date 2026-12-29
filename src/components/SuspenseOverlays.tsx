import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogA11y } from '../utils/dialogA11y';
import { SkeletonBlock, SkeletonLeaderboardRows } from './Skeleton';

export const SuspenseFallback: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div
    role="status"
    className="min-h-dvh flex flex-col items-center px-4 py-6"
    style={{ background: 'var(--bg-page)', color: 'var(--text-muted)' }}
  >
    <div className="w-full max-w-[840px] space-y-4">
      <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-9 w-28 rounded-lg" />
          <div className="space-y-1.5">
            <SkeletonBlock className="h-4 w-36" />
            <SkeletonBlock className="h-3 w-24" />
          </div>
        </div>
        <span className="surface-raised px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap">
          {label}
        </span>
      </div>
      <div className="surface-card rounded-2xl p-5 space-y-3">
        <SkeletonBlock className="h-5 w-40" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <SkeletonBlock className="h-28 rounded-xl" />
          <SkeletonBlock className="h-28 rounded-xl" />
          <SkeletonBlock className="h-28 rounded-xl hidden sm:block" />
        </div>
      </div>
    </div>
  </div>
);

/**
 * Accessible skeleton dialog shown while lazy modals hydrate, trapping Tab and restoring opener focus on cancel.
 */
export const ModalSuspenseFallback: React.FC<{
  onClose: () => void;
  label?: string;
  zIndexClass?: string;
}> = ({
  onClose,
  label = 'Loading…',
  zIndexClass = 'z-50',
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, dialogRef);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 animate-modal-backdrop`}
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="surface-card w-full max-w-sm rounded-2xl p-4 sm:p-5 space-y-3.5 animate-modal-card"
        style={{ color: 'var(--text-muted)', boxShadow: 'var(--modal-shadow)' }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <SkeletonBlock className="w-8 h-8 rounded-lg shrink-0" />
            <span role="status" className="text-xs font-medium truncate">
              {label}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
        <SkeletonLeaderboardRows rows={3} />
      </div>
    </div>
  );
};
