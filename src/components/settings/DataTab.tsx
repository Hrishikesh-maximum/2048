import React from 'react';
import { Download, Mail, Trash2, Upload } from 'lucide-react';
import type { AuthUser } from '../../types/auth';
import type { AppSettings } from '../../types/settings';

interface DataTabProps {
  settings: AppSettings;
  user?: AuthUser | null;
  confirmClearData: boolean;
  onCloseSettings: () => void;
  onOpenLogin?: () => void;
  onExportBackup?: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  hasImportBackup: boolean;
  onClearScores?: () => void;
  hasClearLocalScores: boolean;
  onCancelClear: () => void;
}

export const DataTab: React.FC<DataTabProps> = ({
  settings,
  user,
  confirmClearData,
  onCloseSettings,
  onOpenLogin,
  onExportBackup,
  onImportFile,
  hasImportBackup,
  onClearScores,
  hasClearLocalScores,
  onCancelClear,
}) => (
  <section className="space-y-4">
    {/* Account & Sync Card */}
    <div className="surface-card rounded-2xl p-4 sm:p-5">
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
