export const MAX_STORED_IMAGES = 50;
export const MAX_TIMELINE_POINTS = 4 * 60 * 60; // one sample per second, 4 hours

interface Capped {
  id: string;
  tMs: number;
  confidence: number;
  hasImage: boolean;
}

/**
 * Which events must lose their image so at most `cap` images remain.
 * The lowest-confidence event goes first, and the oldest among equals. Metadata is kept.
 */
export function imagesToDrop(events: Capped[], cap: number = MAX_STORED_IMAGES): string[] {
  const withImage = events.filter((e) => e.hasImage);
  const excess = withImage.length - cap;
  if (excess <= 0) return [];
  return [...withImage]
    .sort((a, b) => a.confidence - b.confidence || a.tMs - b.tMs)
    .slice(0, excess)
    .map((e) => e.id);
}
