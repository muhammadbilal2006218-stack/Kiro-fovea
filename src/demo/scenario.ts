// The bundled Demo Mode script. Pure data: no camera, no clock, no DOM.
import type { GazeSample } from '../detectors/types';
import { dartingSamples, readingSamples, steadySamples } from './synthetic';

export interface Scenario {
  samples: GazeSample[];
  /** Transcript lines, `at` in ms from scenario start. */
  lines: { at: number; text: string }[];
  calibrationMs: number;
  durationMs: number;
  phases: { at: number; label: string }[];
}

/**
 * About 60 seconds: calibration, normal answering, a reading episode (yellow, then red and
 * AI DETECTED), recovery, then a contradiction with gaze darting (FALSE), then the report.
 * The samples go through the real detectors, fusion and 75% gate.
 */
export function buildScenario(): Scenario {
  const samples = [
    ...steadySamples(0, 16000, { seed: 11 }),
    ...readingSamples(16000, 13000, { seed: 12 }),
    ...steadySamples(29000, 8000, { seed: 13 }),
    ...dartingSamples(37000, 10000, { seed: 14 }),
    ...steadySamples(47000, 13000, { seed: 15 }),
  ];
  return {
    samples,
    lines: [
      { at: 12000, text: 'I have 5 years of experience with Python.' },
      { at: 39000, text: 'I have 8 years of experience with Python.' },
    ],
    calibrationMs: 10000,
    durationMs: 60000,
    phases: [
      { at: 0, label: 'CALIBRATING BASELINE' },
      { at: 10000, label: 'SUBJECT ANSWERING NORMALLY' },
      { at: 16000, label: 'GAZE OFF-SCREEN: LINE-READING PATTERN' },
      { at: 29000, label: 'RECOVERY' },
      { at: 37000, label: 'CONTRADICTION AND GAZE DARTING' },
      { at: 47000, label: 'RECOVERY' },
      { at: 58000, label: 'ENDING SESSION AND BUILDING REPORT' },
    ],
  };
}

export function phaseAt(sc: Scenario, elapsedMs: number): string {
  let label = sc.phases[0].label;
  for (const p of sc.phases) if (elapsedMs >= p.at) label = p.label;
  return label;
}
