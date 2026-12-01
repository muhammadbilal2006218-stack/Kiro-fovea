import type { CameraIssueKind, Incident, IncidentType, SignalStrength } from './types';

export const MONITORING_CONSENT_TITLE = 'INTERVIEW CHECKS';

/** Shown on the Setup screen before monitoring starts. It lists exactly what is checked and what is saved. */
export const MONITORING_CONSENT: string[] = [
  'While the interview runs, Fovea checks whether your face is in the camera view, where you are looking and how your head is turned, and, only if the interviewer ticked it, whether a phone-shaped object appears in the picture.',
  'All of it runs on this computer, in this browser. No video or audio is uploaded, and none is recorded for these checks.',
  'What is saved on this device: a short record of each flagged moment (the time, the type and a plain-English reason), and a small low-resolution picture of that moment only if the interviewer ticked that option. Wipe session data deletes all of it.',
  'The checks can be wrong. A flagged moment is only a prompt for a person to look. It never ends, fails or rejects an interview.',
];

export const MONITORING_FALSE_POSITIVE_NOTE = 'Common reasons for a false alert are listed in docs/FALSE_POSITIVES.md.';
/** Shown to the candidate. It never accuses and never blocks. */
export const OUT_OF_FRAME_BANNER = "We can't see you. Please return to the camera view.";

export const INCIDENT_LABEL: Record<IncidentType, string> = {
  out_of_frame: 'OUT OF FRAME',
  possible_phone_use: 'POSSIBLE PHONE USE',
  camera_issue: 'CAMERA ISSUE',
};

/** Short, plain wording for each camera or model problem. The text tells the person what to do. */
export const CAMERA_ISSUE_TEXT: Record<CameraIssueKind, { title: string; message: string; log: string }> = {
  permission_denied: {
    title: 'CAMERA ACCESS DENIED',
    message: 'The browser did not allow camera access. Allow the camera for this site, then press Start.',
    log: 'Camera access was denied, so no checks could run.',
  },
  camera_disconnected: {
    title: 'CAMERA DISCONNECTED',
    message: 'The camera stopped sending pictures. Check the cable or the other app using it, then reselect the camera.',
    log: 'The camera signal ended, so the checks stopped.',
  },
  track_paused: {
    title: 'CAMERA PAUSED',
    message: 'The camera is paused or covered by a privacy shutter. The checks resume when pictures return.',
    log: 'The camera stopped delivering pictures (the track was muted), so the checks were suspended.',
  },
  model_load_failed: {
    title: 'TRACKING MODEL NOT LOADED',
    message: 'The face tracking files could not be loaded. Reload the page and try again.',
    log: 'The face tracking model could not be loaded, so no checks could run.',
  },
  object_detector_failed: {
    title: 'PHONE-OBJECT CHECK UNAVAILABLE',
    message: 'The phone-shaped object check could not start. The other checks carry on without it.',
    log: 'The optional object detector could not load or run, so the object signal was not used.',
  },
  video_unusable: {
    title: 'VIDEO UNUSABLE',
    message: 'The picture is too dark or too blurry to check. Out-of-frame and phone-use checks are on hold.',
    log: 'The picture was too dark or too blurry, so the checks were on hold.',
  },
};

const seconds = (ms: number) => Math.max(1, Math.round(ms / 1000));

export function outOfFrameReason(durationMs: number): string {
  return (
    `The candidate was not visible in the camera frame for about ${seconds(durationMs)} seconds. ` +
    'People step out of view for ordinary reasons, such as a drink, a document or a low camera. For human review.'
  );
}

export type Spot = 'down' | 'left' | 'right';

const SPOT_TEXT: Record<Spot, string> = {
  down: 'a spot below the camera',
  left: "a spot to the subject's left, beside the laptop",
  right: "a spot to the subject's right, beside the laptop",
};

/** Hedged wording. It describes a pattern, not what the candidate did. */
export function phoneUseReason(spot: Spot | null, repeats: number): string {
  const where = spot ? SPOT_TEXT[spot] : 'one spot away from the screen';
  return (
    `Possible phone use: pattern consistent with reading from a screen near ${where}. ` +
    `The gaze returned to the same place for several seconds at a time, ${repeats} times within a few minutes, ` +
    'together with a matching head position. Notes, a second monitor, glasses glare or a low camera can look the same. ' +
    'For human review.'
  );
}

export function cameraIssueReason(kind: CameraIssueKind): string {
  return CAMERA_ISSUE_TEXT[kind].log;
}

/** The counter text, for example "2/5". */
export function warningsText(warnings: number, max: number): string {
  return `${Math.min(warnings, max)}/${max}`;
}

/** Plain-English strength words for a list of signals, for the report and the panel. */
export function signalWords(signals: SignalStrength[]): string {
  if (signals.length === 0) return 'none';
  return signals.map((s) => `${s.name} ${Math.round(s.strength * 100)}%`).join(', ');
}

export function incidentTitle(i: Pick<Incident, 'type' | 'detail'>): string {
  if (i.type === 'camera_issue' && i.detail) return CAMERA_ISSUE_TEXT[i.detail].title;
  return INCIDENT_LABEL[i.type];
}
