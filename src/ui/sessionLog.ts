// The session log: one chronological list built from data the app already stores. Pure: no React, no DOM, no clock.
//
// Three separate records feed it, and none of them is changed or copied:
//   - gaze events      (EvidenceEvent, from the fusion alert gate)
//   - incidents        (monitoring: out of frame, possible phone use, camera issues)
//   - quality gaps     (SessionMeta.quality: stretches where the picture was too dark or too blurry)
// Each entry keeps a reference to its source, so the review panel reads the original record.
//
// Entries are ordered by time only. Nothing here says that one entry caused or explains another.
import { formatClock } from '../evidence/annotate';
import { ALERT_LABEL, type AlertKind } from '../evidence/labels';
import type { EvidenceEvent, SessionMeta } from '../evidence/types';
import { incidentTimeText } from '../monitoring/format';
import { incidentTitle } from '../monitoring/incidents';
import type { Incident } from '../monitoring/types';
import { QUALITY_TEXT } from './Notices';

export type LogCategory = 'gaze' | 'monitoring' | 'quality';
export type LogFilter = 'all' | LogCategory;
export type QualityGap = NonNullable<SessionMeta['quality']>[number];

export type LogSource =
  | { kind: 'gaze'; event: EvidenceEvent }
  | { kind: 'incident'; incident: Incident }
  | { kind: 'quality'; gap: QualityGap };

export interface LogEntry {
  /** Unique selection key: the category and the existing id, for example "gaze:ev-3". */
  key: string;
  /** The id the source record already has, or null for a quality gap (it has none). */
  sourceId: string | null;
  category: LogCategory;
  /** Short uppercase label. */
  label: string;
  /** Session milliseconds, or null when the record has no usable time. */
  startMs: number | null;
  /** Session milliseconds, or null for an instant or an open record. */
  endMs: number | null;
  /** One short, neutral line. */
  summary: string;
  /** Pattern confidence 0..100. Only gaze events have one. */
  confidence: number | null;
  /** Raised through a keyboard demo scenario. Gaze events only. */
  manual: boolean;
  source: LogSource;
}

export interface LogInput {
  events?: readonly EvidenceEvent[] | null;
  incidents?: readonly Incident[] | null;
  quality?: SessionMeta['quality'] | null;
}

/** Rendering stops here until the person asks for the rest. */
export const LOG_VISIBLE_LIMIT = 300;

export const FILTER_LABEL: Record<LogFilter, string> = {
  all: 'ALL',
  gaze: 'GAZE',
  monitoring: 'MONITORING',
  quality: 'CAMERA AND PICTURE',
};
export const FILTER_ORDER: readonly LogFilter[] = ['all', 'gaze', 'monitoring', 'quality'];

/** The name shown on the small tag at the start of each row. */
export const CATEGORY_TAG: Record<LogCategory, string> = {
  gaze: 'GAZE',
  monitoring: 'MONITORING',
  quality: 'CAMERA',
};

const CATEGORY_RANK: Record<LogCategory, number> = { gaze: 0, monitoring: 1, quality: 2 };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** The first sentence of a text, cut to `max` characters. Never throws on a non-string. */
export function shortText(value: unknown, max = 110): string {
  const t = text(value);
  if (!t) return '';
  const oneLine = t.replace(/\s+/g, ' ').trim();
  const end = oneLine.search(/[.!?](\s|$)/);
  const first = end >= 0 ? oneLine.slice(0, end + 1) : oneLine;
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}\u2026` : first;
}

function safeIncidentTitle(i: Incident): string {
  try {
    return incidentTitle(i) || 'INCIDENT';
  } catch {
    return 'INCIDENT';
  }
}

function gazeEntry(e: unknown, index: number): Omit<LogEntry, 'key'> | null {
  if (!isRecord(e)) return null;
  const event = e as unknown as EvidenceEvent;
  const sourceId = text(event.id) ?? `event-${index + 1}`;
  const label = ALERT_LABEL[event.type as AlertKind] ?? 'FLAGGED MOMENT';
  const confidence = finite(event.confidence);
  const manual = event.manual === true;
  const parts = [confidence === null ? 'Confidence not recorded' : `Confidence ${confidence.toFixed(1)}%`];
  if (manual) parts.push('manual scenario');
  return {
    sourceId,
    category: 'gaze',
    label,
    startMs: finite(event.tMs),
    endMs: null,
    summary: parts.join(', '),
    confidence,
    manual,
    source: { kind: 'gaze', event },
  };
}

function incidentEntry(i: unknown, index: number): Omit<LogEntry, 'key'> | null {
  if (!isRecord(i)) return null;
  const incident = i as unknown as Incident;
  const sourceId = text(incident.id) ?? `incident-${index + 1}`;
  const start = finite(incident.startMs);
  const end = finite(incident.endMs);
  return {
    sourceId,
    category: incident.type === 'camera_issue' ? 'quality' : 'monitoring',
    label: safeIncidentTitle(incident),
    startMs: start,
    endMs: start !== null && end !== null && end > start ? end : null,
    summary: shortText(incident.reason) || 'No description was stored',
    confidence: null,
    manual: false,
    source: { kind: 'incident', incident },
  };
}

function qualityEntry(g: unknown): Omit<LogEntry, 'key'> | null {
  if (!isRecord(g)) return null;
  const gap = g as unknown as QualityGap;
  const start = finite(gap.startMs);
  const end = finite(gap.endMs);
  const known = gap.kind === 'dark' || gap.kind === 'blurry';
  const seconds = start !== null && end !== null && end > start ? Math.max(1, Math.round((end - start) / 1000)) : null;
  return {
    sourceId: null,
    category: 'quality',
    label: known ? QUALITY_TEXT[gap.kind].title : 'VIDEO QUALITY',
    startMs: start,
    endMs: start !== null && end !== null && end > start ? end : null,
    summary: seconds === null ? 'Analysis was on hold' : `Analysis was on hold for about ${seconds} s`,
    confidence: null,
    manual: false,
    source: { kind: 'quality', gap },
  };
}

/**
 * Merge the three sources into one list, oldest first. Records with no usable time go last.
 * Malformed records are skipped or given safe defaults, and keys are always unique.
 */
export function buildSessionLog(input: LogInput): LogEntry[] {
  const raw: Array<Omit<LogEntry, 'key'>> = [];
  const events = Array.isArray(input.events) ? input.events : [];
  const incidents = Array.isArray(input.incidents) ? input.incidents : [];
  const gaps = Array.isArray(input.quality) ? input.quality : [];
  events.forEach((e, i) => {
    const entry = gazeEntry(e, i);
    if (entry) raw.push(entry);
  });
  incidents.forEach((x, i) => {
    const entry = incidentEntry(x, i);
    if (entry) raw.push(entry);
  });
  gaps.forEach((g) => {
    const entry = qualityEntry(g);
    if (entry) raw.push(entry);
  });

  const order = raw.map((_, i) => i);
  order.sort((a, b) => {
    const x = raw[a];
    const y = raw[b];
    if (x.startMs !== y.startMs) {
      if (x.startMs === null) return 1;
      if (y.startMs === null) return -1;
      return x.startMs - y.startMs;
    }
    return CATEGORY_RANK[x.category] - CATEGORY_RANK[y.category] || a - b;
  });

  const used = new Map<string, number>();
  return order.map((i) => {
    const r = raw[i];
    const base = r.sourceId !== null ? `${r.category}:${r.sourceId}` : `quality:${r.startMs ?? 'unknown'}:${r.source.kind === 'quality' ? String(r.source.gap.kind) : ''}`;
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    return { ...r, key: seen === 0 ? base : `${base}~${seen + 1}` };
  });
}

export function filterLog(entries: readonly LogEntry[], filter: LogFilter): LogEntry[] {
  return filter === 'all' ? [...entries] : entries.filter((e) => e.category === filter);
}

export function countByFilter(entries: readonly LogEntry[]): Record<LogFilter, number> {
  const out: Record<LogFilter, number> = { all: entries.length, gaze: 0, monitoring: 0, quality: 0 };
  for (const e of entries) out[e.category] += 1;
  return out;
}

export function findEntry(entries: readonly LogEntry[], key: string | null | undefined): LogEntry | null {
  if (!key) return null;
  return entries.find((e) => e.key === key) ?? null;
}

/** The key one step before (-1) or after (+1) `key`, or null at either end or when `key` is unknown. */
export function neighborKey(entries: readonly LogEntry[], key: string | null | undefined, delta: -1 | 1): string | null {
  if (!key) return null;
  const at = entries.findIndex((e) => e.key === key);
  if (at < 0) return null;
  return entries[at + delta]?.key ?? null;
}

/**
 * Finds the previous or next entry in the active filter. When the selected entry is outside that filter, this
 * preserves the selection and starts at the closest matching entry in the requested direction in the full log.
 */
export function neighborInFilter(
  entries: readonly LogEntry[],
  filtered: readonly LogEntry[],
  key: string | null | undefined,
  delta: -1 | 1,
): string | null {
  if (!key || filtered.length === 0) return null;
  const filteredAt = filtered.findIndex((e) => e.key === key);
  if (filteredAt >= 0) return filtered[filteredAt + delta]?.key ?? null;

  const at = entries.findIndex((e) => e.key === key);
  if (at < 0) return null;
  const keys = new Set(filtered.map((e) => e.key));
  for (let i = at + delta; i >= 0 && i < entries.length; i += delta) {
    if (keys.has(entries[i].key)) return entries[i].key;
  }
  return null;
}

/** "T+00:42", "T+00:42 to T+00:50", or a plain statement when no time was recorded. */
export function entryTimeText(e: Pick<LogEntry, 'startMs' | 'endMs'>): string {
  if (e.startMs === null) return 'time not recorded';
  const start = `T+${formatClock(e.startMs)}`;
  return e.endMs !== null && e.endMs > e.startMs ? `${start} to T+${formatClock(e.endMs)}` : start;
}

/** Same wording as the monitoring list, for incidents. Kept here so both lists read alike. */
export function incidentRange(i: Pick<Incident, 'startMs' | 'endMs'>): string {
  return incidentTimeText(i);
}

/** An element id for an active Session Log filter button. */
export function logFilterDomId(filter: LogFilter): string {
  return `session-log-filter-${filter}`;
}

/** An element id for a row, so focus can return to it. Safe for use in an id attribute. */
export function logItemDomId(key: string): string {
  return `log-item-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

/** Keys for the two existing lists, so they can open the same entry. */
export const gazeKey = (eventId: string): string => `gaze:${eventId}`;
export const incidentKey = (incident: Pick<Incident, 'id' | 'type'>): string =>
  `${incident.type === 'camera_issue' ? 'quality' : 'monitoring'}:${incident.id}`;

/** Quality gaps that overlap a moment or a range, in session milliseconds. */
export function gapsOverlapping(quality: SessionMeta['quality'] | null | undefined, startMs: number | null, endMs: number | null): QualityGap[] {
  if (!Array.isArray(quality) || startMs === null) return [];
  const end = endMs !== null && endMs > startMs ? endMs : startMs;
  return quality.filter((g) => {
    const a = finite(g?.startMs);
    const b = finite(g?.endMs);
    if (a === null || b === null) return false;
    return a <= end && Math.max(a, b) >= startMs;
  });
}