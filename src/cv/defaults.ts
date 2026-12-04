// The production wiring. The only file in src/cv that names the real pipeline constructors and the
// real clock. Everything else receives them through EngineDeps.
import { startFrameLoop } from '../capture/frameLoop';
import { watchStreamEnd } from '../capture/sources';
import { Engine } from '../fusion/engine';
import { getConfig } from '../fusion/configStore';
import { loadLandmarker } from '../tracking/modelLoader';
import { Tracker } from '../tracking/tracker';
import type { EngineDeps } from './engine';

export function defaultDeps(): EngineDeps {
  return {
    now: () => performance.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    loadLandmarker,
    startFrameLoop,
    createTracker: () => new Tracker(),
    createFusion: () => new Engine(getConfig),
    watchStreamEnd,
    supported: () => typeof WebAssembly === 'object',
  };
}
