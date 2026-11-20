import { clamp01, speeds, windowOf } from './motion';
import type { Baseline, DetectorConfig, GazeSample } from './types';

/**
 * Sudden gaze darting: count high-velocity saccade onsets in a short window.
 * The velocity threshold scales with the subject's own gaze spread. Movement that fits a
 * line-reading rhythm is discounted so reading is not also scored as darting.
 */
export function dartingScore(
  samples: GazeSample[],
  baseline: Baseline | null,
  nowMs: number,
  readingRhythm: number,
  cfg: DetectorConfig['darting'],
): number {
  const w = windowOf(samples, nowMs, cfg.windowMs);
  if (w.length < 5) return 0;
  const scale = baseline ? Math.min(2.5, Math.max(1, baseline.gazeSpreadH / cfg.refSpread)) : 1;
  const thr = cfg.fastVel * scale;
  const v = speeds(w);
  let count = 0;
  let inFast = false;
  for (const x of v) {
    const fast = x > thr;
    if (fast && !inFast) count++;
    inFast = fast;
  }
  const raw = clamp01((count - cfg.minCount) / (cfg.fullCount - cfg.minCount));
  return raw * (1 - clamp01(readingRhythm));
}
