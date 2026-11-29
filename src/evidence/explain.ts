import type { SignalValues } from '../detectors/types';
import { ALERT_WHY, ALERT_WHY_HELD_AWAY, type AlertKind } from './labels';

export interface ExplainInput {
  type: 'AI_DETECTED' | 'FALSE';
  signals: SignalValues;
  contradiction: { earlier: string; later: string } | null;
  manual: boolean;
}

/**
 * A signal counts as active for the explanation when it is above this. The rhythm signal is the number of
 * line-reading cycles over the detector's full-score count, so it is above this only when at least one cycle
 * (a slow rightward drift ended by a fast return sweep) was actually seen.
 */
export const REASON_ACTIVE = 0.4;
const ON = REASON_ACTIVE;

const READING_LINE =
  'Gaze moved steadily from left to right and then swept quickly back, repeatedly, matching line-by-line reading behavior.';
const HELD_AWAY_LINE = 'Gaze was held away from the camera.';

/** True when the line-reading rhythm was actually present, so the reading wording is allowed. */
export function readingRhythmActive(signals: Pick<SignalValues, 'rhythm'>): boolean {
  return signals.rhythm > ON;
}

/**
 * The one-sentence reason spoken with an alert. The line-reading wording is used only when the rhythm signal was
 * active. A POSSIBLE AI READING flag without it says what is left: gaze held away from the camera.
 */
export function alertWhy(type: AlertKind, signals: Pick<SignalValues, 'rhythm'>): string {
  if (type === 'AI_DETECTED' && !readingRhythmActive(signals)) return ALERT_WHY_HELD_AWAY;
  return ALERT_WHY[type];
}

/** Plain-English reasons for an event. Wording stays descriptive, never accusatory. */
export function explain(e: ExplainInput): string[] {
  const s = e.signals;
  const out: string[] = [];

  if (e.type === 'AI_DETECTED') {
    if (readingRhythmActive(s)) {
      out.push(READING_LINE);
    } else if (s.fixation > ON || s.dwell > ON || s.eyeContact > ON) {
      // No reading rhythm, so do not describe one. Say only what the signals that are active support.
      out.push(HELD_AWAY_LINE);
    }
    if (s.fixation > ON) {
      out.push('Gaze rested on one region away from the camera for more than 2 seconds, which can resemble looking at a second screen.');
    }
    if (s.eyeContact > ON) {
      out.push("Eye contact with the screen dropped well below this person's own calibrated baseline.");
    }
    if (s.regularity > ON) {
      out.push('The timing between return sweeps was unusually regular, which can also occur during reading.');
    }
    if (s.dwell > ON) {
      out.push('Gaze stayed off-screen for an extended stretch.');
    }
  } else {
    if (e.contradiction) {
      out.push(
        `Two statements appear to conflict: "${e.contradiction.earlier}" and later "${e.contradiction.later}".`,
      );
    } else if (s.contradiction > ON) {
      out.push('A later statement appears to conflict with an earlier one.');
    }
    if (s.darting > ON) {
      out.push('Gaze darted rapidly between points without a reading rhythm, compared with this person\'s baseline movement.');
    }
    if (s.blink > ON) {
      out.push('Blink rate rose well above this person\'s calibrated baseline (more than 2 standard deviations).');
    }
    if (s.latency > ON) {
      out.push('There was a long pause before answering, relative to this person\'s speaking pace.');
    }
    if (s.dwell > ON || s.fixation > ON) {
      out.push('Gaze also moved away from the screen during this period.');
    }
  }

  if (out.length === 0) {
    out.push('Several weaker indicators combined to pass the alert threshold. See the signal contributions for details.');
  }
  if (e.manual) {
    out.push('This event was raised through a manual demo scenario, not from live signals alone.');
  }
  return out;
}
