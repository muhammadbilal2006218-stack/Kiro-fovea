import { describe, expect, it } from 'vitest';
import { classifyQuality, QUALITY_CONFIG as CFG, relativeSharpness, type FrameMetrics, type Quality } from './frameQuality';
import { gridMetrics as metrics } from './qualityScenes';

/** Smaller than any step in the limits, so "just below" and "at" a limit are different samples. */
const EPS = 1e-6;
/** Sharp enough that the blur test never applies. */
const SHARP = 500;
const classify = (m: FrameMetrics, from: Quality = 'ok') => classifyQuality(m, CFG, from);

describe('dark, entering (from ok): brightness and contrast are used together', () => {
  const d = CFG.darkEnter;

  it('needs low brightness AND low contrast: brightness boundary', () => {
    expect(classify(metrics(d.brightness - EPS, d.lowLightContrast - EPS, SHARP))).toBe('dark');
    expect(classify(metrics(d.brightness, d.lowLightContrast - EPS, SHARP))).toBe('ok');
    expect(classify(metrics(d.brightness + 5, d.lowLightContrast - EPS, SHARP))).toBe('ok');
  });

  it('needs low brightness AND low contrast: contrast boundary', () => {
    expect(classify(metrics(d.brightness - EPS, d.lowLightContrast - EPS, SHARP))).toBe('dark');
    expect(classify(metrics(d.brightness - EPS, d.lowLightContrast, SHARP))).toBe('ok');
    expect(classify(metrics(d.brightness - EPS, d.lowLightContrast + 10, SHARP))).toBe('ok');
  });

  it('leaves a dim picture with strong contrast alone (a face lit by a monitor)', () => {
    expect(classify(metrics(5, 60, SHARP))).toBe('ok');
    expect(classify(metrics(12, 40, SHARP))).toBe('ok');
  });

  it('calls a flat picture dark at any brightness, and only below the flat limit', () => {
    for (const brightness of [d.brightness + 1, 60, 128, 255]) {
      expect(classify(metrics(brightness, d.flatContrast - EPS, SHARP))).toBe('dark');
      expect(classify(metrics(brightness, d.flatContrast, SHARP))).toBe('ok');
    }
  });

  it('leaves ordinary pictures alone', () => {
    expect(classify(metrics(128, 40, SHARP))).toBe('ok');
    expect(classify(metrics(60, 12, SHARP))).toBe('ok');
    expect(classify(metrics(255, 30, SHARP))).toBe('ok');
  });
});

describe('dark, leaving (from dark): the state is kept until the wider limits are cleared', () => {
  const e = CFG.darkEnter;
  const x = CFG.darkExit;
  const fromDark = (m: FrameMetrics) => classify(m, 'dark');

  it('stays dark just inside the exit limits and clears at them: brightness', () => {
    expect(fromDark(metrics(x.brightness - EPS, x.lowLightContrast - EPS, SHARP))).toBe('dark');
    expect(fromDark(metrics(x.brightness, x.lowLightContrast - EPS, SHARP))).toBe('ok');
  });

  it('stays dark just inside the exit limits and clears at them: contrast', () => {
    expect(fromDark(metrics(x.brightness - EPS, x.lowLightContrast - EPS, SHARP))).toBe('dark');
    expect(fromDark(metrics(x.brightness - EPS, x.lowLightContrast, SHARP))).toBe('ok');
  });

  it('stays dark just inside the flat exit limit and clears at it, at any brightness', () => {
    for (const brightness of [x.brightness + 1, 128, 255]) {
      expect(fromDark(metrics(brightness, x.flatContrast - EPS, SHARP))).toBe('dark');
      expect(fromDark(metrics(brightness, x.flatContrast, SHARP))).toBe('ok');
    }
  });

  it('keeps a sample that lies between the enter and exit limits in whichever state it is already in', () => {
    const between = metrics((e.brightness + x.brightness) / 2, (e.lowLightContrast + x.lowLightContrast) / 2, SHARP);
    expect(classify(between, 'ok')).toBe('ok');
    expect(fromDark(between)).toBe('dark');
    const flatBetween = metrics(128, (e.flatContrast + x.flatContrast) / 2, SHARP);
    expect(classify(flatBetween, 'ok')).toBe('ok');
    expect(fromDark(flatBetween)).toBe('dark');
  });
});

describe('blurry, entering (from ok): sharpness is judged on its own and relative to contrast', () => {
  const b = CFG.blurEnter;

  it('is blurry just below the absolute limit and ok at it (contrast high, so the absolute limit is the tighter one)', () => {
    const contrast = 30;
    expect(b.relativeSharpness * contrast * contrast).toBeGreaterThan(b.sharpness);
    expect(classify(metrics(130, contrast, b.sharpness - EPS))).toBe('blurry');
    expect(classify(metrics(130, contrast, b.sharpness))).toBe('ok');
  });

  it('is blurry just below the relative limit and ok just above it (contrast low, so the relative limit is the tighter one)', () => {
    const contrast = 10;
    const limit = b.relativeSharpness * contrast * contrast;
    expect(limit).toBeLessThan(b.sharpness);
    expect(classify(metrics(130, contrast, limit - EPS))).toBe('blurry');
    expect(classify(metrics(130, contrast, limit + EPS))).toBe('ok');
  });

  it('does not call a dim, crisp picture blurry just because its absolute sharpness is small', () => {
    const m = metrics(40, 9, 1.0);
    expect(m.sharpness).toBeLessThan(b.sharpness);
    expect(relativeSharpness(m)).toBeGreaterThan(b.relativeSharpness);
    expect(classify(m)).toBe('ok');
  });

  it('needs both tests to agree: low relative sharpness with a high absolute sharpness is not blurry', () => {
    const m = metrics(130, 60, b.sharpness + 1); // relative sharpness is tiny, absolute is above the limit
    expect(relativeSharpness(m)).toBeLessThan(b.relativeSharpness);
    expect(classify(m)).toBe('ok');
    expect(classify(metrics(130, 30, b.sharpness - 0.5))).toBe('blurry');
  });

  it('never calls an unfocused-looking but flat or dark picture blurry: dark wins', () => {
    expect(classify(metrics(130, 0, 0))).toBe('dark');
    expect(classify(metrics(10, 3, 0))).toBe('dark');
  });
});

describe('blurry, leaving (from blurry): the state is kept until the wider limits are cleared', () => {
  const e = CFG.blurEnter;
  const x = CFG.blurExit;
  const fromBlurry = (m: FrameMetrics) => classify(m, 'blurry');

  it('stays blurry just below the absolute exit limit and clears at it', () => {
    const contrast = 30;
    expect(x.relativeSharpness * contrast * contrast).toBeGreaterThan(x.sharpness);
    expect(fromBlurry(metrics(130, contrast, x.sharpness - EPS))).toBe('blurry');
    expect(fromBlurry(metrics(130, contrast, x.sharpness))).toBe('ok');
  });

  it('stays blurry just below the relative exit limit and clears just above it', () => {
    const contrast = 10;
    const limit = x.relativeSharpness * contrast * contrast;
    expect(limit).toBeLessThan(x.sharpness);
    expect(fromBlurry(metrics(130, contrast, limit - EPS))).toBe('blurry');
    expect(fromBlurry(metrics(130, contrast, limit + EPS))).toBe('ok');
  });

  it('keeps a sample between the enter and exit limits in whichever state it is already in', () => {
    const absBetween = metrics(130, 30, (e.sharpness + x.sharpness) / 2);
    expect(classify(absBetween, 'ok')).toBe('ok');
    expect(fromBlurry(absBetween)).toBe('blurry');
    const relBetween = metrics(130, 10, 100 * ((e.relativeSharpness + x.relativeSharpness) / 2));
    expect(classify(relBetween, 'ok')).toBe('ok');
    expect(fromBlurry(relBetween)).toBe('blurry');
  });
});

describe('moving between states, and the limits come from the config', () => {
  it('turns a blurry state into dark when the picture goes dark (enter limits apply to the other kind)', () => {
    expect(classify(metrics(10, 3, 0), 'blurry')).toBe('dark');
    expect(classify(metrics(25, 30, SHARP), 'blurry')).toBe('ok');
  });

  it('turns a dark state into blurry when the picture is lit but smooth', () => {
    const smooth = metrics(130, 30, 1);
    expect(classify(smooth, 'dark')).toBe('blurry');
    expect(classify(smooth, 'ok')).toBe('blurry');
  });

  it('reads every limit from the config it is given', () => {
    const m = metrics(120, 40, 100);
    expect(classify(m)).toBe('ok');
    expect(classifyQuality(m, { ...CFG, blurEnter: { sharpness: 500, relativeSharpness: 10 } })).toBe('blurry');
    expect(classifyQuality(m, { ...CFG, darkEnter: { brightness: 200, lowLightContrast: 200, flatContrast: 1 } })).toBe('dark');
  });
});
