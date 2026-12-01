import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config';
import { initOutOfFrame, isFacePresent, stepOutOfFrame, visibleFraction, type OutOfFrameEvent, type OutOfFrameState } from './outOfFrame';

const cfg = resolveConfig();
const FACE = { x: 0.35, y: 0.25, w: 0.3, h: 0.4 };

/** Run the timer over a list of [time, present, suspended] steps and collect every event. */
function run(
  steps: Array<[number, boolean, boolean?]>,
  c = { absenceThresholdMs: 3000, cooldownMs: 10000 },
  start: OutOfFrameState = initOutOfFrame(),
) {
  let state = start;
  const events: OutOfFrameEvent[] = [];
  for (const [tMs, present, suspended = false] of steps) {
    const r = stepOutOfFrame(state, { tMs, present, suspended }, c);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

const absentFor = (from: number, to: number, step = 250): Array<[number, boolean]> => {
  const out: Array<[number, boolean]> = [];
  for (let t = from; t <= to; t += step) out.push([t, false]);
  return out;
};

describe('visibleFraction', () => {
  it('is 1 for a box inside the frame', () => {
    expect(visibleFraction(FACE)).toBeCloseTo(1, 10);
  });

  it('is the clipped share when a box runs off an edge', () => {
    expect(visibleFraction({ x: -0.1, y: 0.2, w: 0.4, h: 0.4 })).toBeCloseTo(0.75, 5);
    expect(visibleFraction({ x: 0.8, y: 0.2, w: 0.4, h: 0.4 })).toBeCloseTo(0.5, 5);
  });

  it('is 0 for a box fully outside, empty or invalid', () => {
    expect(visibleFraction({ x: 1.2, y: 0.2, w: 0.2, h: 0.2 })).toBe(0);
    expect(visibleFraction({ x: 0.2, y: 0.2, w: 0, h: 0.2 })).toBe(0);
    expect(visibleFraction({ x: 0.2, y: 0.2, w: Number.NaN, h: 0.2 })).toBe(0);
  });
});

describe('isFacePresent', () => {
  it('is true for a centred face', () => {
    expect(isFacePresent([FACE], 0, cfg)).toBe(true);
  });

  it('is false with no face, or when the tracker has no tracked face', () => {
    expect(isFacePresent([], -1, cfg)).toBe(false);
    expect(isFacePresent([FACE], -1, cfg)).toBe(false);
    expect(isFacePresent([FACE], 3, cfg)).toBe(false);
  });

  it('is false when most of the face is outside the frame', () => {
    expect(isFacePresent([{ x: -0.3, y: 0.3, w: 0.4, h: 0.4 }], 0, cfg)).toBe(false);
  });

  it('is false when the face centre is at or beyond an edge, even if the box is mostly visible', () => {
    // Centre at x = 0.03, inside the 0.04 margin.
    expect(isFacePresent([{ x: -0.07, y: 0.3, w: 0.2, h: 0.2 }], 0, resolveConfig({ minVisibleFraction: 0.05 }))).toBe(false);
    expect(isFacePresent([{ x: 0.3, y: 0.96, w: 0.1, h: 0.1 }], 0, resolveConfig({ minVisibleFraction: 0.05 }))).toBe(false);
  });

  it('is true for a face near an edge when the centre is clear of the margin', () => {
    expect(isFacePresent([{ x: 0.0, y: 0.3, w: 0.2, h: 0.2 }], 0, cfg)).toBe(true);
  });

  it('follows the margin and visible-share settings', () => {
    const box = { x: 0.7, y: 0.3, w: 0.3, h: 0.3 };
    expect(isFacePresent([box], 0, resolveConfig({ edgeMargin: 0.04 }))).toBe(true);
    expect(isFacePresent([box], 0, resolveConfig({ edgeMargin: 0.2 }))).toBe(false);
  });
});

describe('stepOutOfFrame: threshold and timer', () => {
  it('does not alert just before the threshold and alerts exactly at it', () => {
    expect(run([[0, true], ...absentFor(1000, 3999)]).events).toEqual([]);
    const at = run([[0, true], ...absentFor(1000, 4000)]);
    expect(at.events).toEqual([{ kind: 'alert', tMs: 4000, absentSinceMs: 1000, warnings: 1 }]);
  });

  it('alerts only once for one continuous absence', () => {
    const r = run(absentFor(0, 60000, 500));
    expect(r.events.filter((e) => e.kind === 'alert')).toHaveLength(1);
    expect(r.state.warnings).toBe(1);
  });

  it('resets the timer when the face returns, so two short absences never add up', () => {
    const steps: Array<[number, boolean]> = [...absentFor(0, 2500), [2750, true], ...absentFor(3000, 5500)];
    expect(run(steps).events).toEqual([]);
  });

  it('measures a new absence from where it started', () => {
    const r = run([[0, true], ...absentFor(500, 2000), [2250, true], ...absentFor(5000, 8000)]);
    expect(r.events).toEqual([{ kind: 'alert', tMs: 8000, absentSinceMs: 5000, warnings: 1 }]);
  });

  it('honours a different threshold', () => {
    const r = run(absentFor(0, 1500), { absenceThresholdMs: 1000, cooldownMs: 0 });
    expect(r.events[0]).toMatchObject({ kind: 'alert', tMs: 1000 });
  });

  it('ends an alerted absence with its duration when the face returns', () => {
    const r = run([...absentFor(0, 4000), [6000, true]]);
    expect(r.events[1]).toEqual({ kind: 'end', tMs: 6000, absentSinceMs: 0, durationMs: 6000, reason: 'returned' });
  });

  it('emits no end event for a short absence that never alerted', () => {
    expect(run([...absentFor(0, 1500), [2000, true]]).events).toEqual([]);
  });
});

describe('stepOutOfFrame: cooldown and warnings', () => {
  it('defers a new absence inside the cooldown until the cooldown ends', () => {
    const r = run([...absentFor(0, 4000), [5000, true], ...absentFor(6000, 14000)]);
    const alerts = r.events.filter((e) => e.kind === 'alert');
    expect(alerts.map((e) => e.tMs)).toEqual([3000, 13000]);
  });

  it('alerts again after the cooldown when the candidate leaves again', () => {
    const r = run([...absentFor(0, 3500), [4000, true], [20000, true], ...absentFor(21000, 24000)]);
    expect(r.events.filter((e) => e.kind === 'alert').map((e) => e.tMs)).toEqual([3000, 24000]);
  });

  it('counts a warning for each alert and keeps counting past the maximum without ending anything', () => {
    let state = initOutOfFrame();
    const kinds = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const base = i * 30000;
      for (const [t, present] of [...absentFor(base, base + 4000), [base + 5000, true]] as Array<[number, boolean]>) {
        const r = stepOutOfFrame(state, { tMs: t, present, suspended: false }, { absenceThresholdMs: 3000, cooldownMs: 10000 });
        state = r.state;
        r.events.forEach((e) => kinds.add(e.kind));
      }
    }
    expect(state.warnings).toBe(8);
    expect([...kinds].sort()).toEqual(['alert', 'end']);
  });
});

describe('stepOutOfFrame: suspension', () => {
  it('raises nothing while suspended, however long the face is missing', () => {
    const r = run(absentFor(0, 60000, 500).map(([t, p]) => [t, p, true] as [number, boolean, boolean]));
    expect(r.events).toEqual([]);
    expect(r.state.absentSince).toBeNull();
  });

  it('starts the timer from zero when the checks resume', () => {
    const steps: Array<[number, boolean, boolean]> = [];
    for (let t = 0; t <= 8000; t += 500) steps.push([t, false, true]);
    for (let t = 8500; t <= 11000; t += 500) steps.push([t, false, false]);
    expect(run(steps).events).toEqual([]);
    steps.push([11500, false, false]);
    expect(run(steps).events).toEqual([{ kind: 'alert', tMs: 11500, absentSinceMs: 8500, warnings: 1 }]);
  });

  it('closes an open alerted absence when the checks are suspended', () => {
    const r = run([...absentFor(0, 4000), [4500, false, true]]);
    expect(r.events[1]).toMatchObject({ kind: 'end', reason: 'suspended', durationMs: 4500 });
    expect(r.state.alerted).toBe(false);
  });
});
