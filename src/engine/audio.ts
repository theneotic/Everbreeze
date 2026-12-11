export interface MinimalAudioController {
  playSwitchClick(): void;
  setFanHum(active: boolean, intensity?: number): void;
  playEarnChime(): void;
  dispose(): void;
}

type AudioCtxCtor = new () => AudioContext;

export class StudioAudio implements MinimalAudioController {
  private ctx: AudioContext | null = null;
  private fanOsc: OscillatorNode | null = null;
  private fanGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof globalThis === 'undefined') return null;
    const g = globalThis as unknown as {
      AudioContext?: AudioCtxCtor;
      webkitAudioContext?: AudioCtxCtor;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx) {
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Sound 1: Tactile switch click
  playSwitchClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Sound 2: Gentle breeze / fan hum loop
  setFanHum(active: boolean, intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!active) {
      if (this.fanGain) {
        this.fanGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      }
      return;
    }

    if (!this.fanOsc || !this.fanGain) {
      this.fanOsc = ctx.createOscillator();
      this.fanGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      this.fanOsc.type = 'sine';
      this.fanOsc.frequency.value = 64;
      this.fanGain.gain.value = 0.0001;
      this.fanOsc.connect(filter);
      filter.connect(this.fanGain);
      this.fanGain.connect(ctx.destination);
      this.fanOsc.start();
    }

    const level = Math.max(0.008, Math.min(0.045, 0.024 * intensity));
    this.fanGain.gain.setTargetAtTime(level, ctx.currentTime, 0.18);
  }

  // Sound 3: Soft reward / upgrade earn chime
  playEarnChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  dispose(): void {
    try {
      this.fanOsc?.stop();
    } catch {
      // Ignore already stopped
    }
    this.fanOsc = null;
    this.fanGain = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
