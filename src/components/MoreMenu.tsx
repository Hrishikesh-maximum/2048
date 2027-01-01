import React, { useEffect, useRef } from 'react';
import {
  Award,
  BarChart3,
  Bot,
  Film,
  HelpCircle,
  Moon,
  MoreHorizontal,
  Square,
  Sun,
  Swords,
  X,
} from 'lucide-react';

interface MoreMenuProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isDarkTheme: boolean;
  hintsEnabled: boolean;
  isAutoPlaying: boolean;
  autoPlayBlocked: boolean;
  unlockedBadgeCount: number;
  onOpenReplay: () => void;
  onToggleAutoPlay: () => void;
  onOpenStats: () => void;
  onOpenAchievements: () => void;
  onChallengeFriend: () => void;
  onToggleLightDark: () => void;
  onOpenHowToPlay: () => void;
}

/**
 * Overflow menu containing secondary game tools with Arrow/Home/End/Escape navigation
 * and automatic opener focus restoration.
 */
export const MoreMenu: React.FC<MoreMenuProps> = ({
  isOpen,
  onOpenChange,
  isDarkTheme,
  hintsEnabled,
  isAutoPlaying,
  autoPlayBlocked,
  unlockedBadgeCount,
  onOpenReplay,
  onToggleAutoPlay,
  onOpenStats,
  onOpenAchievements,
  onChallengeFriend,
  onToggleLightDark,
  onOpenHowToPlay,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const closeMenu = (restoreFocus = true) => {
    onOpenChange(false);
    if (restoreFocus) {
      buttonRef.current?.focus();
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
    );
    items[0]?.focus();

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onOpenChange(false);
        buttonRef.current?.focus();
      }
    };
    const handleMenuEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleMenuEsc);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleMenuEsc);
    };
  }, [isOpen, onOpenChange]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
    );
    if (items.length === 0) return;

    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[currentIdx === -1 ? 0 : (currentIdx + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[currentIdx === -1 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  };

  const isButton = true;
  return (
    <div ref={menuRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (isOpen ? closeMenu(true) : onOpenChange(true))}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="More options"
        title="Stats, Achievements, Replay, AI & Help"
        className={`icon-btn-group relative inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer whitespace-nowrap ${
          isButton ? '' : ''
        }`}
        style={{
          backgroundColor: isOpen ? 'var(--accent-soft)' : undefined,
          color: isOpen ? 'var(--accent)' : 'var(--text-primary)',
        }}
      >
        <MoreHorizontal size={16} strokeWidth={1.6} className="icon-pop" />
        {(isAutoPlaying || unlockedBadgeCount > 0) && (
          <span
            className="absolute top-2 right-2 sm:top-1.5 sm:right-1.5 w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        )}
      </button>

      {isOpen && (
        <>
          <div
            onClick={() => closeMenu(true)}
            className="fixed inset-0 z-40 sm:hidden animate-modal-backdrop"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
            aria-hidden="true"
          />
          <div
            ref={panelRef}
            role="menu"
            aria-label="Game menu"
            onKeyDown={handleKeyDown}
            className="surface-card fixed inset-x-0 bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-2xl sm:rounded-2xl sm:inset-x-auto sm:bottom-auto sm:pb-1.5 sm:absolute sm:right-0 sm:top-full sm:mt-1.5 [@media(orientation:landscape)_and_(max-height:540px)]:fixed [@media(orientation:landscape)_and_(max-height:540px)]:inset-x-auto [@media(orientation:landscape)_and_(max-height:540px)]:right-4 [@media(orientation:landscape)_and_(max-height:540px)]:top-3 [@media(orientation:landscape)_and_(max-height:540px)]:bottom-auto [@media(orientation:landscape)_and_(max-height:540px)]:mt-0 [@media(orientation:landscape)_and_(max-height:540px)]:max-h-[calc(100dvh-1.5rem)] z-50 sm:w-60 p-2 sm:p-1.5 animate-modal-card sm:animate-grow-menu-right max-h-[82dvh] overflow-y-auto"
            style={{ boxShadow: 'var(--modal-shadow)' }}
          >
            <div
              className="flex items-center justify-between gap-2 px-2 pb-1.5 mb-1 sm:hidden"
              style={{ borderBottom: '1px solid var(--border-hairline)' }}
            >
              <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Menu
              </span>
              <button
                type="button"
                onClick={() => closeMenu(true)}
                className="w-11 h-11 -mr-1 inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-raised)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close menu"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                onOpenReplay();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                <Film size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                <span>Run Replay &amp; Mistakes</span>
              </span>
              <kbd className="keycap hidden sm:inline-flex">R</kbd>
            </button>

            {hintsEnabled && (
              <button
                type="button"
                role="menuitem"
                disabled={autoPlayBlocked}
                onClick={() => {
                  closeMenu(true);
                  onToggleAutoPlay();
                }}
                className={`icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap focus:bg-[var(--surface-raised)] transition-colors ${
                  autoPlayBlocked
                    ? 'opacity-45 cursor-not-allowed'
                    : 'hover:bg-[var(--surface-raised)] cursor-pointer'
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                <span className="inline-flex items-center gap-2.5 sm:gap-2">
                  {isAutoPlaying ? (
                    <Square size={14} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Bot size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                  )}
                  <span>{isAutoPlaying ? 'Stop AI Auto-Pilot' : 'AI Auto-Pilot'}</span>
                </span>
                <kbd className="keycap hidden sm:inline-flex">Shift+Space</kbd>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                onOpenStats();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                <BarChart3 size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                <span>Player Statistics</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                onOpenAchievements();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                <Award size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                <span>Achievements</span>
              </span>
              <span className="font-mono text-xs sm:text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {unlockedBadgeCount}/15
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(true);
                onChallengeFriend();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                <Swords size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                <span>Challenge Friend (Duel)</span>
              </span>
            </button>

            <div className="my-1" style={{ borderTop: '1px solid var(--border-hairline)' }} />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(true);
                onToggleLightDark();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                {isDarkTheme ? (
                  <Sun size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                ) : (
                  <Moon size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                )}
                <span>{isDarkTheme ? 'Switch to Light' : 'Switch to Dark'}</span>
              </span>
              <kbd className="keycap hidden sm:inline-flex">T</kbd>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                onOpenHowToPlay();
              }}
              className="icon-btn-group w-full flex items-center justify-between gap-2 h-11 sm:h-9 px-3 sm:px-2.5 rounded-xl text-sm sm:text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] focus:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="inline-flex items-center gap-2.5 sm:gap-2">
                <HelpCircle size={15} strokeWidth={1.6} style={{ color: 'var(--text-secondary)' }} />
                <span>How to Play</span>
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
