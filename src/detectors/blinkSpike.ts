import { clamp01, windowOf } from './motion';
import type { Baseline, DetectorConfig, GazeSample } from './types';

/** Blink-rate z-score against the subject's own baseline over a trailing window. */
export function blinkZ(
  samples: GazeSample[],
  baseline: Baseline | null,
  nowMs: number,
  cfg: DetectorConfig['blink'],
): number {
  if (!baseline || samples.length === 0) return 0;
  const w = windowOf(samples, nowMs, cfg.windowMs);
  const elapsed = samples[samples.length - 1].t - samples[0].t;
  const spanMs = Math.min(cfg.windowMs, Math.max(cfg.minWindowMs, elapsed));
  const blinks = w.filter((s) => s.blink).length;
  const rate = blinks / (spanMs / 60000);
  return (rate - baseline.blinkRatePerMin) / baseline.blinkSdPerMin;
}

/** Blink spike signal: 0 below z = zStart, 1 at z >= zFull. */
export function blinkScore(z: number, cfg: DetectorConfig['blink']): number {
  return clamp01((z - cfg.zStart) / (cfg.zFull - cfg.zStart));
}
