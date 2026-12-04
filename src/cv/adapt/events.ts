import type { AlertEvent, EngineState } from '../../fusion/engine';
import type { SignalValues } from '../../detectors/types';
import type { WeightedId } from '../../fusion/fuse';
import type { CvEvent, CvEventType, CvEventUpdate, GatedEventType, TrackingStatus } from '../types';
import { GATED_EVENT_TYPES, isSustained, neutralTypeOf } from './alertMap';
import { EXPLANATION, LIMITATIONS } from './text';

/**
 * Presentation timing only. These do not decide whether a behavior pattern occurred.
 * Gated events come from the fusion alert gate. Face-lost comes from the tracker's own status.
 */
export const EVENT_TIMING = {
  /** Minimum gap between "updated" snapshots of an ongoing event. */
  updateEveryMs: 1000,
  /** More than one face must persist this long before multiple_faces starts. */
  multiFaceStartMs: 1000,
  /** One face or fewer must persist this long before multiple_faces ends. */
  multiFaceEndMs: 500,
} as const;

export interface EventInput {
  /** ms since session origin. */
  timestampMs: number;
  status: TrackingStatus;
  faceCount: number;
  /** Latest engine state, or null if no engine tick was available. */
  engine: EngineState | null;
  /** Alerts the fusion engine raised since the previous call. */
  alerts: AlertEvent[];
}

interface Open {
  event: CvEvent;
  lastUpdateMs: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

function fusionMeasurements(
  signals: SignalValues,
  contributions: Record<WeightedId, number>,
  confidencePct: number,
): Record<string, number> {
  const m: Record<string, number> = { patternConfidencePct: r2(confidencePct) };
  for (const [k, v] of Object.entries(signals)) m[`signal_${k}`] = r2(v);
  for (const [k, v] of Object.entries(contributions)) m[`points_${k}`] = r2(v);
  return m;
}

/** Turns fusion alerts and tracker status into event start, update and end snapshots. */
export class EventAdapter {
  private open = new Map<string, Open>();
  private multiSince: number | null = null;
  private multiClearSince: number | null = null;
  private seq = 0;

  constructor(private originMs: number) {}

  reset(): void {
    this.open.clear();
    this.multiSince = null;
    this.multiClearSince = null;
  }

  activeIds(): string[] {
    return [...this.open.values()].map((o) => o.event.id);
  }

  private begin(
    key: string,
    id: string,
    type: CvEventType,
    startMs: number,
    nowMs: number,
    measurements: Record<string, number>,
    confidence: number,
    gated: boolean,
    forced: boolean,
  ): CvEventUpdate {
    const event: CvEvent = {
      id,
      type,
      gated,
      forced,
      startMs,
      endMs: null,
      measurements,
      confidence: clamp01(confidence),
      explanation: EXPLANATION[type],
      limitations: LIMITATIONS[type],
    };
    this.open.set(key, { event, lastUpdateMs: nowMs });
    return { phase: 'started', event };
  }

  private refresh(
    o: Open,
    nowMs: number,
    measurements: Record<string, number>,
    confidence: number,
    forced?: boolean,
  ): CvEventUpdate {
    o.event = {
      ...o.event,
      measurements,
      confidence: clamp01(confidence),
      forced: forced ?? o.event.forced,
    };
    o.lastUpdateMs = nowMs;
    return { phase: 'updated', event: o.event };
  }

  private end(key: string, nowMs: number): CvEventUpdate {
    const o = this.open.get(key) as Open;
    this.open.delete(key);
    return { phase: 'ended', event: { ...o.event, endMs: nowMs } };
  }

  /** Ends every ongoing event (pause, stop, device loss). */
  closeAll(nowMs: number): CvEventUpdate[] {
    const out = [...this.open.keys()].map((k) => this.end(k, nowMs));
    this.multiSince = null;
    this.multiClearSince = null;
    return out;
  }

  update(i: EventInput): CvEventUpdate[] {
    const out: CvEventUpdate[] = [];
    const t = i.timestampMs;
    const touched = new Set<string>();

    // Gated events: one per alert, merged into the ongoing event of the same type.
    for (const a of i.alerts) {
      const type = neutralTypeOf(a.type);
      const key = `gated:${type}`;
      const m = fusionMeasurements(a.signals, a.contributions, a.confidence);
      const open = this.open.get(key);
      touched.add(key);
      if (open) out.push(this.refresh(open, t, m, a.confidence / 100, a.manual));
      else
        out.push(this.begin(key, `alert-${a.id}`, type, a.tMs - this.originMs, t, m, a.confidence / 100, true, a.manual));
    }
    if (i.engine) {
      for (const type of GATED_EVENT_TYPES as readonly GatedEventType[]) {
        const key = `gated:${type}`;
        const open = this.open.get(key);
        if (!open) continue;
        if (!isSustained(type, i.engine)) out.push(this.end(key, t));
        else if (!touched.has(key) && t - open.lastUpdateMs >= EVENT_TIMING.updateEveryMs) {
          const e = i.engine;
          out.push(this.refresh(open, t, fusionMeasurements(e.signals, e.contributions, e.smoothed), e.smoothed / 100));
        }
      }
    }

    // Face not detected: the tracker already waits for its own no-subject limit.
    const gone = i.status === 'no-subject';
    const face = this.open.get('face');
    if (gone && !face) {
      out.push(this.begin('face', `cv-face-${++this.seq}`, 'face_not_detected', t, t, { durationMs: 0 }, 1, false, false));
    } else if (!gone && face) {
      out.push(this.end('face', t));
    } else if (gone && face && t - face.lastUpdateMs >= EVENT_TIMING.updateEveryMs) {
      out.push(this.refresh(face, t, { durationMs: Math.round(t - face.event.startMs) }, 1));
    }

    // Multiple faces, with start and end debounce.
    const multi = this.open.get('multi');
    if (i.faceCount > 1) {
      this.multiClearSince = null;
      this.multiSince ??= t;
      if (!multi && t - this.multiSince >= EVENT_TIMING.multiFaceStartMs) {
        out.push(
          this.begin('multi', `cv-multi-${++this.seq}`, 'multiple_faces', this.multiSince, t,
            { faceCount: i.faceCount, durationMs: Math.round(t - this.multiSince) }, 1, false, false),
        );
      } else if (multi && t - multi.lastUpdateMs >= EVENT_TIMING.updateEveryMs) {
        out.push(
          this.refresh(multi, t,
            { faceCount: i.faceCount, durationMs: Math.round(t - multi.event.startMs) }, 1),
        );
      }
    } else {
      this.multiSince = null;
      if (multi) {
        this.multiClearSince ??= t;
        if (t - this.multiClearSince >= EVENT_TIMING.multiFaceEndMs) {
          out.push(this.end('multi', t));
          this.multiClearSince = null;
        }
      }
    }
    return out;
  }
}
