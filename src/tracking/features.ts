import type { EyeDef } from './landmarks';
import { TRACKING_CONFIG as C } from './config';

export interface Pt {
  x: number;
  y: number;
  z?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Distance in pixel-proportional units; `aspect` is video width / height. */
function dist(a: Pt, b: Pt, aspect: number): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

export function eyeAspectRatio(lm: Pt[], eye: EyeDef, aspect = 1): number {
  const [p1, p4] = eye.corners;
  const [p2, p6, p3, p5] = eye.ear;
  const horiz = dist(lm[p1], lm[p4], aspect);
  if (horiz === 0) return 0;
  return (dist(lm[p2], lm[p6], aspect) + dist(lm[p3], lm[p5], aspect)) / (2 * horiz);
}

/**
 * Iris center relative to the eye corners, in image space.
 * x: -1 = iris toward image-left corner, +1 = image-right. y: -1 up, +1 down.
 */
export function irisPosition(lm: Pt[], eye: EyeDef, aspect = 1): { x: number; y: number } {
  const c0 = lm[eye.corners[0]];
  const c1 = lm[eye.corners[1]];
  const [a, b] = c0.x <= c1.x ? [c0, c1] : [c1, c0];
  const iris = lm[eye.iris];

  const ax = (b.x - a.x) * aspect;
  const ay = b.y - a.y;
  const len2 = ax * ax + ay * ay;
  if (len2 === 0) return { x: 0, y: 0 };
  const len = Math.sqrt(len2);

  const ix = (iris.x - a.x) * aspect;
  const iy = iris.y - a.y;
  const t = (ix * ax + iy * ay) / len2; // 0..1 along the corner axis
  const x = clamp((t - 0.5) / C.irisHalfRangeX, -1, 1);

  const upper = lm[eye.lids[0]];
  const lower = lm[eye.lids[1]];
  const midY = (upper.y + lower.y) / 2;
  const y = clamp((iris.y - midY) / (len * C.irisHalfRangeY), -1, 1);
  return { x, y };
}

/**
 * Head yaw and pitch (degrees) from a column-major 4x4 facial transformation matrix.
 * Yaw = rotation about Y, pitch = rotation about X.
 */
export function headPose(data: ArrayLike<number>): { yaw: number; pitch: number } {
  // Column-major: element (row, col) = data[col * 4 + row].
  const r02 = data[2 * 4 + 0];
  const r12 = data[2 * 4 + 1];
  const r22 = data[2 * 4 + 2];
  const yaw = (Math.atan2(r02, r22) * 180) / Math.PI;
  const pitch = (Math.asin(clamp(-r12, -1, 1)) * 180) / Math.PI;
  return { yaw, pitch };
}

export function normalizeHorizontal(value: number, frameMirrored: boolean): number {
  const normalized = frameMirrored ? -value : value;
  return normalized === 0 ? 0 : normalized;
}

/**
 * Combined gaze in image-space degrees. MediaPipe's facial transformation yaw uses the opposite horizontal sign
 * from its image landmarks: on an unmirrored camera, a turn toward image right has negative yaw while an iris
 * shift toward image right is positive. Negate yaw once here so both terms use image space before they are added.
 */
export function combinedGaze(
  iris: { x: number; y: number },
  pose: { yaw: number; pitch: number },
): { ah: number; av: number } {
  return {
    ah: -pose.yaw + iris.x * C.irisDegX,
    av: pose.pitch + iris.y * C.irisDegY,
  };
}
