import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../fusion/config';
import { Engine, ZERO_SIGNALS, type AlertEvent, type AlertType, type EngineState } from '../../fusion/engine';
import { emptyContributions } from '../../fusion/fuse';
import type { CvEventUpdate } from '../types';
import { EventAdapter, EVENT_TIMING, type EventInput } from './events';

const blank = (): EngineState => new Engine(() => DEFAULT_CONFIG).getState();
const ORIGIN = 1000;

function alert(type: AlertType, id: string, tMs: number, manual = false): AlertEvent {
  return {
    id,
    type,
    tMs,
    confidence: 82.4,
    signals: { ...ZERO_SIGNALS, rhythm: 0.9 },
    contributions: emptyContributions(),
    transcript: '',
    contradiction: null,
    manual,
  };
}

const input = (t: number, over: Partial<EventInput> = {}): EventInput => ({
  timestampMs: t,
  status: 'tracking',
  faceCount: 1,
  engine: { ...blank(), active: true, calibrating: false },
  alerts: [],
  ...over,
});

const phases = (u: CvEventUpdate[]) => u.map((x) => `${x.phase}:${x.event.type}`);

describe('gated events', () => {
  it('start from a fusion alert with neutral names and a stable id', () => {
    const a = new EventAdapter(ORIGIN);
    const eng = { ...blank(), aiActive: true };
    const u = a.update(input(5000, { engine: eng, alerts: [alert('AI_DETECTED', 'ev-1', 5900)] }));
    expect(phases(u)).toEqual(['started:possible_off_screen_reading']);
    const e = u[0].event;
    expect(e.id).toBe('alert-ev-1');
    expect(e.gated).toBe(true);
    expect(e.forced).toBe(false);
    expect(e.startMs).toBe(4900); // alert time minus origin
    expect(e.endMs).toBeNull();
    expect(e.confidence).toBeCloseTo(0.824, 3);
    expect(e.measurements.patternConfidencePct).toBe(82.4);
    expect(e.measurements.signal_rhythm).toBe(0.9);
    expect(e.explanation.toLowerCase()).toContain('possible');
    expect(e.limitations.length).toBeGreaterThan(20);
    expect(a.activeIds()).toEqual(['alert-ev-1']);
  });

  it('maps the second alert type to unusual_movement_pattern', () => {
    const a = new EventAdapter(ORIGIN);
    const u = a.update(input(5000, { engine: { ...blank(), falseActive: true }, alerts: [alert('FALSE', 'ev-2', 5000)] }));
    expect(phases(u)).toEqual(['started:unusual_movement_pattern']);
  });

  it('marks forced alerts', () => {
    const a = new EventAdapter(ORIGIN);
    const u = a.update(input(5000, { engine: { ...blank(), aiActive: true }, alerts: [alert('AI_DETECTED', 'ev-1', 5000, true)] }));
    expect(u[0].event.forced).toBe(true);
  });

  it('merges a repeated alert of the same type into the ongoing event', () => {
    const a = new EventAdapter(ORIGIN);
    const eng = { ...blank(), aiActive: true };
    a.update(input(5000, { engine: eng, alerts: [alert('AI_DETECTED', 'ev-1', 5000)] }));
    const u = a.update(input(16000, { engine: eng, alerts: [alert('AI_DETECTED', 'ev-2', 16000)] }));
    expect(phases(u)).toEqual(['updated:possible_off_screen_reading']);
    expect(u[0].event.id).toBe('alert-ev-1');
  });

  it('sends throttled updates while ongoing and ends when the sustained condition stops', () => {
    const a = new EventAdapter(ORIGIN);
    const eng = { ...blank(), aiActive: true, smoothed: 80 };
    a.update(input(5000, { engine: eng, alerts: [alert('AI_DETECTED', 'ev-1', 5000)] }));
    expect(a.update(input(5400, { engine: eng }))).toEqual([]);
    const upd = a.update(input(5000 + EVENT_TIMING.updateEveryMs, { engine: eng }));
    expect(phases(upd)).toEqual(['updated:possible_off_screen_reading']);
    const end = a.update(input(8000, { engine: { ...blank(), aiActive: false } }));
    expect(phases(end)).toEqual(['ended:possible_off_screen_reading']);
    expect(end[0].event.endMs).toBe(8000);
    expect(a.activeIds()).toEqual([]);
  });

  it('keeps ongoing events when no engine state is available', () => {
    const a = new EventAdapter(ORIGIN);
    a.update(input(5000, { engine: { ...blank(), aiActive: true }, alerts: [alert('AI_DETECTED', 'ev-1', 5000)] }));
    expect(a.update(input(5100, { engine: null }))).toEqual([]);
    expect(a.activeIds()).toHaveLength(1);
  });

  it('creates no gated event without an alert', () => {
    const a = new EventAdapter(ORIGIN);
    expect(a.update(input(5000, { engine: { ...blank(), aiActive: true, falseActive: true } }))).toEqual([]);
  });
});

describe('face_not_detected', () => {
  it('follows the tracker no-subject status', () => {
    const a = new EventAdapter(ORIGIN);
    expect(a.update(input(1000))).toEqual([]);
    const s = a.update(input(2000, { status: 'no-subject', faceCount: 0 }));
    expect(phases(s)).toEqual(['started:face_not_detected']);
    expect(s[0].event.gated).toBe(false);
    expect(s[0].event.confidence).toBe(1);
    const up = a.update(input(3000, { status: 'no-subject', faceCount: 0 }));
    expect(up[0].event.measurements.durationMs).toBe(1000);
    const e = a.update(input(3500));
    expect(phases(e)).toEqual(['ended:face_not_detected']);
    expect(e[0].event.endMs).toBe(3500);
  });
});

describe('multiple_faces', () => {
  it('needs the faces to persist before it starts', () => {
    const a = new EventAdapter(ORIGIN);
    expect(a.update(input(1000, { faceCount: 2 }))).toEqual([]);
    expect(a.update(input(1500, { faceCount: 2 }))).toEqual([]);
    const s = a.update(input(1000 + EVENT_TIMING.multiFaceStartMs, { faceCount: 2 }));
    expect(phases(s)).toEqual(['started:multiple_faces']);
    expect(s[0].event.startMs).toBe(1000);
    expect(s[0].event.measurements.faceCount).toBe(2);
  });

  it('ignores a one-frame flicker', () => {
    const a = new EventAdapter(ORIGIN);
    a.update(input(1000, { faceCount: 2 }));
    a.update(input(1100, { faceCount: 1 }));
    expect(a.update(input(2200, { faceCount: 2 }))).toEqual([]);
  });

  it('ends after the faces are gone for the end hold time', () => {
    const a = new EventAdapter(ORIGIN);
    a.update(input(1000, { faceCount: 2 }));
    a.update(input(2100, { faceCount: 2 }));
    expect(a.update(input(2200, { faceCount: 1 }))).toEqual([]);
    const e = a.update(input(2200 + EVENT_TIMING.multiFaceEndMs, { faceCount: 1 }));
    expect(phases(e)).toEqual(['ended:multiple_faces']);
  });
});

describe('closeAll', () => {
  it('ends every ongoing event once', () => {
    const a = new EventAdapter(ORIGIN);
    a.update(input(5000, { engine: { ...blank(), aiActive: true }, alerts: [alert('AI_DETECTED', 'ev-1', 5000)], status: 'no-subject' }));
    const u = a.closeAll(9000);
    expect(u.map((x) => x.phase)).toEqual(['ended', 'ended']);
    expect(u.every((x) => x.event.endMs === 9000)).toBe(true);
    expect(a.closeAll(9100)).toEqual([]);
  });
});
