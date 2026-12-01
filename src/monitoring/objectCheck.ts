/** The part of a MediaPipe detection result that is used here. */
export interface RawDetection {
  categories: Array<{ categoryName?: string; score: number }>;
}

/** The part of the MediaPipe ObjectDetector that is used here, so tests can pass a fake. */
export interface DetectorLike {
  detectForVideo(frame: HTMLCanvasElement, tMs: number): { detections: RawDetection[] };
  close(): void;
}

export const PHONE_CLASS = 'cell phone';

/** The best "cell phone" confidence among the detections, 0 to 1, or 0 when there is none. Other classes are ignored. */
export function bestPhoneScore(detections: RawDetection[], minScore = 0): number {
  let best = 0;
  for (const d of detections) {
    for (const c of d.categories) {
      if (c.categoryName === PHONE_CLASS && Number.isFinite(c.score) && c.score >= minScore) best = Math.max(best, Math.min(1, c.score));
    }
  }
  return best;
}

export interface ObjectCheckOptions {
  /** How often to run the detector, in ms. */
  intervalMs: number;
  /** Detections below this confidence are ignored. */
  minScore: number;
  /** Called once if the detector cannot load or stops working. The session carries on without it. */
  onFailure: (reason: 'load' | 'run', error: unknown) => void;
}

/**
 * The optional phone-object check. It runs the detector at most once per `intervalMs` on a frame the app already
 * has. If it cannot load or throws, it switches itself off, tells the caller once, and returns nothing from then
 * on, so the other checks are not affected. Phones are small and often missed, so the result is a weak signal.
 */
export class ObjectCheck {
  private detector: DetectorLike | null = null;
  private failed = false;
  private disposed = false;
  private lastRunMs = -Infinity;

  constructor(
    private load: () => Promise<DetectorLike>,
    private opts: ObjectCheckOptions,
  ) {}

  get ready(): boolean {
    return this.detector !== null && !this.failed;
  }

  get hasFailed(): boolean {
    return this.failed;
  }

  /** Load the detector. Safe to call once. A failure is reported through `onFailure` and never thrown. */
  async start(): Promise<void> {
    if (this.detector || this.failed || this.disposed) return;
    try {
      const d = await this.load();
      if (this.disposed) {
        d.close();
        return;
      }
      this.detector = d;
    } catch (e) {
      this.fail('load', e);
    }
  }

  /**
   * Run the detector if it is time. Returns the best phone confidence (0 when none was seen), or undefined when
   * it did not run: not loaded, failed, or called again before the interval passed.
   */
  run(frame: HTMLCanvasElement, tMs: number): number | undefined {
    if (!this.detector || this.failed || this.disposed) return undefined;
    if (tMs - this.lastRunMs < this.opts.intervalMs) return undefined;
    this.lastRunMs = tMs;
    try {
      return bestPhoneScore(this.detector.detectForVideo(frame, tMs).detections, this.opts.minScore);
    } catch (e) {
      this.fail('run', e);
      return undefined;
    }
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.detector?.close();
    } catch {
      /* already closed */
    }
    this.detector = null;
  }

  private fail(reason: 'load' | 'run', error: unknown): void {
    if (this.failed) return;
    this.failed = true;
    try {
      this.detector?.close();
    } catch {
      /* ignore */
    }
    this.detector = null;
    this.opts.onFailure(reason, error);
  }
}
