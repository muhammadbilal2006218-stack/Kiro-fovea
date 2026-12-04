/** Session-relative time from the shared performance.now() clock. */
export function sessionTime(clockMs: number, originMs: number): number {
  return clockMs - originMs;
}
