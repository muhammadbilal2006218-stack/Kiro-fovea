import type { Pt } from '../tracking/features';
import { captureTinyEye, type EyeImage, type FrameSource } from './eyeCrop';

export type StripSlot = 'BEFORE' | 'DURING' | 'AFTER';

export interface StripFrame {
  slot: StripSlot;
  /** Milliseconds relative to the flagged moment. Negative is before. */
  offsetMs: number;
  blob: Blob;
  width: number;
  height: number;
}

export interface RingItem extends EyeImage {
  tMs: number;
}

/** A tiny eye crop every 2 s, and at most 5 of them held at once. */
export const STRIP_INTERVAL_MS = 2000;
export const STRIP_RING_MAX = 5;
export const STRIP_BEFORE_COUNT = 2;
/** "Before" crops must be at least this old and at most this old at the flagged moment. */
export const STRIP_MIN_AGE_MS = 1000;
export const STRIP_MAX_AGE_MS = 6000;
export const STRIP_AFTER_OFFSETS_MS = [2000, 4000];
/** A "latest frame" older than this is not trusted for an "after" crop (for example while paused). */
export const STRIP_STALE_MS = 500;

/** Append to a bounded ring, dropping the oldest. Returns a new array. */
export function pushRing<T>(ring: T[], item: T, max: number = STRIP_RING_MAX): T[] {
  const next = [...ring, item];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** The latest `count` ring items that are old enough and not too old, oldest first. */
export function pickBefore<T extends { tMs: number }>(
  ring: T[],
  alertTMs: number,
  count: number = STRIP_BEFORE_COUNT,
): T[] {
  return ring
    .filter((r) => {
      const age = alertTMs - r.tMs;
      return age >= STRIP_MIN_AGE_MS && age <= STRIP_MAX_AGE_MS;
    })
    .slice(-count);
}

export function shouldCapture(lastT: number, tMs: number, interval: number = STRIP_INTERVAL_MS): boolean {
  return tMs - lastT >= interval;
}

export interface LatestFrame {
  frame: FrameSource;
  landmarks: Pt[] | null;
  /** performance.now() when the frame was processed. */
  wallMs: number;
}

/**
 * Short in-memory ring of tiny eye crops. It is never persisted. Crops attach to an event only when
 * that event fires, and `clear()` (end of session, wipe) empties it and cancels pending "after" timers.
 */
export class StripRing {
  private ring: RingItem[] = [];
  private lastT = -Infinity;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private epoch = 0;

  /** Call every frame with session time. It captures about once per STRIP_INTERVAL_MS. */
  maybeCapture(frame: FrameSource, landmarks: Pt[] | null, tMs: number): void {
    if (tMs < this.lastT) this.lastT = -Infinity; // a new session started its clock again
    if (!landmarks || !shouldCapture(this.lastT, tMs)) return;
    this.lastT = tMs;
    const epoch = this.epoch;
    captureTinyEye(frame, landmarks)
      .then((img) => {
        if (img && epoch === this.epoch) this.ring = pushRing(this.ring, { tMs, ...img });
      })
      .catch(() => {});
  }

  /** Crops from just before the flagged moment, oldest first. */
  before(alertTMs: number): StripFrame[] {
    return pickBefore(this.ring, alertTMs).map((r) => ({
      slot: 'BEFORE' as const,
      offsetMs: r.tMs - alertTMs,
      blob: r.blob,
      width: r.width,
      height: r.height,
    }));
  }

  /** The crop at the flagged moment. Reads the frame synchronously. */
  during(frame: FrameSource, landmarks: Pt[] | null): Promise<StripFrame | null> {
    return captureTinyEye(frame, landmarks)
      .then((img) => (img ? { slot: 'DURING' as const, offsetMs: 0, ...img } : null))
      .catch(() => null);
  }

  /** Fill the "after" crops with timers. `getLatest` supplies the newest processed frame at each timer. */
  scheduleAfter(getLatest: () => LatestFrame | null, onFrame: (f: StripFrame) => void): void {
    const epoch = this.epoch;
    for (const offsetMs of STRIP_AFTER_OFFSETS_MS) {
      const id = setTimeout(() => {
        this.timers.delete(id);
        if (epoch !== this.epoch) return;
        const l = getLatest();
        if (!l || !l.landmarks || performance.now() - l.wallMs > STRIP_STALE_MS) return;
        captureTinyEye(l.frame, l.landmarks)
          .then((img) => {
            if (img && epoch === this.epoch) onFrame({ slot: 'AFTER', offsetMs, ...img });
          })
          .catch(() => {});
      }, offsetMs);
      this.timers.add(id);
    }
  }

  clear(): void {
    this.epoch++;
    this.ring = [];
    this.lastT = -Infinity;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
  }
}
