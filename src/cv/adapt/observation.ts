import type { LoopStats } from '../../capture/frameLoop';
import { DEFAULT_OFFSCREEN, isOffScreen } from '../../detectors/dwell';
import type { Baseline, GazeSample } from '../../detectors/types';
import type { Delegate } from '../../tracking/modelLoader';
import type { TrackOutput } from '../../tracking/tracker';
import { sessionTime } from '../clock';
import type { FrameObservation, GazeDirection } from '../types';

const finite = (n: number): n is number => Number.isFinite(n);

/**
 * Direction label for the current gaze sample.
 * Uses the existing off-screen limits (relative to the subject's baseline) from detectors/dwell.
 * "unknown" without a sample, without a baseline, or with non-finite angles.
 * Left and right are the subject's own. Tracker angles are in camera-image space (ah > 0 = image-right),
 * and an unmirrored camera shows the subject's right on the image's left, so the sign is inverted here.
 */
export function gazeDirection(s: GazeSample | null, baseline: Baseline | null): GazeDirection {
  if (!s || !baseline || !finite(s.ah) || !finite(s.av)) return 'unknown';
  const offH = isOffScreen(s.ah, 0, baseline);
  const offV = isOffScreen(0, s.av, baseline);
  if (!offH && !offV) return 'center';
  const horizontal =
    offH && (!offV || Math.abs(s.ah) / DEFAULT_OFFSCREEN.minH >= Math.abs(s.av) / DEFAULT_OFFSCREEN.minV);
  if (horizontal) return s.ah > 0 ? 'left' : 'right';
  return s.av > 0 ? 'down' : 'up';
}

export interface ObservationContext {
  clockMs: number;
  originMs: number;
  simulated: boolean;
  loop: LoopStats | null;
  delegate: Delegate | null;
  activeEventIds: string[];
}

const numOrNull = (n: number | undefined): number | null => (n !== undefined && finite(n) ? n : null);

/** Horizontal angle in the subject's view. 0 - ah keeps 0 as +0. */
const subjectX = (ah: number | undefined): number | null => (ah !== undefined && finite(ah) ? 0 - ah : null);

/** Maps one TrackOutput to a FrameObservation. Pure. */
export function toObservation(track: TrackOutput, ctx: ObservationContext): FrameObservation {
  const s = track.sample;
  const calibrated = track.baseline !== null;
  const rate = track.telemetry.blinkRatePerMin;
  return {
    clockMs: ctx.clockMs,
    timestampMs: sessionTime(ctx.clockMs, ctx.originMs),
    simulated: ctx.simulated,
    status: track.status,
    calibration: { progress: finite(track.calibration) ? track.calibration : 0, complete: calibrated },
    faceDetected: s !== null,
    faceCount: track.faceBoxes.length,
    gaze: {
      direction: gazeDirection(s, track.baseline),
      x: subjectX(s?.ah),
      y: numOrNull(s?.av),
      openness: numOrNull(s?.openness),
    },
    blink: {
      detected: s?.blink ?? false,
      ratePerMinute: calibrated && finite(rate) ? rate : null,
    },
    headPose: {
      available: s !== null,
      yaw: s && finite(s.yaw) ? s.yaw : 0,
      pitch: s && finite(s.pitch) ? s.pitch : 0,
    },
    processingFps: ctx.loop ? ctx.loop.fps : null,
    targetFps: ctx.loop ? ctx.loop.targetFps : null,
    delegate: ctx.delegate,
    activeEventIds: ctx.activeEventIds,
  };
}
