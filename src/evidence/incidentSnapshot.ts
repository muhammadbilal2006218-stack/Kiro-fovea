/** Size that fits `w` x `h` inside `maxSide` on its longest side, never larger than the source. */
export function snapshotSize(w: number, h: number, maxSide: number): [number, number] {
  if (!(w > 0) || !(h > 0) || !(maxSide > 0)) return [0, 0];
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

/**
 * One small JPEG of the frame the app already has, for an incident. The longest side is `maxSide` pixels, so it
 * is a thumbnail and not a recording. Returns null when the canvas cannot be read or encoded. The caller decides
 * whether snapshots are switched on at all.
 */
export function takeSnapshot(
  frame: HTMLCanvasElement,
  maxSide: number,
  quality = 0.6,
): Promise<{ blob: Blob; size: [number, number] } | null> {
  const [w, h] = snapshotSize(frame.width, frame.height, maxSide);
  if (w === 0) return Promise.resolve(null);
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.drawImage(frame, 0, 0, w, h);
    return new Promise((resolve) => {
      c.toBlob((blob) => resolve(blob ? { blob, size: [w, h] as [number, number] } : null), 'image/jpeg', quality);
    });
  } catch {
    return Promise.resolve(null);
  }
}
