import { isOffScreen } from './dwell';
import { clamp01, mean, smooth3, std, swings, windowOf } from './motion';
import type { Baseline, DetectorConfig, GazeSample } from './types';

export interface ReadingSignals {
  rhythm: number;
  fixation: number;
  eyeContact: number;
  regularity: number;
  /** Number of line-reading cycles (slow rightward drift + fast return sweep) in the window. */
  cycles: number;
  /** Times (ms) of return sweeps, for regularity. */
  returns: number[];
}

export const EMPTY_READING: ReadingSignals = {
  rhythm: 0,
  fixation: 0,
  eyeContact: 0,
  regularity: 0,
  cycles: 0,
  returns: [],
};

/** Line-reading rhythm: slow left-to-right drift followed by a quick return sweep. */
function lineCycles(w: GazeSample[], baseline: Baseline | null, cfg: DetectorConfig['reading']): number[] {
  const t = w.map((s) => s.t);
  const h = smooth3(w.map((s) => s.ah));
  const delta = Math.max(cfg.minSwingDeg, baseline ? cfg.spreadK * baseline.gazeSpreadH : 0);
  const sw = swings(t, h, delta);
  const returns: number[] = [];
  for (let k = 0; k + 1 < sw.length; k++) {
    const drift = sw[k];
    const back = sw[k + 1];
    if (drift.dir !== 1 || back.dir !== -1) continue;
    const driftMs = drift.t1 - drift.t0;
    const backMs = back.t1 - back.t0;
    if (
      drift.dh >= cfg.minLineDeg &&
      driftMs >= cfg.minDriftMs &&
      -back.dh >= cfg.returnFrac * drift.dh &&
      backMs <= cfg.returnMaxMs &&
      backMs * 2 <= driftMs
    ) {
      returns.push(back.t1);
    }
  }
  return returns;
}

/** Longest continuous off-screen run in the window, with how tightly the gaze stayed in one region. */
function fixationScore(w: GazeSample[], baseline: Baseline | null, cfg: DetectorConfig): number {
  let best = { ms: 0, scatter: 0 };
  let run: GazeSample[] = [];
  const close = () => {
    if (run.length > 1) {
      const ms = run[run.length - 1].t - run[0].t;
      if (ms > best.ms) {
        const sd = Math.hypot(std(run.map((s) => s.ah)), std(run.map((s) => s.av)));
        best = { ms, scatter: sd };
      }
    }
    run = [];
  };
  for (const s of w) {
    if (isOffScreen(s.ah, s.av, baseline, cfg.offscreen)) run.push(s);
    else close();
  }
  close();
  const consistency = 1 - clamp01(best.scatter / cfg.reading.regionStdDeg);
  return clamp01(best.ms / cfg.reading.fixationMs) * consistency;
}

export function readingSignals(
  samples: GazeSample[],
  baseline: Baseline | null,
  nowMs: number,
  cfg: DetectorConfig,
): ReadingSignals {
  const rc = cfg.reading;
  const w = windowOf(samples, nowMs, rc.windowMs);
  if (w.length < 10 || !baseline) return EMPTY_READING;

  const returns = lineCycles(w, baseline, rc);
  const cycles = returns.length;
  const rhythm = clamp01(cycles / rc.fullCycles);

  // Regularity of the intervals between return sweeps (low variance = reading-like).
  let regularity = 0;
  if (cycles >= 2) {
    const intervals = returns.slice(1).map((r, i) => r - returns[i]);
    const m = mean(intervals);
    const cv = m > 0 ? std(intervals) / m : 1;
    regularity = (1 - clamp01(cv / rc.cvRef)) * clamp01(intervals.length / 2);
  }

  const fixation = fixationScore(w, baseline, cfg);

  // Eye contact relative to this subject's own baseline.
  let eyeContact = 0;
  const span = w[w.length - 1].t - w[0].t;
  if (span >= rc.minEyeContactWindowMs) {
    const on = w.filter((s) => !isOffScreen(s.ah, s.av, baseline, cfg.offscreen)).length / w.length;
    const base = Math.max(0.5, baseline.eyeContactRatio);
    eyeContact = clamp01((base - on) / base);
  }

  return { rhythm, fixation, eyeContact, regularity, cycles, returns };
}

export interface ReadingWeights {
  rhythm: number;
  fixation: number;
  eyeContact: number;
  regularity: number;
}

/** Weighted reading score, 0..1. */
export function readingScore(s: Pick<ReadingSignals, keyof ReadingWeights>, w: ReadingWeights): number {
  const total = w.rhythm + w.fixation + w.eyeContact + w.regularity;
  if (total <= 0) return 0;
  return (s.rhythm * w.rhythm + s.fixation * w.fixation + s.eyeContact * w.eyeContact + s.regularity * w.regularity) / total;
}
