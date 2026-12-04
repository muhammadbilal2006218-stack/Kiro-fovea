// Debug-only explanation of the tracker's automatic calibration, derived from observations.
// It mirrors the rules in src/tracking/baseline.ts and tracker.ts (read-only):
// - progress is time-based: (now - first face frame) / calibrationMs, no sample minimum;
// - only frames where the tracker picked a face add samples;
// - the clock keeps running without a face, but completion is only checked on a face frame;
// - nothing (head movement, eye contact, blinks) blocks or resets it; only Tracker.reset() does.
import { TRACKING_CONFIG } from '../../tracking/config';
import type { FrameObservation } from '../types';

export interface CalibrationReport {
  /** One-line reason shown in the harness. */
  text: string;
  /** For styling: 'ok' complete, 'wait' progressing, 'warn' blocked. */
  level: 'ok' | 'wait' | 'warn';
}

/** Tracks calibration across observations of one engine session. */
export class CalibrationMonitor {
  private lastProgress = 0;
  private restarts = 0;
  private faceFrames = 0;
  private lastFaceMs: number | null = null;
  private completedAtMs: number | null = null;
  private firstMs: number | null = null;

  constructor(private calibrationMs: number = TRACKING_CONFIG.calibrationMs) {}

  /** Call on a new engine session (start from idle/stopped). */
  reset(): void {
    this.lastProgress = 0;
    this.restarts = 0;
    this.faceFrames = 0;
    this.lastFaceMs = null;
    this.completedAtMs = null;
    this.firstMs = null;
  }

  update(o: FrameObservation): CalibrationReport {
    const t = o.timestampMs;
    this.firstMs ??= t;
    const p = o.calibration.progress;

    if (!o.calibration.complete && p + 1e-9 < this.lastProgress) {
      this.restarts += 1;
      this.faceFrames = 0;
      this.completedAtMs = null;
    }
    this.lastProgress = p;
    if (o.faceDetected) {
      this.faceFrames += 1;
      this.lastFaceMs = t;
    }

    const sec = (ms: number) => (ms / 1000).toFixed(1);
    const restarted = this.restarts > 0 ? ` (restarted ${this.restarts}x)` : '';

    if (o.calibration.complete) {
      this.completedAtMs ??= t;
      return {
        level: 'ok',
        text: `complete: baseline frozen at ${sec(this.completedAtMs - this.firstMs)} s, ${this.faceFrames} face frames${restarted}`,
      };
    }
    if (o.faceCount === 0) {
      return {
        level: 'warn',
        text: `no face in frame (clock still runs; finishing needs a face frame)${restarted}`,
      };
    }
    if (!o.faceDetected) {
      return { level: 'warn', text: `face in frame but not selected by tracker${restarted}` };
    }
    if (p >= 1) {
      return { level: 'wait', text: `${sec(this.calibrationMs)} s elapsed, waiting for a face frame to finish${restarted}` };
    }
    const ago = this.lastFaceMs === null ? 'never' : `${Math.round(t - this.lastFaceMs)} ms ago`;
    return {
      level: 'wait',
      text: `running: ${sec(p * this.calibrationMs)} of ${sec(this.calibrationMs)} s, ${this.faceFrames} face frames, last face ${ago}${restarted}`,
    };
  }
}

/**
 * Tracking status cell. The tracker freezes the baseline on the same frame progress reaches 1, so a
 * plain percentage never shows 100% with a face. After completion the cell says so explicitly.
 */
export function statusText(o: FrameObservation): string {
  return o.calibration.complete
    ? `${o.status} (calibration 100%, complete)`
    : `${o.status} (calibration ${Math.round(o.calibration.progress * 100)}%)`;
}
