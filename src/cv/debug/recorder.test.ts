import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../fusion/config';
import { Engine, ZERO_SIGNALS, type EngineState } from '../../fusion/engine';
import { makeBaseline, sample } from '../../demo/synthetic';
import { track } from '../testkit';
import { RawRecorder, RECORD_MS, recordingFileName, sanitizeLabel, shapeFrame, type RecordingInfo } from './recorder';

const blank = (): EngineState => new Engine(() => DEFAULT_CONFIG).getState();
const live = (over: Partial<EngineState> = {}): EngineState => ({ ...blank(), active: true, calibrating: false, ...over });
const info: RecordingInfo = { label: 'Reading', numFaces: 1, delegate: 'CPU', machine: 'test laptop', userAgent: 'test-agent' };

describe('sanitizeLabel', () => {
  it('keeps a plain label and lowercases it', () => {
    expect(sanitizeLabel('normal')).toBe('normal');
    expect(sanitizeLabel('Reading')).toBe('reading');
    expect(sanitizeLabel('off_screen-2')).toBe('off_screen-2');
  });
  it('replaces spaces and unsafe characters, and cannot form a path', () => {
    expect(sanitizeLabel('off screen!')).toBe('off-screen');
    expect(sanitizeLabel('../../etc/passwd')).toBe('etc-passwd');
    expect(sanitizeLabel('a\\b:c*d?e')).toBe('a-b-c-d-e');
    expect(sanitizeLabel('x.json')).toBe('x-json');
  });
  it('falls back to "unlabeled" and limits the length', () => {
    expect(sanitizeLabel('')).toBe('unlabeled');
    expect(sanitizeLabel('   ')).toBe('unlabeled');
    expect(sanitizeLabel('???')).toBe('unlabeled');
    expect(sanitizeLabel('a'.repeat(100))).toHaveLength(40);
  });
});

describe('recordingFileName', () => {
  it('uses the label and the local date and time', () => {
    const d = new Date(2026, 10, 23, 14, 5, 9); // local time, so the test does not depend on the time zone
    expect(recordingFileName('Reading', d)).toBe('fovea-raw-reading-20261123-140509.json');
    expect(recordingFileName('', new Date(2026, 0, 2, 3, 4, 5))).toBe('fovea-raw-unlabeled-20260102-030405.json');
  });
});

describe('shapeFrame', () => {
  it('shapes a frame with a face', () => {
    const s = { ...sample(5000, 12.5, -3.25, true), gx: 0.5, gy: -0.25, yaw: 4, pitch: -1, earL: 0.29, earR: 0.31, openness: 0.8 };
    // The band is the engine's own value. The recorder copies it and never derives it from the confidence number.
    const eng = live({ smoothed: 61.5, raw: 70.25, reading: 0.4, band: 'SUSPICIOUS', signals: { ...ZERO_SIGNALS, rhythm: 0.75, blink: 0.2 } });
    const r = shapeFrame({ track: track({ sample: s }), engine: eng }, 5000, 2000, 3);
    expect(r).toEqual({
      t: 5000,
      tRelMs: 3000,
      face: true,
      status: 'tracking',
      calibrating: false,
      ah: 12.5,
      av: -3.25,
      blink: true,
      openness: 0.8,
      confidence: 61.5,
      raw: 70.25,
      reading: 0.4,
      band: 'elevated',
      signals: { ...ZERO_SIGNALS, rhythm: 0.75, blink: 0.2 },
      cycles: 3,
      sample: { gx: 0.5, gy: -0.25, yaw: 4, pitch: -1, earL: 0.29, earR: 0.31 },
    });
  });

  it('contains every signal value the engine exposes, by name', () => {
    const r = shapeFrame({ track: track(), engine: live() }, 1, 0, null);
    expect(Object.keys(r.signals).sort()).toEqual(
      ['blink', 'contradiction', 'darting', 'dwell', 'eyeContact', 'fixation', 'latency', 'regularity', 'rhythm'].sort(),
    );
    expect(Object.keys(r.signals).sort()).toEqual(Object.keys(ZERO_SIGNALS).sort());
  });

  it('records a frame without a face with nulls, not zeros', () => {
    const r = shapeFrame({ track: track({ sample: null, status: 'no-subject', faceBoxes: [] }), engine: live() }, 9000, 2000, null);
    expect(r).toMatchObject({ face: false, status: 'no-subject', ah: null, av: null, openness: null, blink: false, sample: null, cycles: null });
    expect(r.tRelMs).toBe(7000);
  });

  it('marks calibration frames', () => {
    const r = shapeFrame({ track: track({ status: 'calibrating', baseline: null }), engine: { ...blank() } }, 100, 0, null);
    expect(r.calibrating).toBe(true);
    expect(r.band).toBe('normal');
  });

  it('turns non-finite numbers into null so the JSON stays valid', () => {
    const bad = { ...sample(0, Number.NaN, Number.POSITIVE_INFINITY), openness: Number.NaN };
    const eng = live({ smoothed: Number.NaN, signals: { ...ZERO_SIGNALS, darting: Number.NaN } });
    const r = shapeFrame({ track: track({ sample: bad }), engine: eng }, 0, 0, null);
    expect(r.ah).toBeNull();
    expect(r.av).toBeNull();
    expect(r.openness).toBeNull();
    expect(r.confidence).toBeNull();
    expect(r.signals.darting).toBeNull();
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('copies values, so later changes to the engine objects do not alter a recorded row', () => {
    const eng = live({ signals: { ...ZERO_SIGNALS, rhythm: 0.5 } });
    const r = shapeFrame({ track: track(), engine: eng }, 1, 0, null);
    eng.signals.rhythm = 1;
    expect(r.signals.rhythm).toBe(0.5);
  });

  it('maps the three engine bands to neutral labels', () => {
    const band = (b: EngineState['band']) => shapeFrame({ track: track(), engine: live({ band: b }) }, 1, 0, null).band;
    expect(band('NORMAL')).toBe('normal');
    expect(band('ALERT')).toBe('high');
    expect(band('SUSPICIOUS')).toBe('elevated');
  });
});

describe('RawRecorder', () => {
  const frame = (t: number, over: Partial<EngineState> = {}) => ({ track: track({ sample: sample(t, 1, 2) }), engine: live(over) });

  it('collects frames inside the window and ignores the rest', () => {
    const r = new RawRecorder(info, 1000, 5000);
    expect(r.add(frame(900), 900, null)).toBe(false); // before the start
    expect(r.add(frame(1000), 1000, null)).toBe(true);
    expect(r.add(frame(3500), 3500, 1)).toBe(true);
    expect(r.add(frame(6000), 6000, 2)).toBe(true); // exactly at the end
    expect(r.add(frame(6001), 6001, 2)).toBe(false); // after
    expect(r.frameCount).toBe(3);
    const f = r.finish(new Date('2026-11-23T10:00:00.000Z'));
    expect(f.frames.map((x) => x.tRelMs)).toEqual([0, 2500, 5000]);
    expect(f.meta).toMatchObject({
      format: 'fovea-raw-recording',
      version: 1,
      label: 'reading',
      recordedAt: '2026-11-23T10:00:00.000Z',
      requestedMs: 5000,
      durationMs: 5000,
      frames: 3,
      framesWithFace: 3,
      calibratedThroughout: true,
      numFaces: 1,
      delegate: 'CPU',
      machine: 'test laptop',
      userAgent: 'test-agent',
    });
  });

  it('defaults to a 60 second window', () => {
    expect(RECORD_MS).toBe(60000);
    const r = new RawRecorder(info, 0);
    expect(r.add(frame(60000), 60000, null)).toBe(true);
    expect(r.add(frame(60001), 60001, null)).toBe(false);
  });

  it('counts frames with a face and keeps frames without one', () => {
    const r = new RawRecorder(info, 0, 5000);
    r.add(frame(10), 10, null);
    r.add({ track: track({ sample: null, faceBoxes: [], status: 'no-subject' }), engine: live() }, 20, null);
    const f = r.finish(new Date(0));
    expect(f.meta).toMatchObject({ frames: 2, framesWithFace: 1 });
    expect(f.frames[1].face).toBe(false);
  });

  it('flags a recording that includes calibration frames', () => {
    const r = new RawRecorder(info, 0, 5000);
    r.add(frame(10), 10, null);
    r.add({ track: track({ status: 'calibrating', baseline: null }), engine: blank() }, 20, null);
    expect(r.finish(new Date(0)).meta.calibratedThroughout).toBe(false);
  });

  it('stores the last baseline seen, and null if there never was one', () => {
    const b = makeBaseline({ gazeSpreadH: 2.5 });
    const r = new RawRecorder(info, 0, 5000);
    r.add({ track: track({ baseline: b }), engine: live() }, 10, null);
    expect(r.finish(new Date(0)).meta.baseline).toEqual(b);
    const none = new RawRecorder(info, 0, 5000);
    none.add({ track: track({ status: 'calibrating', baseline: null }), engine: blank() }, 10, null);
    expect(none.finish(new Date(0)).meta.baseline).toBeNull();
  });

  it('an empty recording is not reported as calibrated', () => {
    const f = new RawRecorder(info, 0, 5000).finish(new Date(0));
    expect(f.meta).toMatchObject({ frames: 0, durationMs: 0, calibratedThroughout: false });
  });

  it('sanitizes the label in the metadata', () => {
    const f = new RawRecorder({ ...info, label: 'Off Screen!' }, 0, 5000).finish(new Date(0));
    expect(f.meta.label).toBe('off-screen');
  });

  it('produces a file that survives a JSON round trip unchanged', () => {
    const r = new RawRecorder(info, 0, 5000);
    for (let t = 0; t <= 300; t += 33) r.add(frame(t, { smoothed: t / 10 }), t, t % 2 ? 1 : null);
    const f = r.finish(new Date('2026-11-23T10:00:00.000Z'));
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
});
