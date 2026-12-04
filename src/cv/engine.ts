import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import type { FrameLoopOptions, LoopStats } from '../capture/frameLoop';
import { CaptureError } from '../capture/sources';
import type { Engine } from '../fusion/engine';
import type { Delegate } from '../tracking/modelLoader';
import type { Tracker } from '../tracking/tracker';
import { alertTypeOf } from './adapt/alertMap';
import { cvError, isCvError, mapCaptureError } from './errors';
import { createTopic } from './hub';
import { CvPipeline } from './pipeline';
import type { CvUiEngine, UiFrame } from './uiOnly';
import {
  CONTRACT_VERSION,
  type CvConfig,
  type CvError,
  type CvErrorCode,
  type CvEventUpdate,
  type FrameObservation,
  type GatedEventType,
  type LifecycleState,
} from './types';

/** The parts of FaceLandmarker the facade uses. */
export type LandmarkerLike = Pick<FaceLandmarker, 'detectForVideo' | 'close'>;
/** The parts of Tracker the facade uses. */
export type TrackerLike = Pick<Tracker, 'update' | 'reset' | 'getBaseline' | 'setFrameMirrored' | 'setSpeechCadence' | 'samples'>;
/** The parts of the fusion Engine the facade uses. */
export type FusionLike = Pick<
  Engine,
  'step' | 'reset' | 'addTranscript' | 'onSpeechStart' | 'onSpeechEnd' | 'force'
>;

/** Everything outside the facade that it touches. Injected so tests need no camera or model. */
export interface EngineDeps {
  /** The one clock. performance.now() in production. */
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  loadLandmarker: (numFaces: number) => Promise<{ landmarker: LandmarkerLike; delegate: Delegate }>;
  startFrameLoop: (o: FrameLoopOptions) => () => void;
  createTracker: () => TrackerLike;
  createFusion: () => FusionLike;
  /** Calls onEnd once when a video track ends. Must only listen, never stop tracks. */
  watchStreamEnd: (stream: MediaStream, onEnd: () => void) => () => void;
  supported: () => boolean;
}

export const CONFIG_DEFAULTS = {
  frameMirrored: false,
  numFaces: 2,
  videoReadyTimeoutMs: 5000,
  debug: false,
} as const;

/** Consecutive frame exceptions before the session pauses with processing_failed. */
export const MAX_FRAME_FAILURES = 30;
const READY_POLL_MS = 50;

const isStream = (s: unknown): s is MediaStream =>
  typeof s === 'object' && s !== null && typeof (s as MediaStream).getVideoTracks === 'function';

const videoReady = (v: HTMLVideoElement): boolean => v.readyState >= 2 && v.videoWidth > 0;

/** True when the video element is fed by a stream whose video tracks have all ended. */
function streamDead(v: HTMLVideoElement): boolean {
  const s = v.srcObject;
  if (!isStream(s)) return false;
  const tracks = s.getVideoTracks();
  return tracks.length > 0 && tracks.every((t) => t.readyState === 'ended');
}

/**
 * The CV engine facade over the real pipeline.
 * Frame order (same as App.tsx): detectForVideo -> Tracker.update -> Engine.step -> adapters.
 * The facade never stops, mutes or replaces the caller's MediaStream tracks.
 */
export function createEngineWith(deps: EngineDeps): CvUiEngine {
  const observations = createTopic<FrameObservation>();
  const events = createTopic<CvEventUpdate>();
  const errors = createTopic<CvError>();
  const states = createTopic<LifecycleState>();
  const frames = createTopic<UiFrame>();

  const tracker = deps.createTracker();
  const fusion = deps.createFusion();

  let state: LifecycleState = 'idle';
  let pipeline = new CvPipeline({ originMs: deps.now(), simulated: false });
  /** Bumped by every start() and by stop(). A start that sees a different value was aborted. */
  let run = 0;
  let video: HTMLVideoElement | null = null;
  let landmarker: LandmarkerLike | null = null;
  let delegate: Delegate | null = null;
  let stopLoop: (() => void) | null = null;
  let unwatch: (() => void) | null = null;
  let loop: LoopStats | null = null;
  let lastTrack: ReturnType<TrackerLike['update']> | null = null;
  let failures = 0;
  let deviceLost = false;
  let lostWhileStarting = false;
  let restarting = false;
  let readyTimeoutMs: number = CONFIG_DEFAULTS.videoReadyTimeoutMs;
  let frameMirrored: boolean = CONFIG_DEFAULTS.frameMirrored;
  let debug = false;

  const log = (...a: unknown[]) => {
    if (debug) console.debug('[cv]', ...a);
  };
  const setState = (s: LifecycleState) => {
    if (s === state) return;
    log('state', state, '->', s);
    state = s;
    states.emit(s);
  };
  const emitError = (code: CvErrorCode, message: string, recoverable: boolean) =>
    errors.emit(cvError(code, message, recoverable));
  const closeEvents = () => {
    for (const u of pipeline.closeOpenEvents(deps.now())) events.emit(u);
  };
  const endLoop = () => {
    stopLoop?.();
    stopLoop = null;
  };
  const endWatch = () => {
    unwatch?.();
    unwatch = null;
  };
  const closeLandmarker = (lm: LandmarkerLike | null) => {
    try {
      lm?.close();
    } catch (e) {
      log('landmarker close failed', e);
    }
  };

  /** Pause: stop frames, end ongoing events, keep the model and the baseline. */
  const pauseInternal = () => {
    endLoop();
    closeEvents();
    pipeline.markGap();
    setState('paused');
  };

  const processFrame = (frame: HTMLCanvasElement, t: number) => {
    const v = video;
    const lm = landmarker;
    if (!v || !lm) return;
    try {
      const result = lm.detectForVideo(frame, t);
      const out = tracker.update(result, t, v.videoWidth / v.videoHeight);
      lastTrack = out;
      const es = fusion.step({
        nowMs: t,
        samples: tracker.samples,
        baseline: out.baseline,
        status: out.status,
      });
      const alerts = es.alert ? [es.alert] : [];
      const r = pipeline.push({ track: out, engine: es, alerts, clockMs: t, loop, delegate });
      failures = 0;
      for (const u of r.updates) events.emit(u);
      observations.emit(r.observation);
      frames.emit({ track: out, engine: es, alert: es.alert });
    } catch (e) {
      failures += 1;
      if (failures === 1) console.error('cv frame processing failed', e);
      if (failures >= MAX_FRAME_FAILURES && state === 'running') {
        pauseInternal();
        emitError('processing_failed', 'Frame processing failed repeatedly. Analysis is paused.', true);
      }
    }
  };

  const processUnavailable = (t: number) => {
    if (!lastTrack) return;
    const out = { ...lastTrack, status: 'no-subject' as const, sample: null };
    lastTrack = out;
    const es = fusion.step({ nowMs: t, samples: tracker.samples, baseline: tracker.getBaseline(), status: 'no-subject' });
    const r = pipeline.push({ track: out, engine: es, alerts: [], clockMs: t, loop, delegate });
    for (const u of r.updates) events.emit(u);
    observations.emit(r.observation);
    frames.emit({ track: out, engine: es, alert: null });
  };

  const startLoop = () => {
    const v = video as HTMLVideoElement;
    stopLoop = deps.startFrameLoop({
      video: v,
      onStats: (s) => {
        loop = s;
      },
      onFrameUnavailable: processUnavailable,
      process: processFrame,
    });
  };

  const onDeviceLost = () => {
    deviceLost = true;
    if (state === 'starting') {
      lostWhileStarting = true;
      return;
    }
    if (state === 'running') pauseInternal();
    if (state === 'paused') {
      emitError('device_lost', 'The camera or shared window stopped. Call start() with a live video to continue.', true);
    }
  };

  const watchEnd = () => {
    endWatch();
    const s = video?.srcObject;
    if (isStream(s)) unwatch = deps.watchStreamEnd(s, onDeviceLost);
  };

  const aborted = () => cvError('start_aborted', 'stop() was called while start() was in progress.', true);

  async function waitForVideo(v: HTMLVideoElement, timeoutMs: number, token: number): Promise<void> {
    const t0 = deps.now();
    while (!videoReady(v)) {
      if (token !== run) throw aborted();
      if (deps.now() - t0 >= timeoutMs) {
        throw cvError('source_not_ready', 'The video has no frames yet. Start playback, then retry.', true);
      }
      await deps.sleep(READY_POLL_MS);
    }
    if (token !== run) throw aborted();
    if (streamDead(v)) throw cvError('device_lost', 'The camera or shared window has already stopped.', true);
  }

  /** start() while paused: continue the same session, possibly on a new stream. */
  async function restart(v: HTMLVideoElement, mirrored: boolean): Promise<void> {
    const token = ++run;
    await waitForVideo(v, readyTimeoutMs, token);
    video = v;
    watchEnd();
    // Same reset App.tsx performs on resume: drop live state from before the break.
    frameMirrored = mirrored;
    tracker.setFrameMirrored(frameMirrored);
    fusion.reset();
    tracker.samples.length = 0;
    lastTrack = null;
    pipeline.markGap();
    failures = 0;
    deviceLost = false;
    loop = null;
    startLoop();
    setState('running');
  }

  const api: CvUiEngine = {
    contractVersion: CONTRACT_VERSION,
    get state() {
      return state;
    },
    simulated: false,

    async start(v: HTMLVideoElement, config?: Partial<CvConfig>): Promise<void> {
      if (state === 'starting' || state === 'running') {
        throw cvError('invalid_state', `start() called while ${state}.`, true);
      }
      if (state === 'paused') {
        if (restarting) throw cvError('invalid_state', 'start() is already resuming the session.', true);
        restarting = true;
        try {
          await restart(v, config?.frameMirrored ?? frameMirrored);
        } catch (e) {
          throw isCvError(e) ? e : mapCaptureError(e);
        } finally {
          restarting = false;
        }
        return;
      }
      if (!deps.supported()) {
        throw cvError('unsupported_browser', 'WebAssembly is not available in this browser.', false);
      }

      const cfg = { ...CONFIG_DEFAULTS, ...config };
      debug = cfg.debug;
      readyTimeoutMs = cfg.videoReadyTimeoutMs;
      frameMirrored = cfg.frameMirrored;
      const before = state;
      const token = ++run;
      video = v;
      lostWhileStarting = false;
      deviceLost = false;
      setState('starting');

      let loaded: { landmarker: LandmarkerLike; delegate: Delegate } | null = null;
      try {
        await waitForVideo(v, cfg.videoReadyTimeoutMs, token);
        watchEnd();

        try {
          loaded = await deps.loadLandmarker(cfg.numFaces);
        } catch (e) {
          if (token !== run) throw aborted();
          throw cvError('model_load_failed', e instanceof Error ? e.message : 'The tracking model failed to load.', false);
        }
        if (token !== run) throw aborted();
        if (lostWhileStarting) throw cvError('device_lost', 'The camera or shared window stopped during start.', true);

        landmarker = loaded.landmarker;
        delegate = loaded.delegate;
        // Same order as App.tsx: model ready -> configure/reset tracker and engine -> start the frame loop.
        tracker.setFrameMirrored(frameMirrored);
        tracker.reset();
        lastTrack = null;
        fusion.reset();
        pipeline = new CvPipeline({ originMs: config?.originMs ?? deps.now(), simulated: false });
        failures = 0;
        loop = null;
        startLoop();
        setState('running');
      } catch (e) {
        const aborted_ = token !== run;
        if (loaded && landmarker !== loaded.landmarker) closeLandmarker(loaded.landmarker);
        if (!aborted_) {
          endWatch();
          video = null;
          setState(before);
        }
        if (isCvError(e)) throw e;
        if (e instanceof CaptureError) throw mapCaptureError(e);
        throw cvError('processing_failed', e instanceof Error ? e.message : 'Start failed.', true);
      }
    },

    stop() {
      if (state === 'idle' || state === 'stopped') return;
      run += 1;
      endLoop();
      endWatch();
      closeEvents();
      closeLandmarker(landmarker);
      landmarker = null;
      delegate = null;
      video = null;
      lastTrack = null;
      setState('stopped');
    },

    pause() {
      if (state !== 'running') return;
      pauseInternal();
    },

    resume() {
      if (state !== 'paused') return;
      const v = video;
      if (!v || deviceLost || streamDead(v)) {
        emitError('device_lost', 'The camera or shared window stopped. Call start() with a live video to continue.', true);
        return;
      }
      fusion.reset();
      tracker.samples.length = 0;
      pipeline.markGap();
      failures = 0;
      loop = null;
      startLoop();
      setState('running');
    },

    onObservation: (cb) => observations.subscribe(cb),
    onEvent: (cb) => events.subscribe(cb),
    onError: (cb) => errors.subscribe(cb),
    onStateChange: (cb) => states.subscribe(cb),
    onFrame: (cb) => frames.subscribe(cb),

    getSummary: () => pipeline.getSummary(),

    addTranscript: (text, nowMs) => fusion.addTranscript(text, nowMs),
    onSpeechStart: (nowMs, cadenceWpm) => fusion.onSpeechStart(nowMs, cadenceWpm),
    onSpeechEnd: (nowMs) => fusion.onSpeechEnd(nowMs),
    setSpeechCadence: (wpm) => tracker.setSpeechCadence(wpm),
    force: (kind: GatedEventType, nowMs) => fusion.force(alertTypeOf(kind), nowMs),
  };
  return api;
}
