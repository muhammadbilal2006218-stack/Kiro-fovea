import type { EvidenceEvent, TimelinePoint } from '../evidence/types';
import { WEIGHTED_IDS, type WeightedId } from '../fusion/fuse';

export type BandName = 'NORMAL' | 'SUSPICIOUS' | 'ALERT';

export const DEFAULT_BANDS = { yellow: 40, red: 70 } as const;
/** Timeline samples are 1 s apart. A longer gap (stopped, switched source) is not counted as observed time. */
export const MAX_GAP_MS = 5000;
/** A signal counts as "involved" in an event when it contributed at least this many points. */
export const SIGNAL_MIN_POINTS = 0.5;

export const SIGNAL_LABEL: Record<WeightedId, string> = {
  reading: 'Reading pattern',
  darting: 'Gaze darting',
  blink: 'Blink-rate spike',
  dwell: 'Off-camera dwell',
  contradiction: 'Contradiction',
  latency: 'Speech latency',
};

export interface BandTime {
  band: BandName;
  ms: number;
  /** Share of observed time, 0..1. */
  fraction: number;
}

export interface SignalInvolvement {
  id: WeightedId;
  label: string;
  /** Number of flagged events this signal contributed to. */
  eventCount: number;
  totalPoints: number;
}

/** Counts and durations only. There is deliberately no single score or verdict. */
export interface ObservationSummary {
  flaggedCount: number;
  aiDetectedCount: number;
  falseCount: number;
  sessionMs: number;
  /** Time covered by confidence samples. Can be shorter than the session if there were gaps. */
  observedMs: number;
  /** Always three entries: NORMAL, SUSPICIOUS, ALERT. */
  bandTimes: BandTime[];
  /** Only signals involved in at least one event, most frequent first. */
  signals: SignalInvolvement[];
}

export function bandName(confidence: number, bands: { yellow: number; red: number } = DEFAULT_BANDS): BandName {
  if (confidence >= bands.red) return 'ALERT';
  if (confidence >= bands.yellow) return 'SUSPICIOUS';
  return 'NORMAL';
}

export function bandRangeLabel(band: BandName, bands: { yellow: number; red: number } = DEFAULT_BANDS): string {
  if (band === 'NORMAL') return `Normal (0-${bands.yellow - 1})`;
  if (band === 'SUSPICIOUS') return `Suspicious (${bands.yellow}-${bands.red - 1})`;
  return `Alert (${bands.red}-100)`;
}

export function summarize(
  timeline: TimelinePoint[],
  events: EvidenceEvent[],
  sessionMs: number,
  bands: { yellow: number; red: number } = DEFAULT_BANDS,
): ObservationSummary {
  const ms: Record<BandName, number> = { NORMAL: 0, SUSPICIOUS: 0, ALERT: 0 };
  for (let i = 1; i < timeline.length; i++) {
    const dt = timeline[i].tMs - timeline[i - 1].tMs;
    if (dt <= 0) continue;
    ms[bandName(timeline[i - 1].confidence, bands)] += Math.min(dt, MAX_GAP_MS);
  }
  const observedMs = ms.NORMAL + ms.SUSPICIOUS + ms.ALERT;
  const order: BandName[] = ['NORMAL', 'SUSPICIOUS', 'ALERT'];
  const bandTimes = order.map((band) => ({
    band,
    ms: ms[band],
    fraction: observedMs > 0 ? ms[band] / observedMs : 0,
  }));

  const agg = new Map<WeightedId, SignalInvolvement>();
  for (const e of events) {
    for (const id of WEIGHTED_IDS) {
      const pts = e.contributions[id] ?? 0;
      if (pts < SIGNAL_MIN_POINTS) continue;
      const cur = agg.get(id) ?? { id, label: SIGNAL_LABEL[id], eventCount: 0, totalPoints: 0 };
      cur.eventCount += 1;
      cur.totalPoints += pts;
      agg.set(id, cur);
    }
  }
  const signals = [...agg.values()].sort((a, b) => b.eventCount - a.eventCount || b.totalPoints - a.totalPoints);

  return {
    flaggedCount: events.length,
    aiDetectedCount: events.filter((e) => e.type === 'AI_DETECTED').length,
    falseCount: events.filter((e) => e.type === 'FALSE').length,
    sessionMs,
    observedMs,
    bandTimes,
    signals,
  };
}
