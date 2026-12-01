import type { Baseline, DetectorConfig, GazeSample } from '../detectors/types';
import type { MonitoringConfig } from './config';
import { cameraIssueReason, outOfFrameReason, phoneUseReason } from './incidents';
import { initOutOfFrame, isFacePresent, stepOutOfFrame, type OutOfFrameState } from './outOfFrame';
import {
  emptyProfile,
  evaluatePhoneUse,
  extractRuns,
  initPhoneState,
  learnRuns,
  signalList,
  stepPhoneUse,
  type PhoneEvaluation,
  type PhoneState,
  type RestPose,
  type ThinkingProfile,
} from './phoneUse';
import type { CameraIssueKind, FaceBoxLike, Incident, MonitorEvent, MonitorState, PhoneStatus } from './types';

export interface MonitorInput {
  /** Same clock as `sample.t` (the tracker's clock). Session time is this minus the origin. */
  tMs: number;
  status: 'calibrating' | 'tracking' | 'no-subject';
  sample: GazeSample | null;
  faceBoxes: FaceBoxLike[];
  trackedIndex: number;
  baseline: Baseline | null;
  /** The tab is hidden. */
  hidden: boolean;
  /** The session is paused. */
  paused: boolean;
  /** False while the picture is too dark or too blurry. */
  videoUsable: boolean;
  /** Best phone-object confidence from the optional detector at this moment, or undefined if it did not run. */
  objectScore?: number;
}

export interface MonitorOptions {
  sessionId: string;
  candidateId?: string | null;
  getConfig: () => MonitoringConfig;
  getDetectorConfig: () => DetectorConfig;
}

export interface MonitorStepResult {
  state: MonitorState;
  events: MonitorEvent[];
}

/** Samples more than this far apart mean the checks were suspended, so older history is stale. */
const RESUME_GAP_MS = 2000;
const REST_SAMPLES = 300;
/** The same camera issue is logged at most once in this time. */
const ISSUE_DEDUPE_MS = 5000;

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/**
 * Runs the out-of-frame and possible-phone-use checks on tracker output. It decides nothing about the interview:
 * it only produces incidents for a person to review. Time is passed in and the class keeps no timers.
 */
export class InterviewMonitor {
  private originMs = 0;
  private seq = 0;
  private lastTick = -Infinity;
  private lastStepMs: number | null = null;
  private oof: OutOfFrameState = initOutOfFrame();
  private phone: PhoneState = initPhoneState();
  private profile: ThinkingProfile = emptyProfile();
  private history: GazeSample[] = [];
  private restPitchSamples: number[] = [];
  private restYawSamples: number[] = [];
  private rest: RestPose = { pitch: 0, yaw: 0 };
  private warmupStartMs: number | null = null;
  private lastEval: PhoneEvaluation | null = null;
  private object: { t: number; score: number } | null = null;
  private openOof: Incident | null = null;
  private openPhone: Incident | null = null;
  private lastIssue = new Map<CameraIssueKind, number>();
  private state: MonitorState;

  constructor(private opts: MonitorOptions) {
    this.state = this.blank();
  }

  private blank(): MonitorState {
    return {
      status: 'off',
      suspendedBy: null,
      phone: 'off',
      warnings: 0,
      maxWarnings: this.opts.getConfig().maxWarnings,
      bannerVisible: false,
      absenceMs: 0,
      phoneScore: 0,
      signals: [],
    };
  }

  getState(): MonitorState {
    return this.state;
  }

  /** Set the tracker-clock time that counts as session time zero. */
  begin(originMs: number): void {
    this.reset();
    this.originMs = originMs;
  }

  /** Set the ids written into each incident. Call this before begin() for a new session. */
  setSession(sessionId: string, candidateId: string | null): void {
    this.opts = { ...this.opts, sessionId, candidateId };
  }

  reset(): void {
    this.seq = 0;
    this.lastTick = -Infinity;
    this.lastStepMs = null;
    this.oof = initOutOfFrame();
    this.phone = initPhoneState();
    this.profile = emptyProfile();
    this.history = [];
    this.restPitchSamples = [];
    this.restYawSamples = [];
    this.rest = { pitch: 0, yaw: 0 };
    this.warmupStartMs = null;
    this.lastEval = null;
    this.object = null;
    this.openOof = null;
    this.openPhone = null;
    this.lastIssue.clear();
    this.state = this.blank();
  }

  private session(tMs: number): number {
    return Math.max(0, Math.round(tMs - this.originMs));
  }

  private make(type: Incident['type'], startMs: number, over: Partial<Incident>): Incident {
    this.seq += 1;
    return {
      id: `${this.opts.sessionId}:inc-${this.seq}`,
      candidateId: this.opts.candidateId ?? null,
      sessionId: this.opts.sessionId,
      type,
      startMs: this.session(startMs),
      endMs: null,
      durationMs: 0,
      signals: [],
      reason: '',
      reviewed: 'none',
      ...over,
    };
  }

  private closed(i: Incident, endTMs: number, reason?: string): Incident {
    const endMs = Math.max(i.startMs, this.session(endTMs));
    return { ...i, endMs, durationMs: endMs - i.startMs, reason: reason ?? i.reason };
  }

  /**
   * Log a camera or model problem (permission denied, camera gone, track paused, model failed). It is a record
   * for the reviewer. It never adds a warning. The same problem is logged at most once every few seconds.
   */
  logCameraIssue(kind: CameraIssueKind, tMs: number): MonitorEvent[] {
    const last = this.lastIssue.get(kind);
    if (last !== undefined && tMs - last < ISSUE_DEDUPE_MS) return [];
    this.lastIssue.set(kind, tMs);
    const at = this.session(tMs);
    const incident = this.make('camera_issue', tMs, {
      detail: kind,
      reason: cameraIssueReason(kind),
      endMs: at,
      durationMs: 0,
      signals: [],
    });
    return [{ kind: 'incident_opened', incident }];
  }

  /** Close anything still open, for example when the session ends or the camera stops. */
  closeAll(tMs: number): MonitorEvent[] {
    const events: MonitorEvent[] = [];
    if (this.openOof) {
      const incident = this.closed(this.openOof, tMs, outOfFrameReason(tMs - (this.openOof.startMs + this.originMs)));
      events.push({ kind: 'incident_closed', incident });
      this.openOof = null;
    }
    if (this.openPhone) {
      events.push({ kind: 'incident_closed', incident: this.closed(this.openPhone, tMs) });
      this.openPhone = null;
    }
    this.oof = { ...this.oof, absentSince: null, alerted: false };
    this.phone = { ...this.phone, candSince: null, lastCandMs: null, counted: false, openStartMs: null };
    this.state = { ...this.state, bannerVisible: false, absenceMs: 0 };
    return events;
  }

  step(input: MonitorInput): MonitorStepResult {
    const cfg = this.opts.getConfig();
    const det = this.opts.getDetectorConfig();
    const t = input.tMs;
    if (t - this.lastTick < cfg.checkIntervalMs) return { state: this.state, events: [] };
    this.lastTick = t;

    const events: MonitorEvent[] = [];
    const resumed = this.lastStepMs !== null && t - this.lastStepMs > RESUME_GAP_MS;
    this.lastStepMs = t;
    if (resumed) this.history = [];

    const suspendedBy: MonitorState['suspendedBy'] = input.hidden ? 'hidden' : input.paused ? 'paused' : !input.videoUsable ? 'video' : null;
    const calibrating = input.status === 'calibrating' || input.baseline === null;

    // Learn this candidate's resting head pitch while the baseline is measured.
    if (!suspendedBy && calibrating && input.sample && !input.sample.blink) {
      this.restPitchSamples.push(input.sample.pitch);
      this.restYawSamples.push(input.sample.yaw);
      if (this.restPitchSamples.length > REST_SAMPLES) this.restPitchSamples.shift();
      if (this.restYawSamples.length > REST_SAMPLES) this.restYawSamples.shift();
      this.rest = { pitch: median(this.restPitchSamples), yaw: median(this.restYawSamples) };
    }

    const suspended = suspendedBy !== null || calibrating;
    const present = isFacePresent(input.faceBoxes, input.trackedIndex, cfg);
    const o = stepOutOfFrame(this.oof, { tMs: t, present, suspended }, cfg);
    this.oof = o.state;
    for (const e of o.events) {
      if (e.kind === 'alert') {
        const incident = this.make('out_of_frame', e.absentSinceMs, {
          signals: [{ name: 'face-absent', strength: 1 }],
          reason: outOfFrameReason(e.tMs - e.absentSinceMs),
          warning: e.warnings,
          durationMs: Math.max(0, this.session(e.tMs) - this.session(e.absentSinceMs)),
        });
        this.openOof = incident;
        events.push({ kind: 'out_of_frame_alert', warnings: e.warnings, tMs: e.tMs });
        events.push({ kind: 'incident_opened', incident });
      } else if (this.openOof) {
        const incident = this.closed(this.openOof, e.tMs, outOfFrameReason(e.durationMs));
        events.push({ kind: 'incident_closed', incident });
        this.openOof = null;
      }
    }

    // Phone use.
    let phoneStatus: PhoneStatus = 'off';
    const phoneOff = cfg.notesMode && cfg.notesScale <= 0;
    if (suspended || phoneOff || !input.baseline) {
      if (this.openPhone && suspended) {
        events.push({ kind: 'incident_closed', incident: this.closed(this.openPhone, t) });
        this.openPhone = null;
      }
      if (suspended) this.phone = { ...this.phone, candSince: null, lastCandMs: null, counted: false, openStartMs: null };
      phoneStatus = phoneOff ? 'notes_mode' : 'off';
      this.lastEval = null;
    } else {
      if (input.sample && present && input.status === 'tracking') {
        this.history.push(input.sample);
        const cutoff = t - cfg.historyMs;
        let drop = 0;
        while (drop < this.history.length && this.history[drop].t < cutoff) drop++;
        if (drop > 0) this.history.splice(0, drop);
      }
      if (this.warmupStartMs === null) this.warmupStartMs = t;
      if (t - this.warmupStartMs <= cfg.warmupMs) {
        // Only runs that have already ended are learned, so a long run in progress is never learned.
        const runs = extractRuns(this.history, input.baseline, det, cfg).filter((r) => r.endMs < t - cfg.runBreakMs);
        this.profile = learnRuns(this.profile, runs, cfg);
      }
      if (input.objectScore !== undefined) this.object = { t, score: input.objectScore };
      const objectNow = this.object && t - this.object.t <= cfg.objectHoldMs ? this.object.score : 0;

      const ev = evaluatePhoneUse(this.history, t, input.baseline, det, cfg, this.profile, this.rest, objectNow);
      this.lastEval = ev;
      const p = stepPhoneUse(this.phone, { tMs: t, candidate: ev.candidate }, cfg);
      this.phone = p.state;
      for (const e of p.events) {
        if (e.kind === 'incident_open') {
          const incident = this.make('possible_phone_use', e.startMs, {
            signals: signalList(ev),
            reason: phoneUseReason(ev.spot, e.repeats),
            repeats: e.repeats,
            durationMs: Math.max(0, this.session(e.tMs) - this.session(e.startMs)),
          });
          this.openPhone = incident;
          events.push({ kind: 'incident_opened', incident });
        } else if (this.openPhone) {
          events.push({ kind: 'incident_closed', incident: this.closed(this.openPhone, e.endMs) });
          this.openPhone = null;
        }
      }
      phoneStatus = this.openPhone ? 'flagged' : this.phone.candSince !== null ? 'building' : 'watching';
    }

    const absent = this.oof.absentSince !== null && !suspended;
    this.state = {
      status: suspendedBy ? 'suspended' : calibrating ? 'calibrating' : this.oof.alerted && this.oof.absentSince !== null ? 'out_of_frame' : 'ok',
      suspendedBy,
      phone: phoneStatus,
      warnings: this.oof.warnings,
      maxWarnings: cfg.maxWarnings,
      bannerVisible: this.oof.alerted && this.oof.absentSince !== null && !suspended,
      absenceMs: absent ? Math.max(0, t - (this.oof.absentSince as number)) : 0,
      phoneScore: this.lastEval?.score ?? 0,
      signals: this.lastEval ? signalList(this.lastEval) : [],
    };
    return { state: this.state, events };
  }
}
