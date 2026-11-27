import { describe, expect, it } from 'vitest';
import { classifyQuality, measureFrame, measureSample, QUALITY_CONFIG as CFG, SAMPLE_H as H, SAMPLE_W as W } from './frameQuality';
import { averagePlane, blocksPlane, boxBlurPlane, faceScene, grayImage, rng, toRgba, type Plane } from './qualityScenes';

describe('measureFrame', () => {
  it('reads an all-black frame as zero everywhere', () => {
    const m = measureFrame(grayImage(() => 0, W, H), W, H);
    expect([m.brightness, m.contrast, m.sharpness]).toEqual([0, 0, 0]);
  });

  it('reads a uniform gray frame as bright but flat', () => {
    const m = measureFrame(grayImage(() => 128, W, H), W, H);
    expect(m.brightness).toBeCloseTo(128, 6);
    expect(m.contrast).toBeCloseTo(0, 6);
    expect(m.sharpness).toBeCloseTo(0, 6);
  });

  it('records the size it measured', () => {
    const m = measureFrame(grayImage(() => 10, 20, 10), 20, 10);
    expect([m.width, m.height]).toEqual([20, 10]);
  });

  it('uses the luma weights, not a plain average of the channels', () => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      px[i * 4 + 1] = 255; // pure green
      px[i * 4 + 3] = 255;
    }
    expect(measureFrame(px, W, H).brightness).toBeCloseTo(0.587 * 255, 6);
  });

  it('measures contrast as the standard deviation of luma', () => {
    const m = measureFrame(grayImage((x) => (x < W / 2 ? 50 : 150), W, H), W, H);
    expect(m.brightness).toBeCloseTo(100, 6);
    expect(m.contrast).toBeCloseTo(50, 6);
  });

  it('gives a smooth gradient (whole-number steps, so no rounding noise) a high contrast and no sharpness', () => {
    const m = measureFrame(grayImage((x) => 60 + 2 * x, W, H), W, H);
    expect(m.contrast).toBeGreaterThan(30);
    expect(m.sharpness).toBeLessThan(0.01);
  });

  it('gives a noisy, sharp picture a large sharpness', () => {
    const r = rng(1);
    const m = measureFrame(grayImage(() => Math.floor(r() * 256), W, H), W, H);
    expect(m.brightness).toBeGreaterThan(100);
    expect(m.brightness).toBeLessThan(155);
    expect(m.contrast).toBeGreaterThan(60);
    expect(m.sharpness).toBeGreaterThan(10000);
  });

  it('measures a box-blurred copy of the same pattern as far less sharp', () => {
    const sharp = measureFrame(toRgba(blocksPlane()), W, H);
    const blurred = measureFrame(toRgba(boxBlurPlane(blocksPlane(), 2, 3)), W, H);
    expect(sharp.sharpness).toBeGreaterThan(500);
    expect(blurred.sharpness).toBeLessThan(sharp.sharpness / 50);
    expect(blurred.brightness).toBeCloseTo(sharp.brightness, -1);
    expect(blurred.contrast).toBeLessThan(sharp.contrast);
  });

  it('ignores the corner pixel, which has no interior neighbour, and sees a bright pixel inside', () => {
    const corner = measureFrame(grayImage((x, y) => (x === 0 && y === 0 ? 255 : 100), W, H), W, H);
    expect(corner.contrast).toBeGreaterThan(0);
    expect(corner.sharpness).toBe(0);
    const inside = measureFrame(grayImage((x, y) => (x === 5 && y === 5 ? 255 : 100), W, H), W, H);
    expect(inside.sharpness).toBeGreaterThan(100);
  });

  it('has no sharpness to measure on a frame too small for an interior', () => {
    expect(measureFrame(grayImage(() => 100, 2, 2), 2, 2).sharpness).toBe(0);
  });

  it('rejects a size that does not match the array', () => {
    expect(() => measureFrame(new Uint8ClampedArray(10), W, H)).toThrow(RangeError);
    expect(() => measureFrame(new Uint8ClampedArray(W * H * 4), 0, H)).toThrow(RangeError);
    expect(() => measureFrame(new Uint8ClampedArray(W * H * 4), 1.5, H)).toThrow(RangeError);
  });
});

describe('limits are sane', () => {
  it('has wider exit limits than enter limits, for every limit', () => {
    expect(CFG.darkExit.brightness).toBeGreaterThan(CFG.darkEnter.brightness);
    expect(CFG.darkExit.lowLightContrast).toBeGreaterThan(CFG.darkEnter.lowLightContrast);
    expect(CFG.darkExit.flatContrast).toBeGreaterThan(CFG.darkEnter.flatContrast);
    expect(CFG.blurExit.sharpness).toBeGreaterThan(CFG.blurEnter.sharpness);
    expect(CFG.blurExit.relativeSharpness).toBeGreaterThan(CFG.blurEnter.relativeSharpness);
  });

  it('captures at a whole multiple of the analysis grid', () => {
    expect(CFG.captureWidth % CFG.sampleWidth).toBe(0);
    expect(CFG.captureHeight % CFG.sampleHeight).toBe(0);
    expect(CFG.captureWidth / CFG.sampleWidth).toBe(CFG.captureHeight / CFG.sampleHeight);
  });

  it('asks for sustained evidence on the way in and on the way out, with room for one missed sample', () => {
    expect(CFG.enterMs).toBeGreaterThan(CFG.sampleIntervalMs);
    expect(CFG.enterMinSamples).toBeGreaterThanOrEqual(2);
    expect(CFG.exitMinSamples).toBeGreaterThanOrEqual(2);
    expect(CFG.maxGapMs).toBeGreaterThanOrEqual(2 * CFG.sampleIntervalMs);
    expect(CFG.maxGapMs).toBeLessThan(CFG.enterMs);
  });
});

describe('measureSample: the analysis grid does not depend on the capture size', () => {
  const grid = (p: Plane) => measureFrame(toRgba(p), p.w, p.h);
  const measure = (p: Plane) => measureSample(toRgba(p), p.w, p.h);

  it('is the same as measureFrame when the pixels are already on the grid', () => {
    const px = toRgba(blocksPlane());
    expect(measureSample(px, W, H)).toEqual(measureFrame(px, W, H));
  });

  it('gives exactly the grid numbers for a grid picture enlarged by whole-number factors', () => {
    const base = blocksPlane();
    const reference = grid(base);
    for (const f of [2, 4]) {
      const big = grayImage((x, y) => base.v[Math.floor(y / f) * W + Math.floor(x / f)], W * f, H * f);
      const m = measureSample(big, W * f, H * f);
      expect([m.width, m.height]).toEqual([W, H]);
      expect(m.brightness).toBeCloseTo(reference.brightness, 9);
      expect(m.contrast).toBeCloseTo(reference.contrast, 9);
      expect(m.sharpness).toBeCloseTo(reference.sharpness, 6);
    }
  });

  it('agrees between a capture and its own area-averaged smaller copy', () => {
    const fine = faceScene({ gain: 1, noise: 0, soft: 1 }, 256, 144);
    const a = measure(fine);
    const b = measure(averagePlane(fine, 2));
    expect(a.sharpness).toBeGreaterThan(50);
    expect(b.sharpness / a.sharpness).toBeGreaterThan(0.95);
    expect(b.sharpness / a.sharpness).toBeLessThan(1.05);
    expect(Math.abs(b.brightness - a.brightness)).toBeLessThan(0.1);
    expect(Math.abs(b.contrast - a.contrast)).toBeLessThan(0.1);
  });

  it('classifies a capture and its area-averaged copy the same way, on both sides of the blur limit', () => {
    const sharp = faceScene({ gain: 1, noise: 2, soft: 0.75 }, 256, 144);
    const blurred = boxBlurPlane(sharp, 16, 3);
    for (const p of [sharp, blurred]) {
      expect(classifyQuality(measure(averagePlane(p, 2)))).toBe(classifyQuality(measure(p)));
    }
    expect(classifyQuality(measure(sharp))).toBe('ok');
    expect(classifyQuality(measure(blurred))).toBe('blurry');
  });

  it('averaging removes most of the 8-bit rounding noise that sampling straight at the grid keeps', () => {
    const ramp = (w: number, h: number): Plane => {
      const v = new Float64Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = 60 + ((x + 0.5) / w) * 140.3 + ((y + 0.5) / h) * 17.7;
      return { w, h, v };
    };
    const direct = grid(ramp(W, H));
    const averaged = measure(ramp(CFG.captureWidth, CFG.captureHeight));
    expect(direct.sharpness).toBeGreaterThan(1);
    expect(averaged.sharpness).toBeLessThan(direct.sharpness / 10);
  });

  it('accepts a capture that is not a whole multiple of the grid', () => {
    const m = measure(faceScene({ gain: 1, noise: 0, soft: 1 }, 100, 60));
    expect([m.brightness, m.contrast, m.sharpness].every(Number.isFinite)).toBe(true);
    expect(m.width).toBe(W);
    expect(m.brightness).toBeGreaterThan(100);
  });

  it('refuses a capture smaller than the grid, because detail cannot be invented', () => {
    expect(() => measureSample(grayImage(() => 1, 32, 18), 32, 18)).toThrow(RangeError);
    expect(() => measureSample(grayImage(() => 1, 64, 20), 64, 20)).toThrow(RangeError);
    expect(() => measureSample(grayImage(() => 1, 40, 36), 40, 36)).toThrow(RangeError);
    expect(() => measureSample(new Uint8ClampedArray(10), W, H)).toThrow(RangeError);
  });

  it('is refused by the classifier when the numbers come from another grid', () => {
    const m = measureFrame(toRgba(blocksPlane()), W, H);
    expect(() => classifyQuality({ ...m, width: 128, height: 72 }, CFG)).toThrow(RangeError);
    expect(() => classifyQuality({ ...m, height: 20 }, CFG)).toThrow(RangeError);
    expect(() => classifyQuality(m, CFG)).not.toThrow();
  });
});
