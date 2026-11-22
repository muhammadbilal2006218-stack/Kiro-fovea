import { describe, expect, it } from 'vitest';
import { makeBaseline, sample } from '../../demo/synthetic';
import { toObservation } from './observation';
import { SUMMARY_LIMITS, SummaryAggregator } from './summary';
import { track } from '../testkit';
import type { FrameObservation } from '../types';

function obs(t: number, over: Parameters<typeof track>[0] = {}): FrameObservation {
  return toObservation(track(over), {
    clockMs: t,
    originMs: 0,
    simulated: false,
    loop: null,
    delegate: null,
    activeEventIds: [],
  });
}

/** Feed `ms` of frames at 100 ms steps. */
function feed(a: SummaryAggregator, from: number, ms: number, over: Parameters<typeof track>[0] = {}): number {
  let t = from;
  for (; t <= from + ms; t += 100) a.add(obs(t, over));
  return t - 100;
}

describe('SummaryAggregator', () => {
  it('has null statistics and "none" sufficiency with no data', () => {
    const s = new SummaryAggregator(false).snapshot();
    expect(s.durationMs).toBe(0);
    expect(s.faceVisibleRatio).toBeNull();
    expect(s.unknownGazeRatio).toBeNull();
    expect(s.gazeDistribution).toBeNull();
    expect(s.blink).toEqual({ total: 0, observedMs: 0, meanRatePerMinute: null });
    expect(s.dataSufficiency).toBe('none');
    expect(s.events).toEqual([]);
  });

  it('stays empty when the face was never seen', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 20000, { sample: null, faceBoxes: [], status: 'no-subject' });
    const s = a.snapshot();
    expect(s.durationMs).toBe(20000);
    expect(s.faceVisibleMs).toBe(0);
    expect(s.faceVisibleRatio).toBe(0);
    expect(s.gazeDistribution).toBeNull();
    expect(s.unknownGazeRatio).toBe(1);
    expect(s.blink.meanRatePerMinute).toBeNull();
    expect(s.dataSufficiency).toBe('none');
  });

  it('reports gaze fractions that sum to 1 once there is enough data', () => {
    const a = new SummaryAggregator(false);
    let t = feed(a, 0, 6000, { sample: sample(0, 0, 0) });
    t = feed(a, t + 100, 4000, { sample: sample(0, 20, 0) });
    const s = a.snapshot();
    expect(s.usableGazeMs).toBeGreaterThanOrEqual(SUMMARY_LIMITS.minUsableGazeMs);
    const d = s.gazeDistribution!;
    expect(Object.values(d).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6);
    expect(d.center).toBeGreaterThan(d.right);
    expect(d.right).toBeGreaterThan(0);
  });

  it('does not report a distribution below the minimum usable gaze time', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 3000);
    expect(a.snapshot().gazeDistribution).toBeNull();
  });

  it('excludes calibration time from usable gaze', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 8000, { status: 'calibrating', baseline: null, calibration: 0.5 });
    const s = a.snapshot();
    expect(s.usableGazeMs).toBe(0);
    expect(s.unknownGazeRatio).toBe(1);
    expect(s.calibrated).toBe(false);
  });

  it('computes the blink rate over visible time and withholds it when short', () => {
    const a = new SummaryAggregator(false);
    for (let t = 0; t <= 10000; t += 100) a.add(obs(t, { sample: sample(0, 0, 0, t % 2000 === 0) }));
    expect(a.snapshot().blink.meanRatePerMinute).toBeNull();
    for (let t = 10100; t <= 30000; t += 100) a.add(obs(t, { sample: sample(0, 0, 0, t % 2000 === 0) }));
    const s = a.snapshot();
    expect(s.blink.total).toBe(16);
    expect(s.blink.meanRatePerMinute).toBeCloseTo((16 / 30000) * 60000, 1);
    expect(s.dataSufficiency).toBe('sufficient');
  });

  it('does not count a pause as active time', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 2000);
    a.markGap();
    feed(a, 600000, 2000);
    expect(a.snapshot().durationMs).toBe(4000);
  });

  it('caps an unannounced gap', () => {
    const a = new SummaryAggregator(false);
    a.add(obs(0));
    a.add(obs(500000));
    expect(a.snapshot().durationMs).toBe(SUMMARY_LIMITS.maxFrameGapMs);
  });

  it('marks partial sufficiency between 5 and 30 seconds of visible face', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 10000);
    expect(a.snapshot().dataSufficiency).toBe('partial');
  });

  it('keeps the latest snapshot of each event, ordered by start', () => {
    const a = new SummaryAggregator(true);
    const ev = (id: string, startMs: number, endMs: number | null) => ({
      id,
      type: 'face_not_detected' as const,
      gated: false,
      forced: false,
      startMs,
      endMs,
      measurements: {},
      confidence: 1,
      explanation: '',
      limitations: '',
    });
    a.onEvent({ phase: 'started', event: ev('b', 200, null) });
    a.onEvent({ phase: 'started', event: ev('a', 100, null) });
    a.onEvent({ phase: 'ended', event: ev('b', 200, 900) });
    const s = a.snapshot();
    expect(s.simulated).toBe(true);
    expect(s.events.map((e) => [e.id, e.endMs])).toEqual([['a', null], ['b', 900]]);
  });

  it('is unaffected by the baseline object identity', () => {
    const a = new SummaryAggregator(false);
    feed(a, 0, 1000, { baseline: makeBaseline() });
    expect(a.snapshot().calibrated).toBe(true);
  });
});
