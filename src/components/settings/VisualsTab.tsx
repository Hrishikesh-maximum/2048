import React from 'react';
import {
  Atom,
  Clock,
  Crown,
  Eye,
  Gamepad2,
  Keyboard,
  Play,
  Sparkles,
  Square,
  SunMedium,
  Trophy,
  Type,
  Vibrate,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  ThemeDefinition,
  TileFont,
  TileShape,
  TileSkin,
} from '../../types/settings';
import { COMPANIONS } from '../../utils/companions';
import { AnimalAvatar } from '../AnimalAvatar';
import { SettingSegmentedRow, SettingToggleRow } from './SettingControls';

interface VisualsTabProps {
  settings: AppSettings;
  activeTheme: ThemeDefinition;
  supportsVibration: boolean;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onTestSound: () => void;
}

export const VisualsTab: React.FC<VisualsTabProps> = ({
  settings,
  activeTheme,
  supportsVibration,
  onUpdateSetting,
  onTestSound,
}) => (
  <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-2.5">
    <div className="mb-2">
      <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
        Visual Style, Audio &amp; Layout
      </h3>
      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
        Tune sound, tile legibility, shapes, and visible board cards.
      </p>
    </div>

    <p
      className="text-[11px] font-semibold uppercase tracking-wide pt-1"
      style={{ color: 'var(--text-muted)' }}
    >
      Audio &amp; Feedback
    </p>

    <SettingToggleRow
      icon={<Volume2 size={15} strokeWidth={1.6} />}
      title="Sound Effects"
      description="Play synthesized tile slide whooshes, merge chimes, and victory fanfare."
      checked={settings.soundEnabled}
      onChange={(val) => onUpdateSetting('soundEnabled', val)}
    />

    {/* Master Volume Slider + Test Button */}
    <div className="surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl">
      <div className="flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <Volume2 size={15} strokeWidth={1.6} />
        </div>
        <div>
          <p className="text-sm font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
            Master Sound Volume ({settings.soundVolume}%)
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Scale synthesized sound loudness from subtle (10%) to full (100%).
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 self-end sm:self-center">
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={settings.soundVolume}
          onChange={(e) => onUpdateSetting('soundVolume', Number(e.target.value))}
          aria-label="Master sound volume"
          className="w-28 sm:w-32 cursor-pointer"
          style={{ accentColor: activeTheme.accentFrom }}
        />
        <button
          type="button"
          onClick={onTestSound}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-page)',
          }}
        >
          <Play size={12} strokeWidth={1.75} />
          Test
        </button>
      </div>
    </div>

    <SettingToggleRow
      icon={<Vibrate size={15} strokeWidth={1.6} />}
      title="Haptic Vibration"
      description={
        supportsVibration
          ? 'Subtle mobile vibration feedback on merges, milestones, and game over.'
          : 'Unavailable in this browser (unsupported on iOS Safari / desktop browsers).'
      }
      checked={settings.hapticsEnabled}
      onChange={(val) => onUpdateSetting('hapticsEnabled', val)}
    />

    <p
      className="text-[11px] font-semibold uppercase tracking-wide pt-3"
      style={{ color: 'var(--text-muted)' }}
    >
      Tile Appearance
    </p>

    <SettingSegmentedRow<TileSkin>
      icon={<Atom size={15} strokeWidth={1.6} />}
      title="Tile Label Skin"
      description="Display classic numbers, 2ⁿ exponents, periodic elements, or cosmic ranks."
      value={settings.tileSkin}
      options={[
        { id: 'numbers', label: 'Numbers' },
        { id: 'exponents', label: '2ⁿ' },
        { id: 'elements', label: 'Elements' },
        { id: 'cosmic', label: 'Cosmic' },
      ]}
      onChange={(val) => onUpdateSetting('tileSkin', val)}
    />

    <SettingSegmentedRow<TileShape>
      icon={<Square size={15} strokeWidth={1.6} />}
      title="Tile Corner Shape"
      description="Choose sharp corners, rounded corners, or soft pill shapes."
      value={settings.tileShape}
      options={[
        { id: 'sharp', label: 'Sharp' },
        { id: 'rounded', label: 'Rounded' },
        { id: 'pill', label: 'Pill' },
      ]}
      onChange={(val) => onUpdateSetting('tileShape', val)}
    />

    <SettingSegmentedRow<TileFont>
      icon={<Type size={15} strokeWidth={1.6} />}
      title="Tile Typography"
      description="Switch tile numbers between Sans, Mono, or Serif."
      value={settings.tileFont}
      options={[
        { id: 'sans', label: 'Sans' },
        { id: 'mono', label: 'Mono' },
        { id: 'serif', label: 'Serif' },
      ]}
      onChange={(val) => onUpdateSetting('tileFont', val)}
    />

    <SettingToggleRow
      icon={<Eye size={15} strokeWidth={1.6} />}
      title="High-Contrast Tiles & Text"
      description="Enforce WCAG-accessible text contrast and sharp outlines across every theme."
      checked={settings.highContrastTiles}
      onChange={(val) => onUpdateSetting('highContrastTiles', val)}
    />

    <p
      className="text-[11px] font-semibold uppercase tracking-wide pt-3"
      style={{ color: 'var(--text-muted)' }}
    >
      Board Animal Companion
    </p>

    <SettingToggleRow
      icon={<Sparkles size={15} strokeWidth={1.6} />}
      title="Show Animal Companion"
      description="Display your animal buddy above the board to celebrate new tiles and flag tough moves (off to close it)."
      checked={settings.companionEnabled}
      onChange={(val) => onUpdateSetting('companionEnabled', val)}
    />

    <div className="surface-subtle p-3.5 rounded-xl space-y-2.5">
      <div>
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          Choose Companion Animal ({COMPANIONS.length} Characters)
        </p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          Each buddy sits on top of the board with its own animated behavior.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {COMPANIONS.map((companion) => {
          const isSelected = settings.companionCharacter === companion.id;
          return (
            <button
              key={companion.id}
              type="button"
              onClick={() => onUpdateSetting('companionCharacter', companion.id)}
              aria-pressed={isSelected}
              className="flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all min-h-[44px]"
              style={{
                backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-card)',
                borderColor: isSelected ? 'var(--accent)' : 'var(--border-hairline)',
                boxShadow: isSelected ? 'var(--card-shadow)' : undefined,
              }}
            >
              <span
                className="w-11 h-10 rounded-lg flex items-end justify-center shrink-0 border overflow-visible"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <AnimalAvatar
                  id={companion.id}
                  width={42}
                  height={34}
                  animate={settings.animationsEnabled && isSelected}
                />
              </span>
              <span className="min-w-0">
                <span
                  className="block text-sm font-semibold leading-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {companion.name}
                </span>
                <span
                  className="block text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {companion.species} · {companion.trait}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>

    <p
      className="text-[11px] font-semibold uppercase tracking-wide pt-3"
      style={{ color: 'var(--text-muted)' }}
    >
      Board &amp; HUD Cards
    </p>

    <SettingToggleRow
      icon={<SunMedium size={15} strokeWidth={1.6} />}
      title="Ambient Glow Aura"
      description="Show a subtle milestone glow around 2048 and higher tiles on the board."
      checked={settings.ambientGlowEnabled}
      onChange={(val) => onUpdateSetting('ambientGlowEnabled', val)}
    />

    <SettingToggleRow
      icon={<Crown size={15} strokeWidth={1.6} />}
      title="Biggest Block Side Card"
      description="Show peak tile showcase, goal progress bar, and live spawning pool."
      checked={settings.showBiggestBlockCard}
      onChange={(val) => onUpdateSetting('showBiggestBlockCard', val)}
    />

    <SettingToggleRow
      icon={<Trophy size={15} strokeWidth={1.6} />}
      title="Top Highscores Side Card"
      description="Show live Top-3 leaderboard next to the board."
      checked={settings.showHighscoresCard}
      onChange={(val) => onUpdateSetting('showHighscoresCard', val)}
    />

    <SettingToggleRow
      icon={<Clock size={15} strokeWidth={1.6} />}
      title="Game Timer (MM:SS)"
      description="Display elapsed game time in the stats bar above the board."
      checked={settings.showTimer}
      onChange={(val) => onUpdateSetting('showTimer', val)}
    />

    <SettingToggleRow
      icon={<Zap size={15} strokeWidth={1.6} />}
      title="Floating Score Popups"
      description="Show animated +points indicators above the Score card on merges."
      checked={settings.showScorePopups}
      onChange={(val) => onUpdateSetting('showScorePopups', val)}
    />

    <SettingToggleRow
      icon={<Keyboard size={15} strokeWidth={1.6} />}
      title="Footer Controls Tip"
      description="Show the swipe and keyboard shortcut keycaps alongside the board."
      checked={settings.showKeyboardHint}
      onChange={(val) => onUpdateSetting('showKeyboardHint', val)}
    />

    <SettingToggleRow
      icon={<Gamepad2 size={15} strokeWidth={1.6} />}
      title="On-Screen D-Pad Controls"
      description="Display clickable directional arrow buttons below the board for mouse or touch."
      checked={settings.showDPad}
      onChange={(val) => onUpdateSetting('showDPad', val)}
    />
  </section>
);
