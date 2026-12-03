import { blinkScore, blinkZ } from '../detectors/blinkSpike';
import { extractClaims, findContradiction, type Claim, type Contradiction } from '../detectors/claims';
import { dartingScore } from '../detectors/darting';
import { currentOffScreenMs, dwellScore } from '../detectors/dwell';
import { latencyScore } from '../detectors/latency';
import { clamp01 } from '../detectors/motion';
import { readingSignals } from '../detectors/reading';
import { initSustain, stepSustain, type SustainState } from '../detectors/sustain';
import type { Baseline, Category, GazeSample, SignalValues } from '../detectors/types';
import { shouldSnapshot } from './alertGate';
import type { FusionConfig } from './config';
import { activeCategories, bandOf, elapsedEmaAlpha, ema, emptyContributions, fuse, type Band, type WeightedId } from './fuse';

export type AlertType = 'AI_DETECTED' | 'FALSE';

export interface AlertEvent {
  id: string;
  type: AlertType;
  tMs: number;
  /** Smoothed confidence at the moment of the alert (always above the alert threshold). */
  confidence: number;
  signals: SignalValues;
  contributions: Record<WeightedId, number>;
  transcript: string;
  contradiction: { earlier: string; later: string } | null;
  /** True when the alert was raised through a keyboard shortcut scenario. */
  manual: boolean;
}

export interface EngineState {
  /** False while calibrating or when no subject is present. */
  active: boolean;
  calibrating: boolean;
  signals: SignalValues;
  reading: number;
  raw: number;
  smoothed: number;
  band: Band;
  contributions: Record<WeightedId, number>;
  categories: Category[];
  contradiction: Contradiction | null;
  aiActive: boolean;
  falseActive: boolean;
  /** Set only on the tick where an alert fires. */
  alert: AlertEvent | null;
  forced: AlertType | null;
}

export interface StepInput {
  nowMs: number;
  samples: GazeSample[];
  baseline: Baseline | null;
  status: 'calibrating' | 'tracking' | 'no-subject';
}

export const ZERO_SIGNALS: SignalValues = {
  rhythm: 0,
  fixation: 0,
  eyeContact: 0,
  regularity: 0,
  darting: 0,
  blink: 0,
  dwell: 0,
  contradiction: 0,
  latency: 0,
};

const LATENCY_DECAY_MS = 8000;
const EXCERPT_MS = 25000;

export class Engine {
  private smoothed = 0;
  private lastTick = -Infinity;
  private lastSnapshot: number | null = null;
  private ai: SustainState = initSustain();
  private fl: SustainState = initSustain();
  private claims: Claim[] = [];
  private contradiction: Contradiction | null = null;
  private lines: { t: number; text: string }[] = [];
  private lastSpeechEnd: number | null = null;
  private latency = { value: 0, at: 0 };
  private forcedType: AlertType | null = null;
  private forcedUntil = 0;
  private seq = 0;
  private state: EngineState = this.blank();

  constructor(private getCfg: () => FusionConfig) {}

  private blank(): EngineState {
    return {
      active: false,
      calibrating: true,
      signals: { ...ZERO_SIGNALS },
      reading: 0,
      raw: 0,
      smoothed: 0,
      band: 'NORMAL',
      contributions: emptyContributions(),
      categories: [],
      contradiction: null,
      aiActive: false,
      falseActive: false,
      alert: null,
      forced: null,
    };
  }

  getState(): EngineState {
    return this.state;
  }

  reset(): void {
    this.smoothed = 0;
    this.lastTick = -Infinity;
    this.lastSnapshot = null;
    this.ai = initSustain();
    this.fl = initSustain();
    this.claims = [];
    this.contradiction = null;
    this.lines = [];
    this.lastSpeechEnd = null;
    this.latency = { value: 0, at: 0 };
    this.forcedType = null;
    this.forcedUntil = 0;
    this.state = this.blank();
  }

  /** Feed a finalized transcript chunk. */
  addTranscript(text: string, nowMs: number): Contradiction | null {
    const cfg = this.getCfg();
    this.lines.push({ t: nowMs, text });
    this.lines = this.lines.filter((l) => nowMs - l.t <= EXCERPT_MS * 4).slice(-20);
    let found: Contradiction | null = null;
    for (const c of extractClaims(text, nowMs)) {
      const hit = findContradiction(this.claims, c, cfg.claims.minJaccard);
      if (hit && !found) found = hit;
      this.claims.push(c);
    }
    if (this.claims.length > cfg.claims.maxClaims) this.claims.splice(0, this.claims.length - cfg.claims.maxClaims);
    if (found) this.contradiction = found;
    return found;
  }

  onSpeechStart(nowMs: number, cadenceWpm: number | null): void {
    if (this.lastSpeechEnd === null) return;
    const pause = nowMs - this.lastSpeechEnd;
    this.latency = { value: latencyScore(pause, cadenceWpm, this.getCfg().latency), at: nowMs };
  }

  onSpeechEnd(nowMs: number): void {
    this.lastSpeechEnd = nowMs;
  }

  /**
   * Keyboard-shortcut scenario: raises the signals for `forceMs` so the real fusion and gate can
   * fire. It does not bypass the 75% rule, so no snapshot is ever taken below the threshold.
   */
  force(type: AlertType, nowMs: number): void {
    this.forcedType = type;
    this.forcedUntil = nowMs + this.getCfg().forceMs;
  }

  private excerpt(nowMs: number): string {
    return this.lines
      .filter((l) => nowMs - l.t <= EXCERPT_MS)
      .map((l) => l.text)
      .join(' ')
      .slice(-280);
  }

  step(input: StepInput): EngineState {
    const cfg = this.getCfg();
    const { nowMs } = input;
    const elapsedMs = Number.isFinite(this.lastTick) ? nowMs - this.lastTick : cfg.tickMs;
    if (elapsedMs < cfg.tickMs) {
      return this.state.alert ? (this.state = { ...this.state, alert: null }) : this.state;
    }
    this.lastTick = nowMs;

    const latest = input.samples[input.samples.length - 1];
    const sampleFresh = !!latest && nowMs - latest.t <= cfg.maxSampleAgeMs;
    const live = input.status === 'tracking' && input.baseline !== null && sampleFresh;
    const calibrating = input.status === 'calibrating' || input.baseline === null;

    let signals: SignalValues = { ...ZERO_SIGNALS };

    if (live) {
      const rs = readingSignals(input.samples, input.baseline, nowMs, cfg);
      const z = blinkZ(input.samples, input.baseline, nowMs, cfg.blink);
      const offMs = currentOffScreenMs(input.samples, input.baseline, cfg.offscreen);

      let contra = 0;
      if (this.contradiction) {
        const age = nowMs - this.contradiction.later.tMs;
        contra = age <= cfg.claims.holdMs ? 1 : clamp01(1 - (age - cfg.claims.holdMs) / cfg.claims.fadeMs);
      }
      const latency = this.latency.value * clamp01(1 - (nowMs - this.latency.at) / LATENCY_DECAY_MS);

      signals = {
        rhythm: rs.rhythm,
        fixation: rs.fixation,
        eyeContact: rs.eyeContact,
        regularity: rs.regularity,
        darting: dartingScore(input.samples, input.baseline, nowMs, rs.rhythm, cfg.darting),
        blink: blinkScore(z, cfg.blink),
        dwell: dwellScore(offMs, cfg.dwell.fullMs),
        contradiction: contra,
        latency,
      };

      const forced = nowMs < this.forcedUntil ? this.forcedType : null;
      if (forced === 'AI_DETECTED') {
        signals = { ...signals, rhythm: 1, fixation: 1, eyeContact: 1, regularity: 1, dwell: 1 };
      } else if (forced === 'FALSE') {
        signals = { ...signals, contradiction: 1, darting: 1, blink: Math.max(signals.blink, 0.8) };
      }
    }

    const fused = fuse(signals, cfg);
    const readingComposite = fused.reading;
    const alpha = elapsedEmaAlpha(cfg.smoothingAlpha, elapsedMs, cfg.tickMs);
    this.smoothed = ema(this.smoothed, live ? fused.raw : 0, alpha);
    const categories = activeCategories(signals, cfg);

    // AI DETECTED: reading score high for a continuous period.
    const aiStep = stepSustain(this.ai, live && readingComposite >= cfg.aiDetected.readingThreshold, nowMs, cfg.aiDetected.sustainMs);
    this.ai = aiStep.state;

    // FALSE: contradiction or stress cluster, coinciding with at least one visual signal.
    const stress = [signals.darting, signals.blink, signals.latency].filter((v) => v > cfg.false.clusterMin).length;
    const visualMax = Math.max(signals.darting, signals.blink, signals.dwell, signals.eyeContact, signals.fixation);
    const falseCond =
      live && (signals.contradiction > 0.5 || stress >= cfg.false.clusterCount) && visualMax > cfg.false.visualMin;
    const flStep = stepSustain(this.fl, falseCond, nowMs, cfg.false.sustainMs);
    this.fl = flStep.state;

    let alert: AlertEvent | null = null;
    if (
      live &&
      (aiStep.sustained || flStep.sustained) &&
      shouldSnapshot({ smoothed: this.smoothed, categories, nowMs, lastSnapshotMs: this.lastSnapshot }, cfg)
    ) {
      const type: AlertType = aiStep.sustained ? 'AI_DETECTED' : 'FALSE';
      this.lastSnapshot = nowMs;
      alert = {
        id: `ev-${++this.seq}`,
        type,
        tMs: nowMs,
        confidence: this.smoothed,
        signals,
        contributions: fused.contributions,
        transcript: this.excerpt(nowMs),
        contradiction:
          type === 'FALSE' && this.contradiction
            ? { earlier: this.contradiction.earlier.text, later: this.contradiction.later.text }
            : null,
        manual: nowMs < this.forcedUntil && this.forcedType === type,
      };
    }

    this.state = {
      active: live,
      calibrating,
      signals,
      reading: readingComposite,
      raw: fused.raw,
      smoothed: this.smoothed,
      band: bandOf(this.smoothed, cfg),
      contributions: fused.contributions,
      categories: [...categories],
      contradiction: this.contradiction,
      aiActive: aiStep.sustained,
      falseActive: flStep.sustained,
      alert,
      forced: nowMs < this.forcedUntil ? this.forcedType : null,
    };
    return this.state;
  }
}
