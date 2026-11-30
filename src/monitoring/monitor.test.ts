import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../fusion/config';
import { resolveConfig, type MonitoringConfigInput } from './config';
import { BASELINE, ON_SCREEN, PHONE_BELOW, PHONE_BESIDE_LEFT, PHONE_BESIDE_RIGHT, sample, THINKING_UP } from './fixtures';
import { InterviewMonitor, type MonitorInput } from './monitor';
import type { Incident, MonitorEvent } from './types';

const FACE = { x: 0.35, y: 0.25, w: 0.3, h: 0.4 };
const STEP = 250;

function make(over: MonitoringConfigInput = {}) {
  const cfg = resolveConfig({ warmupMs: 0, ...over });
  const m = new InterviewMonitor({ sessionId: 'S1', candidateId: 'C-7', getConfig: () => cfg, getDetectorConfig: () => DEFAULT_CONFIG });
  m.begin(0);
  return m;
}

const present = (t: number, gaze: Parameters<typeof sample>[1] = ON_SCREEN, over: Partial<MonitorInput> = {}): MonitorInput => ({
  tMs: t,
  status: 'tracking',
  sample: sample(t, gaze),
  faceBoxes: [FACE],
  trackedIndex: 0,
  baseline: BASELINE,
  hidden: false,
  paused: false,
  videoUsable: true,
  ...over,
});

const absent = (t: number, over: Partial<MonitorInput> = {}): MonitorInput => ({
  tMs: t,
  status: 'no-subject',
  sample: null,
  faceBoxes: [],
  trackedIndex: -1,
  baseline: BASELINE,
  hidden: false,
  paused: false,
  videoUsable: true,
  ...over,
});

/** Step the monitor over [from, to] and collect events. `build` makes the input for each time. */
function drive(m: InterviewMonitor, from: number, to: number, build: (t: number) => MonitorInput) {
  const events: MonitorEvent[] = [];
  let state = m.getState();
  for (let t = from; t <= to; t += STEP) {
    const r = m.step(build(t));
    state = r.state;
    events.push(...r.events);
  }
  return { events, state };
}

const opened = (events: MonitorEvent[], type?: Incident['type']): Incident[] =>
  events.flatMap((e) => (e.kind === 'incident_opened' && (!type || e.incident.type === type) ? [e.incident] : []));
const closed = (events: MonitorEvent[]): Incident[] => events.flatMap((e) => (e.kind === 'incident_closed' ? [e.incident] : []));

describe('out of frame through the monitor', () => {
  it('alerts after 3 s of absence, shows the banner, and dismisses it when the face returns', () => {
    const m = make();
    drive(m, 0, 750, present);
    const a = drive(m, 1000, 3750, absent);
    expect(opened(a.events)).toEqual([]);
    expect(a.state.bannerVisible).toBe(false);
    const b = drive(m, 4000, 4000, absent);
    expect(opened(b.events, 'out_of_frame')).toHaveLength(1);
    expect(b.events.some((e) => e.kind === 'out_of_frame_alert' && e.warnings === 1)).toBe(true);
    expect(b.state.bannerVisible).toBe(true);
    expect(b.state.status).toBe('out_of_frame');
    expect(b.state.warnings).toBe(1);

    const back = drive(m, 6000, 6000, present);
    expect(back.state.bannerVisible).toBe(false);
    expect(back.state.status).toBe('ok');
    const inc = closed(back.events)[0];
    expect(inc).toMatchObject({ type: 'out_of_frame', startMs: 1000, endMs: 6000, durationMs: 5000, reviewed: 'none', candidateId: 'C-7', sessionId: 'S1' });
  });

  it('logs the candidate, the session, a hedged reason and the signal', () => {
    const m = make();
    drive(m, 0, 500, present);
    const inc = opened(drive(m, 1000, 4000, absent).events, 'out_of_frame')[0];
    expect(inc.reason).toMatch(/not visible in the camera frame/);
    expect(inc.reason).toMatch(/For human review/);
    expect(inc.signals).toEqual([{ name: 'face-absent', strength: 1 }]);
    expect(inc.warning).toBe(1);
  });

  it('never ends or stops anything: warnings keep counting past the maximum', () => {
    const m = make({ maxWarnings: 2, cooldownMs: 1000 });
    let t = 0;
    let last = m.getState();
    for (let i = 0; i < 5; i++) {
      drive(m, t, t + 500, present);
      last = drive(m, t + 750, t + 4500, absent).state;
      t += 6000;
    }
    expect(last.warnings).toBe(5);
    expect(last.maxWarnings).toBe(2);
    expect(last.bannerVisible).toBe(true);
  });

  it.each([
    ['the tab is hidden', { hidden: true }],
    ['the session is paused', { paused: true }],
    ['the picture is unusable', { videoUsable: false }],
  ])('raises nothing while %s, and restarts the timer on return', (_name, flag) => {
    const m = make();
    drive(m, 0, 500, present);
    const away = drive(m, 750, 20000, (t) => absent(t, flag));
    expect(away.events).toEqual([]);
    expect(away.state.status).toBe('suspended');
    // Visible again: the timer starts from zero, so the alert comes 3 s after this, not at once.
    const soon = drive(m, 20250, 22750, absent);
    expect(soon.events).toEqual([]);
    expect(opened(drive(m, 23000, 23250, absent).events, 'out_of_frame')).toHaveLength(1);
  });

  it('reports which cause is holding the checks', () => {
    const m = make();
    expect(drive(m, 0, 500, (t) => present(t, ON_SCREEN, { hidden: true })).state.suspendedBy).toBe('hidden');
    expect(drive(m, 750, 1000, (t) => present(t, ON_SCREEN, { paused: true })).state.suspendedBy).toBe('paused');
    expect(drive(m, 1250, 1500, (t) => present(t, ON_SCREEN, { videoUsable: false })).state.suspendedBy).toBe('video');
  });

  it('closes an open alert when the checks are suspended', () => {
    const m = make();
    drive(m, 0, 500, present);
    drive(m, 1000, 4000, absent);
    const r = drive(m, 4250, 4250, (t) => absent(t, { hidden: true }));
    expect(closed(r.events)).toHaveLength(1);
    expect(r.state.bannerVisible).toBe(false);
  });

  it('does nothing before the baseline is measured', () => {
    const m = make();
    const r = drive(m, 0, 20000, (t) => absent(t, { status: 'calibrating', baseline: null }));
    expect(r.events).toEqual([]);
    expect(r.state.status).toBe('calibrating');
  });

  it('treats a face mostly outside the frame as out of frame', () => {
    const m = make();
    drive(m, 0, 500, present);
    const edge = { x: -0.35, y: 0.3, w: 0.4, h: 0.4 };
    const r = drive(m, 750, 4000, (t) => ({ ...present(t), faceBoxes: [edge] }));
    expect(opened(r.events, 'out_of_frame')).toHaveLength(1);
  });

  it('only throttles checks to the interval: calling every frame gives the same result', () => {
    const m = make();
    const events: MonitorEvent[] = [];
    for (let t = 0; t <= 5000; t += 33) events.push(...m.step(t < 1000 ? present(t) : absent(t)).events);
    expect(opened(events, 'out_of_frame')).toHaveLength(1);
  });
});

describe('camera issues', () => {
  it('logs a closed camera_issue incident with the cause, and never adds a warning', () => {
    const m = make();
    const ev = m.logCameraIssue('permission_denied', 1000);
    expect(ev).toHaveLength(1);
    const inc = opened(ev, 'camera_issue')[0];
    expect(inc).toMatchObject({ type: 'camera_issue', detail: 'permission_denied', startMs: 1000, endMs: 1000, durationMs: 0 });
    expect(inc.reason).toMatch(/denied/);
    expect(m.getState().warnings).toBe(0);
  });

  it('does not log the same problem twice in a few seconds, but logs a different one', () => {
    const m = make();
    expect(m.logCameraIssue('camera_disconnected', 1000)).toHaveLength(1);
    expect(m.logCameraIssue('camera_disconnected', 3000)).toHaveLength(0);
    expect(m.logCameraIssue('track_paused', 3000)).toHaveLength(1);
    expect(m.logCameraIssue('camera_disconnected', 7000)).toHaveLength(1);
  });

  it('gives each incident its own id', () => {
    const m = make();
    const a = opened(m.logCameraIssue('model_load_failed', 0))[0];
    const b = opened(m.logCameraIssue('object_detector_failed', 0))[0];
    expect(a.id).not.toBe(b.id);
  });
});

describe('possible phone use through the monitor', () => {
  /** Calibration (resting head pose), a quiet stretch, then two bursts of looking at a phone. */
  function scenario(m: InterviewMonitor, gaze: Parameters<typeof sample>[1], bursts = 2, burstMs = 14000, gapMs = 3000) {
    const events: MonitorEvent[] = [];
    let state = m.getState();
    const push = (r: ReturnType<typeof drive>) => {
      events.push(...r.events);
      state = r.state;
    };
    push(drive(m, 0, 2000, (t) => ({ ...present(t, { pitch: 2, yaw: 1 }), status: 'calibrating', baseline: null })));
    push(drive(m, 2250, 6000, (t) => present(t, { pitch: 2, yaw: 1 })));
    let t = 6250;
    for (let i = 0; i < bursts; i++) {
      push(drive(m, t, t + burstMs, (x) => present(x, gaze)));
      t += burstMs + STEP;
      push(drive(m, t, t + gapMs, (x) => present(x, { pitch: 2, yaw: 1 })));
      t += gapMs + STEP;
    }
    return { events, state };
  }

  it('raises one hedged incident after the pattern repeats, and not after a single episode', () => {
    const once = scenario(make(), PHONE_BELOW, 1);
    expect(opened(once.events, 'possible_phone_use')).toEqual([]);
    const twice = scenario(make(), PHONE_BELOW, 2);
    const incidents = opened(twice.events, 'possible_phone_use');
    expect(incidents).toHaveLength(1);
    const inc = incidents[0];
    expect(inc.repeats).toBe(2);
    expect(inc.signals.find((s) => s.name === 'gaze')?.strength).toBeGreaterThan(0.3);
    expect(inc.signals.find((s) => s.name === 'head-pose')?.strength).toBeGreaterThan(0.3);
    expect(inc.reason).toMatch(/Possible phone use/);
    expect(inc.reason).toMatch(/pattern consistent with reading from a screen/);
    expect(inc.reason).toMatch(/below the camera/);
    expect(inc.reason).toMatch(/For human review/);
  });

  it('shows the live phone status building, then flagged', () => {
    const m = make();
    const statuses = new Set<string>();
    const events: MonitorEvent[] = [];
    drive(m, 0, 2000, (t) => ({ ...present(t, { pitch: 2, yaw: 1 }), status: 'calibrating', baseline: null }));
    drive(m, 2250, 6000, (t) => present(t, { pitch: 2, yaw: 1 }));
    for (let t = 6250; t <= 40000; t += STEP) {
      const gaze = (t < 20000 || (t > 23000 && t < 37000)) && t > 6250 ? PHONE_BELOW : { pitch: 2, yaw: 1 };
      const r = m.step(present(t, gaze));
      events.push(...r.events);
      statuses.add(r.state.phone);
    }
    expect(statuses.has('building')).toBe(true);
    expect(statuses.has('flagged')).toBe(true);
  });

  it.each([
    ['right', PHONE_BESIDE_RIGHT],
    ['left', PHONE_BESIDE_LEFT],
  ])('raises an incident for a phone beside the laptop, on the %s', (_side, gaze) => {
    const r = scenario(make(), gaze, 2);
    const inc = opened(r.events, 'possible_phone_use')[0];
    expect(inc).toBeDefined();
    expect(inc.reason).toMatch(/beside the laptop/);
  });

  it('gives the same result for a mirrored phone position', () => {
    const a = opened(scenario(make(), PHONE_BESIDE_RIGHT, 2).events, 'possible_phone_use').length;
    const b = opened(scenario(make(), PHONE_BESIDE_LEFT, 2).events, 'possible_phone_use').length;
    expect(a).toBe(b);
    expect(a).toBe(1);
  });

  it('raises nothing for a long stretch of looking up to think', () => {
    const r = scenario(make(), THINKING_UP, 3, 25000, 3000);
    expect(opened(r.events, 'possible_phone_use')).toEqual([]);
  });

  it('raises nothing when the gaze goes below the camera but the head stays at rest and no object is seen', () => {
    const r = scenario(make(), { av: 18 }, 3, 20000, 3000);
    expect(opened(r.events, 'possible_phone_use')).toEqual([]);
  });

  it('raises nothing in notes mode, and says so in the status', () => {
    const m = make({ notesMode: true });
    const r = scenario(m, PHONE_BELOW, 3);
    expect(opened(r.events, 'possible_phone_use')).toEqual([]);
    expect(r.state.phone).toBe('notes_mode');
  });

  it('lets the object signal support, but not carry, a detection', () => {
    const m = make();
    // Object alone, looking at the screen: nothing.
    drive(m, 0, 2000, (t) => ({ ...present(t, { pitch: 2, yaw: 1 }), status: 'calibrating', baseline: null }));
    const solo = drive(m, 2250, 60000, (t) => present(t, { pitch: 2, yaw: 1 }, { objectScore: 1 }));
    expect(opened(solo.events, 'possible_phone_use')).toEqual([]);
  });

  it('does not raise an incident while the checks are suspended', () => {
    const m = make();
    const r = drive(m, 0, 60000, (t) => present(t, PHONE_BELOW, { paused: true }));
    expect(r.events).toEqual([]);
  });

  it('closes the incident when the pattern ends', () => {
    const r = scenario(make(), PHONE_BELOW, 2, 14000, 6000);
    const c = closed(r.events).filter((i) => i.type === 'possible_phone_use');
    expect(c).toHaveLength(1);
    expect(c[0].endMs).not.toBeNull();
    expect(c[0].durationMs).toBeGreaterThan(0);
  });
});

describe('closeAll and reset', () => {
  it('closes open incidents at the end of the session', () => {
    const m = make();
    drive(m, 0, 500, present);
    drive(m, 1000, 4000, absent);
    const events = m.closeAll(5000);
    expect(closed(events)).toHaveLength(1);
    expect(m.closeAll(6000)).toEqual([]);
  });

  it('starts clean after begin()', () => {
    const m = make();
    drive(m, 0, 500, present);
    drive(m, 1000, 4000, absent);
    expect(m.getState().warnings).toBe(1);
    m.begin(100000);
    expect(m.getState().warnings).toBe(0);
    expect(m.getState().status).toBe('off');
  });
});
