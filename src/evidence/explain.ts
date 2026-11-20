import type { SignalValues } from '../detectors/types';

export interface ExplainInput {
  type: 'AI_DETECTED' | 'FALSE';
  signals: SignalValues;
  contradiction: { earlier: string; later: string } | null;
  manual: boolean;
}

const ON = 0.4;

/** Plain-English reasons for an event. Wording stays descriptive, never accusatory. */
export function explain(e: ExplainInput): string[] {
  const s = e.signals;
  const out: string[] = [];

  if (e.type === 'AI_DETECTED') {
    if (s.rhythm > ON) {
      out.push(
        'Gaze moved steadily from left to right and then swept quickly back, repeatedly, matching line-by-line reading behavior.',
      );
    }
    if (s.fixation > ON) {
      out.push('Gaze rested on one region away from the camera for more than 2 seconds, as if looking at a second screen.');
    }
    if (s.eyeContact > ON) {
      out.push("Eye contact with the screen dropped well below this person's own calibrated baseline.");
    }
    if (s.regularity > ON) {
      out.push('The timing between return sweeps was unusually regular, which is typical of reading and uncommon in free recall.');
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
