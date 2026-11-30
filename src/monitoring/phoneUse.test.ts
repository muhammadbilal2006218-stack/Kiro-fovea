import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../fusion/config';
import { resolveConfig } from './config';
import { BASELINE, ON_SCREEN, PHONE_BELOW, PHONE_BESIDE_LEFT, PHONE_BESIDE_RIGHT, sample, series, THINKING_UP } from './fixtures';
import {
  candidateSide,
  emptyProfile,
  evaluatePhoneUse,
  extractRuns,
  gazeSignal,
  headPoseSignal,
  initPhoneState,
  isCandidate,
  learnRuns,
  lineCycleCounts,
  noisyOr,
  repeatScore,
  stepPhoneUse,
  type PhoneEvent,
  type PhoneState,
} from './phoneUse';

const det = DEFAULT_CONFIG;
const cfg = resolveConfig();
const REST = { pitch: 0, yaw: 0 };

describe('candidateSide', () => {
  it('counts gaze directed down or to a side beyond the candidate limits', () => {
    expect(candidateSide(sample(0, { av: 18 }), BASELINE, det, cfg)).toBe('down');
    expect(candidateSide(sample(0, { ah: 24 }), BASELINE, det, cfg)).toBe('left');
    expect(candidateSide(sample(0, { ah: -24 }), BASELINE, det, cfg)).toBe('right');
  });

  it('does not count gaze on the screen, mid-blink, or looking up', () => {
    expect(candidateSide(sample(0, ON_SCREEN), BASELINE, det, cfg)).toBeNull();
    expect(candidateSide(sample(0, { av: 18, blink: true }), BASELINE, det, cfg)).toBeNull();
    expect(candidateSide(sample(0, { av: -20 }), BASELINE, det, cfg)).toBeNull();
  });

  it('does not count a sideways glance that is also well above straight ahead (thinking)', () => {
    expect(candidateSide(sample(0, { ah: 24, av: -9 }), BASELINE, det, cfg)).toBeNull();
  });

  it('scales with the candidate: a wider personal spread widens the limits', () => {
    const wide = { ...BASELINE, gazeSpreadV: 5 };
    expect(candidateSide(sample(0, { av: 14 }), BASELINE, det, cfg)).toBe('down');
    expect(candidateSide(sample(0, { av: 14 }), wide, det, cfg)).toBeNull();
  });
});

describe('gaze signal', () => {
  const on = (...parts: Array<ReturnType<typeof series>>) => parts.flat();

  it('is 0 while the candidate looks at the screen', () => {
    const h = series(0, 6000, 100, () => ON_SCREEN);
    expect(gazeSignal(h, 6000, BASELINE, det, cfg, emptyProfile()).gaze).toBe(0);
  });

  it('is 0 when the baseline is missing or there are too few samples', () => {
    const h = series(0, 6000, 100, () => PHONE_BELOW);
    expect(gazeSignal(h, 6000, null, det, cfg, emptyProfile()).gaze).toBe(0);
    expect(gazeSignal(h.slice(0, 4), 400, BASELINE, det, cfg, emptyProfile()).gaze).toBe(0);
  });

  it('rises for a steady glance at a spot below the camera and names the spot', () => {
    const h = series(0, 6000, 100, () => PHONE_BELOW);
    const g = gazeSignal(h, 6000, BASELINE, det, cfg, emptyProfile());
    expect(g.parts.directed).toBe(1);
    expect(g.parts.consistency).toBeGreaterThan(0.9);
    expect(g.gaze).toBeGreaterThanOrEqual(cfg.signalActive);
    expect(g.spot).toBe('down');
  });

  it('is 0 for gaze held up to think, however long and however still', () => {
    const h = series(0, 20000, 100, () => THINKING_UP);
    expect(gazeSignal(h, 20000, BASELINE, det, cfg, emptyProfile()).gaze).toBe(0);
  });

  it('drops when the gaze wanders instead of staying on one spot', () => {
    const still = gazeSignal(series(0, 6000, 100, () => ({ av: 18 })), 6000, BASELINE, det, cfg, emptyProfile());
    const wander = gazeSignal(
      series(0, 6000, 100, (t) => ({ av: 18, ah: ((t / 100) % 2 === 0 ? 1 : -1) * 20 })),
      6000,
      BASELINE,
      det,
      cfg,
      emptyProfile(),
    );
    expect(wander.parts.consistency).toBeLessThan(still.parts.consistency);
  });

  it('scores repeated glances to the same spot', () => {
    const glance = (t0: number) => series(t0, t0 + 1000, 100, () => PHONE_BELOW);
    const gap = (t0: number) => series(t0, t0 + 1500, 100, () => ON_SCREEN);
    const h = on(glance(0), gap(1100), glance(2700), gap(3800), glance(5400), gap(6500), glance(8100));
    expect(gazeSignal(h, 9100, BASELINE, det, cfg, emptyProfile()).parts.repeat).toBeGreaterThan(0.9);
    expect(gazeSignal(glance(0), 1000, BASELINE, det, cfg, emptyProfile()).parts.repeat).toBe(0);
  });
});

describe('line-reading rhythm does not assume a side', () => {
  /** Slow drift of `dir` * 8 degrees over 1.5 s, then a 0.3 s return, repeated. The gaze stays off to one side. */
  const sawtooth = (dir: 1 | -1, cycles: number, centre = 20): ReturnType<typeof series> => {
    const out: ReturnType<typeof series> = [];
    let t = 0;
    for (let c = 0; c < cycles; c++) {
      for (let i = 0; i < 15; i++, t += 100) out.push(sample(t, { ah: dir * (centre + (8 * i) / 15) }));
      for (let i = 0; i < 3; i++, t += 100) out.push(sample(t, { ah: dir * (centre + 8 - (8 * (i + 1)) / 3) }));
    }
    return out;
  };
  const mirror = (xs: ReturnType<typeof series>) => xs.map((s) => ({ ...s, ah: -s.ah }));

  it('counts cycles in either drift direction, separately', () => {
    const w = sawtooth(1, 4);
    expect(lineCycleCounts(w, BASELINE, det.reading).pos).toBeGreaterThanOrEqual(3);
    expect(lineCycleCounts(w, BASELINE, det.reading).neg).toBe(0);
    const m = mirror(w);
    expect(lineCycleCounts(m, BASELINE, det.reading).neg).toBe(lineCycleCounts(w, BASELINE, det.reading).pos);
    expect(lineCycleCounts(m, BASELINE, det.reading).pos).toBe(0);
  });

  it('gives a mirrored gaze trace the same gaze signal', () => {
    const w = sawtooth(1, 4);
    const end = w[w.length - 1].t;
    const a = gazeSignal(w, end, BASELINE, det, cfg, emptyProfile());
    const b = gazeSignal(mirror(w), end, BASELINE, det, cfg, emptyProfile());
    expect(a.parts.rhythm).toBeGreaterThan(0.9);
    expect(b.parts.rhythm).toBeCloseTo(a.parts.rhythm, 10);
    expect(b.gaze).toBeCloseTo(a.gaze, 10);
  });

  it('does not score rhythm while the gaze is on the screen', () => {
    const w = sawtooth(1, 4, 2);
    const end = w[w.length - 1].t;
    expect(gazeSignal(w, end, BASELINE, det, cfg, emptyProfile()).parts.rhythm).toBe(0);
  });
});

describe('head-pose signal', () => {
  it('is 0 for a head that stays at its resting pose', () => {
    expect(headPoseSignal(series(0, 6000, 100), 6000, REST, cfg)).toBe(0);
  });

  it('rises for a head tipped down and held still', () => {
    const h = series(0, 6000, 100, () => ({ pitch: 16 }));
    expect(headPoseSignal(h, 6000, REST, cfg)).toBeGreaterThan(0.9);
  });

  it('rises for a head turned to either side and held still', () => {
    expect(headPoseSignal(series(0, 6000, 100, () => ({ yaw: 22 })), 6000, REST, cfg)).toBeGreaterThan(0.9);
    expect(headPoseSignal(series(0, 6000, 100, () => ({ yaw: -22 })), 6000, REST, cfg)).toBeGreaterThan(0.9);
  });

  it('does not rise for the head tilted back (looking up)', () => {
    expect(headPoseSignal(series(0, 6000, 100, () => ({ pitch: -16 })), 6000, REST, cfg)).toBe(0);
  });

  it('measures from the candidate own resting pose', () => {
    const h = series(0, 6000, 100, () => ({ pitch: 16 }));
    expect(headPoseSignal(h, 6000, { pitch: 16, yaw: 0 }, cfg)).toBe(0);
  });

  it('drops when the head keeps moving', () => {
    const moving = series(0, 6000, 100, (t) => ({ pitch: 16 + ((t / 100) % 2 === 0 ? 8 : -8) }));
    expect(headPoseSignal(moving, 6000, REST, cfg)).toBeLessThan(0.3);
  });

  it('drops when the iris keeps moving inside the eye', () => {
    const eyes = series(0, 6000, 100, (t) => ({ pitch: 16, gx: ((t / 100) % 2 === 0 ? 0.6 : -0.6) }));
    const fixed = series(0, 6000, 100, () => ({ pitch: 16 }));
    expect(headPoseSignal(eyes, 6000, REST, cfg)).toBeLessThan(headPoseSignal(fixed, 6000, REST, cfg));
  });

  it('can flip the pitch sign', () => {
    const flipped = resolveConfig({ head: { invertPitch: true } });
    expect(headPoseSignal(series(0, 6000, 100, () => ({ pitch: -16 })), 6000, REST, flipped)).toBeGreaterThan(0.9);
  });
});

describe('combining signals', () => {
  it('is a noisy-OR: 0 for no signals, higher for more, and never above 1', () => {
    const w = cfg.weights;
    expect(noisyOr({ gaze: 0, headPose: 0, object: 0 }, w)).toBe(0);
    const one = noisyOr({ gaze: 1, headPose: 0, object: 0 }, w);
    const two = noisyOr({ gaze: 1, headPose: 1, object: 0 }, w);
    const three = noisyOr({ gaze: 1, headPose: 1, object: 1 }, w);
    expect(one).toBeCloseTo(0.7, 10);
    expect(two).toBeGreaterThan(one);
    expect(three).toBeGreaterThan(two);
    expect(three).toBeLessThanOrEqual(1);
  });

  it('shrinks with a scale below 1', () => {
    const s = { gaze: 1, headPose: 1, object: 1 };
    expect(noisyOr(s, cfg.weights, 0.35)).toBeLessThan(noisyOr(s, cfg.weights, 1));
    expect(noisyOr(s, cfg.weights, 0)).toBe(0);
  });

  it('keeps the object weight below the others, because the object signal is weak', () => {
    expect(cfg.weights.object).toBeLessThan(cfg.weights.headPose);
    expect(cfg.weights.object).toBeLessThan(cfg.weights.gaze);
  });

  describe('a single signal never makes a candidate moment', () => {
    // A threshold of 0.05 removes the score as the reason, so only the "two signals" rule is tested.
    const loose = resolveConfig({ scoreThreshold: 0.05 });
    const score = (s: { gaze: number; headPose: number; object: number }) => noisyOr(s, loose.weights);

    it.each([
      ['gaze at full strength', { gaze: 1, headPose: 0, object: 0 }],
      ['head pose at full strength', { gaze: 0, headPose: 1, object: 0 }],
      ['the object at full strength', { gaze: 0, headPose: 0, object: 1 }],
      ['head pose and object, without gaze', { gaze: 0, headPose: 1, object: 1 }],
    ])('%s', (_name, s) => {
      expect(isCandidate(s, score(s), loose)).toBe(false);
    });

    it('two active signals with the gaze signal among them do qualify', () => {
      const a = { gaze: 0.8, headPose: 0.6, object: 0 };
      const b = { gaze: 0.8, headPose: 0, object: 0.8 };
      expect(isCandidate(a, noisyOr(a, cfg.weights), cfg)).toBe(true);
      expect(isCandidate(b, noisyOr(b, cfg.weights), cfg)).toBe(true);
    });

    it('two weak signals do not qualify', () => {
      const s = { gaze: 0.35, headPose: 0.35, object: 0 };
      expect(isCandidate(s, noisyOr(s, cfg.weights), cfg)).toBe(false);
    });

    it('a second signal just below the active level does not qualify', () => {
      const s = { gaze: 1, headPose: cfg.signalActive - 0.01, object: 0 };
      expect(isCandidate(s, noisyOr(s, loose.weights), loose)).toBe(false);
    });
  });
});

describe('evaluatePhoneUse on a gaze history', () => {
  const evalAt = (h: ReturnType<typeof series>, c = cfg, object = 0) =>
    evaluatePhoneUse(h, h[h.length - 1].t, BASELINE, det, c, emptyProfile(), REST, object);

  it('qualifies for gaze and head both held down on a phone below the camera', () => {
    const e = evalAt(series(0, 6000, 100, () => PHONE_BELOW));
    expect(e.candidate).toBe(true);
    expect(e.signals.gaze).toBeGreaterThanOrEqual(cfg.signalActive);
    expect(e.signals.headPose).toBeGreaterThanOrEqual(cfg.signalActive);
  });

  it('qualifies for a phone beside the laptop on either side', () => {
    expect(evalAt(series(0, 6000, 100, () => PHONE_BESIDE_RIGHT)).candidate).toBe(true);
    expect(evalAt(series(0, 6000, 100, () => PHONE_BESIDE_LEFT)).candidate).toBe(true);
  });

  it('does not qualify for gaze alone (head stays at rest), even with a loose threshold', () => {
    const e = evalAt(series(0, 6000, 100, () => ({ av: 18 })), resolveConfig({ scoreThreshold: 0.05 }));
    expect(e.signals.gaze).toBeGreaterThanOrEqual(cfg.signalActive);
    expect(e.signals.headPose).toBe(0);
    expect(e.candidate).toBe(false);
  });

  it('does not qualify for a lowered head alone', () => {
    const e = evalAt(series(0, 6000, 100, () => ({ pitch: 16 })), resolveConfig({ scoreThreshold: 0.05 }));
    expect(e.signals.headPose).toBeGreaterThanOrEqual(cfg.signalActive);
    expect(e.candidate).toBe(false);
  });

  it('does not qualify for the object alone', () => {
    expect(evalAt(series(0, 6000, 100), resolveConfig({ scoreThreshold: 0.05 }), 1).candidate).toBe(false);
  });

  it('can qualify with gaze plus the object, when the head has not moved', () => {
    expect(evalAt(series(0, 6000, 100, () => ({ av: 18 })), cfg, 1).candidate).toBe(true);
  });

  it('never qualifies for looking up, even with the object and a tipped-back head', () => {
    expect(evalAt(series(0, 20000, 100, () => THINKING_UP), cfg, 1).candidate).toBe(false);
  });

  it('is switched off in notes mode by default', () => {
    const notes = resolveConfig({ notesMode: true });
    const e = evalAt(series(0, 6000, 100, () => PHONE_BELOW), notes);
    expect(e.candidate).toBe(false);
    expect(e.score).toBe(0);
  });

  it('is only down-weighted in notes mode when a scale above 0 is set', () => {
    const base = evalAt(series(0, 6000, 100, () => PHONE_BELOW));
    const scaled = evalAt(series(0, 6000, 100, () => PHONE_BELOW), resolveConfig({ notesMode: true, notesScale: 0.35 }));
    expect(scaled.score).toBeGreaterThan(0);
    expect(scaled.score).toBeLessThan(base.score);
  });
});

describe('runs and the thinking profile', () => {
  const glance = (t0: number, ms: number) => series(t0, t0 + ms, 100, () => PHONE_BELOW);
  const quiet = (t0: number, ms: number) => series(t0, t0 + ms, 100, () => ON_SCREEN);

  it('extracts runs, ignoring glances shorter than the minimum', () => {
    const h = [...glance(0, 1000), ...quiet(1100, 1000), ...glance(2200, 200), ...quiet(2500, 1000)];
    const runs = extractRuns(h, BASELINE, det, cfg);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ startMs: 0, endMs: 1000, side: 'down' });
  });

  it('keeps a run going through a blink', () => {
    const h = series(0, 2000, 100, (t) => ({ ...PHONE_BELOW, blink: t === 1000 }));
    expect(extractRuns(h, BASELINE, det, cfg)).toHaveLength(1);
  });

  it('learns only short glances, and only once', () => {
    const runs = [
      { startMs: 0, endMs: 800, durationMs: 800, ah: 0, av: 18, side: 'down' as const },
      { startMs: 5000, endMs: 11000, durationMs: 6000, ah: 0, av: 18, side: 'down' as const },
    ];
    const once = learnRuns(emptyProfile(), runs, cfg);
    expect(once.counts.down).toBe(1);
    expect(learnRuns(once, runs, cfg).counts.down).toBe(1);
  });

  it('discounts short glances on a learned side, but never a long one', () => {
    const short = Array.from({ length: 4 }, (_, i) => ({
      startMs: i * 4000,
      endMs: i * 4000 + 1000,
      durationMs: 1000,
      ah: 0,
      av: 18,
      side: 'down' as const,
    }));
    const learned = { counts: { down: 3, left: 0, right: 0 }, learnedUntilMs: 0 };
    expect(repeatScore(short, learned, cfg)).toBeLessThan(repeatScore(short, emptyProfile(), cfg));
    const long = short.map((r) => ({ ...r, endMs: r.startMs + 6000, durationMs: 6000 }));
    expect(repeatScore(long, learned, cfg)).toBe(repeatScore(long, emptyProfile(), cfg));
  });

  it('scores 0 for a single glance', () => {
    expect(repeatScore([{ startMs: 0, endMs: 1000, durationMs: 1000, ah: 0, av: 18, side: 'down' }], emptyProfile(), cfg)).toBe(0);
  });
});

describe('episode timing and repeats', () => {
  const timing = { phoneUseWindowMs: 5000, minRepeats: 2, repeatWindowMs: 180000, gapToleranceMs: 500, phoneCooldownMs: 60000 };

  function drive(steps: Array<[number, boolean]>, c = timing, start: PhoneState = initPhoneState()) {
    let state = start;
    const events: PhoneEvent[] = [];
    for (const [tMs, candidate] of steps) {
      const r = stepPhoneUse(state, { tMs, candidate }, c);
      state = r.state;
      events.push(...r.events);
    }
    return { state, events };
  }
  const burst = (from: number, to: number): Array<[number, boolean]> => {
    const out: Array<[number, boolean]> = [];
    for (let t = from; t <= to; t += 250) out.push([t, true]);
    return out;
  };
  const quietSteps = (from: number, to: number): Array<[number, boolean]> => {
    const out: Array<[number, boolean]> = [];
    for (let t = from; t <= to; t += 250) out.push([t, false]);
    return out;
  };

  it('does not count a moment that falls just short of the window', () => {
    const r = drive(burst(0, 4750));
    expect(r.state.episodes).toHaveLength(0);
    expect(r.state.counted).toBe(false);
  });

  it('counts an episode exactly at the window, and one episode alone is not an incident', () => {
    const r = drive(burst(0, 5000));
    expect(r.state.episodes).toEqual([{ startMs: 0, endMs: 5000 }]);
    expect(r.events).toEqual([]);
  });

  it('raises one incident when the second episode reaches the window, starting where that episode began', () => {
    const r = drive([...burst(0, 6000), ...quietSteps(6250, 8000), ...burst(8250, 14000)]);
    expect(r.events).toEqual([{ kind: 'incident_open', tMs: 13250, startMs: 8250, repeats: 2 }]);
    expect(r.state.episodes).toEqual([]);
  });

  it('ends the incident when the candidate moment ends', () => {
    const r = drive([...burst(0, 6000), ...quietSteps(6250, 8000), ...burst(8250, 14000), ...quietSteps(14250, 16000)]);
    const end = r.events.find((e) => e.kind === 'incident_end');
    expect(end).toMatchObject({ startMs: 8250, endMs: 14000, durationMs: 5750 });
    expect(r.state.openStartMs).toBeNull();
  });

  it('ignores a gap within the tolerance and breaks the moment on a longer one', () => {
    // A 400 ms gap (under the 500 ms tolerance) keeps one run going, so the 5 s window is still reached.
    const bridged = drive([...burst(0, 2000), ...burst(2400, 5400)]);
    expect(bridged.state.episodes).toHaveLength(1);
    // A 750 ms gap breaks it, so neither half is long enough.
    const broken = drive([...burst(0, 2000), ...burst(2750, 5500)]);
    expect(broken.state.episodes).toHaveLength(0);
  });

  it('forgets an episode older than the repeat window', () => {
    const r = drive([...burst(0, 5500), ...quietSteps(5750, 6500), ...burst(200000, 205500)]);
    expect(r.events).toEqual([]);
    expect(r.state.episodes).toHaveLength(1);
  });

  it('needs the configured number of repeats', () => {
    const three = { ...timing, minRepeats: 3 };
    const twoBursts = drive([...burst(0, 6000), ...quietSteps(6250, 8000), ...burst(8250, 14000)], three);
    expect(twoBursts.events).toEqual([]);
    const threeBursts = drive(
      [...burst(0, 6000), ...quietSteps(6250, 8000), ...burst(8250, 14000), ...quietSteps(14250, 16000), ...burst(16250, 22000)],
      three,
    );
    expect(threeBursts.events.filter((e) => e.kind === 'incident_open')).toHaveLength(1);
  });

  it('waits for the cooldown before a second incident', () => {
    const steps: Array<[number, boolean]> = [];
    let t = 0;
    for (let i = 0; i < 4; i++) {
      steps.push(...burst(t, t + 6000), ...quietSteps(t + 6250, t + 8000));
      t += 8250;
    }
    // Four bursts back to back: the second raises an incident, the fourth is still inside the 60 s cooldown.
    const r = drive(steps);
    expect(r.events.filter((e) => e.kind === 'incident_open')).toHaveLength(1);
    const later = drive([...steps, ...burst(100000, 106000), ...quietSteps(106250, 108000), ...burst(108250, 114000)]);
    expect(later.events.filter((e) => e.kind === 'incident_open')).toHaveLength(2);
  });

  it('ends an open incident when the moment returns after a long gap, even without a quiet tick in between', () => {
    const r = drive([...burst(0, 6000), ...quietSteps(6250, 8000), ...burst(8250, 14000), ...burst(30000, 30500)]);
    expect(r.events.some((e) => e.kind === 'incident_end')).toBe(true);
  });
});
