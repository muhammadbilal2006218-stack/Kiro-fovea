import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Baseline, GazeSample } from '../detectors/types';
import { isOffScreen } from '../detectors/dwell';
import { initLock, pickFace, type FaceBox, type LockState } from '../capture/faceSelect';
import { accumulate, finalizeBaseline, initBaselineAcc, isComplete, progress, type BaselineAcc } from './baseline';
import { initBlink, stepBlink, type BlinkState } from './blink';
import { TRACKING_CONFIG as C } from './config';
import { combinedGaze, eyeAspectRatio, headPose, irisPosition, normalizeHorizontal, type Pt } from './features';
import { LEFT_EYE, RIGHT_EYE } from './landmarks';
import { initSaccades, stepSaccade, type SaccadeState } from './saccades';

export type TrackStatus = 'calibrating' | 'tracking' | 'no-subject';

export interface Telemetry {
  blinkRatePerMin: number;
  gx: number;
  gy: number;
  saccades: number;
  /** Continuous time the gaze has been off-screen, in ms. */
  offScreenMs: number;
}

export interface TrackOutput {
  status: TrackStatus;
  sample: GazeSample | null;
  /** Landmarks of the tracked face (normalized), or null. */
  landmarks: Pt[] | null;
  faceBoxes: FaceBox[];
  trackedIndex: number;
  locked: boolean;
  /** True when source pixels were mirrored and horizontal values were normalized. */
  frameMirrored?: boolean;
  baseline: Baseline | null;
  calibration: number;
  telemetry: Telemetry;
}

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0.25;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function boxOf(lm: Pt[]): FaceBox {
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const p of lm) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Turns raw FaceLandmarker results into gaze samples, a personal baseline and live telemetry. */
export class Tracker {
  private lock: LockState = initLock();
  private pendingClick: [number, number] | undefined;
  private blinkL: BlinkState = initBlink();
  private blinkR: BlinkState = initBlink();
  private acc: BaselineAcc = initBaselineAcc();
  private baseline: Baseline | null = null;
  private earHist: number[] = [];
  private prev: GazeSample | null = null;
  private sacc: SaccadeState = initSaccades();
  private blinkTimes: number[] = [];
  private firstT: number | null = null;
  private lastFaceT = 0;
  private offSince: number | null = null;
  private speechCadenceWpm: number | null = null;
  /** True only when the source pixels themselves are horizontally flipped. */
  private frameMirrored = false;
  /** Ring buffer of recent samples for detectors. */
  readonly samples: GazeSample[] = [];

  setFrameMirrored(mirrored: boolean): void {
    this.frameMirrored = mirrored;
  }

  /** Request lock on the face nearest to a normalized click point (applied on the next frame). */
  requestLock(point: [number, number]): void {
    this.pendingClick = point;
  }

  releaseLock(): void {
    this.lock = initLock();
    this.pendingClick = undefined;
  }

  setSpeechCadence(wpm: number | null): void {
    this.speechCadenceWpm = wpm;
  }

  getBaseline(): Baseline | null {
    return this.baseline;
  }

  reset(): void {
    const frameMirrored = this.frameMirrored;
    Object.assign(this, new Tracker());
    this.frameMirrored = frameMirrored;
    this.samples.length = 0;
  }

  update(result: FaceLandmarkerResult, t: number, aspect: number): TrackOutput {
    if (this.firstT === null) this.firstT = t;
    const faces = result.faceLandmarks ?? [];
    const boxes = faces.map((f) => boxOf(f));
    const click = this.pendingClick;
    this.pendingClick = undefined;
    const pick = pickFace(boxes, this.lock, t, click);
    this.lock = pick.lock;

    if (pick.index < 0) {
      const gone = t - this.lastFaceT > C.noSubjectMs;
      if (gone) this.offSince = null;
      return this.output(gone ? 'no-subject' : this.baseline ? 'tracking' : 'calibrating', null, null, boxes, -1, t);
    }

    this.lastFaceT = t;
    const lm = faces[pick.index] as Pt[];
    const matrix = result.facialTransformationMatrixes?.[pick.index]?.data;
    const pose = matrix ? headPose(matrix) : { yaw: 0, pitch: 0 };

    const earR = eyeAspectRatio(lm, RIGHT_EYE, aspect);
    const earL = eyeAspectRatio(lm, LEFT_EYE, aspect);
    const earMean = (earL + earR) / 2;

    // Blink threshold: personal (baseline) once known, otherwise a running median while calibrating.
    this.earHist.push(earMean);
    if (this.earHist.length > 150) this.earHist.shift();
    const earOpen = this.baseline?.earOpen ?? median(this.earHist);
    const threshold = this.baseline?.earThreshold ?? earOpen * C.earClosedRatio;

    const bl = stepBlink(this.blinkL, earL, threshold);
    const br = stepBlink(this.blinkR, earR, threshold);
    this.blinkL = bl.state;
    this.blinkR = br.state;
    const blink = bl.blink || br.blink;

    const ir = irisPosition(lm, RIGHT_EYE, aspect);
    const il = irisPosition(lm, LEFT_EYE, aspect);
    const sourceIris = { x: (ir.x + il.x) / 2, y: (ir.y + il.y) / 2 };
    const sourceGaze = combinedGaze(sourceIris, pose);
    // Normalize mirrored sources to the same unmirrored image convention used by detectors, evidence and reports.
    const iris = { x: normalizeHorizontal(sourceIris.x, this.frameMirrored), y: sourceIris.y };
    const headImageYaw = normalizeHorizontal(-pose.yaw, this.frameMirrored);
    const g = { ah: normalizeHorizontal(sourceGaze.ah, this.frameMirrored), av: sourceGaze.av };

    const sample: GazeSample = {
      t,
      gx: iris.x,
      gy: iris.y,
      yaw: headImageYaw,
      pitch: pose.pitch,
      ah: g.ah,
      av: g.av,
      earL,
      earR,
      blink,
      openness: Math.min(1.3, earMean / (earOpen || 0.25)),
    };

    this.samples.push(sample);
    if (this.samples.length > C.bufferSize) this.samples.shift();
    if (blink) {
      this.blinkTimes.push(t);
      this.blinkTimes = this.blinkTimes.filter((x) => t - x <= 60000);
    }
    this.sacc = stepSaccade(this.sacc, this.prev, sample);
    this.prev = sample;

    // Calibration: no detector scores or alerts until the baseline is frozen.
    if (!this.baseline) {
      this.acc = accumulate(this.acc, sample);
      if (isComplete(this.acc, t)) this.baseline = finalizeBaseline(this.acc, this.speechCadenceWpm);
    }

    const off = isOffScreen(sample.ah, sample.av, this.baseline);
    if (off) this.offSince ??= t;
    else this.offSince = null;

    return this.output(this.baseline ? 'tracking' : 'calibrating', sample, lm, boxes, pick.index, t);
  }

  private output(
    status: TrackStatus,
    sample: GazeSample | null,
    landmarks: Pt[] | null,
    faceBoxes: FaceBox[],
    trackedIndex: number,
    t: number,
  ): TrackOutput {
    const elapsedMin = Math.max(10000, Math.min(60000, t - (this.firstT ?? t))) / 60000;
    return {
      status,
      sample,
      landmarks,
      faceBoxes,
      trackedIndex,
      locked: this.lock.center !== null,
      frameMirrored: this.frameMirrored,
      baseline: this.baseline,
      calibration: this.baseline ? 1 : progress(this.acc, t),
      telemetry: {
        blinkRatePerMin: this.blinkTimes.length / elapsedMin,
        gx: sample?.gx ?? 0,
        gy: sample?.gy ?? 0,
        saccades: this.sacc.count,
        offScreenMs: this.offSince === null ? 0 : t - this.offSince,
      },
    };
  }
}
