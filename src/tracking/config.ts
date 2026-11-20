export const TRACKING_CONFIG = {
  /** Iris offset along the eye axis (fraction of eye width) that maps to +/-1. */
  irisHalfRangeX: 0.2,
  /** Iris vertical offset (fraction of eye width) that maps to +/-1. */
  irisHalfRangeY: 0.12,
  /** Degrees of gaze angle represented by an iris position of +/-1. */
  irisDegX: 25,
  irisDegY: 18,
  /** Blink closure length in frames. */
  blinkMinFrames: 2,
  blinkMaxFrames: 8,
  /** Fraction of the open-eye EAR below which the eye counts as closed. */
  earClosedRatio: 0.75,
  /** Saccade angular velocity threshold in deg/s. */
  saccadeVelocity: 80,
  /** Calibration phase length. */
  calibrationMs: 10000,
  /** No-face time before showing NO SUBJECT. */
  noSubjectMs: 2000,
  /** Ring buffer length for gaze samples. */
  bufferSize: 600,
} as const;
