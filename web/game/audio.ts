/** 程序化音效：不加载任何音频文件，全部用 WebAudio 合成。 */
export class Sfx {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.42;
      this.master.connect(this.ctx.destination);
      const length = Math.floor(this.ctx.sampleRate * 1.2);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** 需在用户手势后调用一次，解锁音频。 */
  unlock(): void {
    this.ensure();
  }

  private noiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    return source;
  }

  private tone(ctx: AudioContext, type: OscillatorType, from: number, to: number, duration: number, gainValue: number, delay = 0): void {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    osc.connect(gain).connect(this.master as GainNode);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noiseHit(ctx: AudioContext, type: BiquadFilterType, freq: number, sweep: number, duration: number, gainValue: number): void {
    const start = ctx.currentTime;
    const source = this.noiseSource(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, sweep), start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    source.connect(filter).connect(gain).connect(this.master as GainNode);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  shot(kind: 'pistol' | 'smg' | 'ak'): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const duration = kind === 'ak' ? 0.2 : kind === 'smg' ? 0.12 : 0.16;
    this.noiseHit(ctx, 'lowpass', kind === 'ak' ? 2800 : 2000, 420, duration, kind === 'ak' ? 0.55 : 0.4);
    this.tone(ctx, 'triangle', 150, 52, 0.11, kind === 'ak' ? 0.5 : 0.32);
  }

  knife(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noiseHit(ctx, 'bandpass', 3200, 700, 0.22, 0.28);
  }

  hit(head: boolean): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'square', head ? 520 : 360, head ? 260 : 190, 0.08, 0.16);
  }

  enemyDeath(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'sawtooth', 220, 55, 0.36, 0.16);
    this.noiseHit(ctx, 'lowpass', 1200, 200, 0.3, 0.2);
  }

  playerHurt(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'sine', 180, 70, 0.24, 0.3);
    this.noiseHit(ctx, 'lowpass', 900, 160, 0.18, 0.24);
  }

  coin(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'sine', 1180, 1180, 0.07, 0.12);
    this.tone(ctx, 'sine', 1560, 1560, 0.09, 0.1, 0.06);
  }

  buy(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 660, 660, 0.08, 0.14);
    this.tone(ctx, 'triangle', 990, 990, 0.12, 0.12, 0.08);
  }

  deny(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'square', 180, 120, 0.12, 0.12);
  }

  reload(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noiseHit(ctx, 'highpass', 2400, 1400, 0.05, 0.18);
    window.setTimeout(() => {
      const later = this.ensure();
      if (later) this.noiseHit(later, 'highpass', 1800, 900, 0.06, 0.16);
    }, 220);
  }

  swing(): void {
    this.knife();
  }

  roar(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const start = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(96, start);
    osc.frequency.exponentialRampToValueAtTime(38, start + 1.1);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 12;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 14;
    lfo.connect(lfoGain).connect(osc.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.34, start + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.25);
    osc.connect(gain).connect(this.master as GainNode);
    osc.start(start);
    lfo.start(start);
    osc.stop(start + 1.3);
    lfo.stop(start + 1.3);
    this.noiseHit(ctx, 'lowpass', 700, 150, 1.1, 0.16);
  }

  victory(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const notes = [392, 523, 659, 784];
    notes.forEach((freq, index) => this.tone(ctx, 'triangle', freq, freq, 0.5, 0.14, index * 0.13));
  }

  click(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.tone(ctx, 'square', 300, 300, 0.04, 0.08);
  }

  hurtCue(): void {
    this.playerHurt();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.42;
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
    }
  }
}
