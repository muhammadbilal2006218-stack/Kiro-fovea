// CV engine contract (DRAFT 1.1.0). Types only. The UI should import from 'src/cv' and nothing deeper.
// Not frozen until the frontend developer approves it. See .kiro/specs/cv-engine/design.md.
//
// Units and conventions
// - Time: milliseconds. `clockMs` is performance.now(). `timestampMs` is clockMs minus the session origin.
// - Gaze x/y are the existing tracker angles in degrees, relative to this subject's own baseline.
//   x > 0 is the subject's own right (image-left in an unmirrored camera). y > 0 is down.
// - Unavailable values are null, never NaN.
import type { Contradiction } from '../../detectors/claims';

export const CONTRACT_VERSION = '1.1.0-draft';

export type GazeDirection = 'left' | 'right' | 'center' | 'up' | 'down' | 'unknown';
export type KnownGazeDirection = Exclude<GazeDirection, 'unknown'>;
export type TrackingStatus = 'calibrating' | 'tracking' | 'no-subject';
export type GpuDelegate = 'GPU' | 'CPU';

/* ---------- Per-frame observation ---------- */

export interface FrameObservation {
  /** performance.now() at the frame. The shared clock for the whole app. */
  clockMs: number;
  /** clockMs minus the session origin. Includes paused time. */
  timestampMs: number;
  /** True for Demo Mode / mock output. The UI must label it as simulated. */
  simulated: boolean;
  status: TrackingStatus;
  /** Automatic baseline calibration. */
  calibration: { progress: number; complete: boolean };

  /** True when the tracked face produced a gaze sample on this frame. */
  faceDetected: boolean;
  /** Faces currently in the frame (can be above 0 while faceDetected is false). */
  faceCount: number;

  gaze: {
    /** "unknown" while calibrating or when there is no sample. */
    direction: GazeDirection;
    /** Horizontal gaze angle in degrees (iris + head). null when there is no sample. */
    x: number | null;
    /** Vertical gaze angle in degrees (iris + head). null when there is no sample. */
    y: number | null;
    /** Eye openness relative to this subject's open-eye ratio, 0..1.3. null when there is no sample. */
    openness: number | null;
  };

  blink: {
    /** True on the frame where the tracker reports a blink. */
    detected: boolean;
    /** Blinks per minute from the tracker's rolling window. null while calibrating. */
    ratePerMinute: number | null;
  };

  headPose: {
    /** True when a gaze sample exists. Angles are 0 if the tracker had no pose matrix. */
    available: boolean;
    yaw: number;
    pitch: number;
  };

  /** Measured rate of the frame loop. null when unknown (mock). */
  processingFps: number | null;
  /** 30 or 15, chosen by the frame-loop governor. null when unknown. */
  targetFps: number | null;
  delegate: GpuDelegate | null;

  /** IDs of events that are ongoing on this frame. Event data comes from onEvent(). */
  activeEventIds: string[];
}

/* ---------- Events ---------- */

export type CvEventType =
  | 'possible_off_screen_reading'
  | 'unusual_movement_pattern'
  | 'face_not_detected'
  | 'multiple_faces';

/** The two event types that come from the fusion alert gate. */
export type GatedEventType = Extract<CvEventType, 'possible_off_screen_reading' | 'unusual_movement_pattern'>;

export interface CvEvent {
  /** Stable for the whole life of the event. Use as the key. */
  id: string;
  type: CvEventType;
  /** True only for events that passed the fusion alert gate. */
  gated: boolean;
  /** True when raised through force(). Debug/demo only. Must be labeled in the UI. */
  forced: boolean;
  /** ms since session origin. */
  startMs: number;
  /** null while ongoing. */
  endMs: number | null;
  /** Measured values behind the event. Never mixed with the explanation text. */
  measurements: Record<string, number>;
  /** 0..1 confidence that the described pattern occurred. 1 for directly measured states. */
  confidence: number;
  explanation: string;
  /** Fixed limitations text for this event type. The UI should show it with the event. */
  limitations: string;
}

export interface CvEventUpdate {
  phase: 'started' | 'updated' | 'ended';
  /** Full current snapshot. Replace the stored event with it. */
  event: CvEvent;
}

/* ---------- Errors ---------- */

export type CvErrorCode =
  | 'permission_denied'
  | 'no_camera'
  | 'device_lost'
  | 'source_not_ready'
  | 'model_load_failed'
  | 'unsupported_browser'
  | 'processing_failed'
  | 'invalid_state'
  | 'start_aborted';

export interface CvError {
  code: CvErrorCode;
  message: string;
  recoverable: boolean;
}

/* ---------- Session summary ---------- */

export interface SessionSummary {
  simulated: boolean;
  /** Active time covered by observations, in ms. Gaps (pauses) are not counted. */
  durationMs: number;
  faceVisibleMs: number;
  /** null when durationMs is 0. */
  faceVisibleRatio: number | null;
  /** ms with a known (not "unknown") gaze direction. */
  usableGazeMs: number;
  /** Fractions of usableGazeMs that sum to 1. null below 5 s of usable gaze. */
  gazeDistribution: Record<KnownGazeDirection, number> | null;
  /** Share of durationMs without a known gaze direction. null when durationMs is 0. */
  unknownGazeRatio: number | null;
  blink: {
    /** Always a number. */
    total: number;
    /** Face-visible ms the blinks were counted over. */
    observedMs: number;
    /** total per minute of observedMs. null below 15 s observed. */
    meanRatePerMinute: number | null;
  };
  /** True once the automatic baseline finished. */
  calibrated: boolean;
  /** "none" below 5 s of visible face, "partial" below 30 s, otherwise "sufficient". */
  dataSufficiency: 'none' | 'partial' | 'sufficient';
  /** Latest snapshot of every event. Ongoing ones have endMs null. */
  events: CvEvent[];
}

/* ---------- Config and engine ---------- */

export interface CvConfig {
  /** Shared session origin (performance.now() value). Defaults to the time of start(). */
  originMs: number;
  /** True only when source pixels are horizontally mirrored. Defaults to false; callers must set it explicitly for mirrored sources. */
  frameMirrored: boolean;
  /** Faces the landmarker looks for. Default 2. */
  numFaces: number;
  /** How long start() waits for video frames. Default 5000. */
  videoReadyTimeoutMs: number;
  debug: boolean;
}

export type LifecycleState = 'idle' | 'starting' | 'running' | 'paused' | 'stopped';

export interface FoveaEngine {
  readonly contractVersion: string;
  readonly state: LifecycleState;
  /** True for the mock engine. */
  readonly simulated: boolean;

  /** Rejects with a CvError. */
  start(video: HTMLVideoElement, config?: Partial<CvConfig>): Promise<void>;
  /** Idempotent. */
  stop(): void;
  pause(): void;
  resume(): void;

  /** Each returns an unsubscribe function. Subscriptions survive stop() and start(). */
  onObservation(cb: (o: FrameObservation) => void): () => void;
  /** The only way to receive events. Key by event.id and replace on every update. */
  onEvent(cb: (u: CvEventUpdate) => void): () => void;
  /** Errors after start() resolved. Start-time errors reject start() instead. */
  onError(cb: (e: CvError) => void): () => void;
  onStateChange(cb: (s: LifecycleState) => void): () => void;

  getSummary(): SessionSummary;

  /* Speech pass-through. Speech itself stays outside the CV engine. */
  addTranscript(text: string, nowMs: number): Contradiction | null;
  onSpeechStart(nowMs: number, cadenceWpm: number | null): void;
  onSpeechEnd(nowMs: number): void;
  setSpeechCadence(wpm: number | null): void;

  /**
   * DEBUG / DEMO ONLY. Raises the signals so the real fusion and alert gate can fire.
   * Resulting events carry forced: true. Not an observation of the subject.
   */
  force(kind: GatedEventType, nowMs: number): void;
}
