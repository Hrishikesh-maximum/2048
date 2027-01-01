// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { soundManager } from './audio';

interface OscillatorMock {
  type: OscillatorType;
  frequency: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface GainMock {
  gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
}

function setupMockAudioWindow() {
  const oscillators: OscillatorMock[] = [];
  const gains: GainMock[] = [];

  class FakeAudioContext {
    currentTime = 1;
    state: AudioContextState = 'running';
    destination = {};
    resume = vi.fn();

    createOscillator(): OscillatorMock {
      const osc: OscillatorMock = {
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    }

    createGain(): GainMock {
      const gain: GainMock = {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    }
  }

  vi.stubGlobal('window', { AudioContext: FakeAudioContext });
  return { oscillators, gains };
}

describe('SoundManager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('toggles muted state properly', () => {
    soundManager.setMuted(true);
    expect(soundManager.getMuted()).toBe(true);

    soundManager.setMuted(false);
    expect(soundManager.getMuted()).toBe(false);
  });

  it('safely handles play methods in test/headless environments without errors', () => {
    expect(() => soundManager.playMove()).not.toThrow();
    expect(() => soundManager.playMerge(8)).not.toThrow();
    expect(() => soundManager.playMerge(8, 3)).not.toThrow();
    expect(() => soundManager.playWin()).not.toThrow();
    expect(() => soundManager.playGameOver()).not.toThrow();
    expect(() => soundManager.playClick()).not.toThrow();
  });

  it('scales playMerge pitch gently upward with comboStreak and caps at 5 combos', async () => {
    vi.resetModules();
    const { oscillators } = setupMockAudioWindow();
    const { soundManager: freshSound } = await import('./audio');

    freshSound.playMerge(16);
    freshSound.playMerge(16, 2);
    freshSound.playMerge(16, 5);
    freshSound.playMerge(16, 12);
    freshSound.playMerge(16, Number.NaN);

    // Each playMerge call creates 2 oscillators (fundamental + 2x harmonic)
    expect(oscillators).toHaveLength(10);

    const freq0 = oscillators[0].frequency.setValueAtTime.mock.calls[0][0] as number;
    const harmonic0 = oscillators[1].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freq2 = oscillators[2].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freq5 = oscillators[4].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freq12 = oscillators[6].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freqNaN = oscillators[8].frequency.setValueAtTime.mock.calls[0][0] as number;

    expect(freq0).toBeCloseTo(261.63 * Math.pow(1.08, 4), 5);
    expect(harmonic0).toBeCloseTo(freq0 * 2, 5);
    expect(freq2).toBeGreaterThan(freq0);
    expect(freq5).toBeGreaterThan(freq2);
    expect(freq12).toBeCloseTo(freq5, 6);
    expect(freqNaN).toBeCloseTo(freq0, 6);
  });

  it('respects muted state and volume scaling on combo playMerge calls', async () => {
    vi.resetModules();
    const { oscillators, gains } = setupMockAudioWindow();
    const { soundManager: freshSound } = await import('./audio');

    freshSound.setMuted(true);
    freshSound.playMerge(32, 4);
    expect(oscillators).toHaveLength(0);

    freshSound.setMuted(false);
    freshSound.setVolume(0);
    freshSound.playMerge(32, 4);
    expect(oscillators).toHaveLength(0);

    freshSound.setVolume(50);
    expect(freshSound.getVolume()).toBe(50);
    freshSound.playMerge(32, 4);
    expect(oscillators).toHaveLength(2);
    expect(gains[0].gain.setValueAtTime.mock.calls[0][0]).toBeCloseTo(0.075, 5);
  });
});
