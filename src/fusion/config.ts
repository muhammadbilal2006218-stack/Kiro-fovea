import type { DetectorConfig } from '../detectors/types';

/**
 * The single tunable config file. Every weight and threshold in the detection and fusion
 * pipeline lives here. The hidden debug panel (press D) edits a live copy of this object.
 */
export interface FusionConfig extends DetectorConfig {
  /**
   * Per-signal strength, 0..1. Confidence = 100 * (1 - prod(1 - w_i * s_i)), a weighted
   * noisy-OR: independent signals reinforce each other, and no single weak signal can reach Alert.
   */
  weights: {
    reading: number;
    darting: number;
    blink: number;
    dwell: number;
    contradiction: number;
    latency: number;
  };
  /** Weights used to combine the four reading sub-signals into the reading score. */
  readingWeights: { rhythm: number; fixation: number; eyeContact: number; regularity: number };
  /** EMA factor at one nominal tick; elapsed-time adjustment keeps wall-clock response stable. */
  smoothingAlpha: number;
  tickMs: number;
  /** Maximum age of the newest gaze sample before live confidence becomes unavailable. */
  maxSampleAgeMs: number;
  bands: { yellow: number; red: number };
  alert: {
    /** Smoothed confidence must be strictly above this. */
    threshold: number;
    minCategories: number;
    cooldownMs: number;
    /** A leaf signal above this counts its category as active. */
    categoryActive: number;
  };
  aiDetected: { readingThreshold: number; sustainMs: number };
  false: { visualMin: number; clusterMin: number; clusterCount: number; sustainMs: number };
  /** How long a forced (keyboard) scenario keeps its signals raised. */
  forceMs: number;
}

export const DEFAULT_CONFIG: FusionConfig = {
  weights: { reading: 0.85, darting: 0.6, blink: 0.3, dwell: 0.4, contradiction: 0.6, latency: 0.15 },
  readingWeights: { rhythm: 0.35, fixation: 0.25, eyeContact: 0.2, regularity: 0.2 },
  smoothingAlpha: 0.2,
  tickMs: 100,
  maxSampleAgeMs: 300,
  bands: { yellow: 40, red: 70 },
  alert: { threshold: 75, minCategories: 2, cooldownMs: 10000, categoryActive: 0.3 },
  aiDetected: { readingThreshold: 0.55, sustainMs: 4000 },
  false: { visualMin: 0.3, clusterMin: 0.4, clusterCount: 2, sustainMs: 1000 },
  forceMs: 7000,

  offscreen: { minH: 14, minV: 12, spreadK: 3 },
  reading: {
    windowMs: 8000,
    minSwingDeg: 2.5,
    spreadK: 1.2,
    minLineDeg: 4,
    minDriftMs: 700,
    returnMaxMs: 600,
    returnFrac: 0.6,
    fullCycles: 2,
    fixationMs: 2500,
    regionStdDeg: 20,
    cvRef: 0.5,
    minEyeContactWindowMs: 3000,
  },
  darting: { windowMs: 3000, fastVel: 150, refSpread: 3, minCount: 2, fullCount: 6 },
  blink: { windowMs: 30000, zStart: 2, zFull: 4, minWindowMs: 10000 },
  dwell: { fullMs: 6000 },
  latency: { startMs: 2500, fullMs: 6000, refWpm: 130 },
  claims: { minJaccard: 0.6, holdMs: 15000, fadeMs: 5000, maxClaims: 100 },
};
