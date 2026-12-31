import React from 'react';
import {
  LogOut,
  Mail,
  Settings,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AuthUser } from '../types/auth';
import { MoreMenu } from './MoreMenu';

interface TopUtilityNavProps {
  user: AuthUser | null;
  hasSidebarCards: boolean;
  isScrolled: boolean;
  soundEnabled: boolean;
  isMoreMenuOpen: boolean;
  isDarkTheme: boolean;
  hintsEnabled: boolean;
  isAutoPlaying: boolean;
  autoPlayBlocked: boolean;
  unlockedBadgeCount: number;
  signInButtonRef: React.RefObject<HTMLButtonElement | null>;
  settingsButtonRef: React.RefObject<HTMLButtonElement | null>;
  onSignOut: () => void;
  onOpenLogin: () => void;
  onOpenLeaderboard: () => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onMoreMenuOpenChange: (open: boolean) => void;
  onOpenReplay: () => void;
  onToggleAutoPlay: () => void;
  onOpenStats: () => void;
  onOpenAchievements: () => void;
  onChallengeFriend: () => void;
  onToggleLightDark: () => void;
  onOpenHowToPlay: () => void;
}

/** Sticky floating-pill top navigation bar with account status, quick toggles, and More menu. */
export const TopUtilityNav: React.FC<TopUtilityNavProps> = ({
  user,
  hasSidebarCards,
  isScrolled,
  soundEnabled,
  isMoreMenuOpen,
  isDarkTheme,
  hintsEnabled,
  isAutoPlaying,
  autoPlayBlocked,
  unlockedBadgeCount,
  signInButtonRef,
  settingsButtonRef,
  onSignOut,
  onOpenLogin,
  onOpenLeaderboard,
  onToggleSound,
  onOpenSettings,
  onMoreMenuOpenChange,
  onOpenReplay,
  onToggleAutoPlay,
  onOpenStats,
  onOpenAchievements,
  onChallengeFriend,
  onToggleLightDark,
  onOpenHowToPlay,
}) => (
  <nav
    aria-label="Workspace utilities"
    className={`surface-pill sticky top-2 z-30 w-full mx-auto mb-2.5 flex items-center justify-between gap-2 text-xs rounded-full transition-[padding,box-shadow] duration-200 ${
      isScrolled ? 'px-3 py-1' : 'px-3.5 py-1.5'
    } ${hasSidebarCards ? 'max-w-[500px] md:max-w-[780px]' : 'max-w-[500px]'}`}
  >
    <div className="flex items-center gap-2.5 min-w-0">
      {user ? (
        <div className="flex items-center gap-1.5 min-w-0">
          <UserCheck size={14} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
            {user.displayName}
          </span>
          <span className="hidden sm:inline truncate" style={{ color: 'var(--text-muted)' }}>
            {user.email}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 min-w-0" style={{ color: 'var(--text-muted)' }}>
          <Mail size={13} strokeWidth={1.6} className="shrink-0" />
          <span className="truncate">Guest mode</span>
        </div>
      )}

      <button
        ref={signInButtonRef}
        type="button"
        onClick={user ? onSignOut : onOpenLogin}
        className="icon-btn-group inline-flex items-center gap-1 min-h-10 sm:min-h-0 px-2 -ml-1 sm:px-1.5 sm:ml-0 rounded-full text-xs font-medium whitespace-nowrap hover:bg-[var(--surface-raised)] transition-colors shrink-0 cursor-pointer"
        style={{ color: 'var(--text-secondary)' }}
      >
        {user ? (
          <>
            <LogOut size={12} strokeWidth={1.6} className="icon-nudge-left" />
            <span>Sign out</span>
          </>
        ) : (
          <span>Sign in</span>
        )}
      </button>
    </div>

    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
      <button
        type="button"
        onClick={onOpenLeaderboard}
        className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
        style={{ color: 'var(--text-secondary)' }}
        title="Global Highscores"
        aria-label="Global Highscores"
      >
        <Trophy size={16} strokeWidth={1.6} className="icon-pop" />
      </button>

      <button
        type="button"
        onClick={onToggleSound}
        className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
        style={{ color: soundEnabled ? 'var(--text-secondary)' : '#e5484d' }}
        title={soundEnabled ? 'Mute sound (M)' : 'Enable sound (M)'}
        aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
      >
        {soundEnabled ? (
          <Volume2 size={16} strokeWidth={1.6} className="icon-pop" />
        ) : (
          <VolumeX size={16} strokeWidth={1.6} className="icon-pop" />
        )}
      </button>

      <button
        ref={settingsButtonRef}
        type="button"
        onClick={onOpenSettings}
        className="icon-btn-group inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
        style={{ color: 'var(--text-secondary)' }}
        title="Settings & 18 Themes"
        aria-label="Open Settings"
      >
        <Settings size={16} strokeWidth={1.6} className="icon-spin" />
      </button>

      <MoreMenu
        isOpen={isMoreMenuOpen}
        onOpenChange={onMoreMenuOpenChange}
        isDarkTheme={isDarkTheme}
        hintsEnabled={hintsEnabled}
        isAutoPlaying={isAutoPlaying}
        autoPlayBlocked={autoPlayBlocked}
        unlockedBadgeCount={unlockedBadgeCount}
        onOpenReplay={onOpenReplay}
        onToggleAutoPlay={onToggleAutoPlay}
        onOpenStats={onOpenStats}
        onOpenAchievements={onOpenAchievements}
        onChallengeFriend={onChallengeFriend}
        onToggleLightDark={onToggleLightDark}
        onOpenHowToPlay={onOpenHowToPlay}
      />
    </div>
  </nav>
);
