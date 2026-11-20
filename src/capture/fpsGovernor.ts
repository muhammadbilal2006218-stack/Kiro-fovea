export type TargetFps = 30 | 15;

export interface GovState {
  targetFps: TargetFps;
  recent: number[];
  goodFrames: number;
}

export const GOV = { window: 30, degradeMs: 33, recoverMs: 20, recoverFrames: 90 } as const;

export const initGov = (): GovState => ({ targetFps: 30, recent: [], goodFrames: 0 });

/**
 * Pure FPS governor. Degrade to 15 FPS when mean frame time over 30 frames exceeds 33 ms.
 * Restore 30 FPS after 90 consecutive frames under 20 ms.
 */
export function nextGov(s: GovState, frameMs: number): GovState {
  if (s.targetFps === 30) {
    const recent = [...s.recent, frameMs].slice(-GOV.window);
    const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
    if (recent.length >= GOV.window && avg > GOV.degradeMs) {
      return { targetFps: 15, recent: [], goodFrames: 0 };
    }
    return { targetFps: 30, recent, goodFrames: 0 };
  }
  const good = frameMs < GOV.recoverMs ? s.goodFrames + 1 : 0;
  if (good >= GOV.recoverFrames) return initGov();
  return { targetFps: 15, recent: [], goodFrames: good };
}
