import type { Category, SignalId, SignalValues } from '../detectors/types';
import { clamp01 } from '../detectors/motion';
import { readingScore } from '../detectors/reading';
import type { FusionConfig } from './config';

export type WeightedId = keyof FusionConfig['weights'];
export type Band = 'NORMAL' | 'SUSPICIOUS' | 'ALERT';

export const WEIGHTED_IDS: WeightedId[] = ['reading', 'darting', 'blink', 'dwell', 'contradiction', 'latency'];

/** Which category each leaf signal belongs to (used for the two-category agreement rule). */
export const CATEGORY_OF: Record<SignalId, Category> = {
  fixation: 'visual',
  eyeContact: 'visual',
  darting: 'visual',
  blink: 'visual',
  dwell: 'visual',
  rhythm: 'temporal',
  regularity: 'temporal',
  contradiction: 'speech',
  latency: 'speech',
};

export interface FusionResult {
  /** Raw confidence 0..100. */
  raw: number;
  /** Composite reading score 0..1. */
  reading: number;
  /** Points each weighted signal contributes. Sums to `raw`. */
  contributions: Record<WeightedId, number>;
}

export const emptyContributions = (): Record<WeightedId, number> => ({
  reading: 0,
  darting: 0,
  blink: 0,
  dwell: 0,
  contradiction: 0,
  latency: 0,
});

export function fuse(s: SignalValues, cfg: FusionConfig): FusionResult {
  const reading = readingScore(s, cfg.readingWeights);
  const values: Record<WeightedId, number> = {
    reading,
    darting: s.darting,
    blink: s.blink,
    dwell: s.dwell,
    contradiction: s.contradiction,
    latency: s.latency,
  };
  const terms = emptyContributions();
  let miss = 1;
  let sum = 0;
  for (const id of WEIGHTED_IDS) {
    const term = clamp01(cfg.weights[id] * clamp01(values[id]));
    terms[id] = term;
    miss *= 1 - term;
    sum += term;
  }
  const raw = 100 * (1 - miss);
  const contributions = emptyContributions();
  if (sum > 0) for (const id of WEIGHTED_IDS) contributions[id] = (raw * terms[id]) / sum;
  return { raw, reading, contributions };
}

/** Exponential moving average. */
export const ema = (prev: number, next: number, alpha: number): number => prev + alpha * (next - prev);

export function bandOf(confidence: number, cfg: FusionConfig): Band {
  if (confidence >= cfg.bands.red) return 'ALERT';
  if (confidence >= cfg.bands.yellow) return 'SUSPICIOUS';
  return 'NORMAL';
}

/** Categories with at least one leaf signal above the activity threshold. */
export function activeCategories(s: SignalValues, cfg: FusionConfig): Set<Category> {
  const out = new Set<Category>();
  (Object.keys(CATEGORY_OF) as SignalId[]).forEach((id) => {
    if (s[id] > cfg.alert.categoryActive) out.add(CATEGORY_OF[id]);
  });
  return out;
}
