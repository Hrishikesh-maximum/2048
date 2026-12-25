import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogA11y } from '../utils/dialogA11y';

export const SuspenseFallback: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div
    role="status"
    className="min-h-dvh flex items-center justify-center text-xs font-medium"
    style={{ background: 'var(--bg-page)', color: 'var(--text-muted)' }}
  >
    <span className="surface-card px-4 py-2 rounded-xl">{label}</span>
  </div>
);

/**
 * Accessible loading dialog shown while lazy modals hydrate, trapping Tab and restoring opener focus on cancel.
 */
export const ModalSuspenseFallback: React.FC<{ onClose: () => void; label?: string }> = ({
  onClose,
  label = 'Loading…',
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 animate-modal-backdrop"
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
        className="surface-card px-5 py-3 rounded-xl text-xs font-medium outline-none flex items-center gap-2.5"
        style={{ color: 'var(--text-muted)', boxShadow: 'var(--modal-shadow)' }}
      >
        <span role="status">{label}</span>
        <button
          type="button"
          onClick={onClose}
          className="min-w-11 min-h-11 w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
