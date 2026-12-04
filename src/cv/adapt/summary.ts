import type {
  CvEvent,
  CvEventUpdate,
  FrameObservation,
  KnownGazeDirection,
  SessionSummary,
} from '../types';

/** Reporting limits for when a statistic is shown. They do not affect detection. */
export const SUMMARY_LIMITS = {
  minUsableGazeMs: 5000,
  minBlinkObservedMs: 15000,
  partialFaceMs: 5000,
  sufficientFaceMs: 30000,
  /** A longer gap between observations (a pause) is not counted as active time. */
  maxFrameGapMs: 1000,
} as const;

const DIRECTIONS: KnownGazeDirection[] = ['left', 'right', 'center', 'up', 'down'];

/** Builds a SessionSummary incrementally with constant memory per metric. */
export class SummaryAggregator {
  private last: number | null = null;
  private durationMs = 0;
  private faceMs = 0;
  private gazeMs: Record<KnownGazeDirection, number> = { left: 0, right: 0, center: 0, up: 0, down: 0 };
  private blinks = 0;
  private calibrated = false;
  private events = new Map<string, CvEvent>();

  constructor(private simulated: boolean) {}

  reset(): void {
    this.last = null;
    this.durationMs = 0;
    this.faceMs = 0;
    this.gazeMs = { left: 0, right: 0, center: 0, up: 0, down: 0 };
    this.blinks = 0;
    this.calibrated = false;
    this.events.clear();
  }

  /** The next observation starts a new interval (after a pause). */
  markGap(): void {
    this.last = null;
  }

  onEvent(u: CvEventUpdate): void {
    this.events.set(u.event.id, u.event);
  }

  add(o: FrameObservation): void {
    const dt =
      this.last === null ? 0 : Math.min(Math.max(o.timestampMs - this.last, 0), SUMMARY_LIMITS.maxFrameGapMs);
    this.last = o.timestampMs;
    this.durationMs += dt;
    if (o.faceDetected) this.faceMs += dt;
    if (o.gaze.direction !== 'unknown') this.gazeMs[o.gaze.direction] += dt;
    if (o.blink.detected) this.blinks += 1;
    this.calibrated = o.calibration.complete;
  }

  snapshot(): SessionSummary {
    const usable = DIRECTIONS.reduce((n, d) => n + this.gazeMs[d], 0);
    const enoughGaze = usable >= SUMMARY_LIMITS.minUsableGazeMs;
    const dist = (): Record<KnownGazeDirection, number> => {
      const out = { left: 0, right: 0, center: 0, up: 0, down: 0 };
      for (const d of DIRECTIONS) out[d] = this.gazeMs[d] / usable;
      return out;
    };
    return {
      simulated: this.simulated,
      durationMs: this.durationMs,
      faceVisibleMs: this.faceMs,
      faceVisibleRatio: this.durationMs > 0 ? this.faceMs / this.durationMs : null,
      usableGazeMs: usable,
      gazeDistribution: enoughGaze ? dist() : null,
      unknownGazeRatio: this.durationMs > 0 ? (this.durationMs - usable) / this.durationMs : null,
      blink: {
        total: this.blinks,
        observedMs: this.faceMs,
        meanRatePerMinute:
          this.faceMs >= SUMMARY_LIMITS.minBlinkObservedMs ? (this.blinks / this.faceMs) * 60000 : null,
      },
      calibrated: this.calibrated,
      dataSufficiency:
        this.faceMs >= SUMMARY_LIMITS.sufficientFaceMs
          ? 'sufficient'
          : this.faceMs >= SUMMARY_LIMITS.partialFaceMs
            ? 'partial'
            : 'none',
      events: [...this.events.values()].sort((a, b) => a.startMs - b.startMs),
    };
  }
}
