import { describe, expect, it, vi } from 'vitest';
import { bestPhoneScore, ObjectCheck, type DetectorLike, type RawDetection } from './objectCheck';

const frame = {} as HTMLCanvasElement;
const det = (...cats: Array<[string, number]>): RawDetection => ({ categories: cats.map(([categoryName, score]) => ({ categoryName, score })) });

function fake(result: RawDetection[] | (() => RawDetection[])): DetectorLike & { calls: number; closed: boolean } {
  const f = {
    calls: 0,
    closed: false,
    detectForVideo() {
      f.calls += 1;
      return { detections: typeof result === 'function' ? result() : result };
    },
    close() {
      f.closed = true;
    },
  };
  return f;
}

const opts = (onFailure = vi.fn()) => ({ intervalMs: 1000, minScore: 0.2, onFailure });

describe('bestPhoneScore', () => {
  it('is the best cell phone confidence', () => {
    expect(bestPhoneScore([det(['cell phone', 0.4]), det(['cell phone', 0.7])])).toBe(0.7);
  });

  it('ignores every other class', () => {
    expect(bestPhoneScore([det(['laptop', 0.99], ['book', 0.9]), det(['cell phone', 0.3])])).toBe(0.3);
    expect(bestPhoneScore([det(['laptop', 0.99])])).toBe(0);
  });

  it('is 0 for no detections', () => {
    expect(bestPhoneScore([])).toBe(0);
  });

  it('ignores a detection below the minimum score and clamps to 1', () => {
    expect(bestPhoneScore([det(['cell phone', 0.1])], 0.2)).toBe(0);
    expect(bestPhoneScore([det(['cell phone', 1.4])])).toBe(1);
  });

  it('ignores a score that is not a number', () => {
    expect(bestPhoneScore([det(['cell phone', Number.NaN])])).toBe(0);
  });
});

describe('ObjectCheck', () => {
  it('returns nothing before it has loaded', () => {
    const c = new ObjectCheck(async () => fake([]), opts());
    expect(c.ready).toBe(false);
    expect(c.run(frame, 0)).toBeUndefined();
  });

  it('runs at most once per interval', async () => {
    const d = fake([det(['cell phone', 0.6])]);
    const c = new ObjectCheck(async () => d, opts());
    await c.start();
    expect(c.run(frame, 0)).toBe(0.6);
    expect(c.run(frame, 400)).toBeUndefined();
    expect(c.run(frame, 999)).toBeUndefined();
    expect(c.run(frame, 1000)).toBe(0.6);
    expect(d.calls).toBe(2);
  });

  it('returns 0, not undefined, when it ran and saw no phone', async () => {
    const c = new ObjectCheck(async () => fake([det(['laptop', 0.9])]), opts());
    await c.start();
    expect(c.run(frame, 0)).toBe(0);
  });

  it('reports a load failure once, and keeps working as a no-op', async () => {
    const onFailure = vi.fn();
    const c = new ObjectCheck(async () => {
      throw new Error('model file not found');
    }, opts(onFailure));
    await c.start();
    await c.start();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure.mock.calls[0][0]).toBe('load');
    expect(c.hasFailed).toBe(true);
    expect(c.run(frame, 0)).toBeUndefined();
  });

  it('switches itself off after one failed run, and reports it once', async () => {
    const onFailure = vi.fn();
    let n = 0;
    const d = fake(() => {
      if (++n === 2) throw new Error('boom');
      return [det(['cell phone', 0.5])];
    });
    const c = new ObjectCheck(async () => d, opts(onFailure));
    await c.start();
    expect(c.run(frame, 0)).toBe(0.5);
    expect(c.run(frame, 1000)).toBeUndefined();
    expect(c.run(frame, 2000)).toBeUndefined();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure.mock.calls[0][0]).toBe('run');
    expect(d.closed).toBe(true);
    expect(d.calls).toBe(2);
  });

  it('closes a detector that finishes loading after dispose', async () => {
    const d = fake([]);
    let release!: (v: DetectorLike) => void;
    const c = new ObjectCheck(() => new Promise<DetectorLike>((r) => (release = r)), opts());
    const started = c.start();
    c.dispose();
    release(d);
    await started;
    expect(d.closed).toBe(true);
    expect(c.run(frame, 0)).toBeUndefined();
  });

  it('closes the detector on dispose', async () => {
    const d = fake([]);
    const c = new ObjectCheck(async () => d, opts());
    await c.start();
    c.dispose();
    expect(d.closed).toBe(true);
    expect(c.run(frame, 5000)).toBeUndefined();
  });
});
