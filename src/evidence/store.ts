import { imagesToDrop, MAX_STORED_IMAGES, MAX_TIMELINE_POINTS } from './cap';
import type { EvidenceEvent, SessionMeta, TimelinePoint } from './types';

const DB_NAME = 'fovea-session';
const FLUSH_EVERY = 15;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('events', { keyPath: 'id' });
        db.createObjectStore('timeline', { keyPath: 'tMs' });
        db.createObjectStore('meta', { keyPath: 'key' });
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
      }
    }
    await this.put('events', ev);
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
    if (!this.db) return;
    try {
      const tx = this.db.transaction(['events', 'timeline', 'meta'], 'readwrite');
      tx.objectStore('events').clear();
      tx.objectStore('timeline').clear();
      tx.objectStore('meta').clear();
      await done(tx);
    } catch {
      /* nothing else to clear */
    }
  }

  private async put(name: 'events' | 'meta', value: unknown): Promise<void> {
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
