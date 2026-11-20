import type { GazeSample } from './types';

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Samples within the last `ms` of `nowMs`. Samples must be in ascending time order. */
export function windowOf(samples: GazeSample[], nowMs: number, ms: number): GazeSample[] {
  let i = samples.length;
  while (i > 0 && nowMs - samples[i - 1].t <= ms) i--;
  return samples.slice(i);
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function std(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** 3-point moving average. */
export function smooth3(xs: number[]): number[] {
  return xs.map((_, i) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(xs.length - 1, i + 1);
    let sum = 0;
    for (let k = a; k <= b; k++) sum += xs[k];
    return sum / (b - a + 1);
  });
}

export interface Swing {
  dir: 1 | -1;
  t0: number;
  t1: number;
  /** Signed change in degrees. */
  dh: number;
}

/**
 * Zigzag segmentation: split a series into monotone swings, ignoring reversals smaller than `delta`.
 * Slow drifts and stepwise movement both end up as a single swing.
 */
export function swings(t: number[], h: number[], delta: number): Swing[] {
  const n = h.length;
  const out: Swing[] = [];
  if (n < 2) return out;
  let pivot = 0;
  let cand = 0;
  let dir = 0;
  const push = (d: 1 | -1, a: number, b: number) => out.push({ dir: d, t0: t[a], t1: t[b], dh: h[b] - h[a] });

  for (let i = 1; i < n; i++) {
    if (dir === 0) {
      if (h[i] - h[pivot] >= delta) {
        dir = 1;
        cand = i;
      } else if (h[pivot] - h[i] >= delta) {
        dir = -1;
        cand = i;
      }
    } else if (dir === 1) {
      if (h[i] > h[cand]) cand = i;
      else if (h[cand] - h[i] >= delta) {
        push(1, pivot, cand);
        pivot = cand;
        dir = -1;
        cand = i;
      }
    } else {
      if (h[i] < h[cand]) cand = i;
      else if (h[i] - h[cand] >= delta) {
        push(-1, pivot, cand);
        pivot = cand;
        dir = 1;
        cand = i;
      }
    }
  }
  if (dir !== 0) push(dir as 1 | -1, pivot, cand);
  return out;
}

/** Angular gaze speed in deg/s between consecutive samples (0 if either sample is mid-blink). */
export function speeds(samples: GazeSample[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const dt = (b.t - a.t) / 1000;
    const bad = a.blink || b.blink || a.openness < 0.6 || b.openness < 0.6;
    out.push(dt > 0 && !bad ? Math.hypot(b.ah - a.ah, b.av - a.av) / dt : 0);
  }
  return out;
}
