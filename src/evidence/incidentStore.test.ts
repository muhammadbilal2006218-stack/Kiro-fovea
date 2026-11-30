import { describe, expect, it } from 'vitest';
import type { Incident } from '../monitoring/types';
import { snapshotSize } from './incidentSnapshot';
import { SessionStore } from './store';

function incident(n: number, over: Partial<Incident> = {}): Incident {
  return {
    id: `S1:inc-${n}`,
    candidateId: null,
    sessionId: 'S1',
    type: 'out_of_frame',
    startMs: n * 10000,
    endMs: null,
    durationMs: 0,
    signals: [{ name: 'face-absent', strength: 1 }],
    reason: 'The candidate was not visible in the camera frame for about 3 seconds. For human review.',
    reviewed: 'none',
    ...over,
  };
}

const blob = () => new Blob(['x'], { type: 'image/jpeg' });

// Node has no IndexedDB, so the store runs in memory here. The IndexedDB upgrade to version 3 is checked in a browser.
describe('SessionStore incidents (in memory)', () => {
  it('starts empty and counts incidents as data', async () => {
    const s = new SessionStore();
    await s.open();
    expect(s.incidents).toEqual([]);
    expect(s.hasData()).toBe(false);
    await s.addIncident(incident(1));
    expect(s.hasData()).toBe(true);
  });

  it('keeps incidents in time order', async () => {
    const s = new SessionStore();
    await s.addIncident(incident(3));
    await s.addIncident(incident(1));
    await s.addIncident(incident(2));
    expect(s.incidents.map((i) => i.startMs)).toEqual([10000, 20000, 30000]);
  });

  it('closes an incident with its end, duration and final wording, and keeps everything else', async () => {
    const s = new SessionStore();
    await s.addIncident(incident(1));
    await s.attachSnapshot('S1:inc-1', blob(), [160, 90]);
    await s.closeIncident('S1:inc-1', { endMs: 18000, durationMs: 8000, reason: 'final wording' });
    expect(s.incidents[0]).toMatchObject({ endMs: 18000, durationMs: 8000, reason: 'final wording', reviewed: 'none' });
    expect(s.incidents[0].snapshot).not.toBeNull();
  });

  it('ignores a close, a snapshot or a review for an incident that is gone', async () => {
    const s = new SessionStore();
    await s.closeIncident('nope', { endMs: 1, durationMs: 1, reason: 'x' });
    await s.attachSnapshot('nope', blob(), [1, 1]);
    await s.markReviewed('nope', 'no_concern', 5);
    expect(s.incidents).toEqual([]);
  });

  it('marks an incident reviewed with no concern, and clears the mark', async () => {
    const s = new SessionStore();
    await s.addIncident(incident(1));
    await s.markReviewed('S1:inc-1', 'no_concern', 55000);
    expect(s.incidents[0]).toMatchObject({ reviewed: 'no_concern', reviewedAtMs: 55000 });
    await s.markReviewed('S1:inc-1', 'none', 56000);
    expect(s.incidents[0].reviewed).toBe('none');
    expect(s.incidents[0].reviewedAtMs).toBeUndefined();
  });

  it('keeps only the newest snapshots, and keeps the record of the older ones', async () => {
    const s = new SessionStore();
    for (let n = 1; n <= 5; n++) {
      await s.addIncident(incident(n), 3);
      await s.attachSnapshot(`S1:inc-${n}`, blob(), [160, 90], 3);
    }
    expect(s.incidents).toHaveLength(5);
    expect(s.incidents.map((i) => (i.snapshot ? 1 : 0))).toEqual([0, 0, 1, 1, 1]);
    expect(s.incidents[0].snapshotSize).toBeNull();
    expect(s.incidents[0].reason).toContain('For human review');
  });

  it('wipes incidents with everything else', async () => {
    const s = new SessionStore();
    await s.addIncident(incident(1));
    await s.attachSnapshot('S1:inc-1', blob(), [160, 90]);
    await s.wipe();
    expect(s.incidents).toEqual([]);
    expect(s.hasData()).toBe(false);
  });
});

describe('snapshotSize', () => {
  it('fits the longest side to the limit and keeps the proportions', () => {
    expect(snapshotSize(640, 360, 160)).toEqual([160, 90]);
    expect(snapshotSize(360, 640, 160)).toEqual([90, 160]);
  });

  it('never makes the picture larger', () => {
    expect(snapshotSize(100, 50, 160)).toEqual([100, 50]);
  });

  it('never returns a zero side for a valid source', () => {
    expect(snapshotSize(1000, 2, 160)).toEqual([160, 1]);
  });

  it('returns 0 x 0 for an unusable source or limit', () => {
    expect(snapshotSize(0, 100, 160)).toEqual([0, 0]);
    expect(snapshotSize(100, 100, 0)).toEqual([0, 0]);
    expect(snapshotSize(Number.NaN, 100, 160)).toEqual([0, 0]);
  });
});
