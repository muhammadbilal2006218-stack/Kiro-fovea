import { describe, expect, it } from 'vitest';
import type { Pt } from '../tracking/features';
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';
import { imagesToDrop } from './cap';
import { eyeCropBox, MIN_ASPECT } from './eyeBox';
import { classifyGaze, describeGaze, sideOf } from './gazeLog';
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
