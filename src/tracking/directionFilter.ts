export type LiveHorizontalDirection = 'left' | 'center' | 'right' | 'unavailable';

export interface DirectionFilterState {
  direction: LiveHorizontalDirection;
  candidate: LiveHorizontalDirection | null;
  candidateSinceMs: number;
}

export interface DirectionFilterConfig {
  /** Leave center only beyond this angle. */
  centerExitDeg: number;
  /** Return to center inside this angle. */
  centerEnterDeg: number;
  /** A different direction must remain stable this long before it is displayed. */
  holdMs: number;
}

export const LIVE_DIRECTION_CONFIG: DirectionFilterConfig = {
  centerExitDeg: 6,
  centerEnterDeg: 4,
  holdMs: 250,
};

export const initialDirectionFilter = (): DirectionFilterState => ({
  direction: 'unavailable',
  candidate: null,
  candidateSinceMs: 0,
});

/**
 * Convert Fovea's normalized image-space horizontal angle to the subject's left/center/right with hysteresis.
 * Positive `ah` is image-right and therefore the subject's left for the normalized unmirrored convention.
 */
export function horizontalDirectionTarget(
  ah: number,
  current: LiveHorizontalDirection,
  cfg: DirectionFilterConfig = LIVE_DIRECTION_CONFIG,
): Exclude<LiveHorizontalDirection, 'unavailable'> {
  if (current === 'left' && ah > cfg.centerEnterDeg) return 'left';
  if (current === 'right' && ah < -cfg.centerEnterDeg) return 'right';
  if (ah >= cfg.centerExitDeg) return 'left';
  if (ah <= -cfg.centerExitDeg) return 'right';
  return 'center';
}

/**
 * Stable live direction for display only. It does not feed detectors or confidence. Missing or low-quality tracking
 * becomes unavailable immediately; valid direction changes need a short continuous hold to reject one-frame noise.
 */
export function stepDirectionFilter(
  state: DirectionFilterState,
  ah: number | null,
  nowMs: number,
  available: boolean,
  cfg: DirectionFilterConfig = LIVE_DIRECTION_CONFIG,
): DirectionFilterState {
  if (!available || ah === null || !Number.isFinite(ah)) {
    return { direction: 'unavailable', candidate: null, candidateSinceMs: nowMs };
  }
  const target = horizontalDirectionTarget(ah, state.direction, cfg);
  if (target === state.direction) return { ...state, candidate: null, candidateSinceMs: nowMs };
  if (state.candidate !== target) return { ...state, candidate: target, candidateSinceMs: nowMs };
  if (nowMs - state.candidateSinceMs < cfg.holdMs) return state;
  return { direction: target, candidate: null, candidateSinceMs: nowMs };
}
