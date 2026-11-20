import type { Baseline, GazeSample, OffScreenCfg } from './types';

export const DEFAULT_OFFSCREEN: OffScreenCfg = { minH: 14, minV: 12, spreadK: 3 };

/** True when the combined gaze angle is outside the subject's normal on-screen range. */
export function isOffScreen(
  ah: number,
  av: number,
  baseline: Baseline | null,
  cfg: OffScreenCfg = DEFAULT_OFFSCREEN,
): boolean {
  const limH = Math.max(cfg.minH, baseline ? cfg.spreadK * baseline.gazeSpreadH : 0);
  const limV = Math.max(cfg.minV, baseline ? cfg.spreadK * baseline.gazeSpreadV : 0);
  return Math.abs(ah) > limH || Math.abs(av) > limV;
}

/** Continuous time (ms) the gaze has been off-screen, counting back from the latest sample. */
export function currentOffScreenMs(samples: GazeSample[], baseline: Baseline | null, cfg: OffScreenCfg): number {
  if (samples.length === 0) return 0;
  const last = samples[samples.length - 1];
  let startT = last.t;
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i];
    if (!isOffScreen(s.ah, s.av, baseline, cfg)) break;
    startT = s.t;
  }
  return last.t - startT;
}

/** Off-camera dwell signal, 0..1. */
export function dwellScore(offScreenMs: number, fullMs: number): number {
  return Math.min(1, Math.max(0, offScreenMs / fullMs));
}
