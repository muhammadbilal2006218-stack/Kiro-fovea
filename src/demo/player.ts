import { DEFAULT_OFFSCREEN, currentOffScreenMs } from '../detectors/dwell';
import type { Baseline, GazeSample } from '../detectors/types';
import type { AlertEvent, Engine, EngineState } from '../fusion/engine';
import { accumulate, finalizeBaseline, initBaselineAcc, isComplete, progress, type BaselineAcc } from '../tracking/baseline';
import { initSaccades, stepSaccade, type SaccadeState } from '../tracking/saccades';
import type { TrackOutput } from '../tracking/tracker';
import { faceLandmarks } from './synthFace';
import { phaseAt, type Scenario } from './scenario';

export interface AdvanceResult {
  alerts: AlertEvent[];
  /** Latest output for the UI, or null if no sample was due. */
  track: TrackOutput | null;
  engine: EngineState | null;
  /** Timestamp (shifted into the caller's clock) of the last processed sample. */
  t: number;
  phase: string;
  progress: number;
  done: boolean;
}

const BUFFER = 900;

/**
 * Plays a scenario through the real Engine. `base` is the caller's clock value at scenario start,
 * so sample times line up with performance.now() (and with manual key-forced scenarios).
 */
export class DemoPlayer {
  readonly buffer: GazeSample[] = [];
  private idx = 0;
  private lineIdx = 0;
  private acc: BaselineAcc = initBaselineAcc();
  private baseline: Baseline | null = null;
  private sacc: SaccadeState = initSaccades();
  private prev: GazeSample | null = null;
  private blinkTimes: number[] = [];

  constructor(
    private sc: Scenario,
    private engine: Engine,
    readonly base: number,
    private onTranscript: (text: string, t: number) => void = () => {},
  ) {}

  get durationMs(): number {
    return this.sc.durationMs;
  }

  advance(now: number): AdvanceResult {
    const elapsed = now - this.base;
    const alerts: AlertEvent[] = [];
    let last: GazeSample | null = null;
    let state: EngineState | null = null;

    while (this.idx < this.sc.samples.length && this.sc.samples[this.idx].t <= elapsed) {
      const raw = this.sc.samples[this.idx++];
      const s: GazeSample = { ...raw, t: raw.t + this.base };
      this.buffer.push(s);
      if (this.buffer.length > BUFFER) this.buffer.shift();

      this.sacc = stepSaccade(this.sacc, this.prev, s);
      this.prev = s;
      if (s.blink) {
        this.blinkTimes.push(s.t);
        this.blinkTimes = this.blinkTimes.filter((x) => s.t - x <= 60000);
      }

      if (!this.baseline) {
        this.acc = accumulate(this.acc, s);
        if (isComplete(this.acc, s.t)) this.baseline = finalizeBaseline(this.acc, null);
      }

      while (this.lineIdx < this.sc.lines.length && this.sc.lines[this.lineIdx].at <= raw.t) {
        const line = this.sc.lines[this.lineIdx++];
        this.engine.addTranscript(line.text, s.t);
        this.onTranscript(line.text, s.t);
      }

      state = this.engine.step({
        nowMs: s.t,
        samples: this.buffer,
        baseline: this.baseline,
        status: this.baseline ? 'tracking' : 'calibrating',
      });
      if (state.alert) alerts.push(state.alert);
      last = s;
    }

    const done = elapsed >= this.sc.durationMs;
    const phase = phaseAt(this.sc, Math.max(0, elapsed));
    const prog = Math.min(1, Math.max(0, elapsed / this.sc.durationMs));
    if (!last || !state) return { alerts, track: null, engine: null, t: now, phase, progress: prog, done };

    const spanMin = Math.max(10000, Math.min(60000, last.t - this.base)) / 60000;
    const track: TrackOutput = {
      status: this.baseline ? 'tracking' : 'calibrating',
      sample: last,
      landmarks: faceLandmarks(last),
      faceBoxes: [{ x: 0.28, y: 0.14, w: 0.44, h: 0.72 }],
      trackedIndex: 0,
      locked: false,
      baseline: this.baseline,
      calibration: this.baseline ? 1 : progress(this.acc, last.t),
      telemetry: {
        blinkRatePerMin: this.blinkTimes.length / spanMin,
        gx: last.gx,
        gy: last.gy,
        saccades: this.sacc.count,
        offScreenMs: currentOffScreenMs(this.buffer, this.baseline, DEFAULT_OFFSCREEN),
      },
    };
    return { alerts, track, engine: state, t: last.t, phase, progress: prog, done };
  }
}
