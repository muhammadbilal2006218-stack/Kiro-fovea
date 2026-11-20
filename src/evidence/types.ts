import type { SignalValues } from '../detectors/types';
import type { WeightedId } from '../fusion/fuse';

export interface EvidenceEvent {
  id: string;
  type: 'AI_DETECTED' | 'FALSE';
  /** Milliseconds since the session started. */
  tMs: number;
  /** Smoothed confidence at the event, 0..100. Always above the alert threshold. */
  confidence: number;
  signals: SignalValues;
  contributions: Record<WeightedId, number>;
  transcript: string;
  contradiction: { earlier: string; later: string } | null;
  /** Raised through a keyboard scenario rather than live signals. */
  manual: boolean;
  /** Plain-English reasons, generated at capture time. */
  explanation: string[];
  /** Annotated JPEG, or null if it was dropped by the cap or could not be captured. */
  image: Blob | null;
  imageSize: [number, number] | null;
}

export interface TimelinePoint {
  tMs: number;
  confidence: number;
}

export interface SessionMeta {
  key: 'session';
  startedAt: number;
  source: string;
  durationMs: number;
  degraded: string[];
}
