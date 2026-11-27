import { describe, expect, it } from 'vitest';
import {
  applyQualityEvents,
  formatQualityRow,
  QUALITY_CONFIG as CFG,
  QualityTracker,
  qualityDebugRow,
  trimHistory,
  type Quality,
  type QualityInterval,
} from './frameQuality';
import { gridMetrics } from './qualityScenes';

/** Feed one sample every `step` ms from `from` up to and including `to`. */
function feed(t: QualityTracker, sample: Quality, from: number, to: number, step = 100) {
  const all = [];
  for (let at = from; at <= to; at += step) all.push(t.push(sample, at));
  return all;
}

describe('QualityTracker: entering', () => {
  it('starts ok', () => {
    expect(new QualityTracker().state).toBe('ok');
  });

  it('does not change state on 0.5 s of degradation', () => {
    const t = new QualityTracker();
    const updates = [...feed(t, 'ok', 0, 5000), ...feed(t, 'dark', 5100, 5600), ...feed(t, 'ok', 5700, 12000)];
    expect(updates.every((u) => u.state === 'ok')).toBe(true);
    expect(updates.some((u) => u.events.length > 0)).toBe(false);
  });

  it('enters a bad state on 1.5 s of continuous degradation, and not a millisecond sooner', () => {
    const t = new QualityTracker();
    expect(feed(t, 'dark', 0, 1400).every((u) => u.state === 'ok')).toBe(true);
    expect(t.push('dark', 1499).state).toBe('ok');
    const at = t.push('dark', 1500);
    expect(at.state).toBe('dark');
    expect(at.changed).toBe(true);
    expect(at.from).toBe('ok');
  });

  it('enters at the real sampling rate (every 500 ms) on the fourth bad sample', () => {
    const t = new QualityTracker();
    expect(feed(t, 'blurry', 0, 1000, 500).every((u) => u.state === 'ok')).toBe(true);
    expect(t.push('blurry', 1500).state).toBe('blurry');
  });

  it('backdates the start of the period to the first bad sample', () => {
    const t = new QualityTracker();
    feed(t, 'ok', 0, 900);
    const u = feed(t, 'dark', 1000, 2500).find((x) => x.changed)!;
    expect(u.events).toEqual([{ type: 'enter', kind: 'dark', at: 1000 }]);
  });

  it('keeps the state through a glitch just under the entry time', () => {
    const t = new QualityTracker();
    feed(t, 'ok', 0, 1000);
    const updates = [...feed(t, 'dark', 1100, 2500), ...feed(t, 'ok', 2600, 4000)];
    expect(updates.every((u) => u.state === 'ok')).toBe(true);
  });

  it('never enters on a single poor sample, however it is timed', () => {
    const t = new QualityTracker({ ...CFG, enterMs: 0 });
    expect(t.push('dark', 0).state).toBe('ok');
    expect(t.push('dark', 5000).state).toBe('ok'); // a long gap breaks the streak, so this is a fresh single sample
    expect(t.push('dark', 5100).state).toBe('ok'); // two samples are still not enough
    expect(t.push('dark', 5200).state).toBe('dark'); // the third is
  });

  it('needs the minimum number of samples as well as the time', () => {
    const t = new QualityTracker({ ...CFG, enterMs: 500 });
    expect(t.push('dark', 0).state).toBe('ok');
    expect(t.push('dark', 600).state).toBe('ok'); // 600 ms, but only two samples
    expect(t.push('dark', 700).state).toBe('dark');
  });

  it('enters on sparse samples as long as none is missing for more than the allowed gap', () => {
    const t = new QualityTracker();
    expect(t.push('dark', 0).state).toBe('ok');
    expect(t.push('dark', 1000).state).toBe('ok'); // two samples, 1.0 s
    expect(t.push('dark', 2000).state).toBe('dark'); // three samples, 2.0 s
  });

  it('breaks the streak when two samples are further apart than the allowed gap', () => {
    const exact = new QualityTracker();
    feed(exact, 'dark', 0, 1000, 500);
    expect(exact.push('dark', 1000 + CFG.maxGapMs).state).toBe('dark'); // gap exactly at the limit keeps the streak
    const over = new QualityTracker();
    feed(over, 'dark', 0, 1000, 500);
    expect(over.push('dark', 1000 + CFG.maxGapMs + 1).state).toBe('ok'); // one millisecond more breaks it
  });

  it('breaks a running streak when samples stop for a long time (pause, hidden tab)', () => {
    const t = new QualityTracker();
    feed(t, 'dark', 0, 1000);
    expect(t.push('dark', 31000).state).toBe('ok');
    expect(feed(t, 'dark', 31100, 32400).every((x) => x.state === 'ok')).toBe(true);
    expect(t.push('dark', 32500).state).toBe('dark');
  });
});

describe('QualityTracker: leaving', () => {
  const dark = () => {
    const t = new QualityTracker();
    feed(t, 'dark', 0, 2000);
    return t;
  };

  it('keeps the state until 1.0 s of continuous recovery, and clears it at 1.0 s', () => {
    const t = dark();
    expect(feed(t, 'ok', 2100, 2900).every((u) => u.state === 'dark')).toBe(true);
    expect(t.push('ok', 3099).state).toBe('dark');
    const back = t.push('ok', 3100);
    expect(back.state).toBe('ok');
    expect(back.events).toEqual([{ type: 'exit', at: 2000 }]);
  });

  it('clears at the real sampling rate (every 500 ms) on the third good sample', () => {
    const t = dark();
    expect(t.push('ok', 2500).state).toBe('dark');
    expect(t.push('ok', 3000).state).toBe('dark');
    expect(t.push('ok', 3500).state).toBe('ok');
  });

  it('needs the minimum number of good samples as well as the time', () => {
    const t = new QualityTracker({ ...CFG, enterMs: 300, enterMinSamples: 3, exitMs: 0 });
    feed(t, 'dark', 0, 300);
    expect(t.state).toBe('dark');
    expect(t.push('ok', 400).state).toBe('dark'); // one good sample is not recovery
    expect(t.push('ok', 500).state).toBe('ok');
  });

  it('stays bad through a 0.5 s good blip', () => {
    const t = dark();
    const updates = [...feed(t, 'ok', 2100, 2500), ...feed(t, 'dark', 2600, 4000)];
    expect(updates.every((u) => u.state === 'dark')).toBe(true);
    expect(updates.some((u) => u.events.length > 0)).toBe(false);
  });

  it('needs the good samples to be continuous: a bad sample restarts the clock', () => {
    const t = dark();
    feed(t, 'ok', 2100, 2800);
    t.push('dark', 2900);
    expect(feed(t, 'ok', 3000, 3800).every((u) => u.state === 'dark')).toBe(true);
    expect(t.push('ok', 4000).state).toBe('ok');
  });

  it('does not switch from one bad kind to the other until the new kind has lasted 1.5 s', () => {
    const t = dark();
    expect(feed(t, 'blurry', 2100, 3500).every((u) => u.state === 'dark')).toBe(true);
    const sw = t.push('blurry', 3600);
    expect(sw.state).toBe('blurry');
    expect(sw.events).toEqual([
      { type: 'exit', at: 2100 },
      { type: 'enter', kind: 'blurry', at: 2100 },
    ]);
  });

  it('does not flip between kinds when the samples alternate', () => {
    const t = dark();
    for (let at = 2100; at < 6000; at += 100) t.push(at % 200 === 0 ? 'blurry' : 'dark', at);
    expect(t.state).toBe('dark');
  });

  it('reset closes an open period at the given time and starts over', () => {
    const t = dark();
    expect(t.reset(5000)).toEqual([{ type: 'exit', at: 5000 }]);
    expect(t.state).toBe('ok');
    expect(t.reset(6000)).toEqual([]);
    expect(feed(t, 'dark', 6100, 7500).every((u) => u.state === 'ok')).toBe(true);
  });

  it('reset without a time closes the period at the last bad sample', () => {
    expect(dark().reset()).toEqual([{ type: 'exit', at: 2000 }]);
  });
});

describe('applyQualityEvents', () => {
  it('turns enter and exit events into intervals in session time', () => {
    const t = new QualityTracker();
    let list: QualityInterval[] = [];
    for (let at = 11000; at <= 13000; at += 100) list = applyQualityEvents(list, t.push('dark', at).events, 10000);
    expect(list).toEqual([{ kind: 'dark', startMs: 1000, endMs: 1000 }]);
    for (let at = 13100; at <= 14500; at += 100) list = applyQualityEvents(list, t.push('ok', at).events, 10000);
    expect(list).toEqual([{ kind: 'dark', startMs: 1000, endMs: 3000 }]);
  });

  it('keeps earlier intervals, never lets an end come before its start, and does not change its input', () => {
    const before = [{ kind: 'dark' as const, startMs: 0, endMs: 2000 }];
    const out = applyQualityEvents(
      before,
      [
        { type: 'enter', kind: 'blurry', at: 5000 },
        { type: 'exit', at: 4000 },
      ],
      0,
    );
    expect(out).toEqual([
      { kind: 'dark', startMs: 0, endMs: 2000 },
      { kind: 'blurry', startMs: 5000, endMs: 5000 },
    ]);
    expect(before).toHaveLength(1);
  });

  it('ignores an exit when there is nothing to close', () => {
    expect(applyQualityEvents([], [{ type: 'exit', at: 5 }], 0)).toEqual([]);
  });
});

describe('development debug output', () => {
  it('rounds the raw numbers into a row and formats it on one line', () => {
    const row = qualityDebugRow(1234.6, gridMetrics(88.249, 41.26, 23.4567), 'ok', 'ok');
    expect(row).toEqual({ t: 1235, brightness: 88.2, contrast: 41.3, sharpness: 23.46, relative: 0.0138, raw: 'ok', state: 'ok' });
    expect(formatQualityRow(row)).toBe('t=1235 brightness=88.2 contrast=41.3 sharpness=23.46 relative=0.0138 raw=ok state=ok');
  });

  it('keeps an infinite relative sharpness as it is (a flat picture)', () => {
    expect(qualityDebugRow(0, gridMetrics(0, 0, 0), 'dark', 'ok').relative).toBe(Infinity);
  });

  it('keeps only the newest rows without changing its input', () => {
    const rows = [1, 2, 3, 4, 5];
    expect(trimHistory(rows, 3)).toEqual([3, 4, 5]);
    expect(trimHistory(rows, 10)).toBe(rows);
    expect(rows).toHaveLength(5);
  });

  it('has a history size in the config', () => {
    expect(CFG.debugHistory).toBeGreaterThan(0);
  });
});
