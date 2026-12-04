// Raw recording for the debug harness: data shaping only. Pure: no DOM, no clock, no download.
// One row per processed frame, from the UI-only onFrame payload (TrackOutput + EngineState).
// Nothing here changes a threshold or feeds back into the engine.
import type { Baseline, SignalId } from '../../detectors/types';
import type { EngineState } from '../../fusion/engine';
import type { TrackOutput, TrackStatus } from '../../tracking/tracker';
import { bandLabel, SIGNAL_ROWS } from './signals';

export const RECORD_MS = 60000;
export const RECORDING_FORMAT = 'fovea-raw-recording';
export const RECORDING_VERSION = 1;

export type SignalRecord = Record<SignalId, number | null>;

export interface FrameRecord {
  /** performance.now() of the frame. Same clock as GazeSample.t. */
  t: number;
  /** t minus the recording start. */
  tRelMs: number;
  /** A gaze sample exists (the tracked face was found). */
  face: boolean;
  status: TrackStatus;
  /** Engine is still building the baseline: signal values are zero by design. */
  calibrating: boolean;
  /** Combined horizontal gaze angle, degrees. Camera-image convention: > 0 is image-right. */
  ah: number | null;
  /** Combined vertical gaze angle, degrees. > 0 is down. */
  av: number | null;
  blink: boolean;
  openness: number | null;
  /** Engine smoothed confidence, 0-100 (confidence in the observed pattern, not about a person). */
  confidence: number | null;
  raw: number | null;
  reading: number | null;
  band: string;
  signals: SignalRecord;
  /** Line-reading cycles in the reading window (null before the baseline exists). */
  cycles: number | null;
  /**
   * Rest of the GazeSample (an addition beyond the requested fields) so a recording can later be
   * replayed through the engine as a fixture. null when there is no sample.
   */
  sample: { gx: number | null; gy: number | null; yaw: number | null; pitch: number | null; earL: number | null; earR: number | null } | null;
}

export interface RecordingMeta {
  format: typeof RECORDING_FORMAT;
  version: typeof RECORDING_VERSION;
  /** Sanitized label, also used in the file name. */
  label: string;
  /** Wall-clock time of the download, ISO 8601. Metadata only. Analysis uses performance.now(). */
  recordedAt: string;
  requestedMs: number;
  /** Time covered by the recorded frames, ms. */
  durationMs: number;
  frames: number;
  framesWithFace: number;
  /** False if any frame was recorded while the engine was still calibrating. */
  calibratedThroughout: boolean;
  numFaces: number;
  delegate: string | null;
  machine: string;
  userAgent: string;
  /** Last baseline seen. Signal values are relative to it. null if calibration never finished. */
  baseline: Baseline | null;
  note: string;
}

export interface RecordingFile {
  meta: RecordingMeta;
  frames: FrameRecord[];
}

export interface RecordingInfo {
  label: string;
  numFaces: number;
  delegate: string | null;
  machine: string;
  userAgent: string;
}

const NOTE =
  'ah is in camera-image convention (ah > 0 = image-right); the facade reports subject-view x = -ah. ' +
  'Signal values come from the existing fusion engine, unmodified. They describe observed gaze patterns relative to this subject\'s baseline.';

const finite = (n: number | undefined | null): number | null => (typeof n === 'number' && Number.isFinite(n) ? n : null);

/** Lowercase, letters, digits, dash and underscore only, at most 40 chars. Empty gives "unlabeled". */
export function sanitizeLabel(raw: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 40)
    .replace(/[-_]+$/g, '');
  return s || 'unlabeled';
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** fovea-raw-<label>-<YYYYMMDD>-<HHMMSS>.json, in the date's local time. */
export function recordingFileName(label: string, d: Date): string {
  const day = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
  const time = `${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  return `fovea-raw-${sanitizeLabel(label)}-${day}-${time}.json`;
}

export interface FrameInput {
  track: TrackOutput;
  engine: EngineState;
}

/** One frame to one row. Copies every value, so later changes to the engine objects do not alter it. */
export function shapeFrame(f: FrameInput, clockMs: number, startClockMs: number, cycles: number | null): FrameRecord {
  const s = f.track.sample;
  const signals = {} as SignalRecord;
  for (const { id } of SIGNAL_ROWS) signals[id] = finite(f.engine.signals[id]);
  return {
    t: clockMs,
    tRelMs: clockMs - startClockMs,
    face: s !== null,
    status: f.track.status,
    calibrating: f.engine.calibrating,
    ah: finite(s?.ah),
    av: finite(s?.av),
    blink: s?.blink ?? false,
    openness: finite(s?.openness),
    confidence: finite(f.engine.smoothed),
    raw: finite(f.engine.raw),
    reading: finite(f.engine.reading),
    band: bandLabel(f.engine.band),
    signals,
    cycles,
    sample: s
      ? { gx: finite(s.gx), gy: finite(s.gy), yaw: finite(s.yaw), pitch: finite(s.pitch), earL: finite(s.earL), earR: finite(s.earR) }
      : null,
  };
}

/** Collects frames for one recording window. */
export class RawRecorder {
  private frames: FrameRecord[] = [];
  private baseline: Baseline | null = null;
  private calibrated = true;

  constructor(
    private info: RecordingInfo,
    private startClockMs: number,
    private requestedMs: number = RECORD_MS,
  ) {}

  /** Frames before the start or after the window are ignored. Returns whether it was recorded. */
  add(f: FrameInput, clockMs: number, cycles: number | null): boolean {
    const rel = clockMs - this.startClockMs;
    if (rel < 0 || rel > this.requestedMs) return false;
    if (f.engine.calibrating) this.calibrated = false;
    if (f.track.baseline) this.baseline = f.track.baseline;
    this.frames.push(shapeFrame(f, clockMs, this.startClockMs, cycles));
    return true;
  }

  get frameCount(): number {
    return this.frames.length;
  }

  finish(recordedAt: Date): RecordingFile {
    const last = this.frames[this.frames.length - 1];
    return {
      meta: {
        format: RECORDING_FORMAT,
        version: RECORDING_VERSION,
        label: sanitizeLabel(this.info.label),
        recordedAt: recordedAt.toISOString(),
        requestedMs: this.requestedMs,
        durationMs: last ? last.tRelMs : 0,
        frames: this.frames.length,
        framesWithFace: this.frames.filter((x) => x.face).length,
        calibratedThroughout: this.frames.length > 0 && this.calibrated,
        numFaces: this.info.numFaces,
        delegate: this.info.delegate,
        machine: this.info.machine,
        userAgent: this.info.userAgent,
        baseline: this.baseline,
        note: NOTE,
      },
      frames: this.frames,
    };
  }
}
