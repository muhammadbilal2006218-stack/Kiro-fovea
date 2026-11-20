import { TRACKING_CONFIG as C } from './config';

export interface BlinkState {
  closedFrames: number;
}

export const initBlink = (): BlinkState => ({ closedFrames: 0 });

/**
 * Pure blink state machine. A blink is reported on the frame the eye reopens, if it was
 * closed for blinkMinFrames..blinkMaxFrames frames. Longer closures are not blinks.
 */
export function stepBlink(
  s: BlinkState,
  ear: number,
  threshold: number,
): { state: BlinkState; blink: boolean } {
  if (ear < threshold) return { state: { closedFrames: s.closedFrames + 1 }, blink: false };
  const blink = s.closedFrames >= C.blinkMinFrames && s.closedFrames <= C.blinkMaxFrames;
  return { state: { closedFrames: 0 }, blink };
}
