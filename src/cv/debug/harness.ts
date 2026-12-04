// Standalone real-camera harness for the CV facade. Debug only, never part of the app.
// It uses the production facade and pipeline. Measurement taps only observe timings (see probe.ts).
// No resolution, threshold or config value is changed here.
import { startWebcam, stopStream, type CaptureSession } from '../../capture/sources';
import type { GazeSample } from '../../detectors/types';
import { colors } from '../../theme/tokens';
import { TRACKING_CONFIG } from '../../tracking/config';
import { drawOverlay } from '../../tracking/overlay';
import { defaultDeps } from '../defaults';
import { createEngineWith } from '../engine';
import { isCvError, mapCaptureError } from '../errors';
import type { CvError, CvEvent, FrameObservation } from '../types';
import { CalibrationMonitor, statusText } from './calibration';
import { Recorder, Rolling, toMarkdown, type MeasureResult } from './measure';
import { withProbes } from './probe';
import { RawRecorder, RECORD_MS, recordingFileName } from './recorder';
import { gateRows, GateLog, readingCycles, signalRows, type Row } from './signals';

const MEASURE_MS = 30000;
/** The signals tables refresh at the engine tick rate, not on every frame. */
const SIGNALS_REFRESH_MS = 100;
const DEFAULT_MACHINE =
  'Windows 10 Enterprise 22H2, Intel Core i5-1235U, 8 GB RAM, Intel UHD Graphics (integrated, no dedicated GPU)';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  faces: $<HTMLSelectElement>('faces'),
  start: $<HTMLButtonElement>('start'),
  pause: $<HTMLButtonElement>('pause'),
  stop: $<HTMLButtonElement>('stop'),
  measure: $<HTMLButtonElement>('measure'),
  copy: $<HTMLButtonElement>('copy'),
  machine: $<HTMLInputElement>('machine'),
  msg: $('msg'),
  video: $<HTMLVideoElement>('video'),
  overlay: $<HTMLCanvasElement>('overlay'),
  delegate: $('delegate'),
  numFaces: $('numFaces'),
  fps: $('fps'),
  target: $('target'),
  latency: $('latency'),
  detect: $('detect'),
  startMs: $('startMs'),
  res: $('res'),
  state: $('state'),
  status: $('status'),
  calib: $('calib'),
  signTest: $('signTest'),
  faceCount: $('faceCount'),
  gaze: $('gaze'),
  blink: $('blink'),
  events: $<HTMLUListElement>('events'),
  results: $('results'),
  signalsBody: $<HTMLTableSectionElement>('signalsBody'),
  gateBody: $<HTMLTableSectionElement>('gateBody'),
  recLabel: $<HTMLInputElement>('recLabel'),
  recStart: $<HTMLButtonElement>('recStart'),
  recMsg: $('recMsg'),
};

// Theme tokens as CSS variables, so the page has no raw colors.
const root = document.documentElement.style;
root.setProperty('--bg', colors.void);
root.setProperty('--panel', colors.panel);
root.setProperty('--fg', colors.ink);
root.setProperty('--dim', colors['phosphor-dim']);
root.setProperty('--accent', colors.phosphor);
root.setProperty('--warn', colors.amber);
root.setProperty('--err', colors.crimson);
ui.machine.value = DEFAULT_MACHINE;

const detectWindow = new Rolling(60);
const calibration = new CalibrationMonitor();
/** Subject-view x of the latest observation. onFrame runs after onObservation for the same frame. */
let lastX: number | null = null;
/** performance.now() of the latest observation: the exact clock of the frame onFrame is about to handle. */
let lastClockMs: number | null = null;
let recorder: Recorder | null = null;
let measureTimer: ReturnType<typeof setTimeout> | null = null;
const results: MeasureResult[] = [];

// Signals tables and raw recording.
const gate = new GateLog();
/** Own copy of the gaze samples (same samples the tracker keeps), for the reading cycles count. */
const sampleBuffer: GazeSample[] = [];
let cyclesValue: number | null = null;
let cyclesAt = Number.NEGATIVE_INFINITY;
let lastRenderAt = Number.NEGATIVE_INFINITY;
let rawRec: RawRecorder | null = null;
let rawTimer: ReturnType<typeof setTimeout> | null = null;

const engine = createEngineWith(
  withProbes(defaultDeps(), {
    onStats: (s) => {
      ui.fps.textContent = String(s.fps);
      ui.target.textContent = String(s.targetFps);
      ui.target.className = s.targetFps === 15 ? 'warn' : '';
      ui.latency.textContent = s.latencyMs.toFixed(1);
      recorder?.addStats(s);
    },
    onDetect: (ms) => {
      detectWindow.push(ms);
      recorder?.addDetect(ms);
    },
  }),
);

let session: CaptureSession | null = null;
let numFaces = 1;
let delegate: string | null = null;
let startMs: number | null = null;
const events = new Map<string, CvEvent>();

const say = (text: string, cls = '') => {
  ui.msg.textContent = text;
  ui.msg.className = cls;
};
const showError = (e: CvError) => say(`${e.code}: ${e.message}${e.recoverable ? '' : ' (not recoverable)'}`, 'err');

function setButtons(): void {
  const s = engine.state;
  const live = s === 'running' || s === 'paused';
  ui.start.disabled = s === 'starting' || s === 'running';
  ui.start.textContent = s === 'paused' ? 'Resume on camera' : 'Start camera';
  ui.pause.disabled = !live;
  ui.pause.textContent = s === 'paused' ? 'Resume' : 'Pause';
  ui.stop.disabled = !live;
  ui.measure.disabled = s !== 'running' || recorder !== null;
  ui.recStart.disabled = s !== 'running' || rawRec !== null;
  ui.copy.disabled = results.length === 0;
  ui.state.textContent = s;
}

const saySigRec = (text: string, cls = '') => {
  ui.recMsg.textContent = text;
  ui.recMsg.className = cls;
};

/** Updates a two-column table in place. Rebuilds only if the row count changes. */
function renderRows(body: HTMLTableSectionElement, rows: Row[]): void {
  if (body.children.length !== rows.length) {
    body.replaceChildren(
      ...rows.map(() => {
        const tr = document.createElement('tr');
        tr.append(document.createElement('th'), document.createElement('td'));
        return tr;
      }),
    );
  }
  rows.forEach((r, i) => {
    const cells = body.children[i].children;
    if (cells[0].textContent !== r.label) cells[0].textContent = r.label;
    if (cells[1].textContent !== r.text) cells[1].textContent = r.text;
    cells[1].className = r.hot ? 'hot' : '';
  });
}

function downloadJson(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function cancelRawRecording(reason: string): void {
  if (!rawRec) return;
  rawRec = null;
  if (rawTimer) clearTimeout(rawTimer);
  rawTimer = null;
  saySigRec(`Recording cancelled (nothing saved): ${reason}.`, 'warn');
  setButtons();
}

function finishRawRecording(): void {
  const r = rawRec;
  rawRec = null;
  if (rawTimer) clearTimeout(rawTimer);
  rawTimer = null;
  if (!r) return;
  const at = new Date(); // file name and metadata only. Timing in the file uses performance.now().
  const file = r.finish(at);
  if (file.meta.frames === 0) {
    saySigRec('No frames were recorded, nothing saved.', 'warn');
  } else {
    const name = recordingFileName(file.meta.label, at);
    const text = JSON.stringify(file);
    downloadJson(name, text);
    const early = file.meta.calibratedThroughout ? '' : ' Part of it was before calibration finished (signal values are zero then).';
    saySigRec(
      `Saved ${name}: ${file.meta.frames} frames, ${file.meta.framesWithFace} with a face, ${(text.length / 1024).toFixed(0)} KB.${early}`,
      file.meta.calibratedThroughout ? '' : 'warn',
    );
  }
  setButtons();
}

function cancelMeasure(reason: string): void {
  if (!recorder) return;
  recorder = null;
  if (measureTimer) clearTimeout(measureTimer);
  measureTimer = null;
  say(`Measurement cancelled: ${reason}.`, 'warn');
}

function renderResults(): void {
  ui.results.textContent = results.length
    ? toMarkdown(results, ui.machine.value, navigator.userAgent)
    : 'No measurements yet.';
}

function renderEvents(): void {
  const list = [...events.values()].sort((a, b) => b.startMs - a.startMs).slice(0, 8);
  ui.events.replaceChildren(
    ...list.map((e) => {
      const li = document.createElement('li');
      const when = `${(e.startMs / 1000).toFixed(1)} s${e.endMs === null ? ' (ongoing)' : ` to ${(e.endMs / 1000).toFixed(1)} s`}`;
      li.textContent = `${e.type} ${when}, pattern confidence ${Math.round(e.confidence * 100)}%${e.forced ? ', FORCED (demo)' : ''}`;
      const ex = document.createElement('small');
      ex.textContent = e.explanation;
      const lim = document.createElement('small');
      lim.textContent = `Limitations: ${e.limitations}`;
      li.append(ex, lim);
      return li;
    }),
  );
}

engine.onStateChange(() => {
  if (engine.state !== 'running') {
    cancelMeasure(`engine is ${engine.state}`);
    cancelRawRecording(`engine is ${engine.state}`);
    // The facade clears its sample buffer on resume. Keep ours in step so old samples never mix in.
    sampleBuffer.length = 0;
    cyclesValue = null;
    cyclesAt = Number.NEGATIVE_INFINITY;
  }
  if (engine.state === 'starting') gate.reset();
  setButtons();
});
engine.onError((e) => showError(e));
engine.onEvent((u) => {
  events.set(u.event.id, u.event);
  renderEvents();
});
engine.onObservation((o: FrameObservation) => {
  delegate = o.delegate;
  ui.delegate.textContent = o.delegate ?? 'n/a';
  ui.delegate.className = o.delegate === 'CPU' ? 'warn' : '';
  ui.status.textContent = statusText(o);
  const c = calibration.update(o);
  ui.calib.textContent = c.text;
  ui.calib.className = c.level === 'warn' ? 'warn' : '';
  lastX = o.gaze.x;
  lastClockMs = o.clockMs;
  ui.faceCount.textContent = String(o.faceCount);
  ui.gaze.textContent =
    o.gaze.x === null ? o.gaze.direction : `${o.gaze.direction} (x ${o.gaze.x.toFixed(1)}, y ${o.gaze.y?.toFixed(1)} deg)`;
  ui.blink.textContent = o.blink.ratePerMinute === null ? 'n/a (calibrating)' : o.blink.ratePerMinute.toFixed(1);
  const d = detectWindow;
  ui.detect.textContent = d.mean === null ? 'n/a' : `${d.mean.toFixed(1)} / ${d.p95?.toFixed(1)}`;
  recorder?.addFrame(o.calibration.complete, o.faceCount);
});
/** A number with fixed decimals, or "n/a" if it is not finite. */
const fixed = (n: number, digits: number): string => (Number.isFinite(n) ? n.toFixed(digits) : 'n/a');

engine.onFrame((f) => {
  // Raw sign test: tracker ah (camera-image convention) next to the facade's subject-view x, then the
  // vertical parts: av = head pitch + iris offset. "iris y" is the tracker's unitless iris offset (-1 up
  // to 1 down, 18 deg per unit), so the "=" shows which term carries the sign, not an exact sum.
  const s = f.track.sample;
  const rawAh = s && Number.isFinite(s.ah) ? s.ah : null;
  ui.signTest.textContent =
    !s || rawAh === null || lastX === null
      ? 'n/a (no face)'
      : `ah ${rawAh.toFixed(1)} | x ${lastX.toFixed(1)} | av ${fixed(s.av, 1)} = pitch ${fixed(s.pitch, 1)} + iris y ${fixed(s.gy, 2)}  (look to YOUR right: x should go positive; on an unmirrored camera ah goes negative)`;
  const c = ui.overlay;
  const v = ui.video;
  if (c.width !== v.videoWidth) c.width = v.videoWidth;
  if (c.height !== v.videoHeight) c.height = v.videoHeight;
  drawOverlay(c, f.track);

  // Signals, gate state and raw recording. The frame clock comes from the observation of this frame.
  const now = lastClockMs ?? f.track.sample?.t ?? performance.now();
  if (f.track.sample) {
    sampleBuffer.push(f.track.sample);
    if (sampleBuffer.length > TRACKING_CONFIG.bufferSize) sampleBuffer.shift();
  }
  gate.observe(f.alert);
  // The reading cycles count is recomputed at most every refresh interval, and on every frame while recording.
  if (rawRec || now - cyclesAt >= SIGNALS_REFRESH_MS) {
    cyclesAt = now;
    cyclesValue = readingCycles(sampleBuffer, f.track.baseline, now);
  }
  rawRec?.add(f, now, cyclesValue);
  if (now - lastRenderAt >= SIGNALS_REFRESH_MS) {
    lastRenderAt = now;
    renderRows(ui.signalsBody, signalRows(f.engine, cyclesValue));
    renderRows(ui.gateBody, gateRows(f.engine, gate, now));
  }
});

async function ensureCamera(): Promise<void> {
  const alive = session?.stream.getVideoTracks().some((t) => t.readyState === 'live');
  if (session && alive) return;
  if (session) stopStream(session.stream);
  // Same capture call and constraints the app uses. Video only.
  session = await startWebcam(undefined);
  ui.video.srcObject = session.stream;
  await ui.video.play();
  ui.res.textContent = `${ui.video.videoWidth} x ${ui.video.videoHeight} (analysis frame: longest side 640, frame loop default)`;
}

async function start(): Promise<void> {
  say('Starting...');
  try {
    await ensureCamera();
  } catch (e) {
    showError(mapCaptureError(e));
    return;
  }
  const wasPaused = engine.state === 'paused';
  numFaces = Number(ui.faces.value);
  const t0 = performance.now();
  try {
    await engine.start(ui.video, { numFaces, frameMirrored: false });
  } catch (e) {
    if (isCvError(e)) showError(e);
    else say(String(e), 'err');
    return;
  }
  if (!wasPaused) {
    startMs = performance.now() - t0;
    detectWindow.clear();
    calibration.reset();
    events.clear();
    renderEvents();
  }
  ui.numFaces.textContent = String(numFaces);
  ui.startMs.textContent = startMs === null ? 'n/a' : startMs.toFixed(0);
  say(wasPaused ? 'Resumed.' : 'Running. Calibration takes 10 s.');
}

ui.start.addEventListener('click', () => void start());
ui.pause.addEventListener('click', () => {
  if (engine.state === 'paused') engine.resume();
  else engine.pause();
});
ui.stop.addEventListener('click', () => {
  engine.stop();
  say('Stopped. The camera stays on until you close the page.');
});
ui.faces.addEventListener('change', () => {
  // A different face count needs a new model instance: stop and start a new session.
  if (engine.state === 'running' || engine.state === 'paused') {
    engine.stop();
    void start();
  }
});
ui.measure.addEventListener('click', () => {
  if (engine.state !== 'running' || recorder) return;
  const t0 = performance.now();
  recorder = new Recorder({ numFaces, delegate, startMs }, t0);
  say(`Measuring ${MEASURE_MS / 1000} s with numFaces ${numFaces}...`);
  setButtons();
  measureTimer = setTimeout(() => {
    const r = recorder;
    recorder = null;
    measureTimer = null;
    if (!r) return;
    const res = r.finish(performance.now());
    results.push(res);
    renderResults();
    say(res.calibratedThroughout ? 'Measurement added.' : 'Measurement added, but part of it was during calibration.', res.calibratedThroughout ? '' : 'warn');
    setButtons();
  }, MEASURE_MS);
});
ui.recStart.addEventListener('click', () => {
  if (engine.state !== 'running' || rawRec) return;
  rawRec = new RawRecorder(
    { label: ui.recLabel.value, numFaces, delegate, machine: ui.machine.value, userAgent: navigator.userAgent },
    performance.now(),
  );
  rawTimer = setTimeout(finishRawRecording, RECORD_MS);
  saySigRec(`Recording ${RECORD_MS / 1000} s with label "${ui.recLabel.value}"... keep this tab visible.`);
  setButtons();
});
ui.copy.addEventListener('click', () => {
  void navigator.clipboard
    .writeText(toMarkdown(results, ui.machine.value, navigator.userAgent))
    .then(() => say('Results copied.'))
    .catch(() => say('Copy failed. Select the text in the results box instead.', 'warn'));
});
ui.machine.addEventListener('input', renderResults);
window.addEventListener('pagehide', () => {
  cancelRawRecording('page closed');
  engine.stop();
  // The harness owns this stream (the facade never stops it).
  if (session) stopStream(session.stream);
});
setButtons();
