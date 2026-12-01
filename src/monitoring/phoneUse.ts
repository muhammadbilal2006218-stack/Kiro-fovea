import { isOffScreen } from '../detectors/dwell';
import { clamp01, mean, smooth3, std, swings, windowOf } from '../detectors/motion';
import type { Baseline, DetectorConfig, GazeSample } from '../detectors/types';
import { sideOf } from '../evidence/gazeLog';
import type { MonitoringConfig } from './config';
import type { SignalStrength } from './types';

/** Where a sustained gaze points, in the subject's own terms (gaze-convention.md). Upward gaze never counts. */
export type Side = 'down' | 'left' | 'right';

const ramp = (v: number, lo: number, hi: number): number => (hi > lo ? clamp01((v - lo) / (hi - lo)) : v >= hi ? 1 : 0);

/**
 * The side a sample is directed to, or null when it does not count: mid-blink, inside the candidate's own
 * on-screen range, or looking up. Looking up to think scores nothing.
 */
export function candidateSide(
  s: GazeSample,
  baseline: Baseline | null,
  det: Pick<DetectorConfig, 'offscreen'>,
  cfg: Pick<MonitoringConfig, 'upGuardDeg'>,
): Side | null {
  if (s.blink) return null;
  if (!isOffScreen(s.ah, s.av, baseline, det.offscreen)) return null;
  if (s.av < -cfg.upGuardDeg) return null;
  const side = sideOf(s.ah, s.av, baseline);
  return side === 'up' ? null : side;
}

/** One stretch of gaze held on a side, with where it pointed on average. */
export interface GazeRun {
  startMs: number;
  endMs: number;
  durationMs: number;
  ah: number;
  av: number;
  side: Side;
}

type RunCfg = Pick<MonitoringConfig, 'upGuardDeg' | 'runBreakMs' | 'minGlanceMs'>;

/**
 * Split samples into runs of gaze directed down or sideways. A run ends when the gaze has been elsewhere for
 * `runBreakMs`. Blink samples neither extend nor break a run. Runs shorter than `minGlanceMs` are dropped.
 * The last run may still be open.
 */
export function extractRuns(
  samples: GazeSample[],
  baseline: Baseline | null,
  det: Pick<DetectorConfig, 'offscreen'>,
  cfg: RunCfg,
): GazeRun[] {
  const runs: GazeRun[] = [];
  let cur: { start: number; last: number; sumAh: number; sumAv: number; n: number; sides: Record<Side, number> } | null = null;
  const close = () => {
    if (!cur) return;
    const dur = cur.last - cur.start;
    if (dur >= cfg.minGlanceMs) {
      const side = (Object.keys(cur.sides) as Side[]).reduce((a, b) => (cur!.sides[b] > cur!.sides[a] ? b : a), 'down' as Side);
      runs.push({ startMs: cur.start, endMs: cur.last, durationMs: dur, ah: cur.sumAh / cur.n, av: cur.sumAv / cur.n, side });
    }
    cur = null;
  };
  for (const s of samples) {
    if (s.blink) continue;
    const side = candidateSide(s, baseline, det, cfg);
    if (side) {
      if (cur && s.t - cur.last > cfg.runBreakMs) close();
      if (!cur) cur = { start: s.t, last: s.t, sumAh: 0, sumAv: 0, n: 0, sides: { down: 0, left: 0, right: 0 } };
      cur.last = s.t;
      cur.sumAh += s.ah;
      cur.sumAv += s.av;
      cur.n += 1;
      cur.sides[side] += 1;
    } else if (cur && s.t - cur.last > cfg.runBreakMs) {
      close();
    }
  }
  close();
  return runs;
}

/**
 * Short glances learned during the warm-up, by side. A later short glance on a side with at least two learned
 * glances is discounted. Long runs are never learned, so a habit of reading a phone cannot become "normal".
 */
export interface ThinkingProfile {
  counts: Record<Side, number>;
  /** End time of the last run learned, so a run is learned once. */
  learnedUntilMs: number;
}

export const emptyProfile = (): ThinkingProfile => ({ counts: { down: 0, left: 0, right: 0 }, learnedUntilMs: -Infinity });

export function learnRuns(profile: ThinkingProfile, runs: GazeRun[], cfg: Pick<MonitoringConfig, 'thinkingMaxGlanceMs'>): ThinkingProfile {
  const counts = { ...profile.counts };
  let until = profile.learnedUntilMs;
  for (const r of runs) {
    if (r.endMs <= until) continue;
    if (r.durationMs < cfg.thinkingMaxGlanceMs) counts[r.side] += 1;
    until = Math.max(until, r.endMs);
  }
  return { counts, learnedUntilMs: until };
}

const MIN_LEARNED = 2;

function runWeight(r: GazeRun, profile: ThinkingProfile, cfg: Pick<MonitoringConfig, 'thinkingMaxGlanceMs' | 'thinkingDiscount'>): number {
  return r.durationMs < cfg.thinkingMaxGlanceMs && profile.counts[r.side] >= MIN_LEARNED ? cfg.thinkingDiscount : 1;
}

/** Glances that return to the same spot, 0 to 1. One glance scores 0. */
export function repeatScore(runs: GazeRun[], profile: ThinkingProfile, cfg: Pick<MonitoringConfig, 'sameSpotDeg' | 'fullGlances' | 'thinkingMaxGlanceMs' | 'thinkingDiscount'>): number {
  let best = 0;
  for (const a of runs) {
    let sum = 0;
    for (const b of runs) {
      if (Math.hypot(a.ah - b.ah, a.av - b.av) <= cfg.sameSpotDeg) sum += runWeight(b, profile, cfg);
    }
    best = Math.max(best, sum);
  }
  return clamp01((best - 1) / Math.max(1, cfg.fullGlances - 1));
}

/**
 * Line-reading cycles: a slow drift one way followed by a quick return the other way. Both drift directions are
 * counted separately, so nothing here decides which side is the reading direction.
 */
export function lineCycleCounts(w: GazeSample[], baseline: Baseline | null, rd: DetectorConfig['reading']): { pos: number; neg: number } {
  const out = { pos: 0, neg: 0 };
  if (w.length < 10) return out;
  const t = w.map((s) => s.t);
  const h = smooth3(w.map((s) => s.ah));
  const delta = Math.max(rd.minSwingDeg, baseline ? rd.spreadK * baseline.gazeSpreadH : 0);
  const sw = swings(t, h, delta);
  for (let k = 0; k + 1 < sw.length; k++) {
    const drift = sw[k];
    const back = sw[k + 1];
    if (drift.dir === back.dir) continue;
    const driftMs = drift.t1 - drift.t0;
    const backMs = back.t1 - back.t0;
    if (
      Math.abs(drift.dh) >= rd.minLineDeg &&
      driftMs >= rd.minDriftMs &&
      Math.abs(back.dh) >= rd.returnFrac * Math.abs(drift.dh) &&
      backMs <= rd.returnMaxMs &&
      backMs * 2 <= driftMs
    ) {
      if (drift.dir === 1) out.pos += 1;
      else out.neg += 1;
    }
  }
  return out;
}

export interface GazeParts {
  directed: number;
  consistency: number;
  repeat: number;
  rhythm: number;
}

export interface GazeSignal {
  parts: GazeParts;
  /** Weighted mean of the parts, 0 to 1. */
  gaze: number;
  /** Where the gaze pointed, for the incident wording. */
  spot: Side | null;
}

const NO_GAZE: GazeSignal = { parts: { directed: 0, consistency: 0, repeat: 0, rhythm: 0 }, gaze: 0, spot: null };
const MIN_SAMPLES = 8;

/** The gaze signal (primary), from the recent gaze history. */
export function gazeSignal(
  history: GazeSample[],
  nowMs: number,
  baseline: Baseline | null,
  det: DetectorConfig,
  cfg: MonitoringConfig,
  profile: ThinkingProfile,
): GazeSignal {
  if (!baseline) return NO_GAZE;
  const w = windowOf(history, nowMs, cfg.analysisWindowMs).filter((s) => !s.blink);
  if (w.length < MIN_SAMPLES) return NO_GAZE;

  const cand = w.filter((s) => candidateSide(s, baseline, det, cfg) !== null);
  const directedFrac = cand.length / w.length;
  const directed = ramp(directedFrac, cfg.directedMin, cfg.directedFull);

  let consistency = 0;
  let spot: Side | null = null;
  if (cand.length >= 2) {
    const scatter = Math.hypot(std(cand.map((s) => s.ah)), std(cand.map((s) => s.av)));
    consistency = (1 - clamp01(scatter / cfg.regionStdDeg)) * directed;
    const where = sideOf(mean(cand.map((s) => s.ah)), mean(cand.map((s) => s.av)), baseline);
    spot = where === 'up' ? null : where;
  }

  const runs = extractRuns(windowOf(history, nowMs, cfg.repeatGlanceWindowMs), baseline, det, cfg);
  const repeat = repeatScore(runs, profile, cfg);

  // Rhythm only counts while the gaze is mostly off to the side or down, so eye movement while looking at the
  // screen or up cannot raise it.
  const rw = windowOf(history, nowMs, det.reading.windowMs).filter((s) => !s.blink);
  const cycles = lineCycleCounts(rw, baseline, det.reading);
  const rhythm = clamp01(Math.max(cycles.pos, cycles.neg) / det.reading.fullCycles) * clamp01(directedFrac / cfg.directedMin);

  const p = cfg.gazeParts;
  const total = p.directed + p.consistency + p.repeat + p.rhythm;
  const gaze = total > 0 ? (directed * p.directed + consistency * p.consistency + repeat * p.repeat + rhythm * p.rhythm) / total : 0;
  return { parts: { directed, consistency, repeat, rhythm }, gaze: clamp01(gaze), spot };
}

/** The candidate's own resting head pose, learned while the baseline is measured. */
export interface RestPose {
  pitch: number;
  yaw: number;
}

/**
 * The head-pose signal: head pitched down (a phone below the camera) or turned away (a phone beside the laptop),
 * measured from the candidate's own resting pose, while the head stays still and the iris stays on a fixed point
 * in the eye. Pitch is positive down. `invertPitch` flips it. Turning either way counts.
 */
export function headPoseSignal(history: GazeSample[], nowMs: number, rest: RestPose, cfg: MonitoringConfig): number {
  const w = windowOf(history, nowMs, cfg.analysisWindowMs).filter((s) => !s.blink);
  if (w.length < MIN_SAMPLES) return 0;
  const sign = cfg.head.invertPitch ? -1 : 1;
  const down = ramp(sign * (mean(w.map((s) => s.pitch)) - rest.pitch), cfg.head.pitchMinDeg, cfg.head.pitchFullDeg);
  const turned = ramp(Math.abs(mean(w.map((s) => s.yaw)) - rest.yaw), cfg.head.yawMinDeg, cfg.head.yawFullDeg);
  const posture = Math.max(down, turned);
  if (posture === 0) return 0;
  const still = 1 - clamp01(Math.hypot(std(w.map((s) => s.yaw)), std(w.map((s) => s.pitch))) / cfg.head.stillStdDeg);
  const fixed = 1 - clamp01(Math.hypot(std(w.map((s) => s.gx)), std(w.map((s) => s.gy))) / cfg.head.fixedStd);
  // Geometric mean: a moving head or a moving iris pulls the signal to 0, not just halfway.
  return clamp01(posture * Math.sqrt(still * fixed));
}

export interface PhoneSignals {
  gaze: number;
  headPose: number;
  object: number;
}

export interface PhoneEvaluation {
  signals: PhoneSignals;
  parts: GazeParts;
  /** Noisy-OR of the weighted signals, 0 to 1. */
  score: number;
  /** True when the moment qualifies: primary signal active, one other signal active, score high enough. */
  candidate: boolean;
  spot: Side | null;
}

/** `1 - product(1 - weight x strength)`: signals reinforce each other, and a lone weak signal stays low. */
export function noisyOr(signals: PhoneSignals, weights: MonitoringConfig['weights'], scale = 1): number {
  const one = (w: number, s: number) => 1 - clamp01(w * scale) * clamp01(s);
  return 1 - one(weights.gaze, signals.gaze) * one(weights.headPose, signals.headPose) * one(weights.object, signals.object);
}

/**
 * Whether a moment qualifies. The gaze signal must be active and at least one other signal must be active, so no
 * single signal can qualify alone, and the combined score must reach the threshold.
 */
export function isCandidate(signals: PhoneSignals, score: number, cfg: Pick<MonitoringConfig, 'signalActive' | 'scoreThreshold'>): boolean {
  const a = cfg.signalActive;
  return signals.gaze >= a && (signals.headPose >= a || signals.object >= a) && score >= cfg.scoreThreshold;
}

export function evaluatePhoneUse(
  history: GazeSample[],
  nowMs: number,
  baseline: Baseline | null,
  det: DetectorConfig,
  cfg: MonitoringConfig,
  profile: ThinkingProfile,
  rest: RestPose,
  objectScore: number,
): PhoneEvaluation {
  const g = gazeSignal(history, nowMs, baseline, det, cfg, profile);
  const signals: PhoneSignals = {
    gaze: g.gaze,
    headPose: baseline ? headPoseSignal(history, nowMs, rest, cfg) : 0,
    object: clamp01(objectScore),
  };
  const scale = cfg.notesMode ? cfg.notesScale : 1;
  const score = noisyOr(signals, cfg.weights, scale);
  // In notes mode the weights shrink, so the score and the active check both use the scaled weights.
  const candidate = scale > 0 && isCandidate(signals, score, cfg);
  return { signals, parts: g.parts, score, candidate, spot: g.spot };
}

/** The strengths worth showing to the reviewer, strongest parts of the evidence first. */
export function signalList(e: PhoneEvaluation): SignalStrength[] {
  const list: SignalStrength[] = [
    { name: 'gaze', strength: e.signals.gaze },
    { name: 'gaze.directed', strength: e.parts.directed },
    { name: 'gaze.same-spot', strength: e.parts.consistency },
    { name: 'gaze.repeat', strength: e.parts.repeat },
    { name: 'gaze.line-rhythm', strength: e.parts.rhythm },
    { name: 'head-pose', strength: e.signals.headPose },
    { name: 'phone-shaped-object', strength: e.signals.object },
    { name: 'combined', strength: e.score },
  ];
  return list.map((s) => ({ name: s.name, strength: Math.round(clamp01(s.strength) * 1000) / 1000 }));
}

export interface PhoneEpisode {
  startMs: number;
  endMs: number;
}

export interface PhoneState {
  /** When the current run of candidate moments began, or null. */
  candSince: number | null;
  /** Last time a candidate moment was seen in the current run. */
  lastCandMs: number | null;
  /** True once the current run has reached `phoneUseWindowMs` and been recorded. */
  counted: boolean;
  episodes: PhoneEpisode[];
  lastIncidentMs: number | null;
  /** Start time of the incident that is open now, or null. */
  openStartMs: number | null;
}

export const initPhoneState = (): PhoneState => ({
  candSince: null,
  lastCandMs: null,
  counted: false,
  episodes: [],
  lastIncidentMs: null,
  openStartMs: null,
});

export type PhoneEvent =
  | { kind: 'incident_open'; tMs: number; startMs: number; repeats: number }
  | { kind: 'incident_end'; tMs: number; startMs: number; endMs: number; durationMs: number };

type TimingCfg = Pick<MonitoringConfig, 'phoneUseWindowMs' | 'minRepeats' | 'repeatWindowMs' | 'gapToleranceMs' | 'phoneCooldownMs'>;

/**
 * Timing of the phone-use check. A candidate moment must hold for `phoneUseWindowMs` (gaps up to
 * `gapToleranceMs` are ignored) to become an episode. When `minRepeats` episodes lie within `repeatWindowMs`,
 * one incident is raised and the repeat list clears. Another incident waits for `phoneCooldownMs`.
 */
export function stepPhoneUse(
  state: PhoneState,
  input: { tMs: number; candidate: boolean },
  cfg: TimingCfg,
): { state: PhoneState; events: PhoneEvent[] } {
  const { tMs } = input;
  const events: PhoneEvent[] = [];
  let s: PhoneState = { ...state };

  // A gap longer than the tolerance ends the current run, whether or not this moment is a candidate.
  if (s.lastCandMs !== null && tMs - s.lastCandMs > cfg.gapToleranceMs) {
    if (s.openStartMs !== null) {
      events.push({ kind: 'incident_end', tMs, startMs: s.openStartMs, endMs: s.lastCandMs, durationMs: Math.max(0, s.lastCandMs - s.openStartMs) });
    }
    s = { ...s, candSince: null, lastCandMs: null, counted: false, openStartMs: null };
  }

  if (input.candidate) {
    if (s.candSince === null) s.candSince = tMs;
    s.lastCandMs = tMs;
  }

  if (s.candSince !== null && s.lastCandMs !== null && !s.counted && s.lastCandMs - s.candSince >= cfg.phoneUseWindowMs) {
    s.counted = true;
    const recent = s.episodes.filter((e) => tMs - e.endMs <= cfg.repeatWindowMs);
    recent.push({ startMs: s.candSince, endMs: s.lastCandMs });
    s.episodes = recent;
    const cooled = s.lastIncidentMs === null || tMs - s.lastIncidentMs >= cfg.phoneCooldownMs;
    if (recent.length >= cfg.minRepeats && cooled && s.openStartMs === null) {
      events.push({ kind: 'incident_open', tMs, startMs: s.candSince, repeats: recent.length });
      s.openStartMs = s.candSince;
      s.lastIncidentMs = tMs;
      s.episodes = [];
    }
  }
  return { state: s, events };
}
