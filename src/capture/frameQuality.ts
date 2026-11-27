// Simple picture-quality check: is the video too dark, or too blurry, to analyze?
// Pure functions and a small state machine. No DOM, no timers: pixels and time are passed in.
// This is a plain pixel test on a small sample. It is not a full image-quality model.
//
// Design rule: a false warning costs more than a missed one. So every limit is conservative, the metrics are
// combined (a dim picture is only "dark" if it also lacks contrast, a smooth picture is only "blurry" if its
// sharpness is also low for its contrast), each state has separate enter and exit limits, and a state only
// changes after sustained evidence.

export type BadKind = 'dark' | 'blurry';
export type Quality = 'ok' | BadKind;

export interface FrameMetrics {
  /** Mean luma, 0..255. */
  brightness: number;
  /** Standard deviation of luma. */
  contrast: number;
  /** Variance of a 4-neighbour Laplacian of luma over the interior pixels (higher is sharper). */
  sharpness: number;
  /** The grid these numbers were measured on. The sharpness limits only mean something on their own grid. */
  width: number;
  height: number;
}

/** A picture is dark when it is dim and has little contrast to recover it, or when it is flat at any brightness. */
export interface DarkLimits {
  /** Dim: mean luma below this ... */
  brightness: number;
  /** ... AND contrast below this. A dim picture with strong contrast (a face lit by a monitor) is still usable. */
  lowLightContrast: number;
  /** Flat: contrast below this, at any brightness (lens covered, blank or frozen-colour window). */
  flatContrast: number;
}

/** A picture is blurry when it has almost no edges at all, judged on its own contrast. */
export interface BlurLimits {
  /** Smooth: Laplacian variance below this ... */
  sharpness: number;
  /** ... AND below this fraction of contrast squared, so a dim but sharp picture (low contrast, so low absolute sharpness) is not blurry. */
  relativeSharpness: number;
}

export interface QualityConfig {
  /** Analysis grid. Every sharpness number below is for this size. */
  sampleWidth: number;
  sampleHeight: number;
  /** Size of the canvas the app draws the frame onto. At least the grid, and an exact multiple is best. It is averaged down to the grid. */
  captureWidth: number;
  captureHeight: number;
  /** Enter limits: the state changes toward bad only for samples beyond these. */
  darkEnter: DarkLimits;
  blurEnter: BlurLimits;
  /** Exit limits are wider: once bad, a sample counts as good only when it is clearly beyond these. Samples between enter and exit keep the current state. */
  darkExit: DarkLimits;
  blurExit: BlurLimits;
  /** Time between samples. */
  sampleIntervalMs: number;
  /** A bad picture must last this long, continuously, AND be seen in at least `enterMinSamples` samples. */
  enterMs: number;
  enterMinSamples: number;
  /** A good picture must last this long, continuously, AND be seen in at least `exitMinSamples` samples. */
  exitMs: number;
  exitMinSamples: number;
  /** A silence longer than this (pause, hidden tab, a stalled main thread) breaks the running streaks. */
  maxGapMs: number;
  /** Rows kept in the development-only debug history. */
  debugHistory: number;
}

/**
 * STARTING VALUES, tune on real cameras. Nothing here has been checked on a real webcam yet. They were chosen
 * to stay quiet on ordinary pictures: use the development debug output (`[quality]` in the console and
 * `window.__foveaQuality`) to see the real numbers, then adjust.
 *
 * - Brightness is mean luma on 0..255. A webcam in a normal or slightly dim room sits well above 40.
 * - Contrast is the luma standard deviation. A face in a lit room is usually above 20.
 * - Sharpness is a Laplacian variance on the 64x36 grid, measured after a 256x144 capture is area-averaged down.
 *   A face with eyes and a mouth is expected to be far above the blur limit. A smooth picture measures near zero
 *   (a smooth ramp: about 0.03, against about 2 if it were sampled straight at 64x36, where 8-bit rounding noise
 *   dominates). Blur is judged on sharpness AND on sharpness relative to contrast squared, so a dim or soft
 *   picture with low contrast is not called blurry just because its absolute sharpness is small.
 *
 * Synthetic faces (see qualityScenes.ts) measured: sharp ones 100 to 340, noisy dim ones 25, clean and soft ones 5 to 35,
 * heavily blurred ones 0.2 to 3. The relative sharpness of a plausible picture was 0.015 or more, a heavily blurred one 0.005 or less.
 */
export const QUALITY_CONFIG: QualityConfig = {
  sampleWidth: 64,
  sampleHeight: 36,
  captureWidth: 256,
  captureHeight: 144,
  darkEnter: { brightness: 20, lowLightContrast: 25, flatContrast: 4 },
  darkExit: { brightness: 30, lowLightContrast: 35, flatContrast: 7 },
  blurEnter: { sharpness: 4, relativeSharpness: 0.006 },
  blurExit: { sharpness: 6, relativeSharpness: 0.015 },
  sampleIntervalMs: 500,
  enterMs: 1500,
  enterMinSamples: 3,
  exitMs: 1000,
  exitMinSamples: 2,
  maxGapMs: 1000,
  debugHistory: 600,
};

/** Analysis grid size, for callers that only need the numbers. */
export const SAMPLE_W = QUALITY_CONFIG.sampleWidth;
export const SAMPLE_H = QUALITY_CONFIG.sampleHeight;

// ITU-R BT.601 luma weights.
const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;

function assertPixels(pixels: ArrayLike<number>, w: number, h: number, who: string): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || pixels.length < w * h * 4) {
    throw new RangeError(`${who}: ${w}x${h} does not match ${pixels.length} values`);
  }
}

function lumaOf(pixels: ArrayLike<number>, w: number, h: number): Float64Array {
  const n = w * h;
  const luma = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    luma[i] = LUMA_R * pixels[p] + LUMA_G * pixels[p + 1] + LUMA_B * pixels[p + 2];
  }
  return luma;
}

function metricsFromLuma(luma: Float64Array, w: number, h: number): FrameMetrics {
  const n = w * h;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += luma[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = luma[i] - mean;
    sq += d * d;
  }

  // Laplacian over interior pixels only, so the border does not count.
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = luma[i - 1] + luma[i + 1] + luma[i - w] + luma[i + w] - 4 * luma[i];
      lapSum += l;
      lapSq += l * l;
      count++;
    }
  }
  const lapMean = count > 0 ? lapSum / count : 0;
  const sharpness = count > 0 ? Math.max(0, lapSq / count - lapMean * lapMean) : 0;
  return { brightness: mean, contrast: Math.sqrt(sq / n), sharpness, width: w, height: h };
}

/**
 * Measure an RGBA pixel array (as from `getImageData`) at its own size. Luma is 0.299 R + 0.587 G + 0.114 B.
 * Throws RangeError on a size that does not match the array, so a bug is not mistaken for a black frame.
 * The sharpness depends on the size: use `measureSample` to measure on the analysis grid.
 */
export function measureFrame(pixels: ArrayLike<number>, w: number, h: number): FrameMetrics {
  assertPixels(pixels, w, h, 'measureFrame');
  return metricsFromLuma(lumaOf(pixels, w, h), w, h);
}

/** Area-average a luma plane down to `rw` x `rh`. Exact for whole-number ratios. */
function downscaleLuma(luma: Float64Array, w: number, h: number, rw: number, rh: number): Float64Array {
  const out = new Float64Array(rw * rh);
  for (let dy = 0; dy < rh; dy++) {
    const y0 = Math.floor((dy * h) / rh);
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * h) / rh));
    for (let dx = 0; dx < rw; dx++) {
      const x0 = Math.floor((dx * w) / rw);
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * w) / rw));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += luma[y * w + x];
      out[dy * rw + dx] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/**
 * Measure on the analysis grid, whatever size the pixels came in at. A larger sample is area-averaged down to
 * the grid first, so the limits keep their meaning if the capture size changes, and averaging also lowers the
 * 8-bit rounding and sensor noise that would otherwise inflate the sharpness. A sample smaller than the grid
 * is rejected: detail cannot be invented.
 */
export function measureSample(pixels: ArrayLike<number>, w: number, h: number, cfg: QualityConfig = QUALITY_CONFIG): FrameMetrics {
  assertPixels(pixels, w, h, 'measureSample');
  if (w < cfg.sampleWidth || h < cfg.sampleHeight) {
    throw new RangeError(`measureSample: ${w}x${h} is smaller than the ${cfg.sampleWidth}x${cfg.sampleHeight} analysis grid`);
  }
  const luma = lumaOf(pixels, w, h);
  const onGrid = w === cfg.sampleWidth && h === cfg.sampleHeight;
  return metricsFromLuma(onGrid ? luma : downscaleLuma(luma, w, h, cfg.sampleWidth, cfg.sampleHeight), cfg.sampleWidth, cfg.sampleHeight);
}

/** Laplacian variance as a fraction of contrast squared. Large for a textured picture, tiny for a smooth one. */
export function relativeSharpness(m: FrameMetrics): number {
  const c2 = m.contrast * m.contrast;
  return c2 > 0 ? m.sharpness / c2 : Infinity;
}

function isDark(m: FrameMetrics, lim: DarkLimits): boolean {
  return (m.brightness < lim.brightness && m.contrast < lim.lowLightContrast) || m.contrast < lim.flatContrast;
}

function isBlurry(m: FrameMetrics, lim: BlurLimits): boolean {
  return m.sharpness < lim.sharpness && relativeSharpness(m) < lim.relativeSharpness;
}

/**
 * Classify one sample. `from` is the current debounced state: a state is left only through its wider exit
 * limits, so a sample between the enter and exit limits keeps the state it is in. 'dark' wins over 'blurry',
 * because a black or flat frame also has no edges and "dark" is the useful message.
 * Throws RangeError for metrics from a different grid than the limits were tuned for.
 */
export function classifyQuality(m: FrameMetrics, cfg: QualityConfig = QUALITY_CONFIG, from: Quality = 'ok'): Quality {
  if (m.width !== cfg.sampleWidth || m.height !== cfg.sampleHeight) {
    throw new RangeError(
      `classifyQuality: metrics are for a ${m.width}x${m.height} sample, the limits are tuned for ${cfg.sampleWidth}x${cfg.sampleHeight}. Use measureSample.`,
    );
  }
  if (isDark(m, from === 'dark' ? cfg.darkExit : cfg.darkEnter)) return 'dark';
  if (isBlurry(m, from === 'blurry' ? cfg.blurExit : cfg.blurEnter)) return 'blurry';
  return 'ok';
}

/** Something that happened to the debounced state. Times are in the caller's clock. */
export type QualityEvent = { type: 'enter'; kind: BadKind; at: number } | { type: 'exit'; at: number };

export interface QualityUpdate {
  state: Quality;
  from: Quality;
  changed: boolean;
  events: QualityEvent[];
}

/**
 * Debounces the classification so a flicker of the lighting, a passing hand, an exposure change or an
 * autofocus sweep does not flip the notice. A bad state starts only after `enterMs` of continuously bad
 * samples of one kind, seen in at least `enterMinSamples` samples, so one poor sample can never do it. It ends
 * only after `exitMs` of continuously good samples, in at least `exitMinSamples` samples. Until then the
 * current state is kept. Event times are backdated to the start of the streak, so an interval covers the whole
 * bad picture and not only the time after the notice appeared.
 */
export class QualityTracker {
  private current: Quality = 'ok';
  private streakKind: BadKind | null = null;
  private streakSince = 0;
  private streakCount = 0;
  private goodSince: number | null = null;
  private goodCount = 0;
  private lastBadAt = 0;
  private lastT: number | null = null;

  constructor(private cfg: QualityConfig = QUALITY_CONFIG) {}

  get state(): Quality {
    return this.current;
  }

  push(sample: Quality, t: number): QualityUpdate {
    const from = this.current;
    const events: QualityEvent[] = [];

    // Streaks must be continuous: a long silence between samples breaks them.
    if (this.lastT !== null && t - this.lastT > this.cfg.maxGapMs) {
      this.streakKind = null;
      this.streakCount = 0;
      this.goodSince = null;
      this.goodCount = 0;
    }
    this.lastT = t;

    if (sample === 'ok') {
      this.streakKind = null;
      this.streakCount = 0;
      if (this.current !== 'ok') {
        this.goodSince ??= t;
        this.goodCount++;
        if (t - this.goodSince >= this.cfg.exitMs && this.goodCount >= this.cfg.exitMinSamples) {
          events.push({ type: 'exit', at: this.lastBadAt });
          this.current = 'ok';
          this.goodSince = null;
          this.goodCount = 0;
        }
      }
    } else {
      this.goodSince = null;
      this.goodCount = 0;
      this.lastBadAt = t;
      if (this.streakKind !== sample) {
        this.streakKind = sample;
        this.streakSince = t;
        this.streakCount = 0;
      }
      this.streakCount++;
      if (this.current !== sample && t - this.streakSince >= this.cfg.enterMs && this.streakCount >= this.cfg.enterMinSamples) {
        // Moving from one bad kind to the other closes the first interval where the second one starts.
        if (this.current !== 'ok') events.push({ type: 'exit', at: this.streakSince });
        events.push({ type: 'enter', kind: sample, at: this.streakSince });
        this.current = sample;
      }
    }
    return { state: this.current, from, changed: this.current !== from, events };
  }

  /**
   * Forget everything (pause, stop, new source). If a bad period is open it is closed at `now`, or at the
   * last bad sample when `now` is not given. Returns the events to record.
   */
  reset(now?: number): QualityEvent[] {
    const events: QualityEvent[] = this.current !== 'ok' ? [{ type: 'exit', at: now ?? this.lastBadAt }] : [];
    this.current = 'ok';
    this.streakKind = null;
    this.streakCount = 0;
    this.goodSince = null;
    this.goodCount = 0;
    this.lastT = null;
    return events;
  }
}

/** A stretch of unusable video, in session milliseconds. */
export interface QualityInterval {
  kind: BadKind;
  startMs: number;
  endMs: number;
}

/** Fold tracker events into the interval list kept in the session meta. `originMs` converts the clock to session time. */
export function applyQualityEvents(list: QualityInterval[], events: QualityEvent[], originMs: number): QualityInterval[] {
  const out = list.slice();
  for (const e of events) {
    if (e.type === 'enter') {
      const s = Math.max(0, e.at - originMs);
      out.push({ kind: e.kind, startMs: s, endMs: s });
    } else if (out.length > 0) {
      const last = out[out.length - 1];
      out[out.length - 1] = { ...last, endMs: Math.max(last.startMs, e.at - originMs) };
    }
  }
  return out;
}

/** One development-only debug row: the raw numbers behind a sample, for tuning the limits on real hardware. */
export interface QualityDebugRow {
  /** Caller's clock, in ms. */
  t: number;
  brightness: number;
  contrast: number;
  sharpness: number;
  relative: number;
  /** What this one sample looked like before debouncing. */
  raw: Quality;
  /** The debounced state after this sample. */
  state: Quality;
}

export function qualityDebugRow(t: number, m: FrameMetrics, raw: Quality, state: Quality): QualityDebugRow {
  const r = (v: number, dp: number) => (Number.isFinite(v) ? Number(v.toFixed(dp)) : v);
  return {
    t: Math.round(t),
    brightness: r(m.brightness, 1),
    contrast: r(m.contrast, 1),
    sharpness: r(m.sharpness, 2),
    relative: r(relativeSharpness(m), 4),
    raw,
    state,
  };
}

export function formatQualityRow(row: QualityDebugRow): string {
  return `t=${row.t} brightness=${row.brightness} contrast=${row.contrast} sharpness=${row.sharpness} relative=${row.relative} raw=${row.raw} state=${row.state}`;
}

/** Keep the newest `max` items. Returns a new array. */
export function trimHistory<T>(rows: T[], max: number): T[] {
  return rows.length > max ? rows.slice(rows.length - max) : rows;
}
