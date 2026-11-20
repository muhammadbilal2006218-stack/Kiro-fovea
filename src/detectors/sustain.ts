export interface SustainState {
  since: number | null;
}

export const initSustain = (): SustainState => ({ since: null });

/** True once `active` has held continuously for `holdMs`. Time is passed in, never read. */
export function stepSustain(
  s: SustainState,
  active: boolean,
  nowMs: number,
  holdMs: number,
): { state: SustainState; sustained: boolean } {
  if (!active) return { state: { since: null }, sustained: false };
  const since = s.since ?? nowMs;
  return { state: { since }, sustained: nowMs - since >= holdMs };
}
