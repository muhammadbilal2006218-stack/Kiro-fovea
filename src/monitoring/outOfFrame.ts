import type { MonitoringConfig } from './config';
import type { FaceBoxLike } from './types';

/**
 * Share of a face box that lies inside the frame (0 to 1). The box comes from landmarks, so it can extend past
 * 0..1 when part of the face is out of view. An empty or invalid box has a visible share of 0.
 */
export function visibleFraction(b: FaceBoxLike): number {
  const area = b.w * b.h;
  if (!(area > 0) || !Number.isFinite(area)) return 0;
  const w = Math.min(1, b.x + b.w) - Math.max(0, b.x);
  const h = Math.min(1, b.y + b.h) - Math.max(0, b.y);
  if (w <= 0 || h <= 0) return 0;
  return Math.min(1, (w * h) / area);
}

/**
 * True when the tracked face is in view: it exists, enough of it is inside the frame, and its centre is not
 * within `edgeMargin` of an edge (or beyond it).
 */
export function isFacePresent(
  boxes: FaceBoxLike[],
  trackedIndex: number,
  cfg: Pick<MonitoringConfig, 'minVisibleFraction' | 'edgeMargin'>,
): boolean {
  const b = trackedIndex >= 0 ? boxes[trackedIndex] : undefined;
  if (!b) return false;
  if (visibleFraction(b) < cfg.minVisibleFraction) return false;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const m = cfg.edgeMargin;
  return cx > m && cx < 1 - m && cy > m && cy < 1 - m;
}

export interface OutOfFrameState {
  /** Time the current absence began, or null while the face is in view. */
  absentSince: number | null;
  /** True once the alert for the current absence has been raised. */
  alerted: boolean;
  lastAlertMs: number | null;
  /** Alerts so far in this session. */
  warnings: number;
}

export const initOutOfFrame = (): OutOfFrameState => ({ absentSince: null, alerted: false, lastAlertMs: null, warnings: 0 });

export type OutOfFrameEvent =
  /** The absence has lasted long enough. `warnings` includes this one. */
  | { kind: 'alert'; tMs: number; absentSinceMs: number; warnings: number }
  /** An absence that had raised an alert has ended, because the face came back or the checks were suspended. */
  | { kind: 'end'; tMs: number; absentSinceMs: number; durationMs: number; reason: 'returned' | 'suspended' };

export interface OutOfFrameInput {
  tMs: number;
  /** From `isFacePresent`. */
  present: boolean;
  /** True while the tab is hidden, the session is paused, the video is unusable or the baseline is not ready. */
  suspended: boolean;
}

/**
 * One step of the out-of-frame timer. Time is passed in and nothing here keeps a clock.
 *
 * One continuous absence gives at most one alert and one warning. The face coming back resets the timer.
 * Suspending resets it too. A new absence inside the cooldown of the last alert waits for the cooldown to end
 * before it can alert, so stepping in and out of view does not add a warning each time.
 */
export function stepOutOfFrame(
  state: OutOfFrameState,
  input: OutOfFrameInput,
  cfg: Pick<MonitoringConfig, 'absenceThresholdMs' | 'cooldownMs'>,
): { state: OutOfFrameState; events: OutOfFrameEvent[] } {
  const { tMs } = input;
  const events: OutOfFrameEvent[] = [];

  if (input.suspended || input.present) {
    if (state.absentSince !== null && state.alerted) {
      events.push({
        kind: 'end',
        tMs,
        absentSinceMs: state.absentSince,
        durationMs: Math.max(0, tMs - state.absentSince),
        reason: input.suspended ? 'suspended' : 'returned',
      });
    }
    return { state: { ...state, absentSince: null, alerted: false }, events };
  }

  const absentSince = state.absentSince ?? tMs;
  let next: OutOfFrameState = { ...state, absentSince };
  const cooledDown = state.lastAlertMs === null || tMs - state.lastAlertMs >= cfg.cooldownMs;
  if (!state.alerted && tMs - absentSince >= cfg.absenceThresholdMs && cooledDown) {
    next = { absentSince, alerted: true, lastAlertMs: tMs, warnings: state.warnings + 1 };
    events.push({ kind: 'alert', tMs, absentSinceMs: absentSince, warnings: next.warnings });
  }
  return { state: next, events };
}
