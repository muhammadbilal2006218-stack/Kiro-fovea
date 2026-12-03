import { describe, expect, it } from 'vitest';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { alertText, AuditLog, MAX_AUDIT_ENTRIES, MAX_AUDIT_TEXT, summarizeAudit, trimAuditEntries, type AuditEntry, type AuditKind } from './auditLog';
import { SessionStore } from './store';
import type { EvidenceEvent } from './types';

const entry = (seq: number, kind: AuditKind = 'paused'): AuditEntry => ({ seq, at: 1000 + seq, kind, text: `entry ${seq}` });

describe('AuditLog', () => {
  it('numbers entries 1, 2, 3 and keeps the time, kind and text', () => {
    const log = new AuditLog();
    const a = log.add('session_started', 'Session started.', 5000).entry;
    const b = log.add('paused', 'Analysis paused.', 6000).entry;
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(a).toEqual({ seq: 1, at: 5000, kind: 'session_started', text: 'Session started.' });
    expect(log.entries.map((e) => e.kind)).toEqual(['session_started', 'paused']);
  });

  it('cuts a long text to one short line', () => {
    const e = new AuditLog().add('paused', 'x'.repeat(500)).entry;
    expect(e.text).toHaveLength(MAX_AUDIT_TEXT);
    expect(e.text.endsWith('...')).toBe(true);
  });

  it('keeps a text that is exactly at the limit', () => {
    expect(new AuditLog().add('paused', 'y'.repeat(MAX_AUDIT_TEXT)).entry.text).toHaveLength(MAX_AUDIT_TEXT);
  });

  it('carries on from the last number after entries are loaded back from storage', () => {
    const log = new AuditLog();
    log.load([entry(7), entry(3), entry(5)]);
    expect(log.entries.map((e) => e.seq)).toEqual([3, 5, 7]);
    expect(log.add('resumed', 'Resumed.').entry.seq).toBe(8);
  });

  it('forgets everything, including the numbering, when cleared', () => {
    const log = new AuditLog();
    log.add('paused', 'a');
    log.add('paused', 'b');
    log.clear();
    expect(log.entries).toEqual([]);
    expect(log.add('paused', 'c').entry.seq).toBe(1);
  });
});

describe('the cap of about 500 entries', () => {
  it('is 500', () => {
    expect(MAX_AUDIT_ENTRIES).toBe(500);
  });

  it('keeps everything up to the cap and drops nothing', () => {
    const log = new AuditLog();
    for (let i = 0; i < MAX_AUDIT_ENTRIES; i++) expect(log.add('paused', `p${i}`).dropped).toEqual([]);
    expect(log.entries).toHaveLength(MAX_AUDIT_ENTRIES);
  });

  it('drops the oldest entry first when it goes over', () => {
    const log = new AuditLog();
    for (let i = 0; i < 600; i++) log.add('paused', `p${i}`);
    expect(log.entries).toHaveLength(MAX_AUDIT_ENTRIES);
    expect(log.entries[0].seq).toBe(101);
    expect(log.entries[log.entries.length - 1].seq).toBe(600);
  });

  it('drops entries that are not alerts before it drops any alert', () => {
    const log = new AuditLog();
    for (let i = 0; i < 20; i++) log.add('alert', `a${i}`);
    for (let i = 0; i < 600; i++) log.add('evidence_stored', `e${i}`);
    expect(log.entries).toHaveLength(MAX_AUDIT_ENTRIES);
    expect(log.entries.filter((e) => e.kind === 'alert')).toHaveLength(20);
    // The alerts are the oldest entries, and they are still there.
    expect(log.entries[0].kind).toBe('alert');
  });

  it('drops the oldest alerts only when nothing else is left to drop', () => {
    const log = new AuditLog();
    for (let i = 0; i < 510; i++) log.add('alert', `a${i}`);
    expect(log.entries).toHaveLength(MAX_AUDIT_ENTRIES);
    expect(log.entries[0].seq).toBe(11);
  });

  it('reports which entries were dropped, so storage can drop them too', () => {
    const entries = Array.from({ length: 12 }, (_, i) => entry(i + 1, i === 0 ? 'alert' : 'paused'));
    const { kept, dropped } = trimAuditEntries(entries, 10);
    expect(dropped.map((e) => e.seq)).toEqual([2, 3]);
    expect(kept.map((e) => e.seq)).toEqual([1, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('does nothing when under the cap, and copes with a cap of 0', () => {
    const entries = [entry(1), entry(2)];
    expect(trimAuditEntries(entries, 5)).toEqual({ kept: entries, dropped: [] });
    expect(trimAuditEntries(entries, 0).kept).toEqual([]);
  });
});

describe('summarizeAudit', () => {
  it('counts by kind and gives the first and last entry', () => {
    const s = summarizeAudit([entry(1, 'session_started'), entry(2, 'alert'), entry(3, 'alert'), entry(4, 'paused')]);
    expect(s.total).toBe(4);
    expect(s.byKind).toEqual({ session_started: 1, alert: 2, paused: 1 });
    expect(s.first?.seq).toBe(1);
    expect(s.last?.seq).toBe(4);
  });

  it('is empty for an empty log', () => {
    expect(summarizeAudit([])).toEqual({ total: 0, byKind: {}, first: null, last: null });
  });
});

describe('what an entry says', () => {
  it('uses the approved alert label, confidence and time, from fixed wording', () => {
    expect(alertText('AI_DETECTED', 82.4, 26000)).toBe('Alert recorded: POSSIBLE AI READING at 82% confidence, T+00:26.');
    expect(alertText('FALSE', 75.5, 71000)).toBe('Alert recorded: POSSIBLE INCONSISTENCY at 76% confidence, T+01:11.');
  });

  it('has only plain printable text, with no names, devices or free text', () => {
    const texts = [alertText('AI_DETECTED', 90, 0), alertText('FALSE', 76, 3600000)];
    for (const t of texts) expect(t).toMatch(/^[ -~]+$/);
  });
});

describe('the audit log in the session store', () => {
  const event = (id: string, tMs: number, confidence: number): EvidenceEvent => ({
    id,
    type: 'AI_DETECTED',
    tMs,
    confidence,
    signals: { ...ZERO_SIGNALS, rhythm: 1 },
    contributions: { ...emptyContributions(), reading: 40 },
    transcript: '',
    contradiction: null,
    manual: false,
    explanation: ['reason'],
    image: new Blob([`photo ${id}`], { type: 'image/jpeg' }),
    imageSize: [640, 480],
  });

  it('starts empty, and returns the entry it adds', () => {
    const s = new SessionStore();
    expect(s.audit).toEqual([]);
    const e = s.logAudit('session_started', 'Session started.', 123);
    expect(e).toMatchObject({ seq: 1, at: 123, kind: 'session_started' });
    expect(s.audit).toHaveLength(1);
  });

  it('logs "evidence stored" for each event', async () => {
    const s = new SessionStore();
    await s.addEvent(event('ev-1', 1000, 80));
    expect(s.audit.map((e) => e.kind)).toEqual(['evidence_stored']);
    expect(s.audit[0].text).toBe('Evidence stored for ev-1 (photo).');
  });

  it('logs "evidence dropped" when the 50-image cap removes a photo, and keeps the event', async () => {
    const s = new SessionStore();
    for (let i = 0; i < 52; i++) await s.addEvent(event(`ev-${i}`, i * 1000, 76 + (i % 20)));
    const dropped = s.audit.filter((e) => e.kind === 'evidence_dropped');
    expect(dropped).toHaveLength(2);
    expect(s.events).toHaveLength(52);
    expect(s.events.filter((e) => e.image === null)).toHaveLength(2);
    expect(dropped[0].text).toMatch(/dropped by the 50-image cap\. Its details are kept\.$/);
    expect(s.audit.filter((e) => e.kind === 'evidence_stored')).toHaveLength(52);
  });

  it('removes the audit log, and restarts its numbering, on wipe', async () => {
    const s = new SessionStore();
    s.logAudit('session_started', 'Session started.');
    await s.addEvent(event('ev-1', 1000, 80));
    expect(s.audit.length).toBeGreaterThan(0);
    await s.wipe();
    expect(s.audit).toEqual([]);
    expect(s.events).toEqual([]);
    expect(s.logAudit('session_started', 'Again.').seq).toBe(1);
  });

  it('reads back from memory when there is no IndexedDB, and says so', async () => {
    const s = new SessionStore();
    s.logAudit('paused', 'Analysis paused.');
    await s.addEvent(event('ev-1', 1000, 80));
    const p = await s.readPersisted();
    expect(p.fromDb).toBe(false);
    expect(p.events.map((e) => e.id)).toEqual(['ev-1']);
    expect(p.audit.map((e) => e.kind)).toEqual(['paused', 'evidence_stored']);
  });

  it('does not count an audit log as session data on its own', () => {
    const s = new SessionStore();
    s.logAudit('paused', 'x');
    expect(s.hasData()).toBe(false);
  });
});
