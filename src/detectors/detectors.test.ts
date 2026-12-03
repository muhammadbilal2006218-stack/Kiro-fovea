import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as CFG } from '../fusion/config';
import {
  dartingSamples,
  makeBaseline,
  readingSamples,
  stareSamples,
  steadySamples,
} from '../demo/synthetic';
import { blinkScore, blinkZ } from './blinkSpike';
import { extractClaims, findContradiction } from './claims';
import { dartingScore } from './darting';
import { currentOffScreenMs, dwellScore, isOffScreen } from './dwell';
import { latencyScore } from './latency';
import { readingScore, readingSignals } from './reading';
import { initSustain, stepSustain } from './sustain';

const B = makeBaseline();

describe('sustain', () => {
  it('fires only after the hold time and resets when inactive', () => {
    let s = initSustain();
    let r = stepSustain(s, true, 0, 4000);
    expect(r.sustained).toBe(false);
    r = stepSustain(r.state, true, 3999, 4000);
    expect(r.sustained).toBe(false);
    r = stepSustain(r.state, true, 4000, 4000);
    expect(r.sustained).toBe(true);
    s = stepSustain(r.state, false, 4100, 4000).state;
    expect(stepSustain(s, true, 4200, 4000).sustained).toBe(false);
  });
});

describe('dwell', () => {
  it('detects off-screen gaze relative to baseline', () => {
    expect(isOffScreen(20, 0, B)).toBe(true);
    expect(isOffScreen(2, 1, B)).toBe(false);
    // A subject with a wide natural spread gets a wider on-screen range.
    expect(isOffScreen(16, 0, makeBaseline({ gazeSpreadH: 6 }))).toBe(false);
  });
  it('keeps dwell continuous across a direct off-screen side switch but resets on a sampled center crossing', () => {
    const left = stareSamples(0, 1000, 22);
    const right = stareSamples(1000, 1000, -22);
    expect(currentOffScreenMs([...left, ...right], B, CFG.offscreen)).toBeGreaterThan(1800);
    const center = { ...right[0], t: 1000, ah: 0, av: 0 };
    expect(currentOffScreenMs([...left, center, ...right.slice(1)], B, CFG.offscreen)).toBeLessThan(1100);
  });
  it('measures continuous off-screen time and scales to 0..1', () => {
    const s = [...steadySamples(0, 2000), ...stareSamples(2000, 3000)];
    const ms = currentOffScreenMs(s, B, CFG.offscreen);
    expect(ms).toBeGreaterThan(2800);
    expect(ms).toBeLessThan(3100);
    expect(dwellScore(3000, 6000)).toBeCloseTo(0.5);
    expect(dwellScore(9000, 6000)).toBe(1);
  });
});

describe('reading detector', () => {
  it('scores line-reading high on every signal after ~8 s', () => {
    const s = [...steadySamples(0, 3000), ...readingSamples(3000, 9000)];
    const r = readingSignals(s, B, 12000, CFG);
    expect(r.cycles).toBeGreaterThanOrEqual(3);
    expect(r.rhythm).toBe(1);
    expect(r.fixation).toBeGreaterThan(0.8);
    expect(r.eyeContact).toBeGreaterThan(0.5);
    expect(r.regularity).toBeGreaterThan(0.6);
    expect(readingScore(r, CFG.readingWeights)).toBeGreaterThan(CFG.aiDetected.readingThreshold);
  });

  it('scores steady on-screen gaze near zero', () => {
    const s = steadySamples(0, 12000);
    const r = readingSignals(s, B, 12000, CFG);
    expect(r.rhythm).toBe(0);
    expect(r.fixation).toBe(0);
    expect(r.eyeContact).toBe(0);
    expect(readingScore(r, CFG.readingWeights)).toBeLessThan(0.1);
  });

  it('does not call a plain off-screen stare "reading"', () => {
    const s = [...steadySamples(0, 3000), ...stareSamples(3000, 9000)];
    const r = readingSignals(s, B, 12000, CFG);
    expect(r.fixation).toBeGreaterThan(0.8);
    expect(r.rhythm).toBe(0);
    expect(readingScore(r, CFG.readingWeights)).toBeLessThan(CFG.aiDetected.readingThreshold);
  });

  it('returns nothing without a baseline', () => {
    expect(readingSignals(readingSamples(0, 8000), null, 8000, CFG).rhythm).toBe(0);
  });
});

describe('darting detector', () => {
  it('scores erratic fast saccades high', () => {
    const s = [...steadySamples(0, 2000), ...dartingSamples(2000, 4000)];
    expect(dartingScore(s, B, 6000, 0, CFG.darting)).toBeGreaterThan(0.8);
  });
  it('scores steady gaze zero', () => {
    expect(dartingScore(steadySamples(0, 6000), B, 6000, 0, CFG.darting)).toBe(0);
  });
  it('discounts movement that fits a reading rhythm', () => {
    const s = dartingSamples(0, 4000);
    expect(dartingScore(s, B, 4000, 1, CFG.darting)).toBe(0);
  });
  it('ignores blink-induced jitter', () => {
    const s = steadySamples(0, 6000, { blinksPerMin: 60 });
    expect(dartingScore(s, B, 6000, 0, CFG.darting)).toBe(0);
  });
});

describe('blink spike', () => {
  it('flags a rate well above the personal baseline (z > 2)', () => {
    const s = steadySamples(0, 40000, { blinksPerMin: 50, seed: 9 });
    const z = blinkZ(s, B, 40000, CFG.blink);
    expect(z).toBeGreaterThan(2);
    expect(blinkScore(z, CFG.blink)).toBeGreaterThan(0);
  });
  it('is quiet at the baseline rate', () => {
    const s = steadySamples(0, 40000, { blinksPerMin: 15, seed: 9 });
    expect(blinkScore(blinkZ(s, B, 40000, CFG.blink), CFG.blink)).toBe(0);
  });
  it('maps z to 0 at 2 and 1 at 4', () => {
    expect(blinkScore(2, CFG.blink)).toBe(0);
    expect(blinkScore(3, CFG.blink)).toBeCloseTo(0.5);
    expect(blinkScore(5, CFG.blink)).toBe(1);
  });
});

describe('latency', () => {
  it('rises with the pause length and is relative to cadence', () => {
    expect(latencyScore(1000, null, CFG.latency)).toBe(0);
    expect(latencyScore(6000, null, CFG.latency)).toBe(1);
    // A slow speaker gets more room for the same pause.
    expect(latencyScore(4000, 80, CFG.latency)).toBeLessThan(latencyScore(4000, 160, CFG.latency));
  });
});

describe('claims and contradictions', () => {
  const contradicts = (a: string, b: string) => {
    const first = extractClaims(a, 0);
    const second = extractClaims(b, 5000);
    return second.some((c) => findContradiction(first, c, CFG.claims.minJaccard) !== null);
  };

  it('extracts numbers, years and absolutes', () => {
    expect(extractClaims('I have 5 years of experience with Python.', 0)[0].kind).toBe('number');
    expect(extractClaims('I joined the company in 2019.', 0)[0].kind).toBe('year');
    expect(extractClaims('I have never used Kubernetes.', 0)[0].kind).toBe('absolute');
    expect(extractClaims('Nice weather today.', 0)).toHaveLength(0);
  });

  it('understands number words', () => {
    expect(extractClaims('I have five years of experience.', 0)[0].values).toEqual(['5']);
  });

  it('flags a changed number about the same thing', () => {
    expect(contradicts('I have 5 years of experience with Python.', 'I have 8 years of experience with Python.')).toBe(true);
  });
  it('flags a changed year', () => {
    expect(contradicts('I joined the company in 2019.', 'I joined the company in 2021.')).toBe(true);
  });
  it('flags never vs did', () => {
    expect(contradicts('I have never used Python.', 'I have used Python before.')).toBe(true);
  });
  it('does not flag a repeated claim', () => {
    expect(contradicts('I have 5 years of experience with Python.', 'I have 5 years of experience with Python.')).toBe(false);
  });
  it('does not flag different entities', () => {
    expect(contradicts('I worked at Google for 3 years.', 'I worked at Microsoft for 2 years.')).toBe(false);
    expect(contradicts('I have 5 years of experience.', 'I managed a team of 12 people.')).toBe(false);
  });
});
