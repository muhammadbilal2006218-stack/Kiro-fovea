import { describe, expect, it } from 'vitest';
import { classifyQuality, measureSample, QUALITY_CONFIG as CFG, QualityTracker, relativeSharpness, type FrameMetrics, type Quality } from './frameQuality';
import { blocksPlane, boxBlurPlane, faceScene, flatPlane, motionBlurRegion, scalePlane, toRgba, type Plane, type SceneOptions } from './qualityScenes';

const measure = (p: Plane) => measureSample(toRgba(p), p.w, p.h);
const classify = (m: FrameMetrics, from: Quality = 'ok') => classifyQuality(m, CFG, from);

const SHARP_FACE = faceScene({ gain: 1, noise: 2, soft: 0.75 });
const OFFICE = faceScene({ gain: 1.2, noise: 1.5, soft: 0.75, office: true });
/** A heavy defocus: a box of 4 grid pixels, three times over. */
const HEAVY_BLUR = 16;

describe('pictures that are genuinely unusable', () => {
  it('black frame -> dark', () => {
    expect(classify(measure(flatPlane(0)))).toBe('dark');
    expect(classify(measure(flatPlane(2, 1)))).toBe('dark'); // black with a little sensor noise
  });

  it('very low-contrast frame -> dark, at any brightness', () => {
    expect(classify(measure(flatPlane(128, 1)))).toBe('dark');
    expect(classify(measure(flatPlane(128, 0)))).toBe('dark');
    expect(classify(measure(flatPlane(240, 0.5)))).toBe('dark');
  });

  it('a face in a room that has gone almost black -> dark', () => {
    for (const k of [0.1, 0.06, 0.03]) expect(classify(measure(scalePlane(SHARP_FACE, k)))).toBe('dark');
  });

  it('sharp synthetic pattern -> ok, and the box-blurred version of the same pattern -> blurry', () => {
    const sharp = measure(SHARP_FACE);
    const blurred = measure(boxBlurPlane(SHARP_FACE, HEAVY_BLUR, 3));
    expect(classify(sharp)).toBe('ok');
    expect(classify(blurred)).toBe('blurry');
    // Both sit well clear of the limits, not on them.
    expect(blurred.sharpness).toBeLessThan(CFG.blurEnter.sharpness / 2);
    expect(relativeSharpness(blurred)).toBeLessThan(CFG.blurEnter.relativeSharpness / 2);
    expect(sharp.sharpness).toBeGreaterThan(CFG.blurEnter.sharpness * 10);
    expect(relativeSharpness(sharp)).toBeGreaterThan(CFG.blurEnter.relativeSharpness * 10);
  });

  it('the same holds for a room with things in the background', () => {
    expect(classify(measure(OFFICE))).toBe('ok');
    expect(classify(measure(boxBlurPlane(OFFICE, HEAVY_BLUR, 3)))).toBe('blurry');
  });

  it('is conservative about blur: a mild or moderate defocus is not called blurry', () => {
    for (const [radius, passes] of [[4, 3], [8, 2], [8, 3]] as const) {
      expect(classify(measure(boxBlurPlane(SHARP_FACE, radius, passes)))).toBe('ok');
    }
  });

  it('is conservative about low-contrast smooth pictures: a blurred random pattern with little contrast left is not blurry', () => {
    const sharp = measure(blocksPlane());
    const blurred = measure(boxBlurPlane(blocksPlane(), 4, 4));
    expect(classify(sharp)).toBe('ok');
    expect(blurred.sharpness).toBeLessThan(sharp.sharpness / 100);
    expect(classify(blurred)).toBe('ok'); // only a smooth picture with decent contrast is judged
  });
});

describe('pictures in ordinary lighting stay ok', () => {
  const scenes: Array<[string, SceneOptions]> = [
    ['bright office', { gain: 1.2, noise: 1.5, soft: 0.75, office: true }],
    ['typical laptop camera, plain wall', { gain: 1, noise: 2, soft: 0.75 }],
    ['typical laptop camera, clean image', { gain: 1, noise: 0.5, soft: 0.75 }],
    ['typical laptop camera, soft image', { gain: 1, noise: 2, soft: 1.5 }],
    ['slightly dim room', { gain: 0.45, noise: 3, soft: 1 }],
    ['dim room', { gain: 0.3, noise: 4, soft: 1 }],
    ['clean soft camera', { gain: 0.8, noise: 0.3, soft: 1.5 }],
    ['clean soft camera, dim', { gain: 0.4, noise: 0.3, soft: 2 }],
    ['very soft, clean and dim (worst plausible case)', { gain: 0.4, noise: 0.3, soft: 2.5 }],
  ];

  for (const [name, opt] of scenes) {
    it(`${name}`, () => {
      const m = measure(faceScene(opt));
      expect(classify(m)).toBe('ok');
      // Headroom, not just a pass: well away from every enter limit.
      expect(m.brightness).toBeGreaterThan(CFG.darkEnter.brightness * 1.4);
      expect(m.contrast).toBeGreaterThan(CFG.darkEnter.flatContrast * 2);
      expect(m.sharpness >= CFG.blurEnter.sharpness * 2 || relativeSharpness(m) >= CFG.blurEnter.relativeSharpness * 2).toBe(true);
    });
  }

  it('holds over a grid of exposures, noise levels and softness, with a face in the frame', () => {
    const bad: string[] = [];
    for (const gain of [1.2, 1, 0.7, 0.45, 0.3]) {
      for (const noise of [0.3, 2, 4]) {
        for (const soft of [0.75, 1.5]) {
          for (const office of [false, true]) {
            const m = measure(faceScene({ gain, noise, soft, office }));
            const q = classify(m);
            if (q !== 'ok') bad.push(`gain ${gain} noise ${noise} soft ${soft} office ${office}: ${q}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('a very dim picture is not flagged on its own, but one that was already dark stays dark until it is clearly lit', () => {
    const veryDim = measure(faceScene({ gain: 0.2, noise: 4, soft: 1 }));
    expect(classify(veryDim, 'ok')).toBe('ok');
    expect(classify(veryDim, 'dark')).toBe('dark');
    expect(classify(measure(faceScene({ gain: 0.3, noise: 4, soft: 1 })), 'dark')).toBe('ok');
  });
});

describe('temporary things that must not raise a warning', () => {
  const sharp = measure(SHARP_FACE);
  const office = measure(OFFICE);
  const dim = measure(scalePlane(SHARP_FACE, 0.05));
  const black = measure(flatPlane(0));
  const blurred = measure(boxBlurPlane(SHARP_FACE, HEAVY_BLUR, 3));
  const soft = measure(boxBlurPlane(SHARP_FACE, 4, 3));
  const headBlur = measure(motionBlurRegion(OFFICE, 88, 16, 168, 120, 10));
  const headBlurWall = measure(motionBlurRegion(SHARP_FACE, 88, 16, 168, 120, 10));
  type Plan = Array<[FrameMetrics, number]>;

  /** Play a plan through the tracker at the real sampling rate, classifying each sample from the current state. */
  function run(plan: Plan) {
    const t = new QualityTracker();
    const states: Quality[] = [];
    let now = 0;
    for (const [m, ms] of plan) {
      for (let i = 0; i < Math.round(ms / CFG.sampleIntervalMs); i++) {
        states.push(t.push(classifyQuality(m, CFG, t.state), now).state);
        now += CFG.sampleIntervalMs;
      }
    }
    const changes = states.filter((s, i) => s !== (i === 0 ? 'ok' : states[i - 1])).length;
    return { states, changes, final: t.state };
  }
  const repeat = (n: number, plan: Plan): Plan => Array.from({ length: n }, () => plan).flat();

  it('an exposure change: a second of dark, then back', () => {
    expect(run([[sharp, 5000], [dim, 1000], [sharp, 5000]]).changes).toBe(0);
  });

  it('an exposure that keeps hunting: a second of dark every three seconds for a minute', () => {
    expect(run(repeat(20, [[sharp, 2000], [dim, 1000]])).changes).toBe(0);
  });

  it('autofocus hunting: a second of heavy blur, half a second of picture, over and over', () => {
    expect(run(repeat(40, [[blurred, 1000], [sharp, 500]])).changes).toBe(0);
    expect(run(repeat(40, [[blurred, 1000], [soft, 500]])).changes).toBe(0);
  });

  it('a quick head movement: the head is blurred, the room is not', () => {
    expect(classify(headBlur)).toBe('ok');
    expect(classify(headBlurWall)).toBe('ok');
    expect(run([[office, 3000], [headBlur, 3000], [office, 3000]]).changes).toBe(0);
  });

  it('camera shake blurs the whole frame, but only for a moment', () => {
    expect(run([[sharp, 4000], [blurred, 1000], [sharp, 4000]]).changes).toBe(0);
  });

  it('a hand or a window passing in front of the lens for a second', () => {
    expect(run([[sharp, 4000], [black, 1000], [sharp, 4000]]).changes).toBe(0);
    expect(run(repeat(10, [[sharp, 1500], [black, 1000]])).changes).toBe(0);
  });

  it('all of it together for a few minutes', () => {
    const minute: Plan = [
      [sharp, 6000], [dim, 1000], [sharp, 3000], [blurred, 1000], [sharp, 500], [blurred, 1000], [soft, 500],
      [headBlur, 3000], [office, 3000], [black, 1000], [sharp, 4000], [dim, 1000], [sharp, 2000], [black, 1000],
      [sharp, 5000], [blurred, 1000], [sharp, 3000], [headBlurWall, 3000], [sharp, 2000],
    ];
    const result = run(repeat(4, minute));
    expect(result.changes).toBe(0);
    expect(result.final).toBe('ok');
  });

  it('but a picture that really stays unusable for 1.5 s does raise it, and it clears after 1 s of recovery', () => {
    const gone = run([[sharp, 3000], [black, 4000], [sharp, 3000]]);
    expect(gone.states.includes('dark')).toBe(true);
    expect(gone.changes).toBe(2); // in, then out
    expect(gone.final).toBe('ok');
    const smeared = run([[sharp, 3000], [blurred, 4000], [sharp, 3000]]);
    expect(smeared.states.includes('blurry')).toBe(true);
    expect(smeared.final).toBe('ok');
  });
});
