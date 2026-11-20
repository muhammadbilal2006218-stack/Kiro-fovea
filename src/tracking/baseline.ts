import { isOffScreen } from '../detectors/dwell';
import type { Baseline, GazeSample } from '../detectors/types';
import { TRACKING_CONFIG as C } from './config';

export interface BaselineAcc {
  startT: number | null;
  samples: GazeSample[];
  blinks: number;
}

export const initBaselineAcc = (): BaselineAcc => ({ startT: null, samples: [], blinks: 0 });

export function accumulate(acc: BaselineAcc, s: GazeSample): BaselineAcc {
  return {
    startT: acc.startT ?? s.t,
    samples: [...acc.samples, s],
    blinks: acc.blinks + (s.blink ? 1 : 0),
  };
}

export function progress(acc: BaselineAcc, nowMs: number): number {
  if (acc.startT === null) return 0;
  return Math.min(1, (nowMs - acc.startT) / C.calibrationMs);
}

export const isComplete = (acc: BaselineAcc, nowMs: number): boolean => progress(acc, nowMs) >= 1;

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const std = (xs: number[]): number => {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
};

/** Freeze the subject's personal baseline. All later thresholds are relative to it. */
export function finalizeBaseline(acc: BaselineAcc, speechCadenceWpm: number | null): Baseline {
  const first = acc.samples[0]?.t ?? 0;
  const last = acc.samples[acc.samples.length - 1]?.t ?? first;
  const durationMs = Math.max(1, last - first);
  const rate = acc.blinks / (durationMs / 60000);
  const earOpen = median(acc.samples.map((s) => (s.earL + s.earR) / 2));
  return {
    durationMs,
    blinkRatePerMin: rate,
    // 10 s holds only a few blinks, so use a floor: at least 4/min or half the observed rate.
    blinkSdPerMin: Math.max(4, 0.5 * rate),
    earOpen,
    earThreshold: earOpen * C.earClosedRatio,
    gazeSpreadH: std(acc.samples.map((s) => s.ah)),
    gazeSpreadV: std(acc.samples.map((s) => s.av)),
    eyeContactRatio:
      acc.samples.length === 0
        ? 1
        : acc.samples.filter((s) => !isOffScreen(s.ah, s.av, null)).length / acc.samples.length,
    speechCadenceWpm,
  };
}
