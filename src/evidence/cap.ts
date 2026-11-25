export const MAX_STORED_IMAGES = 50;
export const MAX_TIMELINE_POINTS = 4 * 60 * 60; // one sample per second, 4 hours

interface Capped {
  id: string;
  tMs: number;
  confidence: number;
  hasImage: boolean;
  /**
   * How many stored images the event holds (full photo plus eye close-up). Defaults to 1 when it has an image.
   * The tiny before / during / after crops are not counted. They are dropped together with the event's images.
   */
  imageCount?: number;
}

/**
 * Which events must lose their images so at most `cap` images remain.
 * The lowest-confidence event goes first, and the oldest among equals. All of an event's images go together.
 * Metadata is kept.
 */
export function imagesToDrop(events: Capped[], cap: number = MAX_STORED_IMAGES): string[] {
  const units = (e: Capped) => (e.hasImage ? (e.imageCount ?? 1) : 0);
  const withImage = events.filter((e) => units(e) > 0);
  let total = withImage.reduce((n, e) => n + units(e), 0);
  if (total <= cap) return [];
  const drop: string[] = [];
  const order = [...withImage].sort((a, b) => a.confidence - b.confidence || a.tMs - b.tMs);
  for (const e of order) {
    if (total <= cap) break;
    drop.push(e.id);
    total -= units(e);
  }
  return drop;
}
