// User-facing wording shared by the UI and the PDF. Pure strings, no DOM, so both can import it.
// The alert type values ('AI_DETECTED', 'FALSE') are code identifiers and stay as they are.
// Only these labels are shown to people, and they stay hedged: indicators for a human reviewer.

export type AlertKind = 'AI_DETECTED' | 'FALSE';

/** Short label for a flag: stamp, alert text, event lists, PDF headings and photo footers. */
export const ALERT_LABEL: Record<AlertKind, string> = {
  AI_DETECTED: 'POSSIBLE AI READING',
  FALSE: 'POSSIBLE INCONSISTENCY',
};

/** One-sentence reason spoken with the alert (aria-live). */
export const ALERT_WHY: Record<AlertKind, string> = {
  AI_DETECTED: 'Gaze pattern resembles line-by-line reading. Indicator for human review.',
  FALSE: 'A possible inconsistency coincided with unusual gaze signals. Indicator for human review.',
};

/**
 * Spoken reason for a POSSIBLE AI READING flag when the line-reading rhythm was NOT active at that moment.
 * Use `alertWhy()` in explain.ts to choose between this and ALERT_WHY.
 */
export const ALERT_WHY_HELD_AWAY = 'Gaze was held away from the camera. Indicator for human review.';

/** Heading for the contradiction box. */
export const INCONSISTENCY_HEADING = 'POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW)';

/** Privacy sentences. Keep them identical wherever they appear (landing, setup, in-app note, README, PDF). */
export const PRIVACY_LOCAL = 'Video and eye-tracking analysis run entirely in your browser. Nothing is uploaded.';
export const PRIVACY_SPEECH =
  'Speech analysis is optional and off by default. If you enable it, Chrome and Edge may send microphone audio to their own speech service for transcription.';
export const PRIVACY_SPEECH_ON =
  'Because speech analysis is enabled, Chrome and Edge may send microphone audio to their own speech service for transcription.';
export const PRIVACY_STORAGE =
  'Photos, eye images, transcript excerpts and reports are stored on this device only, and are removed by Wipe session data.';

/** Shown next to the speech checkbox. */
export const SPEECH_LANGUAGE_NOTE = 'Recognition uses your browser language.';
