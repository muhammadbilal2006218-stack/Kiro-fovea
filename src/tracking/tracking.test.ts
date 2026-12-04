import { describe, expect, it } from 'vitest';
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE, type EyeDef } from './landmarks';
import { combinedGaze, eyeAspectRatio, headPose, irisPosition, normalizeHorizontal, type Pt } from './features';
import { initBlink, stepBlink } from './blink';
import { initSaccades, stepSaccade } from './saccades';
import { accumulate, finalizeBaseline, initBaselineAcc, isComplete } from './baseline';
import type { GazeSample } from '../detectors/types';
import { classifyGaze } from '../evidence/gazeLog';

/** Build a synthetic 478-point face with one eye laid out at a given openness and iris offset. */
function makeFace(opts: { open: number; irisT?: number; irisDy?: number }): Pt[] {
  const lm: Pt[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.5 }));
  const place = (eye: EyeDef, x0: number) => {
    const w = 0.1;
    const h = w * opts.open;
    const cy = 0.4;
    lm[eye.corners[0]] = { x: x0, y: cy };
    lm[eye.corners[1]] = { x: x0 + w, y: cy };
    // upper lid points (p2, p3), lower lid points (p6, p5)
    lm[eye.ear[0]] = { x: x0 + w * 0.35, y: cy - h / 2 };
    lm[eye.ear[2]] = { x: x0 + w * 0.65, y: cy - h / 2 };
    lm[eye.ear[1]] = { x: x0 + w * 0.35, y: cy + h / 2 };
    lm[eye.ear[3]] = { x: x0 + w * 0.65, y: cy + h / 2 };
    lm[eye.lids[0]] = { x: x0 + w / 2, y: cy - h / 2 };
    lm[eye.lids[1]] = { x: x0 + w / 2, y: cy + h / 2 };
    const t = opts.irisT ?? 0.5;
    lm[eye.iris] = { x: x0 + w * t, y: cy + (opts.irisDy ?? 0) * w };
  };
  place(RIGHT_EYE, 0.3);
  place(LEFT_EYE, 0.6);
  return lm;
}

const sample = (t: number, ah: number, av = 0, over: Partial<GazeSample> = {}): GazeSample => ({
  t, gx: 0, gy: 0, yaw: 0, pitch: 0, ah, av, earL: 0.3, earR: 0.3, blink: false, openness: 1, ...over,
});

describe('eyeAspectRatio', () => {
  it('is higher for open eyes than closed eyes', () => {
    const open = eyeAspectRatio(makeFace({ open: 0.3 }), RIGHT_EYE);
    const closed = eyeAspectRatio(makeFace({ open: 0.05 }), RIGHT_EYE);
    expect(open).toBeGreaterThan(closed);
    expect(open).toBeCloseTo(0.3, 2);
  });
});

describe('irisPosition', () => {
  it('is ~0 when the iris is centered', () => {
    const p = irisPosition(makeFace({ open: 0.3, irisT: 0.5 }), RIGHT_EYE);
    expect(p.x).toBeCloseTo(0, 3);
    expect(p.y).toBeCloseTo(0, 3);
  });
  it('is positive when looking to image-right and negative to image-left', () => {
    expect(irisPosition(makeFace({ open: 0.3, irisT: 0.65 }), RIGHT_EYE).x).toBeGreaterThan(0.5);
    expect(irisPosition(makeFace({ open: 0.3, irisT: 0.35 }), LEFT_EYE).x).toBeLessThan(-0.5);
  });
  it('clamps to [-1, 1]', () => {
    expect(irisPosition(makeFace({ open: 0.3, irisT: 0.95 }), RIGHT_EYE).x).toBe(1);
  });
  it('is positive when the iris is below the lid midline', () => {
    expect(irisPosition(makeFace({ open: 0.3, irisDy: 0.05 }), RIGHT_EYE).y).toBeGreaterThan(0);
  });
});

describe('headPose', () => {
  const rotY = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    // column-major 4x4, rotation about Y
    return [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
  };
  const rotX = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
  };
  it('returns zeros for identity', () => {
    const p = headPose(rotY(0));
    expect(p.yaw).toBeCloseTo(0);
    expect(p.pitch).toBeCloseTo(0);
  });
  it('recovers yaw about Y', () => {
    expect(headPose(rotY(20)).yaw).toBeCloseTo(20, 3);
    expect(headPose(rotY(-15)).yaw).toBeCloseTo(-15, 3);
  });
  it('recovers pitch about X', () => {
    expect(headPose(rotX(12)).pitch).toBeCloseTo(12, 3);
  });
  it('combines MediaPipe yaw and iris offset in image space', () => {
    const g = combinedGaze({ x: 1, y: 0 }, { yaw: -10, pitch: 0 });
    expect(g.ah).toBeGreaterThan(10);
    expect(g.av).toBe(0);
  });
  it('reports physical left, center and right correctly for an unmirrored camera', () => {
    // In an unmirrored frame, physical left is image-right: iris x positive and MediaPipe yaw negative.
    const left = combinedGaze({ x: 0.1, y: 0 }, { yaw: -4, pitch: 0 });
    const center = combinedGaze({ x: 0, y: 0 }, { yaw: 0, pitch: 0 });
    const right = combinedGaze({ x: -0.1, y: 0 }, { yaw: 4, pitch: 0 });
    expect(classifyGaze(left.ah, left.av, null)).toBe('left');
    expect(classifyGaze(center.ah, center.av, null)).toBe('center');
    expect(classifyGaze(right.ah, right.av, null)).toBe('right');
  });
  it('normalizes mirrored source pixels before reporting left, center and right', () => {
    // Mirroring reverses both source-image iris displacement and MediaPipe yaw. Normalize once after combining.
    const left = combinedGaze({ x: -0.1, y: 0 }, { yaw: 4, pitch: 0 });
    const center = combinedGaze({ x: 0, y: 0 }, { yaw: 0, pitch: 0 });
    const right = combinedGaze({ x: 0.1, y: 0 }, { yaw: -4, pitch: 0 });
    expect(classifyGaze(normalizeHorizontal(left.ah, true), left.av, null)).toBe('left');
    expect(classifyGaze(normalizeHorizontal(center.ah, true), center.av, null)).toBe('center');
    expect(classifyGaze(normalizeHorizontal(right.ah, true), right.av, null)).toBe('right');
  });
});

describe('blink state machine', () => {
  const run = (pattern: number[]) => {
    let s = initBlink();
    let blinks = 0;
    for (const ear of pattern) {
      const r = stepBlink(s, ear, 0.2);
      s = r.state;
      if (r.blink) blinks++;
    }
    return blinks;
  };
  it('counts a normal 3-frame blink', () => {
    expect(run([0.3, 0.1, 0.1, 0.1, 0.3])).toBe(1);
  });
  it('ignores a 1-frame dip (noise)', () => {
    expect(run([0.3, 0.1, 0.3])).toBe(0);
  });
  it('ignores a long closure (not a blink)', () => {
    expect(run([0.3, ...Array(12).fill(0.1), 0.3])).toBe(0);
  });
});

describe('saccade counter', () => {
  it('counts distinct fast movements', () => {
    let s = initSaccades();
    let prev: GazeSample | null = null;
    const path = [0, 0, 0, 10, 10, 10, 10, -10, -10, -10]; // 33 ms frames: 10 deg jump = 300 deg/s
    path.forEach((ah, i) => {
      const cur = sample(i * 33, ah);
      s = stepSaccade(s, prev, cur);
      prev = cur;
    });
    expect(s.count).toBe(2);
  });
  it('counts nothing for steady gaze', () => {
    let s = initSaccades();
    let prev: GazeSample | null = null;
    for (let i = 0; i < 30; i++) {
      const cur = sample(i * 33, 0.1 * (i % 2));
      s = stepSaccade(s, prev, cur);
      prev = cur;
    }
    expect(s.count).toBe(0);
  });
});

describe('baseline', () => {
  it('completes after 10 s and derives relative thresholds', () => {
    let acc = initBaselineAcc();
    for (let i = 0; i <= 300; i++) {
      acc = accumulate(acc, sample(i * 33.4, Math.sin(i / 10) * 2, 0, { blink: i === 100 || i === 200 }));
    }
    expect(isComplete(acc, 300 * 33.4)).toBe(true);
    expect(isComplete(acc, 5000)).toBe(false);
    const b = finalizeBaseline(acc, null);
    expect(b.blinkRatePerMin).toBeCloseTo(12, 0);
    expect(b.earOpen).toBeCloseTo(0.3, 3);
    expect(b.earThreshold).toBeCloseTo(0.225, 3);
    expect(b.gazeSpreadH).toBeGreaterThan(0);
    expect(b.speechCadenceWpm).toBeNull();
  });
});
