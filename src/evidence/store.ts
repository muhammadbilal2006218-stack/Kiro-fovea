import type { Baseline } from '../detectors/types';
import type { Incident, ReviewState } from '../monitoring/types';
import { AuditLog, type AuditEntry, type AuditKind } from './auditLog';
import { imagesToDrop, MAX_STORED_IMAGES, MAX_TIMELINE_POINTS } from './cap';
import { MAX_GAZE_POINTS, type GazePoint } from './gazeLog';
import type { StripFrame } from './strip';
import type { EvidenceEvent, SessionMeta, TimelinePoint } from './types';

const DB_NAME = 'fovea-session';
// Version 4 adds the audit store after version 3 introduced gaze and incidents.
const DB_VERSION = 4;
const FLUSH_EVERY = 15;
const GAZE_FLUSH_EVERY = 100;
const STORES: Array<[string, string]> = [
  ['events', 'id'],
  ['timeline', 'tMs'],
  ['meta', 'key'],
  ['gaze', 'tMs'],
  ['incidents', 'id'],
  ['audit', 'seq'],
];

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        // Older versions lacked the "gaze" and "incidents" stores. Create only what is missing so older sessions survive.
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

function doneStrict(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction was aborted'));
  });
}

/**
 * Session data held in memory and mirrored to IndexedDB (same origin, on this device only).
 * If IndexedDB is unavailable it silently keeps working in memory. Nothing is sent anywhere.
 */
export class SessionStore {
  events: EvidenceEvent[] = [];
  timeline: TimelinePoint[] = [];
  /** Gaze angles, about 5 per second, for the gaze summary page. */
  gaze: GazePoint[] = [];
  /** Interview monitoring incidents (out of frame, possible phone use, camera issues), oldest first. */
  incidents: Incident[] = [];
  meta: SessionMeta | null = null;
  persistent = false;
  private db: IDBDatabase | null = null;
  private auditLog = new AuditLog();
  private pendingTimeline: TimelinePoint[] = [];
  private pendingGaze: GazePoint[] = [];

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
    this.gaze = (await read<GazePoint>('gaze')).sort((a, b) => a.tMs - b.tMs);
    this.incidents = (await read<Incident>('incidents')).sort((a, b) => a.startMs - b.startMs);
    this.meta = (await read<SessionMeta>('meta'))[0] ?? null;
    this.auditLog.load(await read<AuditEntry>('audit'));
  }

  /** The append-only audit entries stored with this session. */
  get audit(): AuditEntry[] {
    return this.auditLog.entries;
  }

  /** Append an audit entry and mirror it to IndexedDB without blocking the live loop. */
  logAudit(kind: AuditKind, text: string, at: number = Date.now()): AuditEntry {
    const { entry, dropped } = this.auditLog.add(kind, text, at);
    void this.put('audit', entry);
    for (const old of dropped) void this.remove('audit', old.seq);
    return entry;
  }

  /** Read the stored event and audit records for a later evidence check. */
  async readPersisted(): Promise<{ events: EvidenceEvent[]; audit: AuditEntry[]; fromDb: boolean }> {
    if (!this.db) return { events: [...this.events], audit: [...this.audit], fromDb: false };
    const read = <T>(name: string) =>
      new Promise<T[]>((resolve, reject) => {
        const req = this.db!.transaction(name, 'readonly').objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result as T[]);
        req.onerror = () => reject(req.error);
      });
    return {
      events: (await read<EvidenceEvent>('events')).sort((a, b) => a.tMs - b.tMs),
      audit: (await read<AuditEntry>('audit')).sort((a, b) => a.seq - b.seq),
      fromDb: true,
    };
  }

  hasData(): boolean {
    return this.meta !== null || this.events.length > 0 || this.timeline.length > 0 || this.incidents.length > 0;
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
      this.events.map((e) => {
        const imageCount = (e.image ? 1 : 0) + (e.eyeImage ? 1 : 0);
        return { id: e.id, tMs: e.tMs, confidence: e.confidence, hasImage: imageCount > 0, imageCount };
      }),
      MAX_STORED_IMAGES,
    );
    for (const id of drop) {
      const e = this.events.find((x) => x.id === id);
      if (e) {
        // Images, eye close-up and strip go together. The metadata stays.
        e.image = null;
        e.imageSize = null;
        e.eyeImage = null;
        e.eyeImageSize = null;
        e.strip = null;
        await this.put('events', e);
        this.logAudit('evidence_dropped', `Photo for ${e.id} dropped by the ${MAX_STORED_IMAGES}-image cap. Its details are kept.`);
      }
    }
    await this.put('events', ev);
    this.logAudit('evidence_stored', `Evidence stored for ${ev.id} (${ev.image ? 'photo' : 'no photo'}).`);
  }

  /**
   * Add an incident. snapshotMax is how many small snapshots to keep: when there are more, the oldest lose their
   * picture and keep their record.
   */
  async addIncident(incident: Incident, snapshotMax = 10): Promise<void> {
    this.incidents.push(incident);
    this.incidents.sort((a, b) => a.startMs - b.startMs);
    await this.put('incidents', incident);
    await this.trimSnapshots(snapshotMax);
  }

  /** Close an open incident: set its end, duration and final wording. The snapshot and the review mark are kept. */
  async closeIncident(id: string, patch: Pick<Incident, 'endMs' | 'durationMs' | 'reason'>): Promise<void> {
    const inc = this.incidents.find((i) => i.id === id);
    if (!inc) return;
    Object.assign(inc, patch);
    await this.put('incidents', inc);
  }

  /** Attach a snapshot taken a moment after the incident opened. Ignored if the incident is gone. */
  async attachSnapshot(id: string, blob: Blob, size: [number, number], snapshotMax = 10): Promise<void> {
    const inc = this.incidents.find((i) => i.id === id);
    if (!inc) return;
    inc.snapshot = blob;
    inc.snapshotSize = size;
    await this.put('incidents', inc);
    await this.trimSnapshots(snapshotMax);
  }

  /** The reviewer's mark on an incident. 
one clears it. */
  async markReviewed(id: string, state: ReviewState, atMs: number): Promise<void> {
    const inc = this.incidents.find((i) => i.id === id);
    if (!inc) return;
    inc.reviewed = state;
    if (state === 'none') delete inc.reviewedAtMs;
    else inc.reviewedAtMs = atMs;
    await this.put('incidents', inc);
  }

  private async trimSnapshots(max: number): Promise<void> {
    const withPicture = this.incidents.filter((i) => i.snapshot);
    const excess = withPicture.length - Math.max(0, max);
    for (const inc of withPicture.slice(0, Math.max(0, excess))) {
      inc.snapshot = null;
      inc.snapshotSize = null;
      await this.put('incidents', inc);
    }
  }

  /** Add an "after" crop to an event that is still holding its images. Ignored if it was wiped or dropped. */
  async attachStripFrame(id: string, frame: StripFrame): Promise<void> {
    const ev = this.events.find((e) => e.id === id);
    if (!ev || ev.strip === null || ev.strip === undefined) return;
    ev.strip = [...ev.strip, frame].sort((a, b) => a.offsetMs - b.offsetMs);
    await this.put('events', ev);
  }

  /** Remember the calibration baseline for the gaze summary. Only writes when it changes. */
  noteBaseline(baseline: Baseline): void {
    if (!this.meta || this.meta.baseline === baseline) return;
    this.meta = { ...this.meta, baseline };
    void this.put('meta', this.meta);
  }

  addGazePoint(p: GazePoint): void {
    this.gaze.push(p);
    if (this.gaze.length > MAX_GAZE_POINTS) this.gaze.shift();
    this.pendingGaze.push(p);
    if (this.pendingGaze.length >= GAZE_FLUSH_EVERY) void this.flush();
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
    const gazeBatch = this.pendingGaze;
    this.pendingTimeline = [];
    this.pendingGaze = [];
    try {
      const tx = this.db.transaction(['timeline', 'gaze', 'meta'], 'readwrite');
      batch.forEach((p) => tx.objectStore('timeline').put(p));
      gazeBatch.forEach((p) => tx.objectStore('gaze').put(p));
      if (this.meta) tx.objectStore('meta').put(this.meta);
      await done(tx);
    } catch {
      /* keep running in memory */
    }
  }

  /** Remove everything from IndexedDB first, then clear memory only after persistent deletion succeeds. */
  async wipe(): Promise<void> {
    if (this.db) {
      const tx = this.db.transaction(['events', 'timeline', 'gaze', 'meta', 'incidents', 'audit'], 'readwrite');
      tx.objectStore('events').clear();
      tx.objectStore('incidents').clear();
      tx.objectStore('audit').clear();
      tx.objectStore('timeline').clear();
      tx.objectStore('gaze').clear();
      tx.objectStore('meta').clear();
      await doneStrict(tx);
    }
    this.events = [];
    this.timeline = [];
    this.gaze = [];
    this.incidents = [];
    this.meta = null;
    this.pendingTimeline = [];
    this.pendingGaze = [];
    this.auditLog.clear();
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

  private async put(name: 'events' | 'meta' | 'incidents' | 'audit', value: unknown): Promise<void> {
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
