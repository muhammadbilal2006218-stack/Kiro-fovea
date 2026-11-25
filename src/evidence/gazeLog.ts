import { DEFAULT_OFFSCREEN, isOffScreen } from '../detectors/dwell';
import type { Baseline } from '../detectors/types';

/** One logged gaze sample: session time and the combined gaze angles in degrees. */
export interface GazePoint {
  tMs: number;
  ah: number;
  av: number;
}

/** The log keeps about five samples per second. */
export const GAZE_LOG_INTERVAL_MS = 200;
/** Four hours at 5 Hz. */
export const MAX_GAZE_POINTS = 4 * 60 * 60 * 5;

export type GazeDirection = 'left' | 'right' | 'center' | 'up' | 'down' | 'away';
export const GAZE_DIRECTIONS: GazeDirection[] = ['left', 'right', 'center', 'up', 'down', 'away'];

/** Smallest "centre" zone, in degrees. It grows with the subject's own gaze spread. */
export const CENTER_MIN_H = 5;
export const CENTER_MIN_V = 4;
export const CENTER_SPREAD_K = 1.5;

type Spread = Pick<Baseline, 'gazeSpreadH' | 'gazeSpreadV'>;

/**
 * Same test as the calibration eye-contact ratio: gaze beyond the fixed on-screen limits of the
 * off-screen detector counts as directed away from the camera.
 */
export function isAway(ah: number, av: number): boolean {
  return isOffScreen(ah, av, null);
}

function centerZone(baseline: Spread | null): { h: number; v: number } {
  const h = Math.max(CENTER_MIN_H, CENTER_SPREAD_K * (baseline?.gazeSpreadH ?? 0));
  const v = Math.max(CENTER_MIN_V, CENTER_SPREAD_K * (baseline?.gazeSpreadV ?? 0));
  return { h: Math.min(h, DEFAULT_OFFSCREEN.minH), v: Math.min(v, DEFAULT_OFFSCREEN.minV) };
}

/**
 * Which side the gaze leans to, in the subject's own terms.
 * ah > 0 is toward the right of the camera image. The frame is not mirrored, so that is the subject's LEFT.
 * av > 0 is downward.
 */
export function sideOf(ah: number, av: number, baseline: Spread | null): 'left' | 'right' | 'up' | 'down' {
  const z = centerZone(baseline);
  if (Math.abs(ah) / z.h >= Math.abs(av) / z.v) return ah > 0 ? 'left' : 'right';
  return av > 0 ? 'down' : 'up';
}

/** Reporting bin for one sample. These bins describe direction only and do not feed any detector. */
export function classifyGaze(ah: number, av: number, baseline: Spread | null): GazeDirection {
  if (isAway(ah, av)) return 'away';
  const z = centerZone(baseline);
  if (Math.abs(ah) <= z.h && Math.abs(av) <= z.v) return 'center';
  return sideOf(ah, av, baseline);
}

/** Hedged wording for captions. */
export function describeGaze(direction: GazeDirection, ah: number, av: number, baseline: Spread | null): string {
  const side = (s: ReturnType<typeof sideOf>) =>
    s === 'left' ? "toward the subject's left" : s === 'right' ? "toward the subject's right" : s === 'up' ? 'upward' : 'downward';
  switch (direction) {
    case 'center':
      return 'near the center of the screen';
    case 'away':
      return `directed away from the camera, ${side(sideOf(ah, av, baseline))}`;
    default:
      return `${side(direction)}, still on the screen`;
  }
}
