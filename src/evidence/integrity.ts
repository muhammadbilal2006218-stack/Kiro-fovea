// A light integrity record for a session. It makes later edits to the stored events or images noticeable. It is NOT
// a signature, it is not proof of authenticity, and it is not a legal chain of custody. It is generated on this
// device from this device's data, so anyone with access to the device could regenerate it.
//
// The hashing is SHA-256 from the browser's Web Crypto (no library). The digest function is passed in, so the logic
// is the same in tests and in the browser, and so the "hash unavailable" fallback can be tested.
import { summarizeAudit, type AuditEntry, type AuditKind } from './auditLog';
import type { EvidenceEvent } from './types';

export const HASH_UNAVAILABLE_TEXT = 'hash unavailable in this browser';

/** The wording for the PDF integrity page. It is hedged on purpose and must not be softened or strengthened. */
export const INTEGRITY_HEDGE =
  'This page lets a reviewer notice if stored events or images were changed after the session. It is generated on this device and is not signed. Anyone with access to this device could regenerate it. It is not proof of authenticity or of what the subject did.';
export const INTEGRITY_NOT_SIGNATURE = 'It is not a digital signature and not a legal chain of custody.';
export const CHECK_LATER_TEXT = 'To check a report later, hash the PDF and compare.';
export const RECHECK_SCOPE_TEXT = "This only compares this device's data with this device's record.";
export const PDF_HASH_NOTE = "A PDF cannot contain its own hash, so the report's SHA-256 is shown on screen and in the audit file, not in the PDF.";

// ---------------------------------------------------------------------------------------------------------------
// Hashing

/** SHA-256 of some bytes. In the browser this is `crypto.subtle.digest`. */
export type DigestFn = (data: Uint8Array) => Promise<ArrayBuffer | Uint8Array>;

/** The browser's SHA-256, or null where Web Crypto is missing (for example a page served over plain http). */
export function getDigest(): DigestFn | null {
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  return (data) => subtle.digest('SHA-256', data as BufferSource);
}

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (const b of u) out += b.toString(16).padStart(2, '0');
  return out;
}

/** SHA-256 as 64 hex characters, or null if there is no digest function or it fails. Never throws. */
export async function sha256Hex(input: string | Uint8Array, digest: DigestFn | null): Promise<string | null> {
  if (!digest) return null;
  try {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    return toHex(await digest(bytes));
  } catch {
    return null;
  }
}

/** "1a2b3c4d...9f8e7d6c": the first and last 8 characters, for the chain list on the integrity page. */
export function linkEnds(hash: string): string {
  return `${hash.slice(0, 8)}...${hash.slice(-8)}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Canonical JSON

/**
 * JSON with sorted keys and no whitespace, so the same data always gives the same text. Keys whose value is
 * undefined are left out (as JSON.stringify does) and a number that is not finite becomes null. It throws for
 * anything that is not plain data (a Blob, a Date, a function), so such a value can never be hashed by accident
 * as an empty object.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'number':
      return Number.isFinite(value) ? JSON.stringify(value) : 'null';
    case 'boolean':
      return value ? 'true' : 'false';
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) throw new TypeError('canonicalJson: not a plain object');
      const o = value as Record<string, unknown>;
      const keys = Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
    }
    default:
      throw new TypeError(`canonicalJson: cannot hash a ${typeof value}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Events and the hash chain

interface StripLike {
  blob: Blob;
  offsetMs: number;
  slot: string;
  width: number;
  height: number;
}

/**
 * An evidence event as the integrity code sees it. The eye close-up and the strip are optional: this version
 * stores only the annotated photo, and a version that also stores the others is hashed the same way.
 */
export type EventForIntegrity = EvidenceEvent & {
  eyeImage?: Blob | null;
  eyeImageSize?: [number, number] | null;
  strip?: StripLike[] | null;
};

const BLOB_KEYS = new Set(['image', 'eyeImage', 'strip']);

/** The event without its image data: every other field, as plain data. */
export function eventMetadata(e: EventForIntegrity): Record<string, unknown> {
  return Object.fromEntries(Object.entries(e).filter(([k]) => !BLOB_KEYS.has(k)));
}

export interface EventImageHashes {
  /** SHA-256 of the annotated photo, or null if the event has none (dropped by the cap, or not captured). */
  photo: string | null;
  eyeCloseup: string | null;
  strip: Array<{ offsetMs: number; slot: string; width: number; height: number; sha256: string | null }>;
}

async function hashBlob(b: Blob | null | undefined, digest: DigestFn): Promise<string | null> {
  if (!b) return null;
  return toHex(await digest(new Uint8Array(await b.arrayBuffer())));
}

/** Hash each stored image of an event. Throws if the digest fails, so the caller can fall back. */
export async function hashEventImages(e: EventForIntegrity, digest: DigestFn): Promise<EventImageHashes> {
  const strip: EventImageHashes['strip'] = [];
  for (const f of e.strip ?? []) {
    strip.push({ offsetMs: f.offsetMs, slot: f.slot, width: f.width, height: f.height, sha256: await hashBlob(f.blob, digest) });
  }
  return { photo: await hashBlob(e.image, digest), eyeCloseup: await hashBlob(e.eyeImage, digest), strip };
}

/** Time order, and the id to break a tie, so the order is the same everywhere. */
export function sortEvents<T extends { tMs: number; id: string }>(events: T[]): T[] {
  return [...events].sort((a, b) => a.tMs - b.tMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface ChainLink {
  /** 1 for the first event. */
  index: number;
  eventId: string;
  hash: string;
}

/**
 * The hash chain over the events in time order. It starts from the case ID: the first link is
 * SHA-256(caseId + canonical JSON of the event and its image hashes), and each later link is
 * SHA-256(previous link + canonical JSON of the next event and its image hashes). Changing one event or one image
 * changes that link and every link after it.
 */
export async function buildChain(
  caseId: string,
  events: EventForIntegrity[],
  digest: DigestFn,
): Promise<{ links: ChainLink[]; images: Record<string, EventImageHashes> }> {
  const links: ChainLink[] = [];
  const images: Record<string, EventImageHashes> = {};
  let prev = caseId;
  for (const [i, e] of sortEvents(events).entries()) {
    const img = await hashEventImages(e, digest);
    images[e.id] = img;
    const hash = await sha256Hex(prev + canonicalJson({ event: eventMetadata(e), images: img }), digest);
    if (!hash) throw new Error('digest failed');
    links.push({ index: i + 1, eventId: e.id, hash });
    prev = hash;
  }
  return { links, images };
}

/** SHA-256 of the audit entries (in sequence order). */
export async function hashAudit(entries: AuditEntry[], digest: DigestFn | null): Promise<string | null> {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq).map((e) => ({ seq: e.seq, at: e.at, kind: e.kind, text: e.text }));
  return sha256Hex(canonicalJson(ordered), digest);
}

// ---------------------------------------------------------------------------------------------------------------
// The session record

export interface SessionRecord {
  /** The case ID. */
  sessionId: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  source: string;
  simulated: boolean;
  /** "SIMULATED" for a demo, so the label travels with the record. */
  label: 'SIMULATED' | null;
  calibration: {
    status: 'completed' | 'not_completed' | 'recalibrated';
    completions: number;
    recalibrations: number;
    baselineBlinkRatePerMin: number | null;
    baselineEyeContactRatio: number | null;
  };
  events: { total: number; byType: { AI_DETECTED: number; FALSE: number } };
  evidence: {
    photos: number;
    eyeCloseups: number;
    stripFrames: number;
    /** Events with no photo: dropped by the cap, or never captured. */
    photosMissing: number;
    /** Counted from the audit log. */
    droppedByCap: number;
    imageCap: number;
  };
  reportGeneratedAt: string;
  configuration: {
    speechAnalysis: 'on' | 'off' | 'unknown';
    appVersion: string;
    /** A copy of the fusion configuration (weights and thresholds) in use when the report was made. */
    fusion: unknown;
  };
  degraded: string[];
  audit: {
    entries: number;
    lastSeq: number;
    hash: string | null;
    byKind: Partial<Record<AuditKind, number>>;
    first: AuditEntry | null;
    last: AuditEntry | null;
  };
}

export interface IntegrityInput {
  caseId: string;
  events: EventForIntegrity[];
  audit: AuditEntry[];
  startedAt: number;
  endedAt: number;
  generatedAt: number;
  durationMs: number;
  source: string;
  simulated: boolean;
  speechAnalysis: 'on' | 'off' | 'unknown';
  baselineBlinkRatePerMin: number | null;
  baselineEyeContactRatio: number | null;
  appVersion: string;
  /** The fusion configuration. Copied, so a later change does not alter the record. */
  config: object;
  degraded: string[];
  imageCap: number;
}

const iso = (ms: number): string => {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? 'unknown' : d.toISOString();
};

/** The session record as plain data. `auditHash` is null when hashing is not available. */
export function buildRecord(input: IntegrityInput, auditHash: string | null): SessionRecord {
  const audit = summarizeAudit(input.audit);
  const completions = audit.byKind.calibration_finished ?? 0;
  const events = input.events;
  return {
    sessionId: input.caseId,
    startedAt: iso(input.startedAt),
    endedAt: iso(input.endedAt),
    durationMs: Math.max(0, Math.round(input.durationMs)),
    source: input.source,
    simulated: input.simulated,
    label: input.simulated ? 'SIMULATED' : null,
    calibration: {
      status: completions === 0 ? 'not_completed' : completions === 1 ? 'completed' : 'recalibrated',
      completions,
      recalibrations: Math.max(0, completions - 1),
      baselineBlinkRatePerMin: input.baselineBlinkRatePerMin,
      baselineEyeContactRatio: input.baselineEyeContactRatio,
    },
    events: {
      total: events.length,
      byType: { AI_DETECTED: events.filter((e) => e.type === 'AI_DETECTED').length, FALSE: events.filter((e) => e.type === 'FALSE').length },
    },
    evidence: {
      photos: events.filter((e) => e.image).length,
      eyeCloseups: events.filter((e) => e.eyeImage).length,
      stripFrames: events.reduce((n, e) => n + (e.strip?.length ?? 0), 0),
      photosMissing: events.filter((e) => !e.image).length,
      droppedByCap: audit.byKind.evidence_dropped ?? 0,
      imageCap: input.imageCap,
    },
    reportGeneratedAt: iso(input.generatedAt),
    configuration: {
      speechAnalysis: input.speechAnalysis,
      appVersion: input.appVersion,
      fusion: JSON.parse(JSON.stringify(input.config)) as unknown,
    },
    degraded: [...input.degraded],
    audit: {
      entries: audit.total,
      lastSeq: audit.last?.seq ?? 0,
      hash: auditHash,
      byKind: audit.byKind,
      first: audit.first ? { ...audit.first } : null,
      last: audit.last ? { ...audit.last } : null,
    },
  };
}

export interface IntegrityBundle {
  /** False when Web Crypto was missing or failed. The record is still complete, but has no hashes. */
  hashAvailable: boolean;
  record: SessionRecord;
  chain: ChainLink[];
  /** Image hashes by event id. */
  images: Record<string, EventImageHashes>;
  /** The last value of the chain, after the record is added. Null when hashing is not available. */
  sessionRecordHash: string | null;
}

/** The record with no hashes at all, for when hashing is not available. */
export function unhashedIntegrity(input: IntegrityInput): IntegrityBundle {
  return { hashAvailable: false, record: buildRecord(input, null), chain: [], images: {}, sessionRecordHash: null };
}

/**
 * Hash the images, build the chain, and then the session record hash, which is
 * SHA-256(last chain link + canonical JSON of the record). With no events the last link is the case ID. If there is
 * no digest function, or it fails at any point, the result is the record without hashes and the app carries on.
 */
export async function buildIntegrity(input: IntegrityInput, digest: DigestFn | null): Promise<IntegrityBundle> {
  if (!digest) return unhashedIntegrity(input);
  try {
    const { links, images } = await buildChain(input.caseId, input.events, digest);
    const auditHash = await hashAudit(input.audit, digest);
    if (!auditHash) throw new Error('digest failed');
    const record = buildRecord(input, auditHash);
    const last = links.length > 0 ? links[links.length - 1].hash : input.caseId;
    const sessionRecordHash = await sha256Hex(last + canonicalJson(record), digest);
    if (!sessionRecordHash) throw new Error('digest failed');
    return { hashAvailable: true, record, chain: links, images, sessionRecordHash };
  } catch {
    return unhashedIntegrity(input);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Re-check

export type RecheckResult =
  | { status: 'matches'; message: string }
  | { status: 'differs'; where: 'event' | 'audit'; /** 1 for the first event. */ eventIndex: number | null; message: string }
  | { status: 'unavailable'; message: string };

/**
 * Recompute the chain from the stored events and compare it with the record made when the report was built.
 * Audit entries added after the report (previewing and downloading it) are allowed: only the entries that existed
 * when the record was made are compared. It compares this device's data with this device's record. Nothing more.
 */
export async function verifyRecord(
  bundle: IntegrityBundle,
  persisted: { events: EventForIntegrity[]; audit: AuditEntry[] },
  digest: DigestFn | null,
): Promise<RecheckResult> {
  if (!bundle.hashAvailable || !digest) {
    return { status: 'unavailable', message: `Cannot re-check: ${HASH_UNAVAILABLE_TEXT}.` };
  }
  const differsAt = (n: number): RecheckResult => ({
    status: 'differs',
    where: 'event',
    eventIndex: n,
    message: `The stored data differs from the record at event ${n}.`,
  });
  try {
    const { links } = await buildChain(bundle.record.sessionId, persisted.events, digest);
    const shared = Math.min(links.length, bundle.chain.length);
    for (let i = 0; i < shared; i++) if (links[i].hash !== bundle.chain[i].hash) return differsAt(i + 1);
    if (links.length !== bundle.chain.length) return differsAt(shared + 1);

    const rec = bundle.record.audit;
    const prefix = persisted.audit.filter((e) => e.seq <= rec.lastSeq);
    if (prefix.length !== rec.entries || (await hashAudit(prefix, digest)) !== rec.hash) {
      return { status: 'differs', where: 'audit', eventIndex: null, message: 'The stored audit log differs from the record.' };
    }
    return { status: 'matches', message: 'The stored data matches the record.' };
  } catch {
    return { status: 'unavailable', message: 'Could not recompute the hashes from the stored data.' };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The audit file (sidecar) and captions

export interface AuditSidecar {
  format: 'fovea-audit-file';
  version: 1;
  hashAlgorithm: 'SHA-256';
  hashAvailable: boolean;
  caseId: string;
  sessionRecordHash: string | null;
  pdfFilename: string;
  pdfSha256: string | null;
  generatedAt: string;
  chain: ChainLink[];
  note: string;
}

export function buildSidecar(bundle: IntegrityBundle, pdf: { filename: string; sha256: string | null }, generatedAt: number): AuditSidecar {
  return {
    format: 'fovea-audit-file',
    version: 1,
    hashAlgorithm: 'SHA-256',
    hashAvailable: bundle.hashAvailable,
    caseId: bundle.record.sessionId,
    sessionRecordHash: bundle.sessionRecordHash,
    pdfFilename: pdf.filename,
    pdfSha256: pdf.sha256,
    generatedAt: iso(generatedAt),
    chain: bundle.chain,
    note: `${CHECK_LATER_TEXT} This file was generated on this device and is not signed.`,
  };
}

export const sidecarText = (s: AuditSidecar): string => JSON.stringify(s, null, 2);
export const sidecarFilename = (caseId: string): string => `fovea-${caseId}-audit.json`;

/** The caption under an event photo in the PDF: "img sha256: 1a2b3c4d5e6f". */
export function imageCaption(bundle: IntegrityBundle, eventId: string): string {
  if (!bundle.hashAvailable) return `img sha256: ${HASH_UNAVAILABLE_TEXT}`;
  const h = bundle.images[eventId];
  if (!h || !h.photo) return 'img sha256: no photo stored for this event';
  const parts = [`img sha256: ${h.photo.slice(0, 12)}`];
  if (h.eyeCloseup) parts.push(`eye sha256: ${h.eyeCloseup.slice(0, 12)}`);
  return parts.join('  ');
}

/** "path=value" for every number and boolean in the configuration, for the integrity page. */
export function describeConfig(config: unknown, prefix = ''): string[] {
  if (typeof config === 'number' || typeof config === 'boolean') return [`${prefix}=${String(config)}`];
  if (config === null || typeof config !== 'object') return [];
  return Object.entries(config as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap(([k, v]) => describeConfig(v, prefix ? `${prefix}.${k}` : k));
}
