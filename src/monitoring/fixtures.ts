// Test helpers only. Nothing in the app imports this file.
import type { Baseline, GazeSample } from '../detectors/types';

/** A baseline with typical spreads. The off-screen limits come out at 14 degrees sideways and 12 up or down. */
export const BASELINE: Baseline = {
  durationMs: 10000,
  blinkRatePerMin: 15,
  blinkSdPerMin: 3,
  earOpen: 0.3,
  earThreshold: 0.2,
  gazeSpreadH: 2,
  gazeSpreadV: 1.5,
  eyeContactRatio: 0.9,
  speechCadenceWpm: null,
};

export function sample(t: number, over: Partial<GazeSample> = {}): GazeSample {
  return { t, gx: 0, gy: 0, yaw: 0, pitch: 0, ah: 0, av: 0, earL: 0.3, earR: 0.3, blink: false, openness: 1, ...over };
}

/** Samples from `fromMs` up to and including `toMs`, every `stepMs`, with fields from `f(t)`. */
export function series(fromMs: number, toMs: number, stepMs: number, f: (t: number) => Partial<GazeSample> = () => ({})): GazeSample[] {
  const out: GazeSample[] = [];
  for (let t = fromMs; t <= toMs; t += stepMs) out.push(sample(t, f(t)));
  return out;
}

/** Looking at the screen. */
export const ON_SCREEN: Partial<GazeSample> = {};
/** Looking at a phone below the camera, head tipped down. */
export const PHONE_BELOW: Partial<GazeSample> = { av: 18, pitch: 16 };
/** Looking at a phone beside the laptop, head turned and still. */
export const PHONE_BESIDE_RIGHT: Partial<GazeSample> = { ah: 24, yaw: 22 };
export const PHONE_BESIDE_LEFT: Partial<GazeSample> = { ah: -24, yaw: -22 };
/** Looking up to think. */
export const THINKING_UP: Partial<GazeSample> = { av: -20, pitch: -12 };
