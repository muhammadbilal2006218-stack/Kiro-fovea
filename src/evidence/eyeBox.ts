import type { Pt } from '../tracking/features';
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE } from '../tracking/landmarks';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Smallest crop, in source pixels, worth keeping. Anything smaller is treated as degenerate. */
export const MIN_CROP_PX = 8;
/** The crop is never flatter than this (height / width). Two eyes alone make a very thin strip. */
export const MIN_ASPECT = 0.35;

const EYE_POINTS = [
  ...RIGHT_EYE.contour,
  ...RIGHT_EYE.irisRing,
  ...LEFT_EYE.contour,
  ...LEFT_EYE.irisRing,
];

/**
 * Pixel rectangle around both eyes, read from the full-resolution frame.
 *
 * `padding` is a fraction of the eye box width added on every side. A box flatter than MIN_ASPECT is
 * grown vertically around its center. The result is clamped to the frame and rounded outward to whole
 * pixels. Returns null if the landmarks are missing, not finite, or the box is degenerate, so callers
 * can store the event without a close-up.
 */
export function eyeCropBox(
  landmarks: Pt[] | null | undefined,
  frameW: number,
  frameH: number,
  padding: number,
): Rect | null {
  if (!landmarks || landmarks.length < LANDMARK_COUNT) return null;
  if (!Number.isFinite(frameW) || !Number.isFinite(frameH) || frameW < 1 || frameH < 1) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const i of EYE_POINTS) {
    const p = landmarks[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    const x = p.x * frameW;
    const y = p.y * frameH;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX - minX < 1) return null;

  const pad = Math.max(0, Number.isFinite(padding) ? padding : 0) * (maxX - minX);
  let x0 = minX - pad;
  let x1 = maxX + pad;
  let y0 = minY - pad;
  let y1 = maxY + pad;
  const minH = (x1 - x0) * MIN_ASPECT;
  if (y1 - y0 < minH) {
    const cy = (y0 + y1) / 2;
    y0 = cy - minH / 2;
    y1 = cy + minH / 2;
  }

  const left = Math.max(0, Math.floor(x0));
  const top = Math.max(0, Math.floor(y0));
  const right = Math.min(Math.floor(frameW), Math.ceil(x1));
  const bottom = Math.min(Math.floor(frameH), Math.ceil(y1));
  if (right - left < MIN_CROP_PX || bottom - top < MIN_CROP_PX) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * Blank band added below the close-up, as a fraction of the crop height, so a downward gaze arrow is not cut off.
 *
 * Worked case, for a typical 480 x 168 px crop (arrow length 0.03 x crop height per degree, 12 px margin): a 35
 * degree downward gaze with the iris a little above the middle of the crop (y = 67 px) needs a 176 px arrow, so the
 * image must be at least 67 + 176 + 12 = 256 px high. That is a band of at least 88 px, which is 0.52 of the crop.
 * 0.45 gave 244 px (the arrow was cut to 93%). 0.55 gives a 93 px band and a 261 px image.
 */
export const CLOSEUP_PAD_BELOW = 0.55;

/** Height in whole pixels of the band below a crop that is `cropH` pixels high (after scaling). */
export function closeupPadBelow(cropH: number): number {
  return Number.isFinite(cropH) && cropH > 0 ? Math.ceil(cropH * CLOSEUP_PAD_BELOW) : 0;
}

export interface ArrowFit {
  /** Where the tip of the arrow lands. */
  ex: number;
  ey: number;
  /** 1 when the arrow fits as asked, below 1 when it had to be shortened. 0 when there is no room at all. */
  scale: number;
}

/**
 * Shorten a gaze arrow (from the iris centre `cx, cy`, by `vx, vy`) so that its tip stays at least `margin`
 * pixels inside an image of `w` x `h`. The direction is kept and only the length changes, so the whole arrow
 * and its head are visible instead of running off the edge.
 */
export function fitArrow(cx: number, cy: number, vx: number, vy: number, w: number, h: number, margin: number): ArrowFit {
  let scale = 1;
  const limit = (pos: number, d: number, size: number) => {
    if (d > 0) return (size - margin - pos) / d;
    if (d < 0) return (margin - pos) / d;
    return Infinity;
  };
  scale = Math.min(scale, limit(cx, vx, w), limit(cy, vy, h));
  scale = Math.max(0, scale);
  return { ex: cx + vx * scale, ey: cy + vy * scale, scale };
}
