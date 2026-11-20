import type { Category } from '../detectors/types';
import type { FusionConfig } from './config';

export interface GateInput {
  smoothed: number;
  categories: Set<Category>;
  nowMs: number;
  /** Time of the last snapshot, or null if none yet. */
  lastSnapshotMs: number | null;
}

/**
 * The only place that decides whether an alert/snapshot may fire.
 * Requires: smoothed confidence strictly above the threshold, at least two independent signal
 * categories that agree, visual+temporal or visual+speech, and the cooldown elapsed.
 */
export function shouldSnapshot(g: GateInput, cfg: FusionConfig): boolean {
  if (!(g.smoothed > cfg.alert.threshold)) return false;
  if (g.categories.size < cfg.alert.minCategories) return false;
  // Two categories must include the visual one (visual+temporal or visual+speech).
  if (!g.categories.has('visual')) return false;
  if (g.lastSnapshotMs !== null && g.nowMs - g.lastSnapshotMs < cfg.alert.cooldownMs) return false;
  return true;
}
