// Test helpers only. Not exported from src/cv/index.ts.
import { makeBaseline, sample } from '../demo/synthetic';
import type { TrackOutput } from '../tracking/tracker';
import { createMockEngine } from './mock';
import type { CvEventUpdate, FrameObservation, LifecycleState } from './types';

/** A tracked, calibrated TrackOutput with one face. Override any field. */
export function track(over: Partial<TrackOutput> = {}): TrackOutput {
  return {
    status: 'tracking',
    sample: sample(1500, 0, 0),
    landmarks: null,
    faceBoxes: [{ x: 0.3, y: 0.1, w: 0.4, h: 0.7 }],
    trackedIndex: 0,
    locked: false,
    baseline: makeBaseline(),
    calibration: 1,
    telemetry: { blinkRatePerMin: 16, gx: 0, gy: 0, saccades: 0, offScreenMs: 0 },
    ...over,
  };
}

export interface MockRun {
  observations: FrameObservation[];
  updates: CvEventUpdate[];
  states: LifecycleState[];
}

/** Plays the whole mock scenario with a fake clock. `stepMs` is the frame interval. */
export async function runFullMock(stepMs = 33): Promise<MockRun> {
  let clock = 1000;
  const m = createMockEngine({ now: () => clock, autoRun: false });
  const run: MockRun = { observations: [], updates: [], states: [] };
  m.onObservation((o) => run.observations.push(o));
  m.onEvent((u) => run.updates.push(u));
  m.onStateChange((s) => run.states.push(s));
  await m.start();
  for (; clock < 1000 + 61000 && m.state === 'running'; clock += stepMs) m.tick(clock);
  await new Promise((r) => setTimeout(r, 0));
  return run;
}
