import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../fusion/config';
import { Engine, ZERO_SIGNALS, type AlertEvent, type EngineState } from '../../fusion/engine';
import { emptyContributions } from '../../fusion/fuse';
import { makeBaseline, readingSamples, sample, steadySamples } from '../../demo/synthetic';
import { bandLabel, gateRows, GateLog, HOT_ABOVE, readingCycles, signalRows } from './signals';

const blank = (): EngineState => new Engine(() => DEFAULT_CONFIG).getState();
const live = (over: Partial<EngineState> = {}): EngineState => ({ ...blank(), active: true, calibrating: false, ...over });
const byId = (rows: ReturnType<typeof signalRows>, id: string) => rows.find((r) => r.id === id)!;

const alertOf = (type: AlertEvent['type'], tMs: number): AlertEvent => ({
  id: 'ev-1',
  type,
  tMs,
  confidence: 80,
  signals: { ...ZERO_SIGNALS },
  contributions: emptyContributions(),
  transcript: '',
  contradiction: null,
  manual: false,
});

describe('signalRows', () => {
  it('lists exactly the engine values, in order', () => {
    expect(signalRows(live(), 2).map((r) => r.id)).toEqual([
      'smoothed',
      'raw',
      'band',
      'reading',
      'rhythm',
      'fixation',
      'eyeContact',
      'regularity',
      'darting',
      'blink',
      'dwell',
      'contradiction',
      'latency',
      'cycles',
      'points_reading',
      'points_darting',
      'points_blink',
      'points_dwell',
      'points_contradiction',
      'points_latency',
    ]);
  });

  it('shows every leaf signal of the engine', () => {
    const ids = signalRows(live(), null).map((r) => r.id);
    for (const k of Object.keys(ZERO_SIGNALS)) expect(ids).toContain(k);
  });

  it('highlights 0-1 values strictly above 0.5', () => {
    const e = live({ reading: 0.9, signals: { ...ZERO_SIGNALS, rhythm: 0.5, fixation: 0.51, darting: 1, blink: 0.2 } });
    const rows = signalRows(e, 1);
    expect(HOT_ABOVE).toBe(0.5);
    expect(byId(rows, 'rhythm').hot).toBe(false); // exactly 0.5 is not above
    expect(byId(rows, 'fixation').hot).toBe(true);
    expect(byId(rows, 'darting').hot).toBe(true);
    expect(byId(rows, 'blink').hot).toBe(false);
    expect(byId(rows, 'reading').hot).toBe(true);
    expect(byId(rows, 'fixation').text).toBe('0.51 \u25B2');
    expect(byId(rows, 'blink').text).toBe('0.20');
  });

  it('never highlights the 0-100 values, the cycles count or points', () => {
    const e = live({ smoothed: 95, raw: 98, contributions: { ...emptyContributions(), reading: 60 } });
    const rows = signalRows(e, 7);
    for (const id of ['smoothed', 'raw', 'band', 'cycles', 'points_reading']) expect(byId(rows, id).hot).toBe(false);
    expect(byId(rows, 'smoothed').text).toBe('95.0');
    expect(byId(rows, 'cycles').text).toBe('7');
    expect(byId(rows, 'points_reading').text).toBe('60.0');
  });

  it('shows n/a before the first frame and for a missing cycles count', () => {
    const rows = signalRows(null, null);
    expect(rows.every((r) => r.text === 'n/a' && !r.hot)).toBe(true);
    expect(byId(signalRows(live(), null), 'cycles').text).toBe('n/a');
  });

  it('shows n/a for non-finite values and never highlights them', () => {
    const e = live({ signals: { ...ZERO_SIGNALS, darting: Number.NaN } });
    expect(byId(signalRows(e, null), 'darting')).toMatchObject({ text: 'n/a', hot: false });
  });
});

describe('bandLabel', () => {
  it('uses neutral names', () => {
    expect(bandLabel('NORMAL')).toBe('normal');
    expect(bandLabel('SUSPICIOUS')).toBe('elevated');
    expect(bandLabel('ALERT')).toBe('high');
  });
});

describe('gate state (engine outputs only)', () => {
  it('shows the sustained flags, categories and calibration state', () => {
    const log = new GateLog();
    const rows = gateRows(live({ aiActive: true, categories: ['visual', 'temporal'] }), log, 10000);
    const get = (id: string) => rows.find((r) => r.id === id)!.text;
    expect(get('engine_active')).toBe('yes');
    expect(get('categories')).toBe('visual, temporal');
    expect(get('sustained_ai')).toBe('yes');
    expect(get('sustained_move')).toBe('no');
    expect(get('alert_now')).toBe('no');
    expect(get('alerts_seen')).toBe('0, last never');
    expect(get('forced')).toBe('no');
    expect(gateRows(blank(), log, 0).find((r) => r.id === 'engine_active')!.text).toBe('no (calibrating)');
    expect(gateRows(live({ categories: [] }), log, 0).find((r) => r.id === 'categories')!.text).toBe('none');
  });

  it('reports alerts with neutral names only', () => {
    const log = new GateLog();
    const a = alertOf('AI_DETECTED', 4000);
    log.observe(null);
    log.observe(a);
    const rows = gateRows(live({ alert: a, forced: 'FALSE' }), log, 6500);
    const get = (id: string) => rows.find((r) => r.id === id)!.text;
    expect(get('alert_now')).toBe('possible_off_screen_reading');
    expect(get('alerts_seen')).toBe('1, last 2.5 s ago (possible_off_screen_reading)');
    expect(get('forced')).toBe('unusual_movement_pattern');
    expect(JSON.stringify(rows)).not.toMatch(/AI_DETECTED|FALSE/);
  });

  it('counts alerts and resets', () => {
    const log = new GateLog();
    log.observe(alertOf('FALSE', 1000));
    log.observe(alertOf('AI_DETECTED', 5000));
    expect(log.count).toBe(2);
    expect(log.lastAtMs).toBe(5000);
    log.reset();
    expect(log).toMatchObject({ count: 0, lastAtMs: null, lastType: null });
  });

  it('has the same number of rows with and without an engine state', () => {
    const log = new GateLog();
    expect(gateRows(null, log, null)).toHaveLength(gateRows(live(), log, 0).length);
    expect(gateRows(null, log, null).every((r) => r.text === 'n/a')).toBe(true);
  });
});

describe('readingCycles', () => {
  const baseline = makeBaseline();
  it('is null before the baseline exists', () => {
    expect(readingCycles([sample(0, 0, 0)], null, 0)).toBeNull();
  });
  it('counts line-reading cycles with the existing detector, and zero for steady gaze', () => {
    const steady = steadySamples(0, 8000, { seed: 1 });
    expect(readingCycles(steady, baseline, 8000)).toBe(0);
    const reading = readingSamples(0, 12000, { seed: 3 });
    const n = readingCycles(reading, baseline, 12000);
    expect(n).not.toBeNull();
    expect(n as number).toBeGreaterThanOrEqual(2);
  });
});
