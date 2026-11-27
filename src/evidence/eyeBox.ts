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
