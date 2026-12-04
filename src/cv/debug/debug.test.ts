import { describe, expect, it } from 'vitest';
import type { FrameLoopOptions, LoopStats } from '../../capture/frameLoop';
import { createEngineWith } from '../engine';
import { fakeVideo, harness } from '../engine.fakes';
import { mean, percentile, Recorder, Rolling, toMarkdown } from './measure';
import { withProbes } from './probe';

const stats = (fps: number, latencyMs: number, targetFps: 30 | 15 = 30): LoopStats => ({ fps, latencyMs, targetFps });

describe('percentile and mean', () => {
  it('uses nearest rank and handles empty input', () => {
    expect(percentile([], 50)).toBeNull();
    expect(mean([])).toBeNull();
    const xs = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    expect(percentile(xs, 50)).toBe(5);
    expect(percentile(xs, 95)).toBe(10);
    expect(percentile([7], 95)).toBe(7);
    expect(mean([1, 2, 3])).toBe(2);
  });
  it('Rolling keeps only the last values', () => {
    const r = new Rolling(3);
    [1, 2, 3, 30].forEach((x) => r.push(x));
    expect(r.mean).toBeCloseTo((2 + 3 + 30) / 3);
    expect(r.p95).toBe(30);
    r.clear();
    expect(r.mean).toBeNull();
  });
});

describe('Recorder', () => {
  it('summarizes a window', () => {
    const r = new Recorder({ numFaces: 4, delegate: 'CPU', startMs: 2100 }, 1000);
    for (let i = 0; i < 300; i++) r.addFrame(true, i % 50 === 0 ? 2 : 1);
    [10, 20, 30, 40].forEach((ms) => r.addDetect(ms));
    r.addStats(stats(20, 40, 30));
    r.addStats(stats(14, 60, 15));
    const m = r.finish(31000);
    expect(m).toMatchObject({
      numFaces: 4,
      delegate: 'CPU',
      startMs: 2100,
      durationMs: 30000,
      frames: 300,
      loopLatencyMs: 50,
      detectMeanMs: 25,
      detectP50Ms: 20,
      detectP95Ms: 40,
      share15Fps: 0.5,
      calibratedThroughout: true,
      facesSeenMax: 2,
    });
    expect(m.processedFps).toBeCloseTo(10);
  });
  it('reports calibration in the window and empty data as n/a', () => {
    const r = new Recorder({ numFaces: 1, delegate: null, startMs: null }, 0);
    r.addFrame(false, 1);
    const m = r.finish(0);
    expect(m.calibratedThroughout).toBe(false);
    expect(m.processedFps).toBeNull();
    expect(m.detectP95Ms).toBeNull();
    const md = toMarkdown([m], 'test machine', 'test browser');
    expect(md).toContain('Machine: test machine');
    expect(md).toContain('| 1 | n/a | 0 | 1 | n/a |');
  });
});

describe('withProbes', () => {
  it('passes frame loop options through unchanged (no resolution override) and tees stats', async () => {
    const h = harness();
    let seen: FrameLoopOptions | null = null;
    const base = { ...h.deps, startFrameLoop: (o: FrameLoopOptions) => ((seen = o), h.deps.startFrameLoop(o)) };
    const got: LoopStats[] = [];
    const e = createEngineWith(withProbes(base, { onStats: (s) => got.push(s), onDetect: () => {} }));
    const { video } = fakeVideo();
    await e.start(video);
    const opts = seen as unknown as FrameLoopOptions;
    expect(opts.video).toBe(video);
    expect(opts.maxSide).toBeUndefined(); // frame loop default (640) stays in force
    expect(Object.keys(opts).sort()).toEqual(['onFrameUnavailable', 'onStats', 'process', 'video']);
    h.loop.frame(2000, stats(29, 12));
    expect(got).toEqual([stats(29, 12)]);
  });

  it('times detectForVideo with the injected clock, forwards results and close()', async () => {
    const h = harness();
    const timings: number[] = [];
    const base = {
      ...h.deps,
      loadLandmarker: async (n: number) => {
        const loaded = await h.deps.loadLandmarker(n);
        const lm = loaded.landmarker;
        return {
          delegate: loaded.delegate,
          landmarker: {
            detectForVideo: (...a: Parameters<typeof lm.detectForVideo>) => {
              h.clock.t += 7; // the fake detect "takes" 7 ms
              return lm.detectForVideo(...a);
            },
            close: () => lm.close(),
          },
        };
      },
    };
    const e = createEngineWith(withProbes(base, { onStats: () => {}, onDetect: (ms) => timings.push(ms) }));
    await e.start(fakeVideo().video, { numFaces: 4 });
    h.loop.frame(2000);
    h.loop.frame(2033);
    expect(h.loadCalls).toEqual([4]);
    expect(timings).toEqual([7, 7]);
    expect(h.log.filter((l) => l.startsWith('detect:'))).toEqual(['detect:2000', 'detect:2033']);
    e.stop();
    expect(h.landmarkers[0].closed).toBe(1);
  });

  it('still times a detect call that throws', async () => {
    const h = harness();
    const timings: number[] = [];
    const e = createEngineWith(withProbes(h.deps, { onStats: () => {}, onDetect: (ms) => timings.push(ms) }));
    await e.start(fakeVideo().video);
    h.landmarkers[0].throwOnDetect = true;
    const quiet = console.error;
    console.error = () => {};
    h.loop.frame(2000);
    console.error = quiet;
    expect(timings).toHaveLength(1);
  });
});
