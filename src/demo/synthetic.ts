// Deterministic synthetic gaze sequences. Used by unit tests and by Demo Mode.
import type { Baseline, GazeSample } from '../detectors/types';

export const FRAME_MS = 1000 / 30;

/** Small seeded PRNG (mulberry32) so tests and the demo are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sample(t: number, ah: number, av: number, blink = false): GazeSample {
  return {
    t,
    gx: ah / 25,
    gy: av / 18,
    yaw: 0,
    pitch: 0,
    ah,
    av,
    earL: blink ? 0.1 : 0.3,
    earR: blink ? 0.1 : 0.3,
    blink,
    openness: 1,
  };
}

export function makeBaseline(over: Partial<Baseline> = {}): Baseline {
  return {
    durationMs: 10000,
    blinkRatePerMin: 15,
    blinkSdPerMin: 7.5,
    earOpen: 0.3,
    earThreshold: 0.225,
    gazeSpreadH: 1,
    gazeSpreadV: 0.8,
    eyeContactRatio: 0.95,
    speechCadenceWpm: null,
    ...over,
  };
}

interface Common {
  seed?: number;
  blinksPerMin?: number;
}

function blinkTimes(t0: number, ms: number, perMin: number, rand: () => number): Set<number> {
  const out = new Set<number>();
  if (perMin <= 0) return out;
  const gap = 60000 / perMin;
  for (let t = t0 + gap * (0.3 + rand() * 0.5); t < t0 + ms; t += gap * (0.8 + rand() * 0.4)) {
    out.add(Math.round((t - t0) / FRAME_MS));
  }
  return out;
}

const noise = (rand: () => number, amp: number) => (rand() - 0.5) * 2 * amp;

/** Looking at the screen: small jitter around center. */
export function steadySamples(t0: number, ms: number, o: Common = {}): GazeSample[] {
  const rand = rng(o.seed ?? 1);
  const blinks = blinkTimes(t0, ms, o.blinksPerMin ?? 15, rand);
  const out: GazeSample[] = [];
  for (let i = 0; i * FRAME_MS < ms; i++) {
    out.push(sample(t0 + i * FRAME_MS, noise(rand, 0.8), noise(rand, 0.6), blinks.has(i)));
  }
  return out;
}

/** Staring at one off-screen spot with no line-reading rhythm. */
export function stareSamples(t0: number, ms: number, centerH = 22, o: Common = {}): GazeSample[] {
  const rand = rng(o.seed ?? 2);
  const blinks = blinkTimes(t0, ms, o.blinksPerMin ?? 15, rand);
  const out: GazeSample[] = [];
  for (let i = 0; i * FRAME_MS < ms; i++) {
    out.push(sample(t0 + i * FRAME_MS, centerH + noise(rand, 0.6), noise(rand, 0.5), blinks.has(i)));
  }
  return out;
}

/**
 * Reading lines of text on a second monitor: slow stepwise left-to-right drift, then a quick
 * return sweep, repeated with slightly varying line length.
 */
export function readingSamples(
  t0: number,
  ms: number,
  o: Common & { centerH?: number; widthDeg?: number; lineMs?: number; returnMs?: number } = {},
): GazeSample[] {
  const rand = rng(o.seed ?? 3);
  const center = o.centerH ?? 22;
  const width = o.widthDeg ?? 10;
  const lineBase = o.lineMs ?? 2200;
  const returnMs = o.returnMs ?? 150;
  const blinks = blinkTimes(t0, ms, o.blinksPerMin ?? 15, rand);
  const out: GazeSample[] = [];

  let lineStart = t0;
  let lineMs = lineBase * (0.96 + rand() * 0.08);
  for (let i = 0; i * FRAME_MS < ms; i++) {
    const t = t0 + i * FRAME_MS;
    while (t - lineStart >= lineMs + returnMs) {
      lineStart += lineMs + returnMs;
      lineMs = lineBase * (0.96 + rand() * 0.08);
    }
    const phase = t - lineStart;
    let h: number;
    if (phase < lineMs) {
      // Six fixation steps across the line.
      const step = Math.floor((phase / lineMs) * 6) / 6;
      h = center - width / 2 + width * step;
    } else {
      const back = (phase - lineMs) / returnMs;
      h = center + width / 2 - width * back;
    }
    out.push(sample(t, h + noise(rand, 0.4), noise(rand, 0.4), blinks.has(i)));
  }
  return out;
}

/** Erratic gaze: large fast jumps every few frames, no rhythm. */
export function dartingSamples(t0: number, ms: number, o: Common = {}): GazeSample[] {
  const rand = rng(o.seed ?? 4);
  const blinks = blinkTimes(t0, ms, o.blinksPerMin ?? 15, rand);
  const out: GazeSample[] = [];
  let h = 0;
  let v = 0;
  let sign = 1;
  for (let i = 0; i * FRAME_MS < ms; i++) {
    if (i % 8 === 0) {
      sign = -sign;
      h = sign * (10 + rand() * 8);
      v = noise(rand, 6);
    }
    out.push(sample(t0 + i * FRAME_MS, h + noise(rand, 0.4), v + noise(rand, 0.4), blinks.has(i)));
  }
  return out;
}
