// Public entry point of the CV engine. The frontend imports from here only.
import { defaultDeps } from './defaults';
import { createEngineWith } from './engine';
import type { CvUiEngine } from './uiOnly';

export * from './types';
export { createMockEngine } from './mock';
export type { MockEngine, MockOptions } from './mock';
export { mapCaptureError } from './errors';

/**
 * The real engine over the camera pipeline. Cheap and synchronous: no camera access and no model
 * load happen until start(video). The caller owns the video element and its MediaStream.
 */
export function createEngine(): CvUiEngine {
  return createEngineWith(defaultDeps());
}

// UI-only frame subscription (raw tracker and fusion objects for overlays and evidence photos).
// Deliberately kept out of FoveaEngine and the contract version. See uiOnly.ts.
export type { CvUiEngine, UiFrame, UiFrameSource } from './uiOnly';
