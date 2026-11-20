// Shared data types. Detectors import nothing from other src folders.

export interface GazeSample {
  /** Timestamp in ms, supplied by the caller. */
  t: number;
  /** Normalized iris position, -1 (left in image) .. 1 (right). */
  gx: number;
  /** Normalized iris position, -1 (up) .. 1 (down). */
  gy: number;
  yaw: number;
  pitch: number;
  /** Combined horizontal gaze angle in degrees (iris + head). */
  ah: number;
  /** Combined vertical gaze angle in degrees (iris + head). */
  av: number;
  earL: number;
  earR: number;
  blink: boolean;
  /** Eye openness relative to the subject's open-eye EAR, 0..1.3. */
  openness: number;
}

export interface Baseline {
  durationMs: number;
  blinkRatePerMin: number;
  blinkSdPerMin: number;
  /** Median open-eye aspect ratio. */
  earOpen: number;
  earThreshold: number;
  gazeSpreadH: number;
  gazeSpreadV: number;
  /** Fraction of calibration time the gaze was on-screen (0..1). */
  eyeContactRatio: number;
  /** Words per minute, or null if no speech was available. */
  speechCadenceWpm: number | null;
}

/** Leaf signals, each normalized 0..1. */
export interface SignalValues {
  rhythm: number;
  fixation: number;
  eyeContact: number;
  regularity: number;
  darting: number;
  blink: number;
  dwell: number;
  contradiction: number;
  latency: number;
}

export type SignalId = keyof SignalValues;
export type Category = 'visual' | 'temporal' | 'speech';

export interface OffScreenCfg {
  minH: number;
  minV: number;
  spreadK: number;
}

export interface DetectorConfig {
  offscreen: OffScreenCfg;
  reading: {
    windowMs: number;
    /** Minimum swing size in degrees for the zigzag segmentation. */
    minSwingDeg: number;
    /** Swing threshold as a multiple of the baseline horizontal gaze spread. */
    spreadK: number;
    /** Minimum rightward travel before a return sweep counts, in degrees. */
    minLineDeg: number;
    /** Minimum duration of the rightward drift in ms. */
    minDriftMs: number;
    /** Maximum duration of the return sweep in ms. */
    returnMaxMs: number;
    /** Return sweep must cover this fraction of the preceding drift. */
    returnFrac: number;
    /** Cycles for a full rhythm score. */
    fullCycles: number;
    fixationMs: number;
    /** Gaze scatter (std dev, degrees) at which fixation consistency reaches 0. */
    regionStdDeg: number;
    /** Coefficient of variation of return intervals at which regularity reaches 0. */
    cvRef: number;
    minEyeContactWindowMs: number;
  };
  darting: {
    windowMs: number;
    fastVel: number;
    refSpread: number;
    minCount: number;
    fullCount: number;
  };
  blink: { windowMs: number; zStart: number; zFull: number; minWindowMs: number };
  dwell: { fullMs: number };
  latency: { startMs: number; fullMs: number; refWpm: number };
  claims: { minJaccard: number; holdMs: number; fadeMs: number; maxClaims: number };
}
