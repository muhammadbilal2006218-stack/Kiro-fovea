import { describe, expect, it } from 'vitest';
import type { Baseline } from '../detectors/types';
import type { GazePoint } from '../evidence/gazeLog';
import { shapeGazeData, thinPlot } from './gazeSummary';

const baseline: Baseline = {
  durationMs: 10000,
  blinkRatePerMin: 15,
  blinkSdPerMin: 4,
  earOpen: 0.3,
  earThreshold: 0.22,
  gazeSpreadH: 2,
  gazeSpreadV: 2,
  eyeContactRatio: 0.95,
  speechCadenceWpm: null,
};

/** n points 200 ms apart starting at startMs. */
function seg(startMs: number, n: number, ah: number, av: number): GazePoint[] {
  return Array.from({ length: n }, (_, i) => ({ tMs: startMs + i * 200, ah, av }));
}

function sessionPoints(): GazePoint[] {
  return [
    ...seg(0, 10, 0, 0), // center, 2.0 s
    ...seg(2000, 5, 8, 0), // image right = subject's left, 1.0 s
    ...seg(3000, 5, -8, 0), // subject's right, 1.0 s
    ...seg(4000, 5, 0, -8), // up, 1.0 s
    ...seg(5000, 5, 0, 8), // down, 1.0 s
    ...seg(6000, 10, 30, 0), // away, 2.0 s
  ];
}

describe('shapeGazeData', () => {
  it('bins gaze into six directions in the subject\'s own left and right', () => {
    const g = shapeGazeData(sessionPoints(), [], baseline);
    const ms = Object.fromEntries(g.bins.map((b) => [b.direction, b.ms]));
    expect(g.bins.map((b) => b.direction)).toEqual(['left', 'right', 'center', 'up', 'down', 'away']);
    expect(ms).toEqual({ left: 1000, right: 1000, center: 2000, up: 1000, down: 1000, away: 2000 });
    expect(g.observedMs).toBe(8000);
    expect(g.bins.reduce((n, b) => n + b.fraction, 0)).toBeCloseTo(1, 10);
    expect(g.bins.find((b) => b.direction === 'center')!.fraction).toBeCloseTo(0.25, 10);
  });

  it('reports the time and share directed away, and the eye-contact ratio next to the baseline', () => {
    const g = shapeGazeData(sessionPoints(), [], baseline);
    expect(g.awayMs).toBe(2000);
    expect(g.awayFraction).toBeCloseTo(0.25, 10);
    expect(g.eyeContactRatio).toBeCloseTo(0.75, 10);
    expect(g.baselineEyeContactRatio).toBe(0.95);
  });

  it('has no baseline ratio when the baseline was not recorded', () => {
    const g = shapeGazeData(sessionPoints(), [], null);
    expect(g.baselineEyeContactRatio).toBeNull();
    expect(g.eyeContactRatio).toBeCloseTo(0.75, 10);
  });

  it('downsamples fast input to about five samples per second', () => {
    // 30 Hz for 10 seconds is 300 raw samples.
    const raw: GazePoint[] = Array.from({ length: 300 }, (_, i) => ({ tMs: (i * 1000) / 30, ah: 0, av: 0 }));
    const g = shapeGazeData(raw, [], baseline);
    expect(g.points).toBeGreaterThanOrEqual(48);
    expect(g.points).toBeLessThanOrEqual(51);
    expect(g.plot).toHaveLength(g.points);
    expect(g.observedMs).toBeGreaterThanOrEqual(9600);
    expect(g.observedMs).toBeLessThanOrEqual(10200);
  });

  it('does not count a long gap as observed time', () => {
    const g = shapeGazeData(
      [
        { tMs: 0, ah: 0, av: 0 },
        { tMs: 5000, ah: 0, av: 0 },
      ],
      [],
      baseline,
    );
    // 1000 ms for the first interval (capped) plus 200 ms for the last sample.
    expect(g.observedMs).toBe(1200);
  });

  it('marks plot points near a flagged moment', () => {
    const g = shapeGazeData(sessionPoints(), [{ tMs: 1000 }], baseline);
    for (const p of g.plot) expect(p.flagged).toBe(p.tMs >= -500 && p.tMs <= 1500);
    expect(g.plot.filter((p) => p.flagged)).toHaveLength(8);
    expect(g.plot.filter((p) => !p.flagged).length).toBeGreaterThan(0);
  });

  it('ignores samples that are not finite', () => {
    const g = shapeGazeData([{ tMs: 0, ah: Number.NaN, av: 0 }, ...seg(200, 3, 0, 0)], [], baseline);
    expect(g.points).toBe(3);
  });

  it('handles an empty session', () => {
    const g = shapeGazeData([], [{ tMs: 1000 }], baseline);
    expect(g.hasData).toBe(false);
    expect(g.points).toBe(0);
    expect(g.observedMs).toBe(0);
    expect(g.bins).toHaveLength(6);
    expect(g.bins.every((b) => b.ms === 0 && b.fraction === 0)).toBe(true);
    expect(g.awayMs).toBe(0);
    expect(g.eyeContactRatio).toBeNull();
    expect(g.plot).toEqual([]);
  });
});

describe('thinPlot', () => {
  it('keeps everything when under the limit', () => {
    const plot = seg(0, 10, 0, 0).map((p) => ({ ...p, flagged: false }));
    expect(thinPlot(plot, 100)).toHaveLength(10);
  });

  it('reduces a long plot but never drops a flagged point', () => {
    const plot = seg(0, 6000, 0, 0).map((p, i) => ({ ...p, flagged: i === 1 || i === 4999 }));
    const out = thinPlot(plot, 1500);
    expect(out.length).toBeLessThan(2200);
    expect(out.filter((p) => p.flagged)).toHaveLength(2);
  });
});
