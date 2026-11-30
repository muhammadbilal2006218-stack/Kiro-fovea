import type { SignalValues } from '../detectors/types';
import { DEFAULT_CONFIG } from '../fusion/config';
import { ALERT_WHY, ALERT_WHY_HELD_AWAY, type AlertKind } from './labels';

export interface ExplainInput {
  type: 'AI_DETECTED' | 'FALSE';
  signals: SignalValues;
  contradiction: { earlier: string; later: string } | null;
  manual: boolean;
}

/** Which signal a reason line comes from. 'manual' marks the note about a keyboard scenario. */
export type ReasonSignal = keyof SignalValues | 'heldAway' | 'other' | 'manual';

/** One plain-English reason, tagged with the signal behind it and how strong that signal was (0..1). */
export interface Reason {
  signal: ReasonSignal;
  weight: number;
  text: string;
}

/**
 * A signal counts as active for the explanation when it is above this. The rhythm signal is the number of
 * line-reading cycles over the detector's full-score count, so it is above this only when at least one cycle
 * (a slow drift in one direction ended by a fast return sweep) was actually seen.
 */
export const REASON_ACTIVE = 0.4;
const ON = REASON_ACTIVE;

/** Cycles that give the rhythm signal its full score. Read from the detector config, not copied. */
const READING_FULL_CYCLES = DEFAULT_CONFIG.reading.fullCycles;

const HELD_AWAY_LINE = 'Gaze was held away from the camera.';

/**
 * How many line-reading cycles the rhythm value stands for. The detector scores rhythm as cycles / fullCycles
 * (capped at 1), so the count is recovered from it. At the cap it means "at least fullCycles". Returns 0 for no
 * rhythm, and at least 1 for any positive rhythm.
 */
export function readingCycles(rhythm: number, fullCycles: number = READING_FULL_CYCLES): number {
  if (!(rhythm > 0)) return 0;
  return Math.max(1, Math.round(Math.min(1, rhythm) * fullCycles));
}

/**
 * The line-reading sentence. It does not say which way the gaze moved, because that depends on the camera and
 * mirroring convention (see .kiro/steering/gaze-convention.md). It says "at least once" for one cycle and
 * "at least N times" for more, never "repeatedly" for a single cycle.
 */
export function readingSentence(rhythm: number): string {
  const n = readingCycles(rhythm);
  if (n <= 1) {
    return 'Gaze drifted slowly in one direction and then swept quickly back, at least once, which can resemble reading a line of text.';
  }
  return `Gaze drifted slowly in one direction and then swept quickly back, at least ${n} times, which can resemble line-by-line reading.`;
}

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

/**
 * Plain-English reasons for an event, each tagged with its signal and strength, in a fixed order that also
 * serves as the tie-break for `primaryReason`. Wording stays descriptive, never accusatory.
 */
export function explainReasons(e: ExplainInput): Reason[] {
  const s = e.signals;
  const out: Reason[] = [];
  const add = (signal: ReasonSignal, weight: number, text: string) => out.push({ signal, weight, text });

  if (e.type === 'AI_DETECTED') {
    if (readingRhythmActive(s)) {
      add('rhythm', s.rhythm, readingSentence(s.rhythm));
    } else if (s.fixation > ON || s.dwell > ON || s.eyeContact > ON) {
      // No reading rhythm, so do not describe one. Say only what the signals that are active support.
      add('heldAway', Math.max(s.fixation, s.dwell, s.eyeContact), HELD_AWAY_LINE);
    }
    if (s.fixation > ON) {
      add(
        'fixation',
        s.fixation,
        'Gaze rested on one region away from the camera for more than 2 seconds, which can resemble looking at a second screen.',
      );
    }
    if (s.eyeContact > ON) {
      add('eyeContact', s.eyeContact, "Eye contact with the screen dropped well below this person's own calibrated baseline.");
    }
    if (s.regularity > ON) {
      add('regularity', s.regularity, 'The timing between return sweeps was unusually regular, which can also occur during reading.');
    }
    if (s.dwell > ON) {
      add('dwell', s.dwell, 'Gaze stayed off-screen for an extended stretch.');
    }
  } else {
    if (e.contradiction) {
      add(
        'contradiction',
        Math.max(s.contradiction, 1),
        `Two statements appear to conflict: "${e.contradiction.earlier}" and later "${e.contradiction.later}".`,
      );
    } else if (s.contradiction > ON) {
      add('contradiction', s.contradiction, 'A later statement appears to conflict with an earlier one.');
    }
    if (s.darting > ON) {
      add('darting', s.darting, "Gaze darted rapidly between points without a reading rhythm, compared with this person's baseline movement.");
    }
    if (s.blink > ON) {
      add('blink', s.blink, "Blink rate rose well above this person's calibrated baseline (more than 2 standard deviations).");
    }
    if (s.latency > ON) {
      add('latency', s.latency, "There was a long pause before answering, relative to this person's speaking pace.");
    }
    if (s.dwell > ON || s.fixation > ON) {
      add('dwell', Math.max(s.dwell, s.fixation), 'Gaze also moved away from the screen during this period.');
    }
  }

  if (out.length === 0) {
    add('other', 0, 'Several weaker indicators combined to pass the alert threshold. See the signal contributions for details.');
  }
  if (e.manual) {
    add('manual', -1, 'This event was raised through a manual demo scenario, not from live signals alone.');
  }
  return out;
}

/** Plain-English reasons for an event. */
export function explain(e: ExplainInput): string[] {
  return explainReasons(e).map((r) => r.text);
}

/**
 * The single most relevant reason, for a short caption: the line behind the strongest signal. Ties go to the
 * earlier line in `explainReasons`. The note about a manual scenario is never chosen over a real reason.
 */
export function primaryReason(e: ExplainInput): string {
  const reasons = explainReasons(e);
  let best = reasons[0];
  for (const r of reasons) if (r.weight > best.weight) best = r;
  return best.text;
}
