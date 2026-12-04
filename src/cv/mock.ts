import { DemoPlayer } from '../demo/player';
import { buildScenario } from '../demo/scenario';
import { Engine } from '../fusion/engine';
import { getConfig } from '../fusion/configStore';
import { alertTypeOf } from './adapt/alertMap';
import { createTopic } from './hub';
import { CvPipeline } from './pipeline';
import {
  CONTRACT_VERSION,
  type CvConfig,
  type CvError,
  type CvEventUpdate,
  type FoveaEngine,
  type FrameObservation,
  type GatedEventType,
  type LifecycleState,
} from './types';

export interface MockOptions {
  /** Clock source. Defaults to performance.now. */
  now?: () => number;
  /** Run on a timer after start(). Tests set false and call tick(). Default true. */
  autoRun?: boolean;
  intervalMs?: number;
}

export interface MockEngine extends Omit<FoveaEngine, 'start'> {
  /** The mock ignores the video element. */
  start(video?: HTMLVideoElement, config?: Partial<CvConfig>): Promise<void>;
  /** Advance the scenario to the given clock value. Used by tests and by the timer. */
  tick(nowMs: number): void;
}

const err = (code: CvError['code'], message: string, recoverable = true): CvError => ({ code, message, recoverable });

/**
 * A FoveaEngine that plays the bundled Demo Mode scenario through the real fusion Engine and the
 * same adapters as the real facade. Everything it emits has simulated: true.
 */
export function createMockEngine(opts: MockOptions = {}): MockEngine {
  const now = opts.now ?? (() => performance.now());
  const autoRun = opts.autoRun ?? true;
  const intervalMs = opts.intervalMs ?? 33;

  const observations = createTopic<FrameObservation>();
  const events = createTopic<CvEventUpdate>();
  const errors = createTopic<CvError>();
  const states = createTopic<LifecycleState>();

  let state: LifecycleState = 'idle';
  let engine = new Engine(getConfig);
  let player: DemoPlayer | null = null;
  let pipeline = new CvPipeline({ originMs: 0, simulated: true });
  let timer: ReturnType<typeof setInterval> | null = null;

  const setState = (s: LifecycleState) => {
    if (s === state) return;
    state = s;
    states.emit(s);
  };
  const stopTimer = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const startTimer = () => {
    if (autoRun) timer = setInterval(() => api.tick(now()), intervalMs);
  };
  const closeEvents = () => {
    for (const u of pipeline.closeOpenEvents(now())) events.emit(u);
  };

  const api: MockEngine = {
    contractVersion: CONTRACT_VERSION,
    get state() {
      return state;
    },
    simulated: true,

    async start(_video?: HTMLVideoElement, config?: Partial<CvConfig>) {
      if (state === 'paused') {
        api.resume();
        return;
      }
      if (state === 'starting' || state === 'running') {
        throw err('invalid_state', `start() while ${state}`);
      }
      setState('starting');
      const base = now();
      engine = new Engine(getConfig);
      pipeline = new CvPipeline({ originMs: config?.originMs ?? base, simulated: true });
      player = new DemoPlayer(buildScenario(), engine, base);
      setState('running');
      startTimer();
    },

    stop() {
      if (state === 'idle' || state === 'stopped') return;
      stopTimer();
      closeEvents();
      player = null;
      setState('stopped');
    },

    pause() {
      if (state !== 'running') return;
      stopTimer();
      closeEvents();
      setState('paused');
    },

    resume() {
      if (state !== 'paused') return;
      engine.reset();
      pipeline.markGap();
      setState('running');
      startTimer();
    },

    onObservation: (cb) => observations.subscribe(cb),
    onEvent: (cb) => events.subscribe(cb),
    onError: (cb) => errors.subscribe(cb),
    onStateChange: (cb) => states.subscribe(cb),

    getSummary: () => pipeline.getSummary(),

    addTranscript: (text, nowMs) => engine.addTranscript(text, nowMs),
    onSpeechStart: (nowMs, wpm) => engine.onSpeechStart(nowMs, wpm),
    onSpeechEnd: (nowMs) => engine.onSpeechEnd(nowMs),
    setSpeechCadence: () => {
      // The mock has no tracker baseline to feed.
    },
    force: (kind: GatedEventType, nowMs) => engine.force(alertTypeOf(kind), nowMs),

    tick(nowMs: number) {
      if (state !== 'running' || !player) return;
      const r = player.advance(nowMs);
      if (r.track && r.engine) {
        const out = pipeline.push({
          track: r.track,
          engine: r.engine,
          alerts: r.alerts,
          clockMs: r.t,
          loop: null,
          delegate: null,
        });
        for (const u of out.updates) events.emit(u);
        observations.emit(out.observation);
      }
      if (r.done) api.stop();
    },
  };
  return api;
}
