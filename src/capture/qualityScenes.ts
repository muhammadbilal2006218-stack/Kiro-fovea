// Synthetic pictures for testing the quality check. Test fixtures only: nothing in the app imports this file.
// They are drawings of a head, shoulders, eyes and mouth on a wall, with soft edges and sensor noise. They are
// plausible, not measured from a camera, so passing on them does not replace trying the check on real hardware.

import { QUALITY_CONFIG, type FrameMetrics } from './frameQuality';

/** A float luma plane, 0..255 (not yet rounded to 8 bits). */
export interface Plane {
  w: number;
  h: number;
  v: Float64Array;
}

/** Deterministic pseudo-random numbers in 0..1. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussian(r: () => number): number {
  const u = Math.max(1e-12, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

export interface SceneOptions {
  /** Exposure multiplier on the lit scene. 1 is a normal lit room. */
  gain?: number;
  /** Sensor noise, standard deviation in luma levels at capture size. */
  noise?: number;
  /** Edge softness in pixels of the 64x36 analysis grid, so a scene looks the same at any capture size. 0.75 is crisp, 2 is a soft, clean camera. */
  soft?: number;
  /** Add static things in the background (a picture frame, a shelf): edges that are not the person. */
  office?: boolean;
  seed?: number;
}

const smooth = (c: number) => {
  const t = Math.min(1, Math.max(0, c));
  return t * t * (3 - 2 * t);
};

/** How much a shape covers a pixel, given an approximate signed distance (negative inside) and the edge softness. */
const cover = (d: number, soft: number) => smooth(0.5 - d / (2 * Math.max(0.05, soft)));

function ellipse(x: number, y: number, cx: number, cy: number, a: number, b: number, soft: number): number {
  const q = Math.hypot((x - cx) / a, (y - cy) / b);
  return cover((q - 1) * Math.min(a, b), soft);
}

function rect(x: number, y: number, cx: number, cy: number, hw: number, hh: number, soft: number): number {
  return cover(Math.max(Math.abs(x - cx) - hw, Math.abs(y - cy) - hh), soft);
}

/** Width of the analysis grid the softness is measured in. */
const GRID_W = 64;

/** A person facing the camera, as a float plane. Defaults to a 256x144 capture. */
export function faceScene(opt: SceneOptions = {}, w = 256, h = 144): Plane {
  const gain = opt.gain ?? 1;
  const noise = opt.noise ?? 0;
  const soft = (opt.soft ?? 0.75) * (w / GRID_W);
  const r = rng(opt.seed ?? 11);
  const sx = w / 128;
  const sy = h / 72;
  const v = new Float64Array(w * h);
  const mix = (cur: number, level: number, c: number) => cur * (1 - c) + level * c;

  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // Work in 128x72 coordinates whatever the size.
      const x = i / sx;
      const y = j / sy;
      let p = 150 + 12 * (x / 128 - 0.5); // a wall with a faint light gradient

      if (opt.office) {
        p = mix(p, 60, rect(x, y, 22, 16, 12, 8, soft)); // picture frame
        p = mix(p, 125, rect(x, y, 22, 16, 9, 5.5, soft));
        p = mix(p, 55, rect(x, y, 110, 32, 14, 2, soft)); // shelf
        p = mix(p, 95, ellipse(x, y, 112, 24, 4, 6, soft)); // something standing on it
      }

      p = mix(p, 70, ellipse(x, y, 64, 74, 36, 26, soft)); // shoulders
      p = mix(p, 40, ellipse(x, y, 64, 24, 16.5, 13, soft)); // hair
      p = mix(p, 175, ellipse(x, y, 64, 38, 13.5, 17, soft)); // face
      p = mix(p, 160, ellipse(x, y, 64, 41, 2.2, 4.5, soft * 1.5)); // nose
      p = mix(p, 60, ellipse(x, y, 58, 34, 3.2, 1.7, soft)); // eyes
      p = mix(p, 60, ellipse(x, y, 70, 34, 3.2, 1.7, soft));
      p = mix(p, 95, rect(x, y, 58, 30, 4, 0.6, soft)); // brows
      p = mix(p, 95, rect(x, y, 70, 30, 4, 0.6, soft));
      p = mix(p, 105, ellipse(x, y, 64, 47, 5.5, 1.3, soft)); // mouth

      v[j * w + i] = p * gain + (noise > 0 ? noise * gaussian(r) : 0);
    }
  }
  return { w, h, v };
}

/** A flat picture with a little noise: a lens cover, a blank window. */
export function flatPlane(level: number, noise = 0, seed = 5, w = 256, h = 144): Plane {
  const r = rng(seed);
  const v = new Float64Array(w * h);
  for (let i = 0; i < v.length; i++) v[i] = level + (noise > 0 ? noise * gaussian(r) : 0);
  return { w, h, v };
}

/** Multiply every pixel, as a change of exposure would. */
export function scalePlane(p: Plane, k: number): Plane {
  return { w: p.w, h: p.h, v: p.v.map((x) => x * k) };
}

/** Box blur (square, separable), repeated `passes` times, edges clamped. The "defocus" and "camera shake" of the tests. Radius is in capture pixels. */
export function boxBlurPlane(p: Plane, radius: number, passes: number): Plane {
  const { w, h } = p;
  let cur = p.v;
  const n = 2 * radius + 1;
  for (let k = 0; k < passes; k++) {
    const horiz = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) sum += cur[y * w + Math.min(w - 1, Math.max(0, x + d))];
        horiz[y * w + x] = sum / n;
      }
    }
    const next = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) sum += horiz[Math.min(h - 1, Math.max(0, y + d)) * w + x];
        next[y * w + x] = sum / n;
      }
    }
    cur = next;
  }
  return { w, h, v: cur };
}
/** Horizontal blur inside a rectangle only: a quick head movement blurs the head and leaves the room sharp. */
export function motionBlurRegion(p: Plane, x0: number, y0: number, x1: number, y1: number, radius: number): Plane {
  const out = Float64Array.from(p.v);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      let sum = 0;
      let n = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        sum += p.v[y * p.w + Math.min(p.w - 1, Math.max(0, x + dx))];
        n++;
      }
      out[y * p.w + x] = sum / n;
    }
  }
  return { w: p.w, h: p.h, v: out };
}

/** Round to 8 bits and make a gray RGBA array, as `getImageData` would return. */
export function toRgba(p: Plane): Uint8ClampedArray {
  const px = new Uint8ClampedArray(p.w * p.h * 4);
  for (let i = 0; i < p.v.length; i++) {
    const q = i * 4;
    px[q] = px[q + 1] = px[q + 2] = p.v[i];
    px[q + 3] = 255;
  }
  return px;
}

/** Metrics on the analysis grid, to test the classifier on its own. */
export function gridMetrics(brightness: number, contrast: number, sharpness: number): FrameMetrics {
  return { brightness, contrast, sharpness, width: QUALITY_CONFIG.sampleWidth, height: QUALITY_CONFIG.sampleHeight };
}

/** Gray RGBA array from a luma function. */
export function grayImage(valueAt: (x: number, y: number) => number, w: number, h: number): Uint8ClampedArray {
  return toRgba({ w, h, v: Float64Array.from({ length: w * h }, (_, i) => valueAt(i % w, Math.floor(i / w))) });
}

/** Random 4x4 blocks between 40 and 215, on the analysis grid: sharp edges and plenty of contrast. */
export function blocksPlane(w = 64, h = 36): Plane {
  const r = rng(7);
  const cells = new Map<string, number>();
  const v = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const key = `${x >> 2},${y >> 2}`;
      if (!cells.has(key)) cells.set(key, 40 + Math.floor(r() * 176));
      v[y * w + x] = cells.get(key)!;
    }
  }
  return { w, h, v };
}

/** Area-average a plane by a whole-number factor, as a smaller capture of the same scene would be. */
export function averagePlane(p: Plane, f: number): Plane {
  const w = p.w / f;
  const h = p.h / f;
  const v = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) sum += p.v[(y * f + dy) * p.w + x * f + dx];
      v[y * w + x] = sum / (f * f);
    }
  }
  return { w, h, v };
}