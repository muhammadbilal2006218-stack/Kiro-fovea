// Test fakes for the real-engine facade. No camera, no MediaPipe, no network.
import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FrameLoopOptions, LoopStats } from '../capture/frameLoop';
import { DEFAULT_CONFIG } from '../fusion/config';
import { Engine, ZERO_SIGNALS, type AlertEvent, type AlertType, type EngineState, type StepInput } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { makeBaseline, sample } from '../demo/synthetic';
import type { Delegate } from '../tracking/modelLoader';
import type { TrackOutput } from '../tracking/tracker';
import type { EngineDeps, FusionLike, LandmarkerLike, TrackerLike } from './engine';

export class FakeTrack {
  readyState: 'live' | 'ended' = 'live';
  stopCalls = 0;
  enabled = true;
  private listeners = new Set<() => void>();
  stop() {
    this.stopCalls += 1;
  }
  addEventListener(_t: string, fn: () => void) {
    this.listeners.add(fn);
  }
  removeEventListener(_t: string, fn: () => void) {
    this.listeners.delete(fn);
  }
  listenerCount() {
    return this.listeners.size;
  }
  /** Simulate unplugging the camera. */
  end() {
    this.readyState = 'ended';
    for (const fn of [...this.listeners]) fn();
  }
}

export class FakeStream {
  readonly tracks = [new FakeTrack()];
  getVideoTracks() {
    return this.tracks;
  }
  getTracks() {
    return this.tracks;
  }
}

export function fakeVideo(ready = true): { video: HTMLVideoElement; stream: FakeStream; setReady: (r: boolean) => void } {
  const stream = new FakeStream();
  const v = { readyState: ready ? 4 : 0, videoWidth: ready ? 640 : 0, videoHeight: 480, srcObject: stream };
  return {
    video: v as unknown as HTMLVideoElement,
    stream,
    setReady: (r) => {
      v.readyState = r ? 4 : 0;
      v.videoWidth = r ? 640 : 0;
    },
  };
}

/** Records every call to the pipeline, in order, across all fakes. */
export type CallLog = string[];

export class FakeLandmarker implements LandmarkerLike {
  closed = 0;
  throwOnDetect = false;
  constructor(private log: CallLog) {}
  detectForVideo(_frame: unknown, t: number): FaceLandmarkerResult {
    this.log.push(`detect:${t}`);
    if (this.throwOnDetect) throw new Error('detect failed');
    return { faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] } as unknown as FaceLandmarkerResult;
  }
  close() {
    this.closed += 1;
    this.log.push('close');
  }
}

export class FakeTracker implements TrackerLike {
  samples = [sample(0, 0, 0)];
  next: Partial<TrackOutput> = {};
  resets = 0;
  cadence: number | null | undefined;
  mirrored = false;
  constructor(private log: CallLog) {}
  update(_r: FaceLandmarkerResult, t: number, aspect: number): TrackOutput {
    this.log.push(`track:${t}:${aspect.toFixed(3)}`);
    return {
      status: 'tracking',
      sample: sample(t, 0, 0),
      landmarks: null,
      faceBoxes: [{ x: 0.3, y: 0.1, w: 0.4, h: 0.7 }],
      trackedIndex: 0,
      locked: false,
      baseline: makeBaseline(),
      calibration: 1,
      telemetry: { blinkRatePerMin: 15, gx: 0, gy: 0, saccades: 0, offScreenMs: 0 },
      ...this.next,
    };
  }
  reset() {
    this.resets += 1;
    this.log.push('tracker.reset');
  }
  getBaseline() {
    return makeBaseline();
  }
  setFrameMirrored(mirrored: boolean) {
    this.mirrored = mirrored;
    this.log.push(`tracker.mirrored:${mirrored}`);
  }
  setSpeechCadence(wpm: number | null) {
    this.cadence = wpm;
  }
}

export function alertOf(type: AlertType, tMs: number, id = 'ev-1'): AlertEvent {
  return {
    id,
    type,
    tMs,
    confidence: 81,
    signals: { ...ZERO_SIGNALS, rhythm: 0.9, fixation: 0.8 },
    contributions: emptyContributions(),
    transcript: '',
    contradiction: null,
    manual: false,
  };
}

export class FakeFusion implements FusionLike {
  resets = 0;
  inputs: StepInput[] = [];
  /** Alert to return on the next step only. */
  nextAlert: AlertEvent | null = null;
  aiActive = false;
  falseActive = false;
  calls: string[] = [];
  private blank: EngineState = new Engine(() => DEFAULT_CONFIG).getState();
  constructor(private log: CallLog) {}
  step(i: StepInput): EngineState {
    this.log.push(`step:${i.nowMs}`);
    this.inputs.push(i);
    const alert = this.nextAlert;
    this.nextAlert = null;
    return { ...this.blank, active: true, calibrating: false, aiActive: this.aiActive, falseActive: this.falseActive, smoothed: 80, alert };
  }
  reset() {
    this.resets += 1;
    this.log.push('fusion.reset');
  }
  addTranscript(text: string, nowMs: number) {
    this.calls.push(`transcript:${text}:${nowMs}`);
    return null;
  }
  onSpeechStart(nowMs: number, wpm: number | null) {
    this.calls.push(`speechStart:${nowMs}:${wpm}`);
  }
  onSpeechEnd(nowMs: number) {
    this.calls.push(`speechEnd:${nowMs}`);
  }
  force(type: AlertType, nowMs: number) {
    this.calls.push(`force:${type}:${nowMs}`);
  }
}

/** A frame loop driven by the test. */
export class ManualLoop {
  opts: FrameLoopOptions | null = null;
  starts = 0;
  stops = 0;
  start = (o: FrameLoopOptions) => {
    this.opts = o;
    this.starts += 1;
    return () => {
      this.stops += 1;
      this.opts = null;
    };
  };
  get running() {
    return this.opts !== null;
  }
  /** Deliver an unavailable-frame tick at clock value t. */
  unavailable(t: number) {
    if (!this.opts) throw new Error('loop not running');
    this.opts.onFrameUnavailable?.(t);
  }
  /** Deliver one frame at clock value t. */
  frame(t: number, stats?: LoopStats) {
    if (!this.opts) throw new Error('loop not running');
    if (stats) this.opts.onStats(stats);
    this.opts.process({} as HTMLCanvasElement, t);
  }
}

export interface Harness {
  deps: EngineDeps;
  log: CallLog;
  clock: { t: number };
  loop: ManualLoop;
  tracker: FakeTracker;
  fusion: FakeFusion;
  landmarkers: FakeLandmarker[];
  loadCalls: number[];
  /** Controls the next loadLandmarker call. */
  load: { fail: Error | null; delegate: Delegate; gate: Promise<void> | null };
  supported: { value: boolean };
}

export function harness(): Harness {
  const log: CallLog = [];
  const clock = { t: 1000 };
  const loop = new ManualLoop();
  const tracker = new FakeTracker(log);
  const fusion = new FakeFusion(log);
  const landmarkers: FakeLandmarker[] = [];
  const loadCalls: number[] = [];
  const load: Harness['load'] = { fail: null, delegate: 'GPU', gate: null };
  const supported = { value: true };
  const deps: EngineDeps = {
    now: () => clock.t,
    sleep: async (ms) => {
      clock.t += ms;
      await Promise.resolve();
    },
    loadLandmarker: async (n) => {
      loadCalls.push(n);
      log.push(`load:${n}`);
      if (load.gate) await load.gate;
      if (load.fail) throw load.fail;
      const lm = new FakeLandmarker(log);
      landmarkers.push(lm);
      return { landmarker: lm, delegate: load.delegate };
    },
    startFrameLoop: (o) => {
      log.push('loop.start');
      return loop.start(o);
    },
    createTracker: () => tracker,
    createFusion: () => fusion,
    watchStreamEnd: (stream, onEnd) => {
      let fired = false;
      const h = () => {
        if (!fired) {
          fired = true;
          onEnd();
        }
      };
      const tracks = stream.getVideoTracks() as unknown as FakeTrack[];
      tracks.forEach((t) => t.addEventListener('ended', h));
      return () => tracks.forEach((t) => t.removeEventListener('ended', h));
    },
    supported: () => supported.value,
  };
  return { deps, log, clock, loop, tracker, fusion, landmarkers, loadCalls, load, supported };
}

export const flush = () => new Promise((r) => setTimeout(r, 0));
