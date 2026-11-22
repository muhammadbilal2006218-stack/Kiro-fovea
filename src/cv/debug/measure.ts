// Pure statistics for the debug harness. No DOM, no clock: times are passed in.
import type { LoopStats } from '../../capture/frameLoop';

/** Nearest-rank percentile. null for an empty list. */
export function percentile(xs: readonly number[], p: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const rank = Math.min(s.length, Math.max(1, Math.ceil((p / 100) * s.length)));
  return s[rank - 1];
}

export function mean(xs: readonly number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Fixed-size window for live readouts. */
export class Rolling {
  private xs: number[] = [];
  constructor(private cap: number) {}
  push(x: number): void {
    this.xs.push(x);
    if (this.xs.length > this.cap) this.xs.shift();
  }
  clear(): void {
    this.xs.length = 0;
  }
  get mean(): number | null {
    return mean(this.xs);
  }
  get p95(): number | null {
    return percentile(this.xs, 95);
  }
}

export interface RunInfo {
  numFaces: number;
  delegate: string | null;
  /** Time from start() to running, including the model load. null if unknown. */
  startMs: number | null;
}

export interface MeasureResult extends RunInfo {
  durationMs: number;
  frames: number;
  /** frames per second actually processed in the window. */
  processedFps: number | null;
  /** Mean of the frame loop's own latency reports (draw + detect + tracker + fusion + adapters). */
  loopLatencyMs: number | null;
  detectMeanMs: number | null;
  detectP50Ms: number | null;
  detectP95Ms: number | null;
  /** Share of frame-loop reports where the governor had dropped to 15 FPS. */
  share15Fps: number | null;
  /** False if any frame in the window was still in baseline calibration (less fusion work). */
  calibratedThroughout: boolean;
  facesSeenMax: number;
}

/** Collects one measurement window. */
export class Recorder {
  private stats: LoopStats[] = [];
  private detects: number[] = [];
  private frames = 0;
  private calibrated = true;
  private facesMax = 0;

  constructor(
    private info: RunInfo,
    private startedMs: number,
  ) {}

  addStats(s: LoopStats): void {
    this.stats.push(s);
  }
  addDetect(ms: number): void {
    this.detects.push(ms);
  }
  addFrame(calibrated: boolean, faceCount: number): void {
    this.frames += 1;
    if (!calibrated) this.calibrated = false;
    if (faceCount > this.facesMax) this.facesMax = faceCount;
  }

  finish(endMs: number): MeasureResult {
    const durationMs = Math.max(0, endMs - this.startedMs);
    return {
      ...this.info,
      durationMs,
      frames: this.frames,
      processedFps: durationMs > 0 ? (this.frames * 1000) / durationMs : null,
      loopLatencyMs: mean(this.stats.map((s) => s.latencyMs)),
      detectMeanMs: mean(this.detects),
      detectP50Ms: percentile(this.detects, 50),
      detectP95Ms: percentile(this.detects, 95),
      share15Fps: this.stats.length ? this.stats.filter((s) => s.targetFps === 15).length / this.stats.length : null,
      calibratedThroughout: this.frames > 0 && this.calibrated,
      facesSeenMax: this.facesMax,
    };
  }
}

const f1 = (n: number | null) => (n === null ? 'n/a' : n.toFixed(1));
const pct = (n: number | null) => (n === null ? 'n/a' : `${Math.round(n * 100)}%`);

/** Markdown table for docs/cv-validation.md. */
export function toMarkdown(rows: readonly MeasureResult[], machine: string, browser: string): string {
  const head =
    '| numFaces | delegate | window s | frames | processed FPS | loop latency ms | detect mean ms | detect p50 ms | detect p95 ms | time at 15 FPS | start ms | calibrated | max faces |\n' +
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = rows
    .map(
      (r) =>
        `| ${r.numFaces} | ${r.delegate ?? 'n/a'} | ${(r.durationMs / 1000).toFixed(0)} | ${r.frames} | ${f1(r.processedFps)} | ${f1(r.loopLatencyMs)} | ${f1(r.detectMeanMs)} | ${f1(r.detectP50Ms)} | ${f1(r.detectP95Ms)} | ${pct(r.share15Fps)} | ${r.startMs === null ? 'n/a' : r.startMs.toFixed(0)} | ${r.calibratedThroughout ? 'yes' : 'no'} | ${r.facesSeenMax} |`,
    )
    .join('\n');
  return `Machine: ${machine}\nBrowser: ${browser}\n\n${head}\n${body}\n`;
}
