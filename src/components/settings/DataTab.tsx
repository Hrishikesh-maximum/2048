import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AuthUser, UserBestScores } from '../../types/auth';
import type { AppSettings } from '../../types/settings';
import { deleteCloudAccount, loginWithGmail, updateAccountCredentials } from '../../utils/api';

interface DataTabProps {
  settings: AppSettings;
  user?: AuthUser | null;
  googleOAuthEnabled?: boolean;
  confirmClearData: boolean;
  onCloseSettings: () => void;
  onOpenLogin?: () => void;
  onAccountUpdated?: (user: AuthUser, bestScores?: UserBestScores) => void;
  onAccountDeleted?: () => void;
  onStatusMessage?: (msg: string) => void;
  onErrorMessage?: (msg: string | null) => void;
  onExportBackup?: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  hasImportBackup: boolean;
  onClearScores?: () => void;
  hasClearLocalScores: boolean;
  onCancelClear: () => void;
}

export const DataTab: React.FC<DataTabProps> = (props) => {
  const accountKey = props.user ? `${props.user.id}:${props.user.email}` : 'guest';
  return <DataTabInner key={accountKey} {...props} />;
};

const DataTabInner: React.FC<DataTabProps> = ({
  settings,
  user,
  googleOAuthEnabled = false,
  confirmClearData,
  onCloseSettings,
  onOpenLogin,
  onAccountUpdated,
  onAccountDeleted,
  onStatusMessage,
  onErrorMessage,
  onExportBackup,
  onImportFile,
  hasImportBackup,
  onClearScores,
  hasClearLocalScores,
  onCancelClear,
}) => {
  const [showNameForm, setShowNameForm] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(user?.displayName ?? '');
  const [isSavingName, setIsSavingName] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [shortcutsExpanded, setShortcutsExpanded] = useState(true);
  const isMountedRef = useRef(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  const handleUpdateDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSavingName || isSavingPassword || isDeletingAccount) return;
    onErrorMessage?.(null);

    const cleanedName = Array.from(displayNameInput)
      .filter((ch) => {
        const code = ch.charCodeAt(0);
        return !(code < 32 || (code >= 127 && code <= 159)) && ch !== '<' && ch !== '>';
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleanedName.length < 2 || cleanedName.length > 40) {
      onErrorMessage?.('Player name must be between 2 and 40 characters.');
      return;
    }

    if (cleanedName === user.displayName) {
      setShowNameForm(false);
      return;
    }

    const submittedUserId = user.id;
    const submittedEmail = user.email;
    const requestSeq = ++requestSeqRef.current;

    setIsSavingName(true);
    let patchRes: Awaited<ReturnType<typeof updateAccountCredentials>>;
    try {
      patchRes = await updateAccountCredentials({ displayName: cleanedName });
    } finally {
      if (isMountedRef.current && requestSeqRef.current === requestSeq) {
        setIsSavingName(false);
      }
    }

    if (!isMountedRef.current || requestSeqRef.current !== requestSeq) {
      return;
    }

    if (!patchRes.ok || !patchRes.user) {
      onErrorMessage?.(patchRes.error || 'Could not update player name right now.');
      return;
    }

    if (patchRes.user.id !== submittedUserId || patchRes.user.email !== submittedEmail) {
      return;
    }

    setDisplayNameInput(patchRes.user.displayName);
    setShowNameForm(false);
    onAccountUpdated?.(patchRes.user);
    onStatusMessage?.('Player name updated');
  };

  const handleAttachPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSavingPassword) return;
    onErrorMessage?.(null);
    if (newPassword.trim().length === 0 || newPassword.length < 8 || newPassword.length > 128) {
      onErrorMessage?.('Password must be between 8 and 128 characters.');
      return;
    }

    const submittedUserId = user.id;
    const submittedEmail = user.email;
    const requestSeq = ++requestSeqRef.current;

    if (user.hasPassword) {
      if (currentPassword.trim().length === 0) {
        onErrorMessage?.('Enter your current password.');
        return;
      }
      setIsSavingPassword(true);
      let patchRes: Awaited<ReturnType<typeof updateAccountCredentials>>;
      try {
        patchRes = await updateAccountCredentials({
          currentPassword,
          newPassword,
        });
      } finally {
        if (isMountedRef.current && requestSeqRef.current === requestSeq) {
          setIsSavingPassword(false);
        }
      }
      if (!isMountedRef.current || requestSeqRef.current !== requestSeq) {
        return;
      }
      if (!patchRes.ok || !patchRes.user) {
        onErrorMessage?.(patchRes.error || 'Could not update password right now.');
        return;
      }
      if (patchRes.user.id !== submittedUserId || patchRes.user.email !== submittedEmail) {
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      onAccountUpdated?.(patchRes.user);
      onStatusMessage?.('Account password updated');
      return;
    }

    setIsSavingPassword(true);
    let res: Awaited<ReturnType<typeof loginWithGmail>>;
    try {
      res = await loginWithGmail(submittedEmail, undefined, {
        mode: 'signup',
        password: newPassword,
      });
    } finally {
      if (isMountedRef.current && requestSeqRef.current === requestSeq) {
        setIsSavingPassword(false);
      }
    }

    if (!isMountedRef.current || requestSeqRef.current !== requestSeq) {
      return;
    }

    if (!res.ok || !res.user) {
      onErrorMessage?.(res.error || 'Could not set account password right now.');
      return;
    }

    if (res.user.id !== submittedUserId || res.user.email !== submittedEmail) {
      return;
    }

    setNewPassword('');
    setShowPasswordForm(false);
    onAccountUpdated?.(res.user, res.bestScores);
    onStatusMessage?.('Password attached to your account');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isDeletingAccount) return;
    onErrorMessage?.(null);
    if (user.hasPassword && deletePassword.trim().length === 0) {
      onErrorMessage?.('Enter your current password to delete this account.');
      return;
    }

    const requestSeq = ++requestSeqRef.current;
    setIsDeletingAccount(true);
    let res: Awaited<ReturnType<typeof deleteCloudAccount>>;
    try {
      res = await deleteCloudAccount(
        user.hasPassword ? { currentPassword: deletePassword } : { confirmDelete: true }
      );
    } finally {
      if (isMountedRef.current && requestSeqRef.current === requestSeq) {
        setIsDeletingAccount(false);
      }
    }

    if (!isMountedRef.current || requestSeqRef.current !== requestSeq) {
      return;
    }
    if (!res.ok) {
      onErrorMessage?.(res.error || 'Could not delete account right now.');
      return;
    }

    setDeletePassword('');
    setShowDeleteForm(false);
    onAccountDeleted?.();
    onStatusMessage?.('Account and cloud scores deleted');
  };

  return (
    <section className="space-y-4">
      {/* Account & Sync Card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Mail size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {user ? `Signed in as ${user.displayName}` : 'Playing in Guest Mode'}
              </h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                {user
                  ? `Syncing highscores and stats (${user.email})`
                  : 'Sign in with email & password or Google to save global highscores and sync stats'}
              </p>
            </div>
          </div>

          {onOpenLogin && (
            <button
              type="button"
              onClick={() => {
                onCloseSettings();
                onOpenLogin();
              }}
              className="min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              {user ? 'Switch Account / Sign Out' : 'Sign In / Create Account'}
            </button>
          )}
        </div>

        {/* In-place Account Profile, Security & Linking Actions */}
        {user && (
          <div
            className="pt-3 flex flex-col gap-3"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSavingName || isSavingPassword || isDeletingAccount}
                onClick={() => {
                  onErrorMessage?.(null);
                  setShowPasswordForm(false);
                  setShowDeleteForm(false);
                  setDisplayNameInput(user.displayName);
                  setShowNameForm((prev) => !prev);
                }}
                className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <Pencil size={14} strokeWidth={1.5} />
                <span>{showNameForm ? 'Cancel name edit' : 'Edit player name'}</span>
              </button>

              {user.hasGoogleLinked && (
                <span
                  className="surface-subtle inline-flex items-center gap-2 h-8 px-3 rounded-lg text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ShieldCheck size={14} strokeWidth={1.5} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Google linked</span>
                </span>
              )}

              {user.hasPassword && (
                <span
                  className="surface-subtle inline-flex items-center gap-2 h-8 px-3 rounded-lg text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <KeyRound size={14} strokeWidth={1.5} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Password enabled</span>
                </span>
              )}

              {googleOAuthEnabled && user.hasGoogleLinked === false && (
                <button
                  type="button"
                  onClick={() => {
                    window.location.assign('/api/auth/google');
                  }}
                  className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ShieldCheck size={14} strokeWidth={1.5} />
                  <span>Link Google account</span>
                </button>
              )}

              {(user.hasPassword === false || user.hasPassword === true) && (
                <button
                  type="button"
                  disabled={isSavingName || isSavingPassword || isDeletingAccount}
                  onClick={() => {
                    onErrorMessage?.(null);
                    setShowNameForm(false);
                    setShowDeleteForm(false);
                    setShowPasswordForm((prev) => !prev);
                  }}
                  className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <KeyRound size={14} strokeWidth={1.5} />
                  <span>
                    {showPasswordForm
                      ? 'Cancel password setup'
                      : user.hasPassword
                      ? 'Change password'
                      : 'Set account password'}
                  </span>
                </button>
              )}

              {onAccountDeleted && (
                <button
                  type="button"
                  disabled={isSavingName || isDeletingAccount || isSavingPassword}
                  onClick={() => {
                    onErrorMessage?.(null);
                    setShowNameForm(false);
                    setShowPasswordForm(false);
                    setShowDeleteForm((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/25 disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                  <span>{showDeleteForm ? 'Cancel account deletion' : 'Delete account'}</span>
                </button>
              )}
            </div>

            {showNameForm && (
              <form onSubmit={handleUpdateDisplayName} className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  id="settings-player-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="nickname"
                  aria-label="Player name"
                  value={displayNameInput}
                  onChange={(e) => {
                    setDisplayNameInput(e.target.value);
                    onErrorMessage?.(null);
                  }}
                  placeholder="Player name (2–40 chars)"
                  className="surface-subtle flex-1 min-w-[180px] h-11 sm:h-10 px-3 rounded-lg text-xs sm:text-sm focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  style={{ color: 'var(--text-primary)' }}
                />
                <button
                  type="submit"
                  disabled={isSavingName}
                  className="min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                  }}
                >
                  {isSavingName ? 'Saving…' : 'Save name'}
                </button>
              </form>
            )}

            {showPasswordForm && (user.hasPassword === false || user.hasPassword === true) && (
              <form onSubmit={handleAttachPassword} className="flex flex-wrap items-center gap-2 pt-1">
                {user.hasPassword && (
                  <input
                    id="settings-current-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      onErrorMessage?.(null);
                    }}
                    placeholder="Current password"
                    className="surface-subtle flex-1 min-w-[160px] h-11 sm:h-10 px-3 rounded-lg text-xs sm:text-sm focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                )}
                <div className="relative flex-1 min-w-[200px]">
                  <input
                    id="settings-account-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      onErrorMessage?.(null);
                    }}
                    placeholder={user.hasPassword ? 'New password (min 8 chars)' : 'Choose password (min 8 chars)'}
                    className="surface-subtle w-full h-11 sm:h-10 pl-3 pr-10 rounded-lg text-xs sm:text-sm focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    aria-pressed={showNewPassword}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-md hover:bg-[var(--surface-raised)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showNewPassword ? <EyeOff size={14} strokeWidth={1.5} /> : <Eye size={14} strokeWidth={1.5} />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                  }}
                >
                  {isSavingPassword ? 'Saving…' : 'Save password'}
                </button>
              </form>
            )}

            {showDeleteForm && onAccountDeleted && (
              <form
                onSubmit={handleDeleteAccount}
                className="p-3 rounded-xl bg-red-500/8 border border-red-500/25 flex flex-wrap items-center gap-2"
              >
                <p className="w-full text-xs font-medium text-red-600 dark:text-red-400">
                  Permanently deletes your cloud account, highscores, stats, and synced profile
                </p>
                {user.hasPassword && (
                  <input
                    id="settings-delete-password"
                    type="password"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => {
                      setDeletePassword(e.target.value);
                      onErrorMessage?.(null);
                    }}
                    placeholder="Confirm current password"
                    className="surface-subtle flex-1 min-w-[180px] h-11 sm:h-10 px-3 rounded-lg text-xs sm:text-sm focus-visible:ring-2 focus-visible:ring-red-500/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                )}
                <button
                  type="submit"
                  disabled={isDeletingAccount}
                  className="min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap bg-red-600 hover:bg-red-700 text-white disabled:opacity-60 cursor-pointer"
                >
                  {isDeletingAccount ? 'Deleting…' : 'Confirm delete account'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

    {/* Collapsible Keyboard Shortcuts Cheat Sheet */}
    <div className="surface-card rounded-2xl p-4 sm:p-5">
      <button
        type="button"
        aria-expanded={shortcutsExpanded}
        onClick={() => setShortcutsExpanded((prev) => !prev)}
        className="w-full min-h-11 sm:min-h-9 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Keyboard Shortcuts
        </h3>
        <ChevronDown
          size={16}
          strokeWidth={1.5}
          className={`shrink-0 transition-transform duration-200 ${shortcutsExpanded ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>
      <div className="collapsible-grid" data-collapsed={!shortcutsExpanded}>
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-3">
            {[
              { keys: '↑ ↓ ← →', action: 'Slide tiles (all directions)' },
              {
                keys: 'W A S D',
                action: settings.wasdEnabled
                  ? 'Alternate movement keys'
                  : 'Disabled in Gameplay settings',
              },
              {
                keys: 'H',
                action: settings.hintsEnabled
                  ? 'Suggest best next move (Hint)'
                  : 'Disabled in Gameplay settings',
              },
              { keys: 'Shift+Space / Space', action: 'Start AI Auto-Pilot · Space stops' },
              { keys: '1 / 2 / 3', action: 'Arcade Power-Ups (Hammer / Swap / Freeze)' },
              { keys: 'R', action: 'Open Run Replay & Mistake Review' },
              { keys: 'M / T', action: 'Mute sound (M) · Light/Dark theme (T)' },
              { keys: 'Ctrl + Z / Esc', action: 'Undo move · Close open modal / Settings' },
            ].map((item) => (
              <div
                key={item.keys}
                className="surface-subtle flex items-center justify-between gap-2 px-3 py-3 rounded-xl"
              >
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {item.action}
                </span>
                <kbd className="keycap shrink-0">{item.keys}</kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>

    {/* Backup & Reset Local Data */}
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
      <div>
        <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Local Data Management
        </h3>
        <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {user
            ? 'Export JSON backups or clear saved boards on this browser. Your cloud leaderboard scores & synced badges remain on your account until deleted above.'
            : 'Export your local best scores, stats, and preferences or clear saved browser data'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {onExportBackup && (
          <button
            type="button"
            onClick={onExportBackup}
            className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 transition-opacity cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Download size={14} strokeWidth={1.5} />
            <span>Export Backup JSON</span>
          </button>
        )}

        {hasImportBackup && (
          <label
            className="surface-raised inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap hover:opacity-85 transition-opacity cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Upload size={14} strokeWidth={1.5} />
            <span>Import Backup JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={onImportFile}
              className="sr-only"
            />
          </label>
        )}

        {hasClearLocalScores && onClearScores && (
          <button
            type="button"
            onClick={onClearScores}
            className={`inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              confirmClearData
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/25'
            }`}
          >
            <Trash2 size={14} strokeWidth={1.5} />
            <span>
              {confirmClearData ? 'Click Again to Confirm Clear' : 'Clear Local Scores & Boards'}
            </span>
          </button>
        )}

        {confirmClearData && (
          <button
            type="button"
            onClick={onCancelClear}
            className="min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  </section>
  );
};
