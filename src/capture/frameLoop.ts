import { initGov, nextGov, type GovState, type TargetFps } from './fpsGovernor';

export interface LoopStats {
  fps: number;
  /** Mean per-frame processing time in ms. */
  latencyMs: number;
  targetFps: TargetFps;
}

export interface FrameLoopOptions {
  video: HTMLVideoElement;
  /** Receives a downscaled frame canvas and a monotonic timestamp in ms. */
  process: (frame: HTMLCanvasElement, t: number) => void;
  onStats: (s: LoopStats) => void;
  /** Called at the analysis cadence when the stream is present but no drawable frame is available. */
  onFrameUnavailable?: (t: number) => void;
  /** Longest side of the analysis frame in px. */
  maxSide?: number;
}

/**
 * requestAnimationFrame loop. Frames are drawn to a detached canvas (never attached to the DOM)
 * and passed to `process`. Targets 30 FPS and degrades to 15 FPS via the pure governor.
 * Returns a stop function.
 */
export function startFrameLoop(opts: FrameLoopOptions): () => void {
  const maxSide = opts.maxSide ?? 640;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  let running = true;
  let raf = 0;
  let gov: GovState = initGov();
  let lastRun = 0;
  const frameTimes: number[] = [];
  const stamps: number[] = [];
  let lastStats = 0;

  const tick = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(tick);

    const interval = 1000 / gov.targetFps;
    if (now - lastRun < interval - 2) return;

    const v = opts.video;
    if (!ctx || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
      lastRun = now;
      opts.onFrameUnavailable?.(now);
      return;
    }

    const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * scale);
    const h = Math.round(v.videoHeight * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    lastRun = now;
    const t0 = performance.now();
    ctx.drawImage(v, 0, 0, w, h);
    try {
      opts.process(canvas, t0);
    } catch (e) {
      console.error('frame processing failed', e);
    }
    const ms = performance.now() - t0;

    gov = nextGov(gov, ms);
    frameTimes.push(ms);
    if (frameTimes.length > 30) frameTimes.shift();
    stamps.push(now);
    while (stamps.length > 0 && now - stamps[0] > 1000) stamps.shift();

    if (now - lastStats > 250) {
      lastStats = now;
      const mean = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      opts.onStats({ fps: stamps.length, latencyMs: mean, targetFps: gov.targetFps });
    }
  };

  raf = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
  };
}
