/**
 * The one config object for the interview monitoring checks. Every number here is a starting value chosen on
 * synthetic data. None of them has been tuned on a real camera or a real person.
 */
export interface MonitoringConfig {
  /** How often the checks run, in ms. Frames in between are skipped. */
  checkIntervalMs: number;
  /** How much recent gaze history the monitor keeps, in ms. */
  historyMs: number;

  // Out of frame
  /** Continuous absence needed before an alert, in ms. */
  absenceThresholdMs: number;
  /** Minimum time between two out-of-frame alerts, in ms. */
  cooldownMs: number;
  /** The warnings counter shows n of this. Reaching it never ends the interview. */
  maxWarnings: number;
  /** A face box with less than this share inside the frame counts as out of frame. */
  minVisibleFraction: number;
  /** A face box centre this close to an edge (share of the frame), or beyond it, counts as out of frame. */
  edgeMargin: number;
  /** Play one short beep with each out-of-frame alert. */
  beep: boolean;

  // Possible phone use: timing
  /** A candidate moment must hold this long to count as an episode, in ms. */
  phoneUseWindowMs: number;
  /** Episodes needed inside `repeatWindowMs` before an incident is raised. */
  minRepeats: number;
  repeatWindowMs: number;
  /** A gap in a candidate moment up to this long does not break it (blinks, dropped frames), in ms. */
  gapToleranceMs: number;
  /** Minimum time between two phone-use incidents, in ms. */
  phoneCooldownMs: number;

  // Possible phone use: signals
  /** Recent samples used for the gaze and head signals, in ms. */
  analysisWindowMs: number;
  /** Per-signal weights in the noisy-OR, each 0 to 1. The object weight is low on purpose. */
  weights: { gaze: number; headPose: number; object: number };
  /** A signal at or above this counts as active. */
  signalActive: number;
  /** The combined score must reach this for a moment to be a candidate. */
  scoreThreshold: number;
  /** How the four parts of the gaze signal are weighted against each other. */
  gazeParts: { directed: number; consistency: number; repeat: number; rhythm: number };
  /** Share of samples directed down or sideways that starts scoring, and that scores in full. */
  directedMin: number;
  directedFull: number;
  /** Scatter (degrees) at which "stays on one spot" falls to 0. */
  regionStdDeg: number;
  /** A glance must last at least this long to count, in ms. */
  minGlanceMs: number;
  /** Two glances within this many degrees count as the same spot. */
  sameSpotDeg: number;
  /** Glances older than this are forgotten, in ms. */
  repeatGlanceWindowMs: number;
  /** Glances to the same spot that give the full repeat score. */
  fullGlances: number;
  /** Gaze more than this far above straight ahead (degrees) never counts. Looking up to think scores nothing. */
  upGuardDeg: number;
  /** A run of samples ends when the gaze has left the spot for this long, in ms. */
  runBreakMs: number;
  head: {
    /** Pitch down from the resting pitch (degrees) that starts scoring, and that scores in full. */
    pitchMinDeg: number;
    pitchFullDeg: number;
    /** Head turned away from the resting yaw (degrees), for a phone beside the laptop. Starts scoring, and scores in full. */
    yawMinDeg: number;
    yawFullDeg: number;
    /** Head movement (degrees) at which "head is still" falls to 0. */
    stillStdDeg: number;
    /** Iris movement inside the eye (normalized units) at which "iris is fixed" falls to 0. */
    fixedStd: number;
    /** Flip the head pitch sign. The sign has not been checked on a real face. */
    invertPitch: boolean;
  };
  /** How long a "cell phone" detection keeps counting, in ms. */
  objectHoldMs: number;

  // Thinking gaze
  /** After calibration, short glances in this window are learned as normal, in ms. */
  warmupMs: number;
  /** A glance shorter than this can be learned, and later discounted, in ms. */
  thinkingMaxGlanceMs: number;
  /** A short glance on a learned side counts at this fraction. */
  thinkingDiscount: number;

  // Notes mode
  /** True when this interview allows notes. */
  notesMode: boolean;
  /** Multiplier for the phone-use weights in notes mode. 0 switches the check off. */
  notesScale: number;

  snapshots: {
    enabled: boolean;
    /** Newest N snapshots are kept. */
    max: number;
    /** Longest side in px. */
    maxSidePx: number;
  };
}

export const DEFAULT_MONITORING_CONFIG: MonitoringConfig = {
  checkIntervalMs: 250,
  historyMs: 60000,

  absenceThresholdMs: 3000,
  cooldownMs: 10000,
  maxWarnings: 5,
  minVisibleFraction: 0.5,
  edgeMargin: 0.04,
  beep: true,

  phoneUseWindowMs: 5000,
  minRepeats: 2,
  repeatWindowMs: 180000,
  gapToleranceMs: 500,
  phoneCooldownMs: 60000,

  analysisWindowMs: 6000,
  weights: { gaze: 0.7, headPose: 0.5, object: 0.25 },
  signalActive: 0.3,
  scoreThreshold: 0.55,
  gazeParts: { directed: 0.3, consistency: 0.3, repeat: 0.2, rhythm: 0.2 },
  directedMin: 0.4,
  directedFull: 0.85,
  regionStdDeg: 8,
  minGlanceMs: 400,
  sameSpotDeg: 8,
  repeatGlanceWindowMs: 30000,
  fullGlances: 4,
  upGuardDeg: 4,
  runBreakMs: 300,
  head: { pitchMinDeg: 6, pitchFullDeg: 16, yawMinDeg: 8, yawFullDeg: 20, stillStdDeg: 3, fixedStd: 0.12, invertPitch: false },
  objectHoldMs: 2000,

  warmupMs: 45000,
  thinkingMaxGlanceMs: 1500,
  thinkingDiscount: 0.5,

  notesMode: false,
  notesScale: 0,

  snapshots: { enabled: false, max: 10, maxSidePx: 160 },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type MonitoringConfigInput = DeepPartial<MonitoringConfig>;

const num = (v: unknown, fallback: number, lo: number, hi: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(hi, Math.max(lo, n));
};
const int = (v: unknown, fallback: number, lo: number, hi: number): number => Math.round(num(v, fallback, lo, hi));
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/**
 * Merge a partial config over the defaults and clamp every value to a safe range, so a bad number from a
 * settings screen or a test can never turn a check into something that fires every frame or never.
 */
export function resolveConfig(input: MonitoringConfigInput = {}): MonitoringConfig {
  const d = DEFAULT_MONITORING_CONFIG;
  const w = input.weights ?? {};
  const gp = input.gazeParts ?? {};
  const h = input.head ?? {};
  const sn = input.snapshots ?? {};
  const cfg: MonitoringConfig = {
    checkIntervalMs: int(input.checkIntervalMs, d.checkIntervalMs, 50, 2000),
    historyMs: int(input.historyMs, d.historyMs, 10000, 600000),

    absenceThresholdMs: int(input.absenceThresholdMs, d.absenceThresholdMs, 500, 120000),
    cooldownMs: int(input.cooldownMs, d.cooldownMs, 0, 600000),
    maxWarnings: int(input.maxWarnings, d.maxWarnings, 1, 100),
    minVisibleFraction: num(input.minVisibleFraction, d.minVisibleFraction, 0.05, 1),
    edgeMargin: num(input.edgeMargin, d.edgeMargin, 0, 0.3),
    beep: flag(input.beep, d.beep),

    phoneUseWindowMs: int(input.phoneUseWindowMs, d.phoneUseWindowMs, 1000, 120000),
    minRepeats: int(input.minRepeats, d.minRepeats, 1, 20),
    repeatWindowMs: int(input.repeatWindowMs, d.repeatWindowMs, 10000, 3600000),
    gapToleranceMs: int(input.gapToleranceMs, d.gapToleranceMs, 0, 5000),
    phoneCooldownMs: int(input.phoneCooldownMs, d.phoneCooldownMs, 0, 3600000),

    analysisWindowMs: int(input.analysisWindowMs, d.analysisWindowMs, 2000, 30000),
    weights: {
      gaze: num(w.gaze, d.weights.gaze, 0, 1),
      headPose: num(w.headPose, d.weights.headPose, 0, 1),
      object: num(w.object, d.weights.object, 0, 1),
    },
    signalActive: num(input.signalActive, d.signalActive, 0.05, 1),
    scoreThreshold: num(input.scoreThreshold, d.scoreThreshold, 0.05, 1),
    gazeParts: {
      directed: num(gp.directed, d.gazeParts.directed, 0, 1),
      consistency: num(gp.consistency, d.gazeParts.consistency, 0, 1),
      repeat: num(gp.repeat, d.gazeParts.repeat, 0, 1),
      rhythm: num(gp.rhythm, d.gazeParts.rhythm, 0, 1),
    },
    directedMin: num(input.directedMin, d.directedMin, 0.05, 0.95),
    directedFull: num(input.directedFull, d.directedFull, 0.1, 1),
    regionStdDeg: num(input.regionStdDeg, d.regionStdDeg, 1, 40),
    minGlanceMs: int(input.minGlanceMs, d.minGlanceMs, 100, 5000),
    sameSpotDeg: num(input.sameSpotDeg, d.sameSpotDeg, 1, 40),
    repeatGlanceWindowMs: int(input.repeatGlanceWindowMs, d.repeatGlanceWindowMs, 5000, 300000),
    fullGlances: int(input.fullGlances, d.fullGlances, 2, 20),
    upGuardDeg: num(input.upGuardDeg, d.upGuardDeg, 0, 30),
    runBreakMs: int(input.runBreakMs, d.runBreakMs, 50, 2000),
    head: {
      pitchMinDeg: num(h.pitchMinDeg, d.head.pitchMinDeg, 1, 40),
      pitchFullDeg: num(h.pitchFullDeg, d.head.pitchFullDeg, 2, 60),
      yawMinDeg: num(h.yawMinDeg, d.head.yawMinDeg, 1, 60),
      yawFullDeg: num(h.yawFullDeg, d.head.yawFullDeg, 2, 90),
      stillStdDeg: num(h.stillStdDeg, d.head.stillStdDeg, 0.5, 20),
      fixedStd: num(h.fixedStd, d.head.fixedStd, 0.01, 1),
      invertPitch: flag(h.invertPitch, d.head.invertPitch),
    },
    objectHoldMs: int(input.objectHoldMs, d.objectHoldMs, 200, 30000),

    warmupMs: int(input.warmupMs, d.warmupMs, 0, 600000),
    thinkingMaxGlanceMs: int(input.thinkingMaxGlanceMs, d.thinkingMaxGlanceMs, 200, 10000),
    thinkingDiscount: num(input.thinkingDiscount, d.thinkingDiscount, 0, 1),

    notesMode: flag(input.notesMode, d.notesMode),
    notesScale: num(input.notesScale, d.notesScale, 0, 1),

    snapshots: {
      enabled: flag(sn.enabled, d.snapshots.enabled),
      max: int(sn.max, d.snapshots.max, 1, 100),
      maxSidePx: int(sn.maxSidePx, d.snapshots.maxSidePx, 64, 320),
    },
  };
  // Keep ranges consistent: the "full" end of a ramp must be above its start.
  if (cfg.directedFull <= cfg.directedMin) cfg.directedFull = Math.min(1, cfg.directedMin + 0.05);
  if (cfg.head.pitchFullDeg <= cfg.head.pitchMinDeg) cfg.head.pitchFullDeg = cfg.head.pitchMinDeg + 1;
  if (cfg.head.yawFullDeg <= cfg.head.yawMinDeg) cfg.head.yawFullDeg = cfg.head.yawMinDeg + 1;
  return cfg;
}
