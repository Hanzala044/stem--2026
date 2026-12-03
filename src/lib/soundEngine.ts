import { scheduleGameCue, type GameCue } from './gameSoundCues';

/**
 * 100% Offline Web Audio API Arcade Synthesizer for CODE HEIST Grand Prix.
 * Zero external MP3 dependencies — instant playback on DS Lab speakers & PCs.
 */

class ArcadeSoundEngine {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private lastControlAt = -Infinity;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.output = this.ctx.createGain();
        this.output.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.output) {
      const now = this.ctx.currentTime;
      this.output.gain.cancelScheduledValues(now);
      this.output.gain.setTargetAtTime(muted ? 0 : 1, now, .008);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playGameCue(cue: GameCue) {
    const context = this.ensureContext();
    if (!context || !this.output) return;
    if (cue === 'control') {
      if (context.currentTime - this.lastControlAt < .035) return;
      this.lastControlAt = context.currentTime;
    }
    scheduleGameCue(context, this.output, cue);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.18,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.output) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.output);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Iconic F1 5-Red-Lights beep (step 1..5) and Lights Out GO (step 6) */
  public playCountdownLight(step: number) {
    if (step >= 1 && step <= 5) {
      this.playTone(440, 0.22, 'square', 0.16);
    } else {
      // Lights out GO!
      this.playTone(880, 0.48, 'sawtooth', 0.2, 0, 1174);
      this.playTone(1318, 0.45, 'triangle', 0.15, 0.04);
    }
  }

  public playSeatJoined() {
    this.playTone(523.25, 0.12, 'triangle', 0.14, 0);
    this.playTone(659.25, 0.16, 'triangle', 0.14, 0.09);
  }

  public playCorrect() {
    this.playTone(587.33, 0.11, 'triangle', 0.18, 0);
    this.playTone(880.0, 0.18, 'triangle', 0.2, 0.09);
  }

  public playBreakdown() {
    this.playTone(260, 0.24, 'sawtooth', 0.2, 0, 95);
    this.playTone(170, 0.34, 'square', 0.18, 0.18, 62);
  }

  public playRedShell() {
    // Classic homing siren sweep
    this.playTone(620, 0.14, 'sawtooth', 0.16, 0, 920);
    this.playTone(920, 0.14, 'sawtooth', 0.16, 0.14, 620);
    this.playTone(620, 0.14, 'sawtooth', 0.16, 0.28, 960);
    this.playTone(190, 0.3, 'square', 0.22, 0.44, 60);
  }

  public playCodeGlitch() {
    const freqs = [980, 320, 1240, 260, 880];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.06, 'square', 0.14, idx * 0.055);
    });
  }

  public playShieldBlock() {
    this.playTone(784, 0.12, 'sine', 0.18, 0, 1568);
    this.playTone(1174, 0.24, 'triangle', 0.15, 0.08, 1760);
  }

  public playNitro() {
    this.playTone(220, 0.45, 'sawtooth', 0.16, 0, 1320);
    this.playTone(440, 0.4, 'triangle', 0.14, 0.05, 1760);
  }

  public playVaultUnlock() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.2, idx * 0.1);
    });
  }

  public playStarLap() {
    const notes = [659.25, 783.99, 987.77, 1318.5, 987.77, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.14, 'square', 0.14, idx * 0.09);
    });
  }

  public playFinishFireworks() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1567.98];
    fanfare.forEach((n, idx) => {
      this.playTone(n, idx === fanfare.length - 1 ? 0.55 : 0.14, 'triangle', 0.22, idx * 0.11);
    });
  }
}

export const soundEngine = new ArcadeSoundEngine();
