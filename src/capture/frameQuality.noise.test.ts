import { describe, expect, it } from 'vitest';
import { classifyQuality, QUALITY_CONFIG as CFG, QualityTracker, type FrameMetrics, type Quality } from './frameQuality';
import { gridMetrics as metrics, rng } from './qualityScenes';

/** Five minutes at the real sampling rate. */
const SAMPLES = Math.round(300000 / CFG.sampleIntervalMs);
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** A tracker fed at the real sampling rate. Each sample is classified from the current state, as the app does. */
function player() {
  const t = new QualityTracker();
  const states: Quality[] = [];
  let now = 0;
  return {
    states,
    play(m: FrameMetrics, times = 1) {
      for (let i = 0; i < times; i++) {
        states.push(t.push(classifyQuality(m, CFG, t.state), now).state);
        now += CFG.sampleIntervalMs;
      }
    },
  };
}

/** Number of state changes, counting from the first sample. */
const changes = (states: Quality[], since = 0) => states.filter((s, i) => i >= since && s !== (i === 0 ? 'ok' : states[i - 1])).length;
const uniform = (r: () => number, lo: number, hi: number) => lo + (hi - lo) * r();
const BLACK = metrics(0, 0, 0);
const SMOOTH = metrics(130, 30, 0.5);

describe('dark: noise that crosses a limit does not flicker the state', () => {
  const e = CFG.darkEnter;
  const x = CFG.darkExit;

  it('noise inside the band between the enter and exit limits never changes an ok state', () => {
    const r = rng(3);
    const p = player();
    for (let i = 0; i < SAMPLES; i++) p.play(metrics(uniform(r, e.brightness + 0.5, x.brightness - 0.5), uniform(r, 10, 33), 500));
    expect(changes(p.states)).toBe(0);
  });

  it('noise inside the band never clears a dark state', () => {
    const r = rng(4);
    const p = player();
    p.play(BLACK, 6);
    expect(p.states.at(-1)).toBe('dark');
    for (let i = 0; i < SAMPLES; i++) p.play(metrics(uniform(r, e.brightness + 0.5, x.brightness - 0.5), uniform(r, 10, x.lowLightContrast - 0.5), 500));
    expect(changes(p.states, 6)).toBe(0);
    expect(p.states.every((s, i) => i < 3 || s === 'dark')).toBe(true);
  });

  it('noise straddling the enter limit changes the state at most once, and never back', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const p = player();
      for (let i = 0; i < SAMPLES; i++) p.play(metrics(uniform(r, e.brightness - 4, e.brightness + 4), uniform(r, 10, 22), 500));
      expect(changes(p.states)).toBeLessThanOrEqual(1);
      const first = p.states.findIndex((s) => s !== 'ok');
      if (first >= 0) expect(p.states.slice(first).every((s) => s === 'dark')).toBe(true);
    }
  });

  it('noise straddling the exit limit changes the state at most once, and never back', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const p = player();
      p.play(BLACK, 6);
      for (let i = 0; i < SAMPLES; i++) p.play(metrics(uniform(r, x.brightness - 4, x.brightness + 4), uniform(r, 10, 22), 500));
      expect(changes(p.states, 6)).toBeLessThanOrEqual(1);
      const back = p.states.findIndex((s, i) => i >= 6 && s === 'ok');
      if (back >= 0) expect(p.states.slice(back).every((s) => s === 'ok')).toBe(true);
    }
  });

  it('strict alternation across the enter limit, sample by sample, never changes an ok state', () => {
    const p = player();
    for (let i = 0; i < SAMPLES; i++) p.play(metrics(i % 2 === 0 ? e.brightness - 0.1 : e.brightness + 0.1, 15, 500));
    expect(changes(p.states)).toBe(0);
  });

  it('strict alternation across the exit limit never clears a dark state', () => {
    const p = player();
    p.play(BLACK, 6);
    for (let i = 0; i < SAMPLES; i++) p.play(metrics(i % 2 === 0 ? x.brightness - 0.1 : x.brightness + 0.1, 15, 500));
    expect(changes(p.states, 6)).toBe(0);
  });

  it('strict alternation across the flat limits, in both directions', () => {
    const a = player();
    for (let i = 0; i < SAMPLES; i++) a.play(metrics(128, i % 2 === 0 ? e.flatContrast - 0.1 : e.flatContrast + 0.1, 500));
    expect(changes(a.states)).toBe(0);
    const b = player();
    b.play(BLACK, 6);
    for (let i = 0; i < SAMPLES; i++) b.play(metrics(128, i % 2 === 0 ? x.flatContrast - 0.1 : x.flatContrast + 0.1, 500));
    expect(changes(b.states, 6)).toBe(0);
  });
});

describe('blurry: noise that crosses a limit does not flicker the state', () => {
  const e = CFG.blurEnter;
  const x = CFG.blurExit;

  it('noise inside the band between the enter and exit limits changes nothing, from either state', () => {
    const r = rng(5);
    const fromOk = player();
    const fromBlurry = player();
    fromBlurry.play(SMOOTH, 6);
    expect(fromBlurry.states.at(-1)).toBe('blurry');
    for (let i = 0; i < SAMPLES; i++) {
      const m = metrics(130, 30, uniform(r, e.sharpness + 0.2, x.sharpness - 0.2));
      fromOk.play(m);
      fromBlurry.play(m);
    }
    expect(changes(fromOk.states)).toBe(0);
    expect(changes(fromBlurry.states, 6)).toBe(0);
  });

  it('noise straddling the absolute enter limit changes the state at most once, and never back', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const p = player();
      for (let i = 0; i < SAMPLES; i++) p.play(metrics(130, 30, uniform(r, e.sharpness - 1, e.sharpness + 1)), 1);
      expect(changes(p.states)).toBeLessThanOrEqual(1);
      const first = p.states.findIndex((s) => s !== 'ok');
      if (first >= 0) expect(p.states.slice(first).every((s) => s === 'blurry')).toBe(true);
    }
  });

  it('noise straddling the relative enter limit changes the state at most once, and never back', () => {
    const contrast = 10;
    const limit = e.relativeSharpness * contrast * contrast;
    for (const seed of SEEDS) {
      const r = rng(seed);
      const p = player();
      for (let i = 0; i < SAMPLES; i++) p.play(metrics(130, contrast, uniform(r, limit * 0.7, limit * 1.3)));
      expect(changes(p.states)).toBeLessThanOrEqual(1);
    }
  });

  it('strict alternation across either enter limit never changes an ok state', () => {
    const a = player();
    for (let i = 0; i < SAMPLES; i++) a.play(metrics(130, 30, i % 2 === 0 ? e.sharpness - 0.1 : e.sharpness + 0.1));
    expect(changes(a.states)).toBe(0);
    const limit = e.relativeSharpness * 100;
    const b = player();
    for (let i = 0; i < SAMPLES; i++) b.play(metrics(130, 10, i % 2 === 0 ? limit - 0.01 : limit + 0.01));
    expect(changes(b.states)).toBe(0);
  });

  it('strict alternation across the exit limits never clears a blurry state', () => {
    const a = player();
    a.play(SMOOTH, 6);
    for (let i = 0; i < SAMPLES; i++) a.play(metrics(130, 30, i % 2 === 0 ? x.sharpness - 0.1 : x.sharpness + 0.1));
    expect(changes(a.states, 6)).toBe(0);
  });
});

describe('all three metrics jittering around their limits at once', () => {
  it('lets the state change into a bad state once and, apart from one switch of kind, never return to ok', () => {
    const e = CFG.darkEnter;
    const b = CFG.blurEnter;
    for (const seed of SEEDS) {
      const r = rng(seed);
      const p = player();
      for (let i = 0; i < SAMPLES; i++) {
        const contrast = uniform(r, e.lowLightContrast - 5, e.lowLightContrast + 3);
        p.play(metrics(uniform(r, e.brightness - 3, e.brightness + 3), contrast, uniform(r, b.sharpness - 1.5, b.sharpness + 1.5)));
      }
      expect(changes(p.states)).toBeLessThanOrEqual(2);
      const first = p.states.findIndex((s) => s !== 'ok');
      if (first >= 0) expect(p.states.slice(first).every((s) => s !== 'ok')).toBe(true);
    }
  });
});
