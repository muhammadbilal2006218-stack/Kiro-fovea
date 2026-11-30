// Shared types for the interview monitoring checks. Types only: nothing here runs.

export type IncidentType = 'out_of_frame' | 'possible_phone_use' | 'camera_issue';

/** What went wrong with the camera or a model. Logged as a `camera_issue` incident, never as a warning. */
export type CameraIssueKind =
  | 'permission_denied'
  | 'camera_disconnected'
  | 'track_paused'
  | 'model_load_failed'
  | 'object_detector_failed'
  | 'video_unusable';

/** One piece of evidence behind an incident, 0 to 1. Names such as `gaze` or `gaze.repeat`. */
export interface SignalStrength {
  name: string;
  strength: number;
}

export type ReviewState = 'none' | 'no_concern';

/** One logged moment for the human reviewer. It is never a verdict. */
export interface Incident {
  id: string;
  /** Optional, typed by the interviewer at Setup. Kept on this device. */
  candidateId: string | null;
  sessionId: string;
  type: IncidentType;
  /** Session milliseconds. */
  startMs: number;
  /** Null while the incident is still open. */
  endMs: number | null;
  durationMs: number;
  signals: SignalStrength[];
  /** Plain-English, hedged. */
  reason: string;
  /** Only for `camera_issue`. */
  detail?: CameraIssueKind;
  /** Only for `out_of_frame`: which warning this was (1 for the first). */
  warning?: number;
  /** Only for `possible_phone_use`: how many qualifying episodes made up the incident. */
  repeats?: number;
  reviewed: ReviewState;
  reviewedAtMs?: number;
  /** Small JPEG taken when the incident opened, or null/absent. Stays on this device. */
  snapshot?: Blob | null;
  snapshotSize?: [number, number] | null;
}

/** A face box in normalized frame coordinates. It can extend past 0..1 when a face is partly out of frame. */
export interface FaceBoxLike {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the live indicator shows. */
export type MonitorStatus = 'off' | 'suspended' | 'calibrating' | 'ok' | 'out_of_frame';
export type PhoneStatus = 'off' | 'notes_mode' | 'watching' | 'building' | 'flagged';

export interface MonitorState {
  status: MonitorStatus;
  /** Why checks are suspended, when `status` is `suspended`. */
  suspendedBy: 'hidden' | 'paused' | 'video' | null;
  phone: PhoneStatus;
  /** Warnings so far, for example 2 of `maxWarnings`. Never ends the interview. */
  warnings: number;
  maxWarnings: number;
  /** True from the alert until the face returns. */
  bannerVisible: boolean;
  /** How long the face has been missing right now, in ms (0 when present). */
  absenceMs: number;
  /** Latest combined phone-use score and its signals, 0 to 1. For the debug view only. */
  phoneScore: number;
  signals: SignalStrength[];
}

export type MonitorEvent =
  | { kind: 'incident_opened'; incident: Incident }
  | { kind: 'incident_closed'; incident: Incident }
  | { kind: 'out_of_frame_alert'; warnings: number; tMs: number };
