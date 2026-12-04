import type { MonitoringConfigInput } from './config';
import type { CameraIssueKind } from './types';

/** What the interviewer chose on the Setup screen for the interview checks. Session state only. */
export interface InterviewChecks {
  /** Run the out-of-frame and possible-phone-use checks. */
  enabled: boolean;
  /** This interview allows notes, so the phone-use check is off. */
  notesMode: boolean;
  /** Also look for a phone-shaped object (optional, weak). */
  objectCheck: boolean;
  /** Save a small snapshot with each flagged moment. */
  snapshots: boolean;
  /** Optional label for the candidate. Kept on this device. */
  candidateId: string;
}

export const DEFAULT_CHECKS: InterviewChecks = { enabled: true, notesMode: false, objectCheck: false, snapshots: false, candidateId: '' };

/** The config overrides that follow from the Setup choices. */
export function configFor(c: InterviewChecks): MonitoringConfigInput {
  return { notesMode: c.notesMode, snapshots: { enabled: c.snapshots } };
}

const MAX_ID = 60;

/** The candidate ID as it is stored: trimmed, one line, no control characters, at most 60 characters, or null. */
export function cleanCandidateId(raw: string): string | null {
  const s = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_ID).trim();
  return s.length > 0 ? s : null;
}

/** A new session ID in the same form as the report's case ID: FOV-YYYYMMDD-XXXXXX. */
export function makeSessionId(date = new Date(), random: (n: number) => Uint8Array = defaultRandom): string {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  const hex = [...random(3)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `FOV-${ymd}-${hex}`;
}

function defaultRandom(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Which camera issue, if any, a failed start should log. A denied permission and a missing camera are camera
 * issues. A cancelled picker and an unsupported browser are the user's choice and are not logged. Anything that is
 * not a capture error comes from loading or starting the tracking model.
 */
export function cameraIssueFor(e: unknown): CameraIssueKind | null {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    if (code === 'denied') return 'permission_denied';
    if (code === 'no-device' || code === 'constraints' || code === 'unreadable' || code === 'aborted' || code === 'no-frames' || code === 'ended') {
      return 'camera_disconnected';
    }
    return null;
  }
  return 'model_load_failed';
}
