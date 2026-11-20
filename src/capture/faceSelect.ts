export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LockState {
  center: [number, number] | null;
  lastSeenMs: number;
}

export const LOCK_EXPIRY_MS = 3000;
const MATCH_DIST = 0.2;

export const initLock = (): LockState => ({ center: null, lastSeenMs: 0 });

const centerOf = (b: FaceBox): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function nearest(boxes: FaceBox[], p: [number, number]): { index: number; d: number } {
  let index = -1;
  let d = Infinity;
  boxes.forEach((b, i) => {
    const dd = dist(centerOf(b), p);
    if (dd < d) {
      d = dd;
      index = i;
    }
  });
  return { index, d };
}

function largest(boxes: FaceBox[]): number {
  let best = -1;
  let area = -1;
  boxes.forEach((b, i) => {
    if (b.w * b.h > area) {
      area = b.w * b.h;
      best = i;
    }
  });
  return best;
}

/**
 * Choose which face to track.
 * Default: the largest box. A click locks to the nearest face. A lock holds until the face is
 * missing for LOCK_EXPIRY_MS, then falls back to the largest face.
 * Returns index -1 when locked but the face is temporarily missing.
 */
export function pickFace(
  boxes: FaceBox[],
  lock: LockState,
  nowMs: number,
  click?: [number, number],
): { index: number; lock: LockState } {
  if (boxes.length === 0) return { index: -1, lock };

  if (click) {
    const inside = boxes.findIndex(
      (b) => click[0] >= b.x && click[0] <= b.x + b.w && click[1] >= b.y && click[1] <= b.y + b.h,
    );
    const index = inside >= 0 ? inside : nearest(boxes, click).index;
    return { index, lock: { center: centerOf(boxes[index]), lastSeenMs: nowMs } };
  }

  if (lock.center) {
    const n = nearest(boxes, lock.center);
    if (n.d <= MATCH_DIST) {
      return { index: n.index, lock: { center: centerOf(boxes[n.index]), lastSeenMs: nowMs } };
    }
    if (nowMs - lock.lastSeenMs <= LOCK_EXPIRY_MS) return { index: -1, lock };
    return { index: largest(boxes), lock: initLock() };
  }

  return { index: largest(boxes), lock };
}
