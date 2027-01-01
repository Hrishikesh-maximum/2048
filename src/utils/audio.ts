// Web Audio API Synthesizer for 2048 Sound Effects

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private volumeScale: number = 0.8;

  constructor() {
    // Lazily initialized on first user interaction to comply with browser autoplay policies
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioContextClass =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        this.ctx = new AudioContextClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public setVolume(percent: number) {
    const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 80));
    this.volumeScale = clamped / 100;
  }

  public getVolume(): number {
    return Math.round(this.volumeScale * 100);
  }

  private scaledGain(baseGain: number): number {
    return Math.max(0.002, baseGain * this.volumeScale);
  }

  /**
   * Subtle soft click/whoosh on tile movement.
   */
  public playMove() {
    if (this.isMuted || this.volumeScale <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);

      gain.gain.setValueAtTime(this.scaledGain(0.08), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore audio context errors
    }
  }

  /**
   * Pleasant marimba-like chime when tiles merge. Pitch scales with tile value and combo streak.
   */
  public playMerge(value: number = 4, comboStreak: number = 0) {
    if (this.isMuted || this.volumeScale <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;

      const safeValue = Number.isFinite(value) && value > 0 ? value : 4;
      const safeCombo = Number.isFinite(comboStreak) ? Math.min(5, Math.max(0, comboStreak)) : 0;
      const comboMultiplier = 1 + safeCombo * 0.04;
      const exponent = Math.max(1, Math.log2(safeValue));
      const baseFreq = 261.63 * Math.pow(1.08, exponent) * comboMultiplier;

      const osc = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);

      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.setValueAtTime(baseFreq * 2, now);

      gain.gain.setValueAtTime(this.scaledGain(0.15), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      oscHarmonic.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      oscHarmonic.start(now);
      osc.stop(now + 0.2);
      oscHarmonic.stop(now + 0.2);
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Triumphant C-major arpeggio celebration for reaching 2048.
   */
  public playWin() {
    if (this.isMuted || this.volumeScale <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const noteDuration = 0.12;

      notes.forEach((freq, index) => {
        const now = ctx.currentTime + index * noteDuration;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(this.scaledGain(0.2), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (index === notes.length - 1 ? 0.6 : 0.25));

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + (index === notes.length - 1 ? 0.7 : 0.3));
      });
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Gentle descending minor chime on game over.
   */
  public playGameOver() {
    if (this.isMuted || this.volumeScale <= 0) return;
    const audioCtx = this.getContext();
    if (!audioCtx) return;

    try {
      const notes = [392.0, 349.23, 311.13, 261.63];
      const noteDuration = 0.15;

      notes.forEach((freq, index) => {
        const now = audioCtx.currentTime + index * noteDuration;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(this.scaledGain(0.12), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(now);
        osc.stop(now + 0.35);
      });
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Subtle UI click for button presses.
   */
  public playClick() {
    if (this.isMuted || this.volumeScale <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.03);

      gain.gain.setValueAtTime(this.scaledGain(0.04), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.04);
    } catch {
      // Ignore audio errors
    }
  }
}

export const soundManager = new SoundManager();
