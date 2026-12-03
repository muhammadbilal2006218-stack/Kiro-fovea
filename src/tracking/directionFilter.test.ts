import { describe, expect, it } from 'vitest';
import { normalizeHorizontal } from './features';
import {
  LIVE_DIRECTION_CONFIG,
  horizontalDirectionTarget,
  initialDirectionFilter,
  stepDirectionFilter,
  type DirectionFilterState,
  type LiveHorizontalDirection,
} from './directionFilter';

function hold(
  state: DirectionFilterState,
  ah: number,
  fromMs: number,
  durationMs: number,
  stepMs = 50,
): { state: DirectionFilterState; changedAt: number | null } {
  let current = state;
  let changedAt: number | null = null;
  const before = state.direction;
  for (let t = fromMs; t <= fromMs + durationMs; t += stepMs) {
    current = stepDirectionFilter(current, ah, t, true);
    if (changedAt === null && current.direction !== before) changedAt = t;
  }
  return { state: current, changedAt };
}

function settled(direction: Exclude<LiveHorizontalDirection, 'unavailable'>): DirectionFilterState {
  const ah = direction === 'left' ? 12 : direction === 'right' ? -12 : 0;
  return hold(initialDirectionFilter(), ah, 0, LIVE_DIRECTION_CONFIG.holdMs).state;
}

describe('live horizontal direction response', () => {
  it('changes from sustained LEFT to RIGHT in 250 ms', () => {
    const left = settled('left');
    expect(left.direction).toBe('left');
    const transition = hold(left, -12, 1000, 500);
    expect(transition.state.direction).toBe('right');
    expect(transition.changedAt! - 1000).toBe(250);
  });

  it('changes from sustained RIGHT to LEFT in 250 ms', () => {
    const right = settled('right');
    expect(right.direction).toBe('right');
    const transition = hold(right, 12, 1000, 500);
    expect(transition.state.direction).toBe('left');
    expect(transition.changedAt! - 1000).toBe(250);
  });

  it('classifies left, center and right without confusing confidence', () => {
    expect(horizontalDirectionTarget(12, 'center')).toBe('left');
    expect(horizontalDirectionTarget(0, 'center')).toBe('center');
    expect(horizontalDirectionTarget(-12, 'center')).toBe('right');
  });

  it('uses hysteresis to ignore noise near the center boundary', () => {
    let state = settled('center');
    for (const [i, ah] of [5.8, 6.1, 5.7, 6.2, 5.9, 4.5].entries()) {
      state = stepDirectionFilter(state, ah, 1000 + i * 50, true);
    }
    expect(state.direction).toBe('center');
  });

  it('rejects a brief erroneous opposite-side sample', () => {
    let state = settled('left');
    state = stepDirectionFilter(state, -15, 1000, true);
    state = stepDirectionFilter(state, -15, 1100, true);
    state = stepDirectionFilter(state, 12, 1150, true);
    expect(state.direction).toBe('left');
  });

  it('becomes unavailable immediately on tracking loss or low quality and recovers after 250 ms', () => {
    let state = settled('left');
    state = stepDirectionFilter(state, 12, 1000, false);
    expect(state.direction).toBe('unavailable');
    const recovery = hold(state, 12, 1100, 400);
    expect(recovery.state.direction).toBe('left');
    expect(recovery.changedAt! - 1100).toBe(250);
  });

  it('normalizes mirrored and unmirrored source values to the same displayed direction', () => {
    const unmirroredPhysicalLeft = normalizeHorizontal(12, false);
    const mirroredPhysicalLeft = normalizeHorizontal(-12, true);
    expect(horizontalDirectionTarget(unmirroredPhysicalLeft, 'center')).toBe('left');
    expect(horizontalDirectionTarget(mirroredPhysicalLeft, 'center')).toBe('left');
  });
});
