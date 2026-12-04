import { describe, expect, it } from 'vitest';
import { makeBaseline, sample } from '../../demo/synthetic';
import { toObservation } from '../adapt/observation';
import { track } from '../testkit';
import type { FrameObservation } from '../types';
import { CalibrationMonitor, statusText } from './calibration';

type Over = Parameters<typeof track>[0];
const obs = (t: number, over: Over = {}): FrameObservation =>
  toObservation(track(over), { clockMs: t, originMs: 0, simulated: false, loop: null, delegate: null, activeEventIds: [] });
const calibrating = (t: number, progress: number, over: Over = {}) =>
  obs(t, { status: 'calibrating', baseline: null, calibration: progress, ...over });

describe('CalibrationMonitor', () => {
  it('reports running progress with face frames', () => {
    const m = new CalibrationMonitor(10000);
    m.update(calibrating(0, 0));
    const r = m.update(calibrating(6300, 0.63));
    expect(r.level).toBe('wait');
    expect(r.text).toBe('running: 6.3 of 10.0 s, 2 face frames, last face 0 ms ago');
  });

  it('reports completion and when the baseline froze', () => {
    const m = new CalibrationMonitor(10000);
    m.update(calibrating(0, 0));
    m.update(calibrating(9967, 0.9967));
    const r = m.update(obs(10000, { baseline: makeBaseline(), calibration: 1 }));
    expect(r).toEqual({ level: 'ok', text: 'complete: baseline frozen at 10.0 s, 3 face frames' });
    expect(m.update(obs(15000)).text).toContain('frozen at 10.0 s');
  });

  it('reports no face in frame', () => {
    const m = new CalibrationMonitor(10000);
    m.update(calibrating(0, 0));
    const r = m.update(calibrating(3000, 0.3, { sample: null, faceBoxes: [], status: 'no-subject' }));
    expect(r.level).toBe('warn');
    expect(r.text).toContain('no face in frame');
  });

  it('reports a visible face the tracker did not select', () => {
    const m = new CalibrationMonitor(10000);
    const r = m.update(calibrating(1000, 0.1, { sample: null }));
    expect(r.text).toBe('face in frame but not selected by tracker');
  });

  it('reports elapsed time waiting for a face frame', () => {
    const m = new CalibrationMonitor(10000);
    // Progress 1 but not complete: possible only when no face frame arrived after the 10 s mark.
    const r = m.update(calibrating(12000, 1, { sample: null, faceBoxes: [{ x: 0.3, y: 0.1, w: 0.4, h: 0.7 }] }));
    expect(r.text).toContain('face in frame but not selected');
    const r2 = new CalibrationMonitor(10000).update(calibrating(12000, 1));
    expect(r2.text).toBe('10.0 s elapsed, waiting for a face frame to finish');
  });

  it('counts restarts when progress goes back', () => {
    const m = new CalibrationMonitor(10000);
    m.update(calibrating(0, 0));
    m.update(calibrating(5000, 0.5));
    const r = m.update(calibrating(5100, 0.01));
    expect(r.text).toContain('(restarted 1x)');
    expect(r.text).toContain('1 face frames');
  });

  it('resets for a new session', () => {
    const m = new CalibrationMonitor(10000);
    m.update(calibrating(0, 0.5));
    m.update(calibrating(1, 0.1));
    m.reset();
    expect(m.update(calibrating(0, 0)).text).not.toContain('restarted');
  });

  it('uses the tracker calibration length by default', () => {
    const r = new CalibrationMonitor().update(calibrating(0, 0.5));
    expect(r.text).toContain('of 10.0 s');
  });
});

describe('statusText', () => {
  it('shows the percentage while calibrating and 100% once complete', () => {
    expect(statusText(calibrating(0, 0.42))).toBe('calibrating (calibration 42%)');
    expect(statusText(obs(0))).toBe('tracking (calibration 100%, complete)');
    expect(statusText(calibrating(0, 1, { status: 'no-subject', sample: null, faceBoxes: [] }))).toBe(
      'no-subject (calibration 100%)',
    );
  });
});

describe('raw sign test values', () => {
  it('subject-view x is the negated raw tracker ah', () => {
    const o = obs(0, { sample: sample(0, 12.5, 0) });
    expect(o.gaze.x).toBe(-12.5);
    expect(obs(0, { sample: sample(0, 0, 0) }).gaze.x).toBe(0);
    expect(Object.is(obs(0, { sample: sample(0, 0, 0) }).gaze.x, -0)).toBe(false);
  });
});
