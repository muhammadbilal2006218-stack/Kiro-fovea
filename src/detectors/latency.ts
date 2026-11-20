import { clamp01 } from './motion';
import type { DetectorConfig } from './types';

/**
 * Speech-latency signal for a pause before answering. Slow speakers (low baseline cadence)
 * get proportionally more room. This is a minor signal.
 */
export function latencyScore(pauseMs: number, cadenceWpm: number | null, cfg: DetectorConfig['latency']): number {
  const slow = cadenceWpm && cadenceWpm > 0 ? Math.min(1.6, Math.max(0.6, cfg.refWpm / cadenceWpm)) : 1;
  const start = cfg.startMs * slow;
  const full = cfg.fullMs * slow;
  return clamp01((pauseMs - start) / (full - start));
}
