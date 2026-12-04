import { describe, expect, it } from 'vitest';
import { makeBaseline, sample } from '../../demo/synthetic';
import { track } from '../testkit';
import { gazeDirection, toObservation, type ObservationContext } from './observation';

const ctx = (over: Partial<ObservationContext> = {}): ObservationContext => ({
  clockMs: 1500,
  originMs: 1000,
  simulated: false,
  loop: null,
  delegate: null,
  activeEventIds: [],
  ...over,
});

describe('gazeDirection', () => {
  const b = makeBaseline(); // limits: horizontal 14 deg, vertical 12 deg
  it('is center inside the baseline limits', () => {
    expect(gazeDirection(sample(0, 5, -4), b)).toBe('center');
  });
  it('labels horizontal and vertical excursions as seen in the image', () => {
    expect(gazeDirection(sample(0, 20, 0), b)).toBe('left'); // image-right = subject's left
    expect(gazeDirection(sample(0, -20, 0), b)).toBe('right');
    expect(gazeDirection(sample(0, 0, 15), b)).toBe('down');
    expect(gazeDirection(sample(0, 0, -15), b)).toBe('up');
  });
  it('picks the larger excursion when both axes are outside', () => {
    expect(gazeDirection(sample(0, 20, 13), b)).toBe('left');
    expect(gazeDirection(sample(0, 15, 25), b)).toBe('down');
  });
  it('is unknown without a sample, without a baseline, or with non-finite angles', () => {
    expect(gazeDirection(null, b)).toBe('unknown');
    expect(gazeDirection(sample(0, 0, 0), null)).toBe('unknown');
    expect(gazeDirection(sample(0, Number.NaN, 0), b)).toBe('unknown');
  });
});

describe('toObservation', () => {
  it('maps a tracked frame', () => {
    const o = toObservation(
      track({ sample: { ...sample(1500, 3, -2, true), yaw: 4, pitch: -1 } }),
      ctx({ simulated: true, loop: { fps: 29, latencyMs: 12, targetFps: 30 }, delegate: 'GPU' }),
    );
    expect(o).toMatchObject({
      clockMs: 1500,
      timestampMs: 500,
      simulated: true,
      status: 'tracking',
      faceDetected: true,
      faceCount: 1,
      gaze: { direction: 'center', x: -3, y: -2, openness: 1 },
      blink: { detected: true, ratePerMinute: 16 },
      headPose: { available: true, yaw: 4, pitch: -1 },
      calibration: { progress: 1, complete: true },
      processingFps: 29,
      targetFps: 30,
      delegate: 'GPU',
    });
  });

  it('derives timestampMs from the shared clock and the origin', () => {
    expect(toObservation(track(), ctx({ clockMs: 7000, originMs: 2500 })).timestampMs).toBe(4500);
  });

  it('reports no face with nulls, not zeros', () => {
    const o = toObservation(track({ sample: null, faceBoxes: [] }), ctx());
    expect(o.faceDetected).toBe(false);
    expect(o.faceCount).toBe(0);
    expect(o.gaze).toEqual({ direction: 'unknown', x: null, y: null, openness: null });
    expect(o.blink.detected).toBe(false);
    expect(o.headPose.available).toBe(false);
  });

  it('can see faces while the tracked face has no sample', () => {
    const o = toObservation(track({ sample: null }), ctx());
    expect(o.faceDetected).toBe(false);
    expect(o.faceCount).toBe(1);
  });

  it('keeps direction unknown and the blink rate null while calibrating', () => {
    const o = toObservation(track({ status: 'calibrating', baseline: null, calibration: 0.4 }), ctx());
    expect(o.gaze.direction).toBe('unknown');
    expect(o.gaze.x).toBe(0);
    expect(o.blink.ratePerMinute).toBeNull();
    expect(o.calibration).toEqual({ progress: 0.4, complete: false });
  });

  it('reports unknown loop stats as null', () => {
    const o = toObservation(track(), ctx());
    expect(o.processingFps).toBeNull();
    expect(o.targetFps).toBeNull();
    expect(o.delegate).toBeNull();
  });
});
