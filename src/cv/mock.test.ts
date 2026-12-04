import { describe, expect, it } from 'vitest';
import { createMockEngine } from './mock';
import { runFullMock } from './testkit';
import { CONTRACT_VERSION, type CvEventUpdate, type FrameObservation } from './types';

const flush = () => new Promise((r) => setTimeout(r, 0));
const NEUTRAL = new Set(['possible_off_screen_reading', 'unusual_movement_pattern', 'face_not_detected', 'multiple_faces']);

describe('mock engine', () => {
  it('plays the scenario through the shared adapters', async () => {
    const run = await runFullMock();
    expect(run.states).toEqual(['starting', 'running', 'stopped']);
    expect(run.observations.length).toBeGreaterThan(1500);

    for (const o of run.observations) {
      expect(o.simulated).toBe(true);
      expect(Number.isFinite(o.timestampMs)).toBe(true);
      expect(o.timestampMs).toBe(o.clockMs - 1000);
    }
    // monotonic time
    for (let i = 1; i < run.observations.length; i++) {
      expect(run.observations[i].clockMs).toBeGreaterThanOrEqual(run.observations[i - 1].clockMs);
    }
    // calibration first, then tracking
    expect(run.observations[0].status).toBe('calibrating');
    expect(run.observations[0].gaze.direction).toBe('unknown');
    expect(run.observations.at(-1)?.calibration.complete).toBe(true);
  });

  it('emits only neutral event types, with both gated types in the demo scenario', async () => {
    const { updates } = await runFullMock();
    const types = new Set(updates.map((u) => u.event.type));
    for (const t of types) expect(NEUTRAL.has(t)).toBe(true);
    expect(types.has('possible_off_screen_reading')).toBe(true);
    expect(types.has('unusual_movement_pattern')).toBe(true);
    const started = updates.filter((u) => u.phase === 'started');
    expect(started.every((u) => u.event.gated)).toBe(true);
    expect(started.every((u) => !u.event.forced)).toBe(true);
  });

  it('starts and ends every event exactly once, with a stable id', async () => {
    const { updates } = await runFullMock();
    const byId = new Map<string, CvEventUpdate[]>();
    for (const u of updates) byId.set(u.event.id, [...(byId.get(u.event.id) ?? []), u]);
    expect(byId.size).toBeGreaterThan(0);
    for (const list of byId.values()) {
      expect(list.filter((u) => u.phase === 'started')).toHaveLength(1);
      expect(list.filter((u) => u.phase === 'ended')).toHaveLength(1);
      expect(list[0].phase).toBe('started');
      expect(list.at(-1)?.phase).toBe('ended');
    }
  });

  it('lists ongoing event ids on observations', async () => {
    const run = await runFullMock();
    const withActive = run.observations.filter((o) => o.activeEventIds.length > 0);
    expect(withActive.length).toBeGreaterThan(0);
    const known = new Set(run.updates.map((u) => u.event.id));
    for (const o of withActive) for (const id of o.activeEventIds) expect(known.has(id)).toBe(true);
  });

  it('summarizes the session', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    await m.start();
    for (; clock < 62000 && m.state === 'running'; clock += 33) m.tick(clock);
    const s = m.getSummary();
    expect(s.simulated).toBe(true);
    expect(s.calibrated).toBe(true);
    expect(s.dataSufficiency).toBe('sufficient');
    expect(s.gazeDistribution).not.toBeNull();
    expect(s.events.length).toBeGreaterThan(0);
    expect(s.events.every((e) => e.endMs !== null)).toBe(true);
    expect(s.durationMs).toBeGreaterThan(55000);
  });

  it('marks forced alerts as forced', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    const got: CvEventUpdate[] = [];
    m.onEvent((u) => got.push(u));
    await m.start();
    for (; clock < 12000; clock += 33) m.tick(clock);
    m.force('possible_off_screen_reading', clock);
    for (; clock < 16500; clock += 33) m.tick(clock);
    await flush();
    const started = got.find((u) => u.phase === 'started');
    expect(started?.event.type).toBe('possible_off_screen_reading');
    expect(started?.event.forced).toBe(true);
  });
});

describe('mock lifecycle', () => {
  it('follows the lifecycle rules', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    const states: string[] = [];
    m.onStateChange((s) => states.push(s));
    expect(m.state).toBe('idle');
    expect(m.contractVersion).toBe(CONTRACT_VERSION);
    expect(m.simulated).toBe(true);

    await m.start();
    await expect(m.start()).rejects.toMatchObject({ code: 'invalid_state' });
    m.pause();
    expect(m.state).toBe('paused');
    m.resume();
    expect(m.state).toBe('running');
    m.stop();
    m.stop();
    expect(m.state).toBe('stopped');
    await m.start();
    expect(m.state).toBe('running');
    await flush();
    expect(states).toEqual(['starting', 'running', 'paused', 'running', 'stopped', 'starting', 'running']);
    clock += 1;
  });

  it('keeps subscriptions across restarts and honors unsubscribe', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    const a: FrameObservation[] = [];
    const b: FrameObservation[] = [];
    const offB = m.onObservation((o) => b.push(o));
    m.onObservation((o) => a.push(o));
    await m.start();
    m.tick(clock + 100);
    await flush();
    offB();
    m.stop();
    await m.start();
    clock = 5000;
    m.tick(clock + 100);
    await flush();
    expect(a.length).toBeGreaterThan(1);
    expect(b.length).toBe(1);
  });

  it('isolates a throwing subscriber', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    const seen: number[] = [];
    m.onObservation(() => {
      throw new Error('subscriber bug');
    });
    m.onObservation((o) => seen.push(o.timestampMs));
    await m.start();
    m.tick(clock + 200);
    await flush();
    expect(seen.length).toBeGreaterThan(0);
  });

  it('ends ongoing events on pause and does not count the pause as active time', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    await m.start();
    for (; clock < 20000; clock += 33) m.tick(clock); // reading episode starts at 17 s
    const before = m.getSummary();
    m.pause();
    expect(m.getSummary().events.every((e) => e.endMs !== null)).toBe(true);
    clock += 120000;
    m.resume();
    m.tick(clock + 100);
    expect(m.getSummary().durationMs - before.durationMs).toBeLessThan(500);
  });

  it('passes speech calls to the fusion engine', async () => {
    let clock = 1000;
    const m = createMockEngine({ now: () => clock, autoRun: false });
    await m.start();
    expect(m.addTranscript('I have 5 years of experience with Python.', clock)).toBeNull();
    expect(m.addTranscript('I have 9 years of experience with Python.', clock + 10)).not.toBeNull();
    m.onSpeechEnd(clock);
    m.onSpeechStart(clock + 100, null);
    m.setSpeechCadence(120);
  });
});
