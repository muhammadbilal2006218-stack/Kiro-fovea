// Measurement taps for the debug harness. They wrap the production dependencies without changing
// what is passed through: the frame loop options (including the analysis resolution) and the
// landmarker calls are forwarded as they are. Only timings are observed.
import type { LoopStats } from '../../capture/frameLoop';
import type { EngineDeps, LandmarkerLike } from '../engine';

export interface Probe {
  /** Every LoopStats report from the frame loop (about every 250 ms). */
  onStats(s: LoopStats): void;
  /** Duration of one detectForVideo call in ms, measured with the shared clock. */
  onDetect(ms: number): void;
}

export function withProbes(base: EngineDeps, probe: Probe): EngineDeps {
  return {
    ...base,
    loadLandmarker: async (numFaces) => {
      const loaded = await base.loadLandmarker(numFaces);
      const lm = loaded.landmarker;
      const timed: LandmarkerLike = {
        detectForVideo: (...args: Parameters<LandmarkerLike['detectForVideo']>) => {
          const t0 = base.now();
          try {
            return lm.detectForVideo(...args);
          } finally {
            probe.onDetect(base.now() - t0);
          }
        },
        close: () => lm.close(),
      };
      return { landmarker: timed, delegate: loaded.delegate };
    },
    startFrameLoop: (opts) =>
      base.startFrameLoop({
        ...opts,
        onStats: (s) => {
          opts.onStats(s);
          probe.onStats(s);
        },
      }),
  };
}
