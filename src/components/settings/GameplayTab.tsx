import React from 'react';
import {
  AlertTriangle,
  Bot,
  FastForward,
  Gauge,
  Hand,
  Keyboard,
  Layers,
  Lightbulb,
  PartyPopper,
} from 'lucide-react';
import type {
  AnimationSpeed,
  AppSettings,
  AutoPlaySpeed,
  SwipeSensitivity,
} from '../../types/settings';
import { SettingSegmentedRow, SettingToggleRow } from './SettingControls';

interface GameplayTabProps {
  settings: AppSettings;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

export const GameplayTab: React.FC<GameplayTabProps> = ({ settings, onUpdateSetting }) => (
  <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-2.5">
    <div className="mb-2">
      <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
        Gameplay &amp; Control Preferences
      </h3>
      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
        Customize move speed, swipe thresholds, endless play, hints, and confirmations.
      </p>
    </div>

    <SettingToggleRow
      icon={<FastForward size={15} strokeWidth={1.6} />}
      title="Auto-Continue Past 2048"
      description="Play the 2048 victory fanfare without pausing gameplay with the Victory modal."
      checked={settings.autoContinue2048}
      onChange={(val) => onUpdateSetting('autoContinue2048', val)}
    />

    <SettingToggleRow
      icon={<AlertTriangle size={15} strokeWidth={1.6} />}
      title="Confirm Before Restart"
      description="Ask for confirmation before resetting an active board with score or moves."
      checked={settings.confirmRestart}
      onChange={(val) => onUpdateSetting('confirmRestart', val)}
    />

    <SettingToggleRow
      icon={<Lightbulb size={15} strokeWidth={1.6} />}
      title="Smart AI Hints (H Key)"
      description="Show the Hint button and enable pressing H for Expectimax best-move suggestions."
      checked={settings.hintsEnabled}
      onChange={(val) => onUpdateSetting('hintsEnabled', val)}
    />

    <SettingToggleRow
      icon={<Keyboard size={15} strokeWidth={1.6} />}
      title="WASD Keyboard Controls"
      description="Move tiles using W / A / S / D keys in addition to Arrow keys."
      checked={settings.wasdEnabled}
      onChange={(val) => onUpdateSetting('wasdEnabled', val)}
    />

    <SettingToggleRow
      icon={<Layers size={15} strokeWidth={1.6} />}
      title="Tile Slide & Merge Animations"
      description="Enable smooth sliding transitions, spawn transitions, and merge animations."
      checked={settings.animationsEnabled}
      onChange={(val) => onUpdateSetting('animationsEnabled', val)}
    />

    <SettingToggleRow
      icon={<PartyPopper size={15} strokeWidth={1.6} />}
      title="2048 Confetti Celebration"
      description="Launch confetti particles across the screen when reaching 2048."
      checked={settings.confettiEnabled}
      onChange={(val) => onUpdateSetting('confettiEnabled', val)}
    />

    <SettingSegmentedRow<AnimationSpeed>
      icon={<Gauge size={15} strokeWidth={1.6} />}
      title="Tile Animation Speed"
      description="Adjust slide transition cadence and move cooldown."
      value={settings.animationSpeed}
      options={[
        { id: 'fast', label: 'Snappy' },
        { id: 'normal', label: 'Normal' },
        { id: 'smooth', label: 'Smooth' },
      ]}
      onChange={(val) => onUpdateSetting('animationSpeed', val)}
    />

    <SettingSegmentedRow<AutoPlaySpeed>
      icon={<Bot size={15} strokeWidth={1.6} />}
      title="AI Auto-Pilot Speed"
      description="Control how quickly the Expectimax solver makes moves when AI Play is active."
      value={settings.autoPlaySpeed}
      options={[
        { id: 'normal', label: 'Normal' },
        { id: 'fast', label: 'Fast' },
        { id: 'turbo', label: 'Turbo' },
      ]}
      onChange={(val) => onUpdateSetting('autoPlaySpeed', val)}
    />

    <SettingSegmentedRow<SwipeSensitivity>
      icon={<Hand size={15} strokeWidth={1.6} />}
      title="Touch Swipe Sensitivity"
      description="Distance needed on touchscreens to trigger a swipe move."
      value={settings.swipeSensitivity}
      options={[
        { id: 'low', label: 'Low' },
        { id: 'medium', label: 'Medium' },
        { id: 'high', label: 'High' },
      ]}
      onChange={(val) => onUpdateSetting('swipeSensitivity', val)}
    />
  </section>
);
