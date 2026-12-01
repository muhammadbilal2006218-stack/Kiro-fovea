import { AuditLog, type AuditEntry, type AuditKind } from './auditLog';
import { imagesToDrop, MAX_STORED_IMAGES, MAX_TIMELINE_POINTS } from './cap';
import type { EvidenceEvent, SessionMeta, TimelinePoint } from './types';

const DB_NAME = 'fovea-session';
// Version 2 added the "audit" store. Version 1 databases are upgraded in place and keep their data.
const DB_VERSION = 2;
const FLUSH_EVERY = 15;
const STORES: Array<[string, string]> = [
  ['events', 'id'],
  ['timeline', 'tMs'],
  ['meta', 'key'],
  ['audit', 'seq'],
];

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        // Create only the stores that are missing, so a session stored by version 1 survives the upgrade.
        const db = req.result;
        for (const [name, keyPath] of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

/**
 * Session data held in memory and mirrored to IndexedDB (same origin, on this device only).
 * If IndexedDB is unavailable it silently keeps working in memory. Nothing is sent anywhere.
 */
export class SessionStore {
  events: EvidenceEvent[] = [];
  timeline: TimelinePoint[] = [];
  meta: SessionMeta | null = null;
  persistent = false;
  private db: IDBDatabase | null = null;
  private auditLog = new AuditLog();
  private pendingTimeline: TimelinePoint[] = [];

  /** Open the database and load any session left from before a reload. */
  async open(): Promise<void> {
    if (this.db) return;
    this.db = await openDb();
    this.persistent = this.db !== null;
    if (!this.db) return;
    const db = this.db;
    const read = <T>(name: string) =>
      new Promise<T[]>((resolve) => {
        const req = db.transaction(name, 'readonly').objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result as T[]);
        req.onerror = () => resolve([]);
      });
    this.events = (await read<EvidenceEvent>('events')).sort((a, b) => a.tMs - b.tMs);
    this.timeline = (await read<TimelinePoint>('timeline')).sort((a, b) => a.tMs - b.tMs);
    this.meta = (await read<SessionMeta>('meta'))[0] ?? null;
    this.auditLog.load(await read<AuditEntry>('audit'));
  }

  /** The audit log: what happened in this session, in order. Kept with the session and removed by wipe. */
  get audit(): AuditEntry[] {
    return this.auditLog.entries;
  }

  /**
   * Append an audit entry. The write to IndexedDB is not awaited, so this is safe to call from the frame loop. If the
   * log is over its cap, the oldest entries that are not alerts are removed from storage too.
   */
  logAudit(kind: AuditKind, text: string, at: number = Date.now()): AuditEntry {
    const { entry, dropped } = this.auditLog.add(kind, text, at);
    void this.put('audit', entry);
    for (const d of dropped) void this.remove('audit', d.seq);
    return entry;
  }

  /**
   * Read the events and the audit log back from IndexedDB, as they are stored now. This is what the re-check compares
   * with the record. Without IndexedDB it falls back to the data in memory, and says so.
   */
  async readPersisted(): Promise<{ events: EvidenceEvent[]; audit: AuditEntry[]; fromDb: boolean }> {
    const db = this.db;
    if (!db) return { events: [...this.events], audit: [...this.auditLog.entries], fromDb: false };
    const read = <T>(name: string) =>
      new Promise<T[]>((resolve, reject) => {
        const req = db.transaction(name, 'readonly').objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result as T[]);
        req.onerror = () => reject(req.error);
      });
    const events = (await read<EvidenceEvent>('events')).sort((a, b) => a.tMs - b.tMs);
    const audit = (await read<AuditEntry>('audit')).sort((a, b) => a.seq - b.seq);
    return { events, audit, fromDb: true };
  }

  hasData(): boolean {
    return this.meta !== null || this.events.length > 0 || this.timeline.length > 0;
  }

  async setMeta(meta: SessionMeta): Promise<void> {
    this.meta = meta;
    await this.put('meta', meta);
  }

  noteDegraded(label: string): void {
    if (!this.meta || this.meta.degraded.includes(label)) return;
    this.meta = { ...this.meta, degraded: [...this.meta.degraded, label] };
    void this.put('meta', this.meta);
  }

  async addEvent(ev: EvidenceEvent): Promise<void> {
    this.events.push(ev);
    const drop = imagesToDrop(
      this.events.map((e) => ({ id: e.id, tMs: e.tMs, confidence: e.confidence, hasImage: e.image !== null })),
      MAX_STORED_IMAGES,
    );
    for (const id of drop) {
      const e = this.events.find((x) => x.id === id);
      if (e) {
        e.image = null;
        e.imageSize = null;
        await this.put('events', e);
        this.logAudit('evidence_dropped', `Photo for ${e.id} dropped by the ${MAX_STORED_IMAGES}-image cap. Its details are kept.`);
      }
    }
    await this.put('events', ev);
    this.logAudit('evidence_stored', `Evidence stored for ${ev.id} (${ev.image ? 'photo' : 'no photo'}).`);
  }

  addTimelinePoint(p: TimelinePoint): void {
    this.timeline.push(p);
    if (this.timeline.length > MAX_TIMELINE_POINTS) this.timeline.shift();
    this.pendingTimeline.push(p);
    if (this.meta) this.meta = { ...this.meta, durationMs: Math.max(this.meta.durationMs, p.tMs) };
    if (this.pendingTimeline.length >= FLUSH_EVERY) void this.flush();
  }

  async flush(): Promise<void> {
    if (!this.db) return;
    const batch = this.pendingTimeline;
    this.pendingTimeline = [];
    try {
      const tx = this.db.transaction(['timeline', 'meta'], 'readwrite');
      batch.forEach((p) => tx.objectStore('timeline').put(p));
      if (this.meta) tx.objectStore('meta').put(this.meta);
      await done(tx);
    } catch {
      /* keep running in memory */
    }
  }

  /** Remove everything from memory and from IndexedDB. */
  async wipe(): Promise<void> {
    this.events = [];
    this.timeline = [];
    this.meta = null;
    this.pendingTimeline = [];
    this.auditLog.clear();
    if (!this.db) return;
    try {
      const tx = this.db.transaction(['events', 'timeline', 'meta', 'audit'], 'readwrite');
      tx.objectStore('events').clear();
      tx.objectStore('timeline').clear();
      tx.objectStore('meta').clear();
      tx.objectStore('audit').clear();
      await done(tx);
    } catch {
      /* nothing else to clear */
    }
  }

  private async remove(name: 'audit', key: number): Promise<void> {
    if (!this.db) return;
    try {
      const tx = this.db.transaction(name, 'readwrite');
      tx.objectStore(name).delete(key);
      await done(tx);
    } catch {
      /* keep running in memory */
    }
  }

  private async put(name: 'events' | 'meta' | 'audit', value: unknown): Promise<void> {
    if (!this.db) return;
    try {
      const tx = this.db.transaction(name, 'readwrite');
      tx.objectStore(name).put(value);
      await done(tx);
    } catch {
      /* keep running in memory */
    }
  }
}
