import { describe, expect, it } from 'vitest';
import type { Pt } from '../tracking/features';
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';
import { imagesToDrop } from './cap';
import { CLOSEUP_PAD_BELOW, closeupPadBelow, eyeCropBox, fitArrow, MIN_ASPECT } from './eyeBox';
import { classifyGaze, describeGaze, sideOf } from './gazeLog';
import { combinedGaze, headPose } from '../tracking/features';
import { pickBefore, pushRing, shouldCapture, STRIP_RING_MAX } from './strip';

/**
 * A face whose two eyes are centered at (cx - half, cy) and (cx + half). Each eye spans `ext` on either side
 * horizontally and `ey` vertically. Every other landmark sits at the face center.
 */
function face(cx: number, cy: number, half: number, ext = 0.04, ey = 0.015): Pt[] {
  const lm: Pt[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: cx, y: cy }));
  const place = (eye: EyeDef, x: number) => {
    for (const i of [...eye.contour, ...eye.irisRing]) lm[i] = { x, y: cy };
    lm[eye.contour[0]] = { x: x - ext, y: cy };
    lm[eye.contour[8]] = { x: x + ext, y: cy };
    lm[eye.contour[4]] = { x, y: cy - ey };
    lm[eye.contour[12]] = { x, y: cy + ey };
  };
  place(RIGHT_EYE, cx - half);
  place(LEFT_EYE, cx + half);
  return lm;
}

const isInt = (n: number) => Number.isInteger(n);

describe('eyeCropBox', () => {
  const W = 1000;
  const H = 800;

  it('returns a padded integer rectangle around both eyes', () => {
    // Eye box: x 310..690 (380 px wide), y 388..412. Padding 0.3 adds 114 px on every side.
    const r = eyeCropBox(face(0.5, 0.5, 0.15), W, H, 0.3)!;
    expect(r).not.toBeNull();
    for (const v of [r.x, r.y, r.w, r.h]) expect(isInt(v)).toBe(true);
    expect(r.x).toBeGreaterThanOrEqual(195);
    expect(r.x).toBeLessThanOrEqual(196);
    expect(r.w).toBeGreaterThanOrEqual(608);
    expect(r.w).toBeLessThanOrEqual(610);
    expect(r.y).toBeGreaterThanOrEqual(273);
    expect(r.y).toBeLessThanOrEqual(274);
    expect(r.h).toBeGreaterThanOrEqual(251);
    expect(r.h).toBeLessThanOrEqual(254);
  });

  it('grows with more padding', () => {
    const small = eyeCropBox(face(0.5, 0.5, 0.15), W, H, 0.1)!;
    const big = eyeCropBox(face(0.5, 0.5, 0.15), W, H, 0.5)!;
    expect(big.w).toBeGreaterThan(small.w);
    expect(big.h).toBeGreaterThan(small.h);
  });

  it('never makes the crop flatter than the minimum aspect', () => {
    // With no padding the eyes alone are about 380 x 24 px. The box is grown vertically around its center.
    const r = eyeCropBox(face(0.5, 0.5, 0.15), W, H, 0)!;
    expect(r.w).toBeGreaterThanOrEqual(380);
    expect(r.w).toBeLessThanOrEqual(382);
    expect(r.h / r.w).toBeGreaterThanOrEqual(MIN_ASPECT - 0.01);
    const mid = r.y + r.h / 2;
    expect(Math.abs(mid - 400)).toBeLessThanOrEqual(1);
  });

  it('clamps to the frame at the left and top edges', () => {
    const r = eyeCropBox(face(0.1, 0.02, 0.06), W, H, 0.5)!;
    expect(r).not.toBeNull();
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.x + r.w).toBeLessThanOrEqual(W);
    expect(r.y + r.h).toBeLessThanOrEqual(H);
  });

  it('clamps to the frame at the right and bottom edges', () => {
    const r = eyeCropBox(face(0.92, 0.99, 0.06), W, H, 0.5)!;
    expect(r).not.toBeNull();
    expect(r.x + r.w).toBe(W);
    expect(r.y + r.h).toBe(H);
    for (const v of [r.x, r.y, r.w, r.h]) expect(isInt(v)).toBe(true);
  });

  it('returns null for missing or short landmarks', () => {
    expect(eyeCropBox(null, W, H, 0.3)).toBeNull();
    expect(eyeCropBox(undefined, W, H, 0.3)).toBeNull();
    expect(eyeCropBox(face(0.5, 0.5, 0.15).slice(0, 100), W, H, 0.3)).toBeNull();
  });

  it('returns null for a degenerate box', () => {
    // Every eye landmark on one point: zero width.
    expect(eyeCropBox(face(0.5, 0.5, 0, 0, 0), W, H, 0.3)).toBeNull();
    // A box about 2 px wide, far below the minimum crop size.
    expect(eyeCropBox(face(0.5, 0.5, 0, 0.001, 0.001), W, H, 0.3)).toBeNull();
  });

  it('returns null for non-finite landmarks and bad frame sizes', () => {
    const bad = face(0.5, 0.5, 0.15);
    bad[RIGHT_EYE.iris] = { x: Number.NaN, y: 0.5 };
    expect(eyeCropBox(bad, W, H, 0.3)).toBeNull();
    expect(eyeCropBox(face(0.5, 0.5, 0.15), 0, H, 0.3)).toBeNull();
    expect(eyeCropBox(face(0.5, 0.5, 0.15), W, Number.NaN, 0.3)).toBeNull();
  });

  it('survives a landmark far outside the frame', () => {
    const lm = face(0.5, 0.5, 0.15);
    lm[LEFT_EYE.contour[0]] = { x: 3, y: 3 };
    const r = eyeCropBox(lm, W, H, 0.3)!;
    expect(r.x + r.w).toBeLessThanOrEqual(W);
    expect(r.y + r.h).toBeLessThanOrEqual(H);
  });
});

describe('image cap with eye close-ups', () => {
  const ev = (id: string, tMs: number, confidence: number, imageCount: number) => ({
    id,
    tMs,
    confidence,
    hasImage: imageCount > 0,
    imageCount,
  });

  it('counts the photo and the close-up as two images', () => {
    // Three events with two images each is 6 images. Cap 4 means one event must lose its images.
    const list = [ev('a', 1, 90, 2), ev('b', 2, 76, 2), ev('c', 3, 85, 2)];
    expect(imagesToDrop(list, 4)).toEqual(['b']);
    expect(imagesToDrop(list, 6)).toEqual([]);
  });

  it('drops the lowest-confidence, oldest event first, and keeps going until under the cap', () => {
    const list = [ev('a', 1, 80, 2), ev('b', 2, 80, 2), ev('c', 3, 79, 2), ev('d', 4, 95, 2)];
    expect(imagesToDrop(list, 4)).toEqual(['c', 'a']);
  });

  it('handles events that hold only one of the two images', () => {
    const list = [ev('a', 1, 90, 1), ev('b', 2, 70, 2), ev('c', 3, 80, 1)];
    // 4 images, cap 3: the lowest-confidence event (b, two images) goes.
    expect(imagesToDrop(list, 3)).toEqual(['b']);
  });

  it('ignores events with no images and keeps the old one-image behavior by default', () => {
    expect(imagesToDrop([ev('a', 1, 50, 0), ev('b', 2, 90, 2)], 2)).toEqual([]);
    const plain = [
      { id: 'a', tMs: 1, confidence: 90, hasImage: true },
      { id: 'b', tMs: 2, confidence: 76, hasImage: true },
    ];
    expect(imagesToDrop(plain, 1)).toEqual(['b']);
  });

  it('never leaves more than 50 images after 200 events with two images each', () => {
    const list = Array.from({ length: 200 }, (_, i) => ev(`e${i}`, i, 76 + (i % 20), 2));
    const drop = new Set(imagesToDrop(list, 50));
    const left = list.filter((e) => !drop.has(e.id));
    expect(left.reduce((n, e) => n + (e.imageCount ?? 0), 0)).toBeLessThanOrEqual(50);
    expect(left).toHaveLength(25);
  });
});

describe('before / during / after ring', () => {
  it('holds at most 5 items and drops the oldest', () => {
    let ring: Array<{ tMs: number }> = [];
    for (let i = 0; i < 8; i++) ring = pushRing(ring, { tMs: i * 2000 });
    expect(ring).toHaveLength(STRIP_RING_MAX);
    expect(ring[0].tMs).toBe(6000);
    expect(ring[4].tMs).toBe(14000);
  });

  it('picks the two crops before the alert that are old enough and not too old', () => {
    const ring = [0, 2000, 4000, 6000, 8000].map((tMs) => ({ tMs }));
    // Alert at 8500: ages are 8500, 6500, 4500, 2500 and 500. Only 4500 and 2500 qualify.
    expect(pickBefore(ring, 8500).map((r) => r.tMs)).toEqual([4000, 6000]);
    expect(pickBefore(ring, 8500, 1).map((r) => r.tMs)).toEqual([6000]);
    expect(pickBefore([], 8500)).toEqual([]);
  });

  it('captures about once every 2 seconds', () => {
    expect(shouldCapture(-Infinity, 0)).toBe(true);
    expect(shouldCapture(0, 1999)).toBe(false);
    expect(shouldCapture(0, 2000)).toBe(true);
  });
});

describe('gaze direction in the subject\'s own terms', () => {
  const base = { gazeSpreadH: 2, gazeSpreadV: 2 };

  it('uses the subject\'s left for a gaze toward the right of the camera image', () => {
    expect(classifyGaze(8, 0, base)).toBe('left');
    expect(classifyGaze(-8, 0, base)).toBe('right');
  });

  it('bins up, down, center and away', () => {
    expect(classifyGaze(0, -8, base)).toBe('up');
    expect(classifyGaze(0, 8, base)).toBe('down');
    expect(classifyGaze(1, 1, base)).toBe('center');
    expect(classifyGaze(30, 0, base)).toBe('away');
    expect(classifyGaze(0, 20, null)).toBe('away');
  });

  it('describes with hedged wording', () => {
    expect(describeGaze('away', 30, 0, base)).toBe("directed away from the camera, toward the subject's left");
    expect(describeGaze('center', 0, 0, base)).toBe('near the center of the screen');
    expect(sideOf(-30, 2, base)).toBe('right');
  });
});

describe('close-up padding below the crop, so the whole gaze arrow shows', () => {
  // Same numbers as the app: a 480 px wide crop about 168 px high, arrow length 0.03 x crop height per degree.
  const W = 480;
  const H = 168;
  const margin = 12;
  const k = H * 0.03;
  const cx = W / 2;
  const cy = H / 2; // the iris sits about in the middle of the crop

  it('adds a band of 55% of the crop height, rounded up', () => {
    expect(CLOSEUP_PAD_BELOW).toBe(0.55);
    expect(closeupPadBelow(H)).toBe(93); // 168 x 0.55 = 92.4
    expect(closeupPadBelow(H)).toBe(Math.ceil(H * CLOSEUP_PAD_BELOW));
    expect(closeupPadBelow(101)).toBe(56); // 55.55
    expect(closeupPadBelow(1)).toBe(1); // 0.55
    expect(closeupPadBelow(480)).toBe(Math.ceil(480 * CLOSEUP_PAD_BELOW));
  });

  it('adds nothing for an empty or invalid crop height', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(closeupPadBelow(bad)).toBe(0);
  });

  it('is what lets a 25 degree downward arrow be drawn in full, which the bare crop could not do', () => {
    const vy = 25 * k;
    const bare = fitArrow(cx, cy, 0, vy, W, H, margin);
    expect(bare.scale).toBeLessThan(0.7); // cut short without the band
    const padded = fitArrow(cx, cy, 0, vy, W, H + closeupPadBelow(H), margin);
    expect(padded.scale).toBe(1);
    expect(padded.ey).toBeCloseTo(cy + vy, 9);
    expect(padded.ey).toBeLessThanOrEqual(H + closeupPadBelow(H) - margin);
  });

  it('also fits the largest downward gaze that is likely to be flagged (35 degrees) when the iris is a little above the middle', () => {
    const total = H + closeupPadBelow(H);
    expect(fitArrow(cx, cy * 0.8, 0, 35 * k, W, total, margin).scale).toBe(1);
  });

  it('shows the numbers: that 35 degree arrow needs 255.6 px, the old 45% band gave 244 px, and the 55% band gives 261 px', () => {
    const iris = cy * 0.8; // 67.2
    const arrow = 35 * k; // 176.4
    const needed = iris + arrow + margin; // 255.6
    expect(iris).toBeCloseTo(67.2, 9);
    expect(arrow).toBeCloseTo(176.4, 9);
    expect(needed).toBeCloseTo(255.6, 9);
    // The old band was too small: the arrow was cut to about 93% of its length.
    const oldTotal = H + Math.ceil(H * 0.45);
    expect(oldTotal).toBe(244);
    expect(fitArrow(cx, iris, 0, arrow, W, oldTotal, margin).scale).toBeCloseTo(0.9342, 3);
    // The new band is big enough, with a few pixels to spare.
    const total = H + closeupPadBelow(H);
    expect(total).toBe(261);
    expect(total).toBeGreaterThanOrEqual(needed);
    expect(total - needed).toBeLessThan(10);
    // The smallest band that works is 87.6 px, which is 52.1% of the crop: the setting sits above it.
    expect((needed - H) / H).toBeCloseTo(0.5214, 3);
    expect(CLOSEUP_PAD_BELOW).toBeGreaterThan((needed - H) / H);
  });
});

describe('fitArrow', () => {
  const W = 400;
  const H = 200;
  const m = 10;

  it('leaves an arrow that already fits exactly as asked', () => {
    expect(fitArrow(200, 100, 30, 20, W, H, m)).toEqual({ ex: 230, ey: 120, scale: 1 });
    expect(fitArrow(200, 100, 0, 0, W, H, m)).toEqual({ ex: 200, ey: 100, scale: 1 });
  });

  it('shortens an arrow that would leave through each edge, keeping its direction', () => {
    const right = fitArrow(300, 100, 400, 100, W, H, m); // would reach x = 700
    expect(right.ex).toBeCloseTo(W - m, 9);
    expect(right.ey / 1).toBeCloseTo(100 + (100 * (W - m - 300)) / 400, 9);
    const left = fitArrow(100, 100, -400, 0, W, H, m);
    expect(left.ex).toBeCloseTo(m, 9);
    const down = fitArrow(200, 100, 0, 500, W, H, m);
    expect(down.ey).toBeCloseTo(H - m, 9);
    const up = fitArrow(200, 100, 0, -500, W, H, m);
    expect(up.ey).toBeCloseTo(m, 9);
    for (const f of [right, left, down, up]) {
      expect(f.scale).toBeGreaterThan(0);
      expect(f.scale).toBeLessThan(1);
    }
  });

  it('keeps the direction of a diagonal arrow and stops at whichever edge comes first', () => {
    const f = fitArrow(300, 150, 200, 200, W, H, m); // the bottom edge (50 - 10 away) comes before the right edge
    expect(f.ey).toBeCloseTo(H - m, 9);
    expect((f.ex - 300) / (f.ey - 150)).toBeCloseTo(1, 9);
    expect(f.scale).toBeCloseTo(40 / 200, 9);
  });

  it('draws nothing when the start is already outside the margin', () => {
    expect(fitArrow(395, 100, 50, 0, W, H, m).scale).toBe(0);
    expect(fitArrow(200, 195, 0, 50, W, H, m).scale).toBe(0);
    expect(fitArrow(200, 100, 0, 0, W, H, m).scale).toBe(1);
  });
});

describe('up and down follow one convention, from the head matrix to the caption', () => {
  // A column-major 4x4 rotation about X, as in tracking.test.ts: a standard right-handed rotation.
  const rotX = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
  };
  const base = { gazeSpreadH: 2, gazeSpreadV: 2 };

  it('a positive pitch turns the face forward direction below the horizon: down, in MediaPipe\'s Y-up space', () => {
    // MediaPipe's metric space is right-handed with the camera looking along -Z, and the canonical face looks along +Z
    // (toward the camera), with Y up. The face's forward direction is the third column of its matrix.
    const m = rotX(12);
    const forward = { y: m[9], z: m[10] };
    expect(forward.y).toBeLessThan(0); // pointing below the horizon
    expect(forward.z).toBeGreaterThan(0); // still toward the camera
    expect(headPose(m).pitch).toBeGreaterThan(0);
    const up = rotX(-12);
    expect(up[9]).toBeGreaterThan(0);
    expect(headPose(up).pitch).toBeLessThan(0);
  });

  it('head pitch and iris offset add in the same direction, and both read as down when positive', () => {
    const headDown = combinedGaze({ x: 0, y: 0 }, { yaw: 0, pitch: headPose(rotX(8)).pitch });
    const eyesDown = combinedGaze({ x: 0, y: 1 }, { yaw: 0, pitch: 0 });
    expect(headDown.av).toBeGreaterThan(0);
    expect(eyesDown.av).toBeGreaterThan(0);
    expect(combinedGaze({ x: 0, y: 1 }, { yaw: 0, pitch: 8 }).av).toBeGreaterThan(eyesDown.av);
    expect(classifyGaze(headDown.ah, headDown.av, base)).toBe('down');
    expect(classifyGaze(0, 8, base)).toBe('down');
    expect(classifyGaze(0, -8, base)).toBe('up');
  });

  it('an iris offset below the lid midline (positive y, tested against real landmarks in tracking.test.ts) adds a positive av', () => {
    expect(combinedGaze({ x: 0, y: 0.5 }, { yaw: 0, pitch: 0 }).av).toBeGreaterThan(0);
    expect(combinedGaze({ x: 0, y: -0.5 }, { yaw: 0, pitch: 0 }).av).toBeLessThan(0);
  });

  it('the caption words match: down is downward and up is upward, on the screen and away from it', () => {
    expect(describeGaze('down', 0, 8, base)).toBe('downward, still on the screen');
    expect(describeGaze('up', 0, -8, base)).toBe('upward, still on the screen');
    expect(describeGaze('away', 0, 20, base)).toBe('directed away from the camera, downward');
    expect(describeGaze('away', 0, -20, base)).toBe('directed away from the camera, upward');
    expect(sideOf(0, 20, base)).toBe('down');
    expect(sideOf(0, -20, base)).toBe('up');
  });
});