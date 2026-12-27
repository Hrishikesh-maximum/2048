import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, KeyRound, Mail, ShieldCheck, Trash2, Upload } from 'lucide-react';
import type { AuthUser, UserBestScores } from '../../types/auth';
import type { AppSettings } from '../../types/settings';
import { loginWithGmail } from '../../utils/api';

interface DataTabProps {
  settings: AppSettings;
  user?: AuthUser | null;
  googleOAuthEnabled?: boolean;
  confirmClearData: boolean;
  onCloseSettings: () => void;
  onOpenLogin?: () => void;
  onAccountUpdated?: (user: AuthUser, bestScores?: UserBestScores) => void;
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
  onStatusMessage,
  onErrorMessage,
  onExportBackup,
  onImportFile,
  hasImportBackup,
  onClearScores,
  hasClearLocalScores,
  onCancelClear,
}) => {
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const isMountedRef = useRef(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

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
              <Mail size={16} strokeWidth={1.6} />
            </div>
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {user ? `Signed in as ${user.displayName}` : 'Playing in Guest Mode'}
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {user
                  ? `Syncing highscores and stats (${user.email})`
                  : 'Sign in with Gmail to save scores on the global MySQL leaderboard.'}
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
              className="h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              {user ? 'Switch Account / Sign Out' : 'Sign in with Gmail'}
            </button>
          )}
        </div>

        {/* In-place Account Security & Linking Actions */}
        {user &&
          (googleOAuthEnabled ||
            user.hasPassword ||
            user.hasPassword === false ||
            user.hasGoogleLinked) && (
          <div
            className="pt-3 flex flex-col gap-2.5"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              {user.hasGoogleLinked && (
                <span
                  className="surface-subtle inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ShieldCheck size={13} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Google linked</span>
                </span>
              )}

              {user.hasPassword && (
                <span
                  className="surface-subtle inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <KeyRound size={13} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Password enabled</span>
                </span>
              )}

              {googleOAuthEnabled && user.hasGoogleLinked === false && (
                <button
                  type="button"
                  onClick={() => {
                    window.location.assign('/api/auth/google');
                  }}
                  className="surface-raised inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ShieldCheck size={13} strokeWidth={1.6} />
                  <span>Link Google account</span>
                </button>
              )}

              {user.hasPassword === false && (
                <button
                  type="button"
                  disabled={isSavingPassword}
                  onClick={() => {
                    onErrorMessage?.(null);
                    setShowPasswordForm((prev) => !prev);
                  }}
                  className="surface-raised inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium hover:opacity-85 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <KeyRound size={13} strokeWidth={1.6} />
                  <span>{showPasswordForm ? 'Cancel password setup' : 'Set account password'}</span>
                </button>
              )}
            </div>

            {showPasswordForm && user.hasPassword === false && (
              <form onSubmit={handleAttachPassword} className="flex flex-wrap items-center gap-2 pt-1">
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
                    placeholder="Choose password (min 8 chars)"
                    className="surface-subtle w-full h-10 pl-3 pr-10 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    aria-pressed={showNewPassword}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-md hover:bg-[var(--surface-raised)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="h-10 px-4 rounded-lg text-xs font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-page)',
                  }}
                >
                  {isSavingPassword ? 'Saving…' : 'Save password'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

    {/* Keyboard Shortcuts Cheat Sheet */}
    <div className="surface-card rounded-2xl p-4 sm:p-5">
      <h3 className="text-base font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
        Keyboard Shortcuts
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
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
            className="surface-subtle flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl"
          >
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              {item.action}
            </span>
            <kbd className="keycap shrink-0">{item.keys}</kbd>
          </div>
        ))}
      </div>
    </div>

    {/* Backup & Reset Local Data */}
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
      <div>
        <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Local Data Management
        </h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          Export your local best scores, stats, and preferences or clear saved browser data.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {onExportBackup && (
          <button
            type="button"
            onClick={onExportBackup}
            className="surface-raised inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Download size={14} strokeWidth={1.6} />
            <span>Export Backup JSON</span>
          </button>
        )}

        {hasImportBackup && (
          <label
            className="surface-raised inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Upload size={14} strokeWidth={1.6} />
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
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              confirmClearData
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/25'
            }`}
          >
            <Trash2 size={14} strokeWidth={1.6} />
            <span>
              {confirmClearData ? 'Click Again to Confirm Clear' : 'Clear Local Scores & Boards'}
            </span>
          </button>
        )}

        {confirmClearData && (
          <button
            type="button"
            onClick={onCancelClear}
            className="h-9 px-3 rounded-lg text-xs font-medium cursor-pointer"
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
