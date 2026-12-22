// Synthesized Web Audio sound engine for Cumbre (warm marimba + tactile stone FX)

const PENTATONIC_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playPlace(accuracyRatio: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Warm wooden/stone clack
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 135 + accuracyRatio * 55;
    osc.frequency.setValueAtTime(baseFreq * 1.35, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle slice brush if there was overhang
    if (accuracyRatio < 0.94) {
      const brush = ctx.createOscillator();
      const bGain = ctx.createGain();
      brush.type = 'sine';
      brush.frequency.setValueAtTime(340, now + 0.01);
      brush.frequency.exponentialRampToValueAtTime(120, now + 0.14);

      bGain.gain.setValueAtTime(0.001, now + 0.01);
      bGain.gain.linearRampToValueAtTime(0.06, now + 0.03);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      brush.connect(bGain);
      bGain.connect(ctx.destination);
      brush.start(now + 0.01);
      brush.stop(now + 0.17);
    }
  }

  public playPerfect(combo: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const noteIndex = Math.min(combo - 1, PENTATONIC_HZ.length - 1);
    const freq = PENTATONIC_HZ[Math.max(0, noteIndex)];

    // Fundamental warm chime
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);

    // Shimmering fifth overtone on streaks >= 2
    if (combo >= 2) {
      const overtone = ctx.createOscillator();
      const oGain = ctx.createGain();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 1.5, now + 0.02);

      oGain.gain.setValueAtTime(0.001, now + 0.02);
      oGain.gain.linearRampToValueAtTime(Math.min(0.11, 0.04 + combo * 0.012), now + 0.035);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      overtone.connect(oGain);
      oGain.connect(ctx.destination);
      overtone.start(now + 0.02);
      overtone.stop(now + 0.38);
    }

    // Subtle growth reward ping on every 5th perfect
    if (combo >= 5 && combo % 5 === 0) {
      const top = ctx.createOscillator();
      const tGain = ctx.createGain();
      top.type = 'sine';
      top.frequency.setValueAtTime(freq * 2, now + 0.06);
      tGain.gain.setValueAtTime(0.001, now + 0.06);
      tGain.gain.linearRampToValueAtTime(0.1, now + 0.08);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      top.connect(tGain);
      tGain.connect(ctx.destination);
      top.start(now + 0.06);
      top.stop(now + 0.58);
    }
  }

  public playMilestone() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.52);
    });
  }

  public playGameOver() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [220, 174.61, 130.81];
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.07;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, start);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.88, start + 0.28);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public playTickUrgent() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }
}

export const soundEngine = new SoundEngine();
