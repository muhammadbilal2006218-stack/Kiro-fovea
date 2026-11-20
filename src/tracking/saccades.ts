import type { GazeSample } from '../detectors/types';
import { TRACKING_CONFIG as C } from './config';

export interface SaccadeState {
  count: number;
  inSaccade: boolean;
}

export const initSaccades = (): SaccadeState => ({ count: 0, inSaccade: false });

/** Angular gaze speed in deg/s between two samples. */
export function gazeSpeed(prev: GazeSample, cur: GazeSample): number {
  const dt = (cur.t - prev.t) / 1000;
  if (dt <= 0) return 0;
  return Math.hypot(cur.ah - prev.ah, cur.av - prev.av) / dt;
}

/** Incremental saccade counter: a saccade starts when speed crosses the threshold. */
export function stepSaccade(
  s: SaccadeState,
  prev: GazeSample | null,
  cur: GazeSample,
  threshold: number = C.saccadeVelocity,
): SaccadeState {
  if (!prev) return s;
  const fast = gazeSpeed(prev, cur) > threshold;
  if (fast && !s.inSaccade) return { count: s.count + 1, inSaccade: true };
  if (!fast && s.inSaccade) return { count: s.count, inSaccade: false };
  return s;
}
