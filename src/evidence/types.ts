import type { Baseline, SignalValues } from '../detectors/types';
import type { WeightedId } from '../fusion/fuse';
import type { GazeDirection } from './gazeLog';
import type { StripFrame } from './strip';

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
  /** Eye close-up JPEG, or absent/null if there was no usable eye box or it was dropped by the cap. */
  eyeImage?: Blob | null;
  eyeImageSize?: [number, number] | null;
  /** Small before / during / after eye crops, oldest first. Dropped together with the images by the cap. */
  strip?: StripFrame[] | null;
  /** Gaze angles at the flagged moment and their direction bin, or null if no sample was available. */
  gaze?: { ah: number; av: number; direction: GazeDirection } | null;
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
  /** The speech choice for this session, for the report cover. Absent on sessions stored by older versions. */
  speech?: 'enabled' | 'not-enabled' | 'demo';
  /**
   * Stretches where the picture was too dark or too blurry to analyze, in session milliseconds. An empty array
   * means the check ran and found none. Absent on demo sessions and on sessions stored by older versions.
   */
  quality?: Array<{ kind: 'dark' | 'blurry'; startMs: number; endMs: number }>;
  /** The subject's calibration baseline (latest calibration), kept for the gaze summary page. */
  baseline?: Baseline | null;
  /** What the interview monitoring checks were set to for this session. Absent when they did not run. */
  monitoring?: MonitoringMeta;
}

/** The monitoring choices for a session, kept so the report can say what was checked. */
export interface MonitoringMeta {
  sessionId: string;
  candidateId: string | null;
  /** The interview allowed notes, so the phone-use check was off. */
  notesMode: boolean;
  /** The optional phone-shaped object check was on. */
  objectCheck: boolean;
  /** A small snapshot was saved with each incident. */
  snapshots: boolean;
  maxWarnings: number;
}
