export type AlertKind = 'AI_DETECTED' | 'FALSE';

/** One short, gentle tone for the out-of-frame banner. Kept as data so it is easy to tune. */
export const BEEP = { hz: 880, seconds: 0.25, level: 0.1 };

/** Pitch plan for each alert, kept as data so it is easy to tune. */
export function toneFor(kind: AlertKind): { base: number; glide: number; ratio: number } {
  // AI DETECTED: low, rising dread. FALSE: slightly higher, falling.
  return kind === 'AI_DETECTED' ? { base: 98, glide: 1.12, ratio: 1.414 } : { base: 131, glide: 0.74, ratio: 1.335 };
}

/**
 * Eerie alert sounds from the Web Audio API only: no asset files, no network. Browsers block
 * audio until a user gesture, so call `unlock()` from the first click or key press.
 */
export class AlertAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  get ready(): boolean {
    return this.ctx?.state === 'running';
  }

  /** A single soft beep (not the alert sound). Respects the Sound off switch. The caller decides whether to beep at all. */
  beep(): void {
    const ctx = this.ctx;
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = BEEP.hz;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(BEEP.level, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + BEEP.seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + BEEP.seconds + 0.05);
  }

  play(kind: AlertKind): void {
    const ctx = this.ctx;
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 1.8;
    const { base, glide, ratio } = toneFor(kind);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
    master.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);
    filter.Q.value = 6;
    filter.connect(master).connect(ctx.destination);

    const voice = (freq: number, type: OscillatorType, level: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * glide, now + dur);
      g.gain.value = level;
      osc.connect(g).connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.05);
      return osc;
    };
    voice(base, 'sawtooth', 0.6);
    voice(base * ratio, 'sawtooth', 0.4); // tritone-like dissonance
    const high = voice(base * 4, 'sine', 0.25);

    // Slow vibrato on the high voice.
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.5;
    lfoGain.gain.value = 9;
    lfo.connect(lfoGain).connect(high.frequency);
    lfo.start(now);
    lfo.stop(now + dur + 0.05);

    // Short burst of static, like a tape glitch.
    const len = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2400;
    const ng = ctx.createGain();
    ng.gain.value = 0.18;
    noise.connect(band).connect(ng).connect(ctx.destination);
    noise.start(now);
  }
}
