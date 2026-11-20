import type { GazeSample } from '../detectors/types';
import type { Pt } from '../tracking/features';
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';

export const DEMO_W = 640;
export const DEMO_H = 360;
const ASPECT = DEMO_W / DEMO_H;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Synthetic landmarks for a gaze sample, in the same layout MediaPipe returns. Only the points the
 * overlay and evidence annotation use are filled (eye contour, iris center, iris ring).
 */
export function faceLandmarks(s: GazeSample): Pt[] {
  const lm: Pt[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.5 }));
  const open = s.blink ? 0.15 : clamp(s.openness, 0.2, 1.2);

  const place = (eye: EyeDef, x0: number) => {
    const w = 0.1;
    const cy = 0.42;
    const h = w * 0.3 * ASPECT * open;
    eye.contour.forEach((idx, i) => {
      const a = (i / eye.contour.length) * Math.PI * 2;
      lm[idx] = { x: x0 + w / 2 + (w / 2) * Math.cos(a), y: cy + (h / 2) * Math.sin(a) };
    });
    const cx = x0 + w / 2 + clamp(s.gx, -1, 1) * w * 0.2;
    const iy = cy + clamp(s.gy, -1, 1) * h * 0.25;
    const r = 0.014;
    lm[eye.irisRing[0]] = { x: cx, y: iy };
    lm[eye.irisRing[1]] = { x: cx + r, y: iy };
    lm[eye.irisRing[2]] = { x: cx, y: iy + r * ASPECT };
    lm[eye.irisRing[3]] = { x: cx - r, y: iy };
    lm[eye.irisRing[4]] = { x: cx, y: iy - r * ASPECT };
  };
  place(RIGHT_EYE, 0.33);
  place(LEFT_EYE, 0.57);
  return lm;
}
