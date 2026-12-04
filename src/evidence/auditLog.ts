// A small append-only list of what happened in a session, kept in memory and mirrored to IndexedDB by the store.
// It exists so a reviewer can see the order of events. It records no personal data: every text is built from fixed
// templates with a type, a percentage, a time and a count. It is not signed.

export type AuditKind =
  | 'session_started'
  | 'calibration_finished'
  | 'paused'
  | 'resumed'
  | 'source_switched'
  | 'alert'
  | 'evidence_stored'
  | 'evidence_dropped'
  | 'report_generated'
  | 'report_failed'
  | 'report_previewed'
  | 'report_downloaded'
  | 'audit_file_downloaded';

export interface AuditEntry {
  /** Increases by one for every entry, and is never reused. It is the key in IndexedDB. */
  seq: number;
  /** Wall-clock time, in ms since 1970. */
  at: number;
  kind: AuditKind;
  /** One short line. */
  text: string;
}

/** The log keeps about this many entries. */
export const MAX_AUDIT_ENTRIES = 500;
/** One entry's text is cut to this many characters. */
export const MAX_AUDIT_TEXT = 160;

/**
 * Drop entries until at most `max` remain. The oldest entries that are not alerts go first. If only alerts are left
 * to drop, the oldest alerts go. Returns what is kept (in order) and what was dropped.
 */
export function trimAuditEntries(entries: AuditEntry[], max: number = MAX_AUDIT_ENTRIES): { kept: AuditEntry[]; dropped: AuditEntry[] } {
  const excess = entries.length - Math.max(0, max);
  if (excess <= 0) return { kept: entries, dropped: [] };
  const dropSeqs = new Set<number>();
  for (const e of entries) {
    if (dropSeqs.size >= excess) break;
    if (e.kind !== 'alert') dropSeqs.add(e.seq);
  }
  for (const e of entries) {
    if (dropSeqs.size >= excess) break;
    dropSeqs.add(e.seq);
  }
  return { kept: entries.filter((e) => !dropSeqs.has(e.seq)), dropped: entries.filter((e) => dropSeqs.has(e.seq)) };
}

const clock = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

import { ALERT_LABEL, type AlertKind } from './labels';

/** The audit text for a recorded alert: its approved visible label, confidence and session time. */
export function alertText(type: string, confidence: number, tMs: number): string {
  const label = type === 'AI_DETECTED' || type === 'FALSE' ? ALERT_LABEL[type as AlertKind] : 'Recorded alert';
  return `Alert recorded: ${label} at ${Math.round(confidence)}% confidence, T+${clock(tMs)}.`;
}

/** The in-memory log. The store owns one and writes each change to IndexedDB. */
export class AuditLog {
  private list: AuditEntry[] = [];
  private nextSeq = 1;

  get entries(): AuditEntry[] {
    return this.list;
  }

  /** Replace the list with entries read back from storage. */
  load(entries: AuditEntry[]): void {
    this.list = [...entries].sort((a, b) => a.seq - b.seq);
    this.nextSeq = this.list.length > 0 ? this.list[this.list.length - 1].seq + 1 : 1;
  }

  /** Append an entry. Returns it, and any older entries that were dropped to stay within the cap. */
  add(kind: AuditKind, text: string, at: number = Date.now(), max: number = MAX_AUDIT_ENTRIES): { entry: AuditEntry; dropped: AuditEntry[] } {
    const entry: AuditEntry = { seq: this.nextSeq++, at, kind, text: text.length > MAX_AUDIT_TEXT ? `${text.slice(0, MAX_AUDIT_TEXT - 3)}...` : text };
    const { kept, dropped } = trimAuditEntries([...this.list, entry], max);
    this.list = kept;
    return { entry, dropped };
  }

  /** Forget everything, including the numbering. */
  clear(): void {
    this.list = [];
    this.nextSeq = 1;
  }
}

export interface AuditSummary {
  total: number;
  byKind: Partial<Record<AuditKind, number>>;
  first: AuditEntry | null;
  last: AuditEntry | null;
}

/** Counts by kind, and the first and last entry. */
export function summarizeAudit(entries: AuditEntry[]): AuditSummary {
  const byKind: Partial<Record<AuditKind, number>> = {};
  for (const e of entries) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
  return { total: entries.length, byKind, first: entries[0] ?? null, last: entries[entries.length - 1] ?? null };
}
