// What the review panel shows for one log entry. Pure: no React, no DOM.
// Every line comes from a field the app already stored. Nothing is estimated or filled in, and a missing field
// is said to be missing. The wording describes what was recorded, never why a person did anything.
import type { SignalValues } from '../detectors/types';
import { formatClock } from '../evidence/annotate';
import { alertWhy, REASON_ACTIVE } from '../evidence/explain';
import { describeGaze, GAZE_DIRECTIONS, type GazeDirection } from '../evidence/gazeLog';
import { ALERT_LABEL, INCONSISTENCY_HEADING, type AlertKind } from '../evidence/labels';
import type { EvidenceEvent, SessionMeta } from '../evidence/types';
import { WEIGHTED_IDS } from '../fusion/fuse';
import { incidentTimeText, reviewedText } from '../monitoring/format';
import { CAMERA_ISSUE_TEXT } from '../monitoring/incidents';
import type { Incident } from '../monitoring/types';
import { bandName, bandRangeLabel, SIGNAL_LABEL, SIGNAL_MIN_POINTS } from '../report/observationSummary';
import { QUALITY_TEXT } from './Notices';
import { entryTimeText, gapsOverlapping, type LogEntry } from './sessionLog';

export interface ReviewRow {
  label: string;
  value: string;
}

export interface ReviewLine extends ReviewRow {
  /** Below the level where the app counts a signal as involved. Shown, but quieter. */
  muted: boolean;
}

export interface ReviewModel {
  categoryLabel: string;
  title: string;
  /** The existing one-sentence explanation of the flag, when there is one. */
  subtitle: string | null;
  facts: ReviewRow[];
  /** Measured values: gaze angles and direction. */
  measured: ReviewRow[];
  contributions: { heading: string; lines: ReviewLine[] } | null;
  /** Signal values at the flagged moment, as percentages. */
  signalValues: ReviewLine[];
  /** The reasons the app stored for this record. */
  reasons: string[];
  /** The conditions the app applies before it records a moment of this kind. */
  trigger: string[];
  statements: { heading: string; earlier: string; later: string } | null;
  transcript: string | null;
  /** Camera and tracking quality that applies to this moment. */
  quality: string[];
  review: { id: string; reviewed: boolean; text: string } | null;
}

export const HUMAN_REVIEW_NOTE =
  'This record describes what was measured when it was recorded. It does not show why the gaze moved or what the person was thinking. A person decides what, if anything, it means.';

export const SIGN_NOTE =
  'Gaze angles combine head turn and iris position. Positive horizontal is toward the subject\u2019s left. Positive vertical is down.';

const LEAF_LABEL: Record<keyof SignalValues, string> = {
  rhythm: 'Line-reading rhythm',
  fixation: 'Off-camera fixation',
  eyeContact: 'Eye-contact drop',
  regularity: 'Sweep-timing regularity',
  darting: 'Gaze darting',
  blink: 'Blink-rate spike',
  dwell: 'Off-camera dwell',
  contradiction: 'Statement conflict',
  latency: 'Speech pause',
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
/** Camera and tracking quality that applies at a moment or range. Says plainly when it was not recorded. */
export function qualityLines(meta: SessionMeta | null, simulated: boolean, startMs: number | null, endMs: number | null): string[] {
  if (simulated) return ['Picture quality was not checked: demo mode uses simulated video.'];
  if (!meta) return ['Picture quality was not recorded for this session.'];
  const out: string[] = [];
  if (!Array.isArray(meta.quality)) {
    out.push('Picture quality was not recorded for this session.');
  } else if (startMs === null) {
    out.push('This record has no time, so its picture quality cannot be checked.');
  } else {
    const hits = gapsOverlapping(meta.quality, startMs, endMs);
    if (hits.length === 0) out.push('No dark or blurry period overlaps this moment.');
    for (const g of hits) {
      const name = g.kind === 'dark' || g.kind === 'blurry' ? QUALITY_TEXT[g.kind].title : 'VIDEO QUALITY';
      out.push(`${name} from T+${formatClock(g.startMs)} to T+${formatClock(g.endMs)}.`);
    }
  }
  const notes = (Array.isArray(meta.degraded) ? meta.degraded : []).filter((d) => nonEmpty(d) && !d.startsWith('Speech analysis off'));
  if (notes.length > 0) out.push(`Session-wide notes: ${notes.join('; ')}.`);
  return out;
}

function gazeFacts(entry: LogEntry): ReviewRow[] {
  const conf = entry.confidence;
  const facts: ReviewRow[] = [
    { label: 'Event ID', value: entry.sourceId ?? 'not recorded' },
    { label: 'Time', value: entryTimeText(entry) },
    { label: 'Recorded as', value: entry.label },
    { label: 'Pattern confidence', value: conf === null ? 'not recorded' : `${conf.toFixed(1)}% (${bandRangeLabel(bandName(conf))})` },
  ];
  if (entry.manual) facts.push({ label: 'Source', value: 'Manual demo scenario, not live signals alone' });
  return facts;
}

function gazeMeasured(e: EvidenceEvent, meta: SessionMeta | null): ReviewRow[] {
  const g = isRecord(e.gaze) ? e.gaze : null;
  if (g && finite(g.ah) && finite(g.av) && GAZE_DIRECTIONS.includes(g.direction as GazeDirection)) {
    return [
      { label: 'Gaze direction', value: describeGaze(g.direction as GazeDirection, g.ah, g.av, meta?.baseline ?? null) },
      { label: 'Horizontal angle', value: `${g.ah.toFixed(1)} deg` },
      { label: 'Vertical angle', value: `${g.av.toFixed(1)} deg` },
    ];
  }
  return [{ label: 'Gaze direction', value: 'not recorded for this moment' }];
}
function gazeSubtitle(e: EvidenceEvent): string | null {
  const type = e.type as AlertKind;
  const known = type === 'AI_DETECTED' || type === 'FALSE';
  if (!known || !isRecord(e.signals)) return null;
  try {
    return alertWhy(type, e.signals as unknown as SignalValues);
  } catch {
    return null;
  }
}

function gazePoints(e: EvidenceEvent): ReviewLine[] {
  const points: Record<string, unknown> = isRecord(e.contributions) ? e.contributions : {};
  return WEIGHTED_IDS.map((id) => {
    const v = points[id];
    const pts = finite(v) ? v : 0;
    return { label: SIGNAL_LABEL[id], value: pts.toFixed(1) + ' points', muted: pts < SIGNAL_MIN_POINTS };
  });
}

function gazeSignalValues(e: EvidenceEvent): ReviewLine[] {
  const out: ReviewLine[] = [];
  if (!isRecord(e.signals)) return out;
  const signals = e.signals as unknown as SignalValues;
  for (const id of Object.keys(LEAF_LABEL) as Array<keyof SignalValues>) {
    const v = signals[id];
    if (finite(v) && v > 0.004) out.push({ label: LEAF_LABEL[id], value: Math.round(v * 100) + '%', muted: v <= REASON_ACTIVE });
  }
  return out;
}
function gazeTrigger(e: EvidenceEvent, manual: boolean): string[] {
  const out = [
    'Recorded when the smoothed confidence passed the alert threshold, at least two independent signal categories agreed, and the wait since the previous record had passed.',
  ];
  if (e.type === 'AI_DETECTED') out.push('A possible-AI-reading record also needs the combined reading score to stay high for a continuous period.');
  if (e.type === 'FALSE') out.push('A possible-inconsistency record also needs a statement conflict or a cluster of stress-related signals, together with at least one gaze signal.');
  if (manual) out.push('This one was raised through a manual demo scenario, not from live signals alone.');
  return out;
}
function gazeStatements(e: EvidenceEvent): ReviewModel['statements'] {
  const c = isRecord(e.contradiction) ? e.contradiction : null;
  if (!c || !nonEmpty(c.earlier) || !nonEmpty(c.later)) return null;
  return { heading: INCONSISTENCY_HEADING, earlier: c.earlier, later: c.later };
}

function gazeReasons(e: EvidenceEvent): string[] {
  const reasons = (Array.isArray(e.explanation) ? e.explanation : []).filter(nonEmpty);
  return reasons.length > 0 ? reasons : ['No reasons were stored for this record.'];
}
function gazeModel(entry: LogEntry, e: EvidenceEvent, meta: SessionMeta | null, simulated: boolean): ReviewModel {
  const type = e.type as AlertKind;
  const known = type === 'AI_DETECTED' || type === 'FALSE';
  const model: ReviewModel = {
    categoryLabel: 'GAZE EVENT',
    title: known ? ALERT_LABEL[type] : entry.label,
    subtitle: gazeSubtitle(e),
    facts: gazeFacts(entry),
    measured: gazeMeasured(e, meta),
    contributions: { heading: 'POINTS PER SIGNAL', lines: gazePoints(e) },
    signalValues: gazeSignalValues(e),
    reasons: gazeReasons(e),
    trigger: gazeTrigger(e, entry.manual),
    statements: gazeStatements(e),
    transcript: nonEmpty(e.transcript) ? e.transcript : null,
    quality: qualityLines(meta, simulated, entry.startMs, entry.endMs),
    review: null,
  };
  return model;
}
const INCIDENT_TRIGGER: Record<Incident['type'], string> = {
  out_of_frame: 'Recorded when the face was missing from the camera view for longer than the checks allow.',
  possible_phone_use:
    'Recorded when gaze and head position matched the same spot away from the screen several times within a few minutes. The checks can be wrong. A flagged moment is only a prompt for a person to look.',
  camera_issue: 'Recorded when the camera or a model reported a problem.',
};

function incidentFacts(entry: LogEntry, i: Incident): ReviewRow[] {
  const facts: ReviewRow[] = [
    { label: 'Record ID', value: entry.sourceId ?? 'not recorded' },
    { label: 'Time', value: entry.startMs === null ? 'time not recorded' : incidentTimeText(i) },
  ];
  if (finite(i.durationMs) && i.durationMs >= 1000) facts.push({ label: 'Duration', value: Math.round(i.durationMs / 1000) + ' s' });
  if (finite(i.warning)) facts.push({ label: 'Out-of-frame warning', value: 'number ' + i.warning });
  if (finite(i.repeats)) facts.push({ label: 'Episodes', value: String(i.repeats) });
  if (nonEmpty(i.candidateId)) facts.push({ label: 'Candidate ID', value: i.candidateId });
  return facts;
}
function incidentLines(i: Incident): ReviewLine[] {
  const signals = Array.isArray(i.signals) ? i.signals.filter((s) => isRecord(s) && nonEmpty(s.name) && finite(s.strength)) : [];
  return signals.map((s) => ({ label: s.name, value: Math.round(s.strength * 100) + '%', muted: false }));
}

function incidentTrigger(i: Incident): string[] {
  const out = [INCIDENT_TRIGGER[i.type] ?? 'Recorded by the interview checks.'];
  const issue = i.type === 'camera_issue' && nonEmpty(i.detail) ? CAMERA_ISSUE_TEXT[i.detail] : undefined;
  if (issue) out.push(issue.message);
  return out;
}
function incidentModel(entry: LogEntry, i: Incident, meta: SessionMeta | null, simulated: boolean): ReviewModel {
  const lines = incidentLines(i);
  const quality = qualityLines(meta, simulated, entry.startMs, entry.endMs);
  if (i.type === 'camera_issue' && i.detail === 'video_unusable') {
    const overlaps = gapsOverlapping(meta?.quality, entry.startMs, entry.endMs);
    quality.push(
      overlaps.length > 0
        ? 'A dark or blurry period overlaps this time and is listed separately in the session log.'
        : 'No separate dark or blurry period overlaps this time.',
    );
  }
  const model: ReviewModel = {
    categoryLabel: i.type === 'camera_issue' ? 'CAMERA ISSUE' : 'MONITORING INCIDENT',
    title: entry.label,
    subtitle: null,
    facts: incidentFacts(entry, i),
    measured: [],
    contributions: lines.length > 0 ? { heading: 'SIGNALS BEHIND THIS RECORD', lines } : null,
    signalValues: [],
    reasons: nonEmpty(i.reason) ? [i.reason] : ['No description was stored for this record.'],
    trigger: incidentTrigger(i),
    statements: null,
    transcript: null,
    quality,
    review: { id: entry.sourceId ?? '', reviewed: i.reviewed === 'no_concern', text: reviewedText(i) },
  };
  return model;
}
function gapFacts(entry: LogEntry): ReviewRow[] {
  const facts: ReviewRow[] = [{ label: 'Time', value: entryTimeText(entry) }];
  if (entry.startMs !== null && entry.endMs !== null) {
    facts.push({ label: 'Duration', value: Math.max(1, Math.round((entry.endMs - entry.startMs) / 1000)) + ' s' });
  }
  return facts;
}

function gapReasons(kind: string): string[] {
  const held = ' No signals were analyzed and no moments were flagged during this period.';
  const separate = ' A VIDEO UNUSABLE camera record may also be listed separately at this time.';
  if (kind !== 'dark' && kind !== 'blurry') return ['The picture looked unusable.' + held + separate];
  return ['The picture looked too ' + kind + ' to analyze.' + held + separate, QUALITY_TEXT[kind].hint];
}
function gapModel(entry: LogEntry, kind: string): ReviewModel {
  const model: ReviewModel = {
    categoryLabel: 'PICTURE QUALITY',
    title: entry.label,
    subtitle: null,
    facts: gapFacts(entry),
    measured: [],
    contributions: null,
    signalValues: [],
    reasons: gapReasons(kind),
    trigger: ['Recorded when the picture stayed outside the limits for a sustained period, and closed when it came back within them.'],
    statements: null,
    transcript: null,
    quality: [],
    review: null,
  };
  return model;
}

/** The panel text for an entry. Safe to call on any entry the log produced. */
export function buildReviewModel(entry: LogEntry, meta: SessionMeta | null, simulated: boolean): ReviewModel {
  const s = entry.source;
  if (s.kind === 'gaze') return gazeModel(entry, s.event, meta, simulated);
  if (s.kind === 'incident') return incidentModel(entry, s.incident, meta, simulated);
  return gapModel(entry, String(s.gap.kind));
}