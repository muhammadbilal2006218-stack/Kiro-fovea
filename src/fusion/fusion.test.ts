import { describe, expect, it } from 'vitest';
import { dartingSamples, FRAME_MS, makeBaseline, readingSamples, stareSamples, steadySamples } from '../demo/synthetic';
import type { Category, GazeSample, SignalValues } from '../detectors/types';
import { shouldSnapshot } from './alertGate';
import { DEFAULT_CONFIG as CFG } from './config';
import { Engine, ZERO_SIGNALS, type AlertEvent } from './engine';
import { activeCategories, bandOf, elapsedEmaAlpha, ema, fuse, WEIGHTED_IDS } from './fuse';

const sig = (over: Partial<SignalValues>): SignalValues => ({ ...ZERO_SIGNALS, ...over });
const cats = (...c: Category[]) => new Set<Category>(c);

describe('fuse', () => {
  it('is zero with no signals and bounded by 100', () => {
    expect(fuse(ZERO_SIGNALS, CFG).raw).toBe(0);
    const all = sig({ rhythm: 1, fixation: 1, eyeContact: 1, regularity: 1, darting: 1, blink: 1, dwell: 1, contradiction: 1, latency: 1 });
    const r = fuse(all, CFG).raw;
    expect(r).toBeGreaterThan(95);
    expect(r).toBeLessThanOrEqual(100);
  });
  it('contributions sum to the raw confidence', () => {
    const r = fuse(sig({ rhythm: 0.8, fixation: 1, dwell: 0.7, darting: 0.4, contradiction: 1 }), CFG);
    const total = WEIGHTED_IDS.reduce((a, id) => a + r.contributions[id], 0);
    expect(total).toBeCloseTo(r.raw, 6);
  });
  it('a single weak signal cannot reach Alert', () => {
    expect(fuse(sig({ blink: 1 }), CFG).raw).toBeLessThan(CFG.bands.yellow);
    expect(fuse(sig({ latency: 1 }), CFG).raw).toBeLessThan(CFG.bands.yellow);
  });
  it('more signals never lower confidence', () => {
    const a = fuse(sig({ darting: 0.6 }), CFG).raw;
    const b = fuse(sig({ darting: 0.6, dwell: 0.5 }), CFG).raw;
    expect(b).toBeGreaterThanOrEqual(a);
  });
});

describe('ema and bands', () => {
  it('moves a fraction alpha toward the target', () => {
    expect(ema(0, 100, 0.2)).toBeCloseTo(20);
    expect(ema(50, 50, 0.2)).toBe(50);
  });
  it('adjusts EMA by elapsed time while preserving the 100 ms response', () => {
    expect(elapsedEmaAlpha(0.2, 100, 100)).toBeCloseTo(0.2);
    expect(elapsedEmaAlpha(0.2, 200, 100)).toBeCloseTo(0.36);
    expect(ema(0, 100, elapsedEmaAlpha(0.2, 1000, 100))).toBeCloseTo(100 * (1 - 0.8 ** 10));
  });
  it('reaches responsive rise and decay targets without overshooting the raw confidence', () => {
    const rise = (ms: number, target = 100) => ema(0, target, elapsedEmaAlpha(CFG.smoothingAlpha, ms, CFG.tickMs));
    const decay = (ms: number) => ema(100, 0, elapsedEmaAlpha(CFG.smoothingAlpha, ms, CFG.tickMs));
    expect(rise(300)).toBeGreaterThan(45); // visible initial response by 300 ms
    expect(rise(800)).toBeGreaterThan(80); // mostly settled by 800 ms
    expect(rise(1400)).toBeGreaterThan(95); // stable by 1.4 s
    expect(decay(500)).toBeLessThan(40);
    expect(rise(2000, 55)).toBeLessThanOrEqual(55); // smoothing never manufactures higher confidence
  });
  it('has the same wall-clock smoothing at 30 and 15 FPS cadences', () => {
    const evolve = (stepMs: number, totalMs: number) => {
      let value = 0;
      let elapsed = 0;
      while (elapsed < totalMs) {
        const dt = Math.min(stepMs, totalMs - elapsed);
        value = ema(value, 100, elapsedEmaAlpha(CFG.smoothingAlpha, dt, CFG.tickMs));
        elapsed += dt;
      }
      return value;
    };
    expect(evolve(1000 / 30, 1000)).toBeCloseTo(evolve(1000 / 15, 1000), 8);
  });
  it('uses the documented band edges', () => {
    expect(bandOf(0, CFG)).toBe('NORMAL');
    expect(bandOf(39.9, CFG)).toBe('NORMAL');
    expect(bandOf(40, CFG)).toBe('SUSPICIOUS');
    expect(bandOf(69.9, CFG)).toBe('SUSPICIOUS');
    expect(bandOf(70, CFG)).toBe('ALERT');
    expect(bandOf(100, CFG)).toBe('ALERT');
  });
  it('derives active categories from leaf signals', () => {
    const c = activeCategories(sig({ darting: 0.9, contradiction: 0.9, rhythm: 0.1 }), CFG);
    expect([...c].sort()).toEqual(['speech', 'visual']);
  });
});

describe('alert gate (75% rule)', () => {
  const base = { categories: cats('visual', 'temporal'), nowMs: 100000, lastSnapshotMs: null };
  it('never fires at or below 75', () => {
    expect(shouldSnapshot({ ...base, smoothed: 75 }, CFG)).toBe(false);
    expect(shouldSnapshot({ ...base, smoothed: 74.99 }, CFG)).toBe(false);
    expect(shouldSnapshot({ ...base, smoothed: 0 }, CFG)).toBe(false);
  });
  it('fires just above 75 with two categories', () => {
    expect(shouldSnapshot({ ...base, smoothed: 75.01 }, CFG)).toBe(true);
    expect(shouldSnapshot({ ...base, smoothed: 75.01, categories: cats('visual', 'speech') }, CFG)).toBe(true);
  });
  it('needs two agreeing categories including visual', () => {
    expect(shouldSnapshot({ ...base, smoothed: 99, categories: cats('visual') }, CFG)).toBe(false);
    expect(shouldSnapshot({ ...base, smoothed: 99, categories: cats('temporal', 'speech') }, CFG)).toBe(false);
  });
  it('enforces the 10 second cooldown', () => {
    expect(shouldSnapshot({ ...base, smoothed: 90, lastSnapshotMs: 100000 - 9999 }, CFG)).toBe(false);
    expect(shouldSnapshot({ ...base, smoothed: 90, lastSnapshotMs: 100000 - 10000 }, CFG)).toBe(true);
  });
});

// ---- Engine scenarios -------------------------------------------------------------------

interface RunResult {
  alerts: AlertEvent[];
  maxSmoothed: number;
}

/** Feed samples to the engine frame by frame. `script` can inject transcript lines by time. */
function run(
  samples: GazeSample[],
  script: { at: number; text: string }[] = [],
  engine = new Engine(() => CFG),
): RunResult & { engine: Engine } {
  const baseline = makeBaseline();
  const buf: GazeSample[] = [];
  const alerts: AlertEvent[] = [];
  let maxSmoothed = 0;
  const pending = [...script];
  for (const s of samples) {
    buf.push(s);
    while (pending.length && pending[0].at <= s.t) engine.addTranscript(pending.shift()!.text, s.t);
    const st = engine.step({ nowMs: s.t, samples: buf, baseline, status: 'tracking' });
    maxSmoothed = Math.max(maxSmoothed, st.smoothed);
    if (st.alert) alerts.push(st.alert);
  }
  return { alerts, maxSmoothed, engine };
}

describe('engine scenarios', () => {
  it('stays quiet on steady on-screen gaze for 60 s', () => {
    const r = run(steadySamples(0, 60000));
    expect(r.alerts).toHaveLength(0);
    expect(r.maxSmoothed).toBeLessThan(CFG.bands.yellow);
  });

  it('does not alert on a plain off-screen stare (not reading)', () => {
    const r = run([...steadySamples(0, 5000), ...stareSamples(5000, 20000)]);
    expect(r.alerts).toHaveLength(0);
  });

  it('fires AI DETECTED within ~10 s of reading a paragraph off a second monitor', () => {
    const start = 5000;
    const r = run([...steadySamples(0, start), ...readingSamples(start, 25000)]);
    const ai = r.alerts.filter((a) => a.type === 'AI_DETECTED');
    expect(ai.length).toBeGreaterThan(0);
    const delay = ai[0].tMs - start;
    expect(delay).toBeLessThanOrEqual(11000);
    expect(ai[0].confidence).toBeGreaterThan(CFG.alert.threshold);
    expect(ai[0].manual).toBe(false);
    expect(ai[0].contributions.reading).toBeGreaterThan(0);
  });

  it('fires FALSE for a scripted contradiction plus gaze darting', () => {
    const start = 5000;
    const r = run(
      [...steadySamples(0, start), ...dartingSamples(start, 8000)],
      [
        { at: 1000, text: 'I have 5 years of experience with Python.' },
        { at: start + 1000, text: 'I have 8 years of experience with Python.' },
      ],
    );
    const fl = r.alerts.filter((a) => a.type === 'FALSE');
    expect(fl.length).toBeGreaterThan(0);
    expect(fl[0].contradiction?.earlier).toContain('5 years');
    expect(fl[0].contradiction?.later).toContain('8 years');
    expect(fl[0].confidence).toBeGreaterThan(CFG.alert.threshold);
  });

  it('does not fire FALSE for a contradiction alone (no visual signal)', () => {
    const r = run(steadySamples(0, 20000), [
      { at: 1000, text: 'I have 5 years of experience with Python.' },
      { at: 3000, text: 'I have 8 years of experience with Python.' },
    ]);
    expect(r.alerts).toHaveLength(0);
  });

  it('drops stale confidence after missing frames and recovers from a fresh sample', () => {
    const engine = new Engine(() => CFG);
    const baseline = makeBaseline();
    const first = steadySamples(0, 100)[0];
    engine.force('AI_DETECTED', 0);
    let state = engine.step({ nowMs: 0, samples: [first], baseline, status: 'tracking' });
    for (let t = 100; t <= 300; t += 100) {
      state = engine.step({ nowMs: t, samples: [{ ...first, t }], baseline, status: 'tracking' });
    }
    expect(state.smoothed).toBeGreaterThan(0);

    // The tracker may still report "tracking" briefly, but an old newest sample must not remain live.
    state = engine.step({ nowMs: 700, samples: [{ ...first, t: 300 }], baseline, status: 'tracking' });
    expect(state.active).toBe(false);
    expect(state.raw).toBe(0);
    const afterLoss = state.smoothed;
    state = engine.step({ nowMs: 1200, samples: [{ ...first, t: 300 }], baseline, status: 'tracking' });
    expect(state.smoothed).toBeLessThan(afterLoss);

    state = engine.step({ nowMs: 1300, samples: [{ ...first, t: 1300 }], baseline, status: 'tracking' });
    expect(state.active).toBe(true);
  });

  it('reduces confidence immediately when tracking quality becomes unavailable', () => {
    const engine = new Engine(() => CFG);
    const baseline = makeBaseline();
    const sample = steadySamples(0, 100)[0];
    engine.force('AI_DETECTED', 0);
    const live = engine.step({ nowMs: 0, samples: [sample], baseline, status: 'tracking' });
    const unavailable = engine.step({ nowMs: 100, samples: [sample], baseline, status: 'no-subject' });
    expect(unavailable.active).toBe(false);
    expect(unavailable.raw).toBe(0);
    expect(unavailable.smoothed).toBeLessThan(live.smoothed);
  });

  it('does not alert during calibration or with no subject', () => {
    const engine = new Engine(() => CFG);
    const buf = readingSamples(0, 15000);
    let fired = 0;
    for (const s of buf) {
      const st = engine.step({ nowMs: s.t, samples: buf, baseline: null, status: 'calibrating' });
      if (st.alert) fired++;
      expect(st.smoothed).toBe(0);
    }
    expect(fired).toBe(0);
  });

  it('forced scenarios still go through the 75% gate', () => {
    const engine = new Engine(() => CFG);
    const baseline = makeBaseline();
    const buf: GazeSample[] = [];
    const alerts: AlertEvent[] = [];
    for (const s of steadySamples(0, 20000)) {
      buf.push(s);
      if (s.t >= 2000 && s.t < 2000 + FRAME_MS) engine.force('AI_DETECTED', s.t);
      const st = engine.step({ nowMs: s.t, samples: buf, baseline, status: 'tracking' });
      if (st.alert) alerts.push(st.alert);
    }
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0].type).toBe('AI_DETECTED');
    expect(alerts[0].manual).toBe(true);
    expect(alerts[0].confidence).toBeGreaterThan(CFG.alert.threshold);
  });

  it('invariant: every alert is above 75% and alerts are at least 10 s apart', () => {
    const all: AlertEvent[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const samples = [
        ...steadySamples(0, 4000, { seed }),
        ...readingSamples(4000, 14000, { seed }),
        ...dartingSamples(18000, 10000, { seed }),
        ...steadySamples(28000, 6000, { seed }),
      ];
      const r = run(samples, [
        { at: 19000, text: 'I have 5 years of experience with Python.' },
        { at: 22000, text: 'I have 9 years of experience with Python.' },
      ]);
      all.push(...r.alerts);
      r.alerts.forEach((a, i) => {
        expect(a.confidence).toBeGreaterThan(75);
        if (i > 0) expect(a.tMs - r.alerts[i - 1].tMs).toBeGreaterThanOrEqual(CFG.alert.cooldownMs);
      });
    }
    expect(all.length).toBeGreaterThan(0);
  });
});
