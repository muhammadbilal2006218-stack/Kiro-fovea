import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { AuditLog, type AuditEntry, type AuditKind } from './auditLog';
import {
  buildChain,
  buildIntegrity,
  buildRecord,
  buildSidecar,
  canonicalJson,
  describeConfig,
  eventMetadata,
  getDigest,
  HASH_UNAVAILABLE_TEXT,
  hashAudit,
  hashEventImages,
  imageCaption,
  linkEnds,
  sha256Hex,
  sidecarFilename,
  sidecarText,
  sortEvents,
  toHex,
  unhashedIntegrity,
  verifyRecord,
  type EventForIntegrity,
  type IntegrityInput,
} from './integrity';
import { failingDigest, sha256Bytes, testDigest } from './integrity.fixtures';
import type { EvidenceEvent } from './types';

const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (s: string) => toHex(sha256Bytes(utf8(s)));

function ev(id: string, tMs: number, opts: { confidence?: number; photo?: string | null; transcript?: string } = {}): EvidenceEvent {
  return {
    id,
    type: 'AI_DETECTED',
    tMs,
    confidence: opts.confidence ?? 80,
    signals: { ...ZERO_SIGNALS, rhythm: 1 },
    contributions: { ...emptyContributions(), reading: 40 },
    transcript: opts.transcript ?? 'hello',
    contradiction: null,
    manual: false,
    explanation: ['reason'],
    image: opts.photo === null ? null : new Blob([opts.photo ?? `photo-${id}`], { type: 'image/jpeg' }),
    imageSize: opts.photo === null ? null : [640, 480],
  };
}

function auditOf(...kinds: AuditKind[]): AuditEntry[] {
  const log = new AuditLog();
  kinds.forEach((k, i) => log.add(k, `${k} text`, 1_000_000 + i * 1000));
  return [...log.entries];
}

const THREE = [ev('ev-1', 1000), ev('ev-2', 2000), ev('ev-3', 3000)];

function input(over: Partial<IntegrityInput> = {}): IntegrityInput {
  return {
    caseId: 'FOV-20250101-ABC123',
    events: THREE,
    audit: auditOf('session_started', 'calibration_finished', 'alert', 'evidence_stored'),
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    endedAt: Date.UTC(2025, 0, 1, 12, 1, 0),
    generatedAt: Date.UTC(2025, 0, 1, 12, 1, 1),
    durationMs: 60000,
    source: 'Local webcam',
    simulated: false,
    speechAnalysis: 'off',
    baselineBlinkRatePerMin: 14.2,
    baselineEyeContactRatio: 0.91,
    appVersion: '1.2.3',
    config: { alert: { threshold: 75, cooldownMs: 10000 }, weights: { reading: 0.85, darting: 0.6 } },
    degraded: [],
    imageCap: 50,
    ...over,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the SHA-256 used by the tests', () => {
  it('gives the standard answers', () => {
    expect(hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  const hasSubtle = typeof globalThis.crypto?.subtle?.digest === 'function';
  it.skipIf(!hasSubtle)('agrees with the real Web Crypto at every padding boundary', async () => {
    for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 255);
      const real = toHex(await globalThis.crypto.subtle.digest('SHA-256', bytes));
      expect(toHex(sha256Bytes(bytes))).toBe(real);
    }
  });
});

describe('hashing helpers', () => {
  it('turns bytes into lower-case hex, from bytes or a buffer', () => {
    expect(toHex(new Uint8Array([0, 15, 255]))).toBe('000fff');
    expect(toHex(new Uint8Array([1, 2]).buffer)).toBe('0102');
  });

  it('hashes a string as UTF-8 and bytes as they are', async () => {
    expect(await sha256Hex('abc', testDigest)).toBe(hex('abc'));
    expect(await sha256Hex(utf8('abc'), testDigest)).toBe(hex('abc'));
    expect(await sha256Hex('é', testDigest)).toBe(hex('é'));
  });

  it('gives null, and never throws, with no digest function or a failing one', async () => {
    expect(await sha256Hex('abc', null)).toBeNull();
    expect(await sha256Hex('abc', failingDigest)).toBeNull();
  });

  it('shows the first and last 8 characters of a link', () => {
    expect(linkEnds('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')).toBe('01234567...89abcdef');
  });

  it('finds no digest function where Web Crypto is missing', () => {
    vi.stubGlobal('crypto', undefined);
    expect(getDigest()).toBeNull();
    vi.stubGlobal('crypto', {});
    expect(getDigest()).toBeNull();
    vi.stubGlobal('crypto', { subtle: {} });
    expect(getDigest()).toBeNull();
  });

  it('wraps subtle.digest with SHA-256', async () => {
    const calls: string[] = [];
    vi.stubGlobal('crypto', {
      subtle: {
        digest: async (alg: string) => {
          calls.push(alg);
          return new Uint8Array([1, 2, 3]).buffer;
        },
      },
    });
    const d = getDigest();
    expect(d).not.toBeNull();
    expect(toHex(await d!(new Uint8Array([9])))).toBe('010203');
    expect(calls).toEqual(['SHA-256']);
  });
});

describe('canonicalJson', () => {
  it('sorts keys at every level and uses no whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, 2], c: 'x' } })).toBe('{"a":{"c":"x","d":[1,2]},"b":1}');
  });

  it('gives the same hash whatever order the keys were added in', async () => {
    const a = { id: 'ev-1', confidence: 80, signals: { rhythm: 1, fixation: 0.5 }, tags: ['x', 'y'] };
    const b = { tags: ['x', 'y'], signals: { fixation: 0.5, rhythm: 1 }, confidence: 80, id: 'ev-1' };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(await sha256Hex(canonicalJson(a), testDigest)).toBe(await sha256Hex(canonicalJson(b), testDigest));
  });

  it('gives a different hash when any value changes', async () => {
    const base = await sha256Hex(canonicalJson({ id: 'ev-1', confidence: 80, note: 'a' }), testDigest);
    for (const changed of [{ id: 'ev-2', confidence: 80, note: 'a' }, { id: 'ev-1', confidence: 80.1, note: 'a' }, { id: 'ev-1', confidence: 80, note: 'b' }, { id: 'ev-1', confidence: 80, note: 'a', extra: 0 }]) {
      expect(await sha256Hex(canonicalJson(changed), testDigest)).not.toBe(base);
    }
  });

  it('keeps the order of an array, because order is data', () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });

  it('leaves out undefined fields, as JSON does, and turns a number that is not finite into null', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalJson({ a: Number.NaN, b: Number.POSITIVE_INFINITY })).toBe('{"a":null,"b":null}');
    expect(canonicalJson([undefined])).toBe('[null]');
    expect(canonicalJson(-0)).toBe('0');
  });

  it('writes strings, booleans and null the JSON way', () => {
    expect(canonicalJson('he said "hi"\n')).toBe('"he said \\"hi\\"\\n"');
    expect(canonicalJson(true)).toBe('true');
    expect(canonicalJson(null)).toBe('null');
  });

  it('refuses anything that is not plain data, so a Blob can never hash as an empty object', () => {
    expect(() => canonicalJson({ image: new Blob(['x']) })).toThrow(TypeError);
    expect(() => canonicalJson(new Date())).toThrow(TypeError);
    expect(() => canonicalJson(() => 1)).toThrow(TypeError);
    expect(() => canonicalJson(10n)).toThrow(TypeError);
    expect(() => canonicalJson(new Map())).toThrow(TypeError);
  });
});

describe('events and their images', () => {
  it('leaves the image data out of the metadata and keeps the rest', () => {
    const m = eventMetadata(ev('ev-1', 1000));
    expect(Object.keys(m)).not.toContain('image');
    expect(m).toMatchObject({ id: 'ev-1', tMs: 1000, confidence: 80, imageSize: [640, 480] });
    expect(() => canonicalJson(m)).not.toThrow();
  });

  it('hashes the photo, and gives null for an event with no photo', async () => {
    const h = await hashEventImages(ev('ev-1', 1000, { photo: 'abc' }), testDigest);
    expect(h.photo).toBe(hex('abc'));
    expect(h.eyeCloseup).toBeNull();
    expect(h.strip).toEqual([]);
    expect((await hashEventImages(ev('ev-2', 2000, { photo: null }), testDigest)).photo).toBeNull();
  });

  it('hashes an eye close-up and strip frames too, when an event has them', async () => {
    const e: EventForIntegrity = {
      ...ev('ev-1', 1000),
      eyeImage: new Blob(['eye']),
      strip: [
        { blob: new Blob(['s1']), offsetMs: -2000, slot: 'BEFORE', width: 64, height: 32 },
        { blob: new Blob(['s2']), offsetMs: 0, slot: 'DURING', width: 64, height: 32 },
      ],
    };
    const h = await hashEventImages(e, testDigest);
    expect(h.eyeCloseup).toBe(hex('eye'));
    expect(h.strip.map((s) => s.sha256)).toEqual([hex('s1'), hex('s2')]);
    expect(Object.keys(eventMetadata(e))).not.toContain('strip');
    expect(Object.keys(eventMetadata(e))).not.toContain('eyeImage');
  });

  it('puts events in time order, with the id to break a tie', () => {
    expect(sortEvents([ev('b', 2), ev('a', 2), ev('c', 1)]).map((e) => e.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('the hash chain', () => {
  const chain = async (events: EvidenceEvent[], caseId = 'FOV-20250101-ABC123') => (await buildChain(caseId, events, testDigest)).links;

  it('gives the same chain for the same input', async () => {
    expect(await chain(THREE)).toEqual(await chain(THREE));
  });

  it('has one link per event, numbered from 1, each 64 hex characters', async () => {
    const links = await chain(THREE);
    expect(links.map((l) => [l.index, l.eventId])).toEqual([[1, 'ev-1'], [2, 'ev-2'], [3, 'ev-3']]);
    for (const l of links) expect(l.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(links.map((l) => l.hash)).size).toBe(3);
  });

  it('does not depend on the order the events are given in', async () => {
    expect(await chain([THREE[2], THREE[0], THREE[1]])).toEqual(await chain(THREE));
  });

  it('starts from the case ID: the first link is SHA-256 of the case ID and the first event', async () => {
    const first = (await buildChain('CASE-A', [THREE[0]], testDigest)).links[0].hash;
    const images = await hashEventImages(THREE[0], testDigest);
    expect(first).toBe(hex('CASE-A' + canonicalJson({ event: eventMetadata(THREE[0]), images })));
    expect((await chain([THREE[0]], 'CASE-B'))[0].hash).not.toBe(first);
  });

  it('chains each link to the one before it', async () => {
    const links = await chain(THREE);
    const second = await buildChain('X', [THREE[0], THREE[1]], testDigest);
    const img = await hashEventImages(THREE[1], testDigest);
    expect(second.links[1].hash).toBe(hex(second.links[0].hash + canonicalJson({ event: eventMetadata(THREE[1]), images: img })));
    expect(links).toHaveLength(3);
  });

  it('changes that link and every later link, and no earlier one, when an event changes', async () => {
    const base = await chain(THREE);
    for (const k of [0, 1, 2]) {
      const edited = THREE.map((e, i) => (i === k ? { ...e, confidence: e.confidence + 1 } : e));
      const links = await chain(edited);
      for (let i = 0; i < 3; i++) {
        if (i < k) expect(links[i].hash).toBe(base[i].hash);
        else expect(links[i].hash).not.toBe(base[i].hash);
      }
    }
  });

  it('changes that link and every later link when one image changes by a single byte', async () => {
    const base = await chain(THREE);
    const edited = [THREE[0], ev('ev-2', 2000, { photo: 'photo-ev-2!' }), THREE[2]];
    const links = await chain(edited);
    expect(links[0].hash).toBe(base[0].hash);
    expect(links[1].hash).not.toBe(base[1].hash);
    expect(links[2].hash).not.toBe(base[2].hash);
  });

  it('changes when a photo is removed, as the cap does', async () => {
    const base = await chain(THREE);
    const links = await chain([THREE[0], { ...THREE[1], image: null, imageSize: null }, THREE[2]]);
    expect(links[1].hash).not.toBe(base[1].hash);
  });

  it('changes when an event is added or removed', async () => {
    const base = await chain(THREE);
    expect((await chain(THREE.slice(0, 2))).length).toBe(2);
    expect((await chain([...THREE, ev('ev-4', 4000)])).length).toBe(4);
    expect((await chain([THREE[0], THREE[2]]))[1].hash).not.toBe(base[1].hash);
  });

  it('is empty for no events', async () => {
    expect(await chain([])).toEqual([]);
  });

  it('hashes the audit log, in sequence order, and changes if an entry changes', async () => {
    const a = auditOf('session_started', 'paused', 'resumed');
    const h = await hashAudit(a, testDigest);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashAudit([...a].reverse(), testDigest)).toBe(h);
    expect(await hashAudit([a[0], { ...a[1], text: 'edited' }, a[2]], testDigest)).not.toBe(h);
    expect(await hashAudit(a, null)).toBeNull();
  });
});

describe('the session record', () => {
  it('has the fields the report needs, for a live session', () => {
    const r = buildRecord(input(), 'a'.repeat(64));
    expect(r.sessionId).toBe('FOV-20250101-ABC123');
    expect(r.startedAt).toBe('2025-01-01T12:00:00.000Z');
    expect(r.endedAt).toBe('2025-01-01T12:01:00.000Z');
    expect(r.reportGeneratedAt).toBe('2025-01-01T12:01:01.000Z');
    expect(r.durationMs).toBe(60000);
    expect(r.source).toBe('Local webcam');
    expect(r.simulated).toBe(false);
    expect(r.label).toBeNull();
    expect(r.configuration).toMatchObject({ speechAnalysis: 'off', appVersion: '1.2.3' });
    expect(r.calibration).toMatchObject({ status: 'completed', completions: 1, recalibrations: 0, baselineBlinkRatePerMin: 14.2, baselineEyeContactRatio: 0.91 });
    expect(r.events).toEqual({ total: 3, byType: { AI_DETECTED: 3, FALSE: 0 } });
    expect(r.evidence).toEqual({ photos: 3, eyeCloseups: 0, stripFrames: 0, photosMissing: 0, droppedByCap: 0, imageCap: 50 });
    expect(r.audit.entries).toBe(4);
    expect(r.audit.lastSeq).toBe(4);
    expect(r.audit.hash).toBe('a'.repeat(64));
  });

  it('labels a demo as SIMULATED', () => {
    const r = buildRecord(input({ simulated: true, source: 'Demo scenario (simulated data)' }), null);
    expect(r.simulated).toBe(true);
    expect(r.label).toBe('SIMULATED');
  });

  it('is complete for an empty session: no events, no audit, no calibration', () => {
    const r = buildRecord(input({ events: [], audit: [], baselineBlinkRatePerMin: null, baselineEyeContactRatio: null }), null);
    expect(r.events).toEqual({ total: 0, byType: { AI_DETECTED: 0, FALSE: 0 } });
    expect(r.evidence).toMatchObject({ photos: 0, eyeCloseups: 0, stripFrames: 0, photosMissing: 0, droppedByCap: 0 });
    expect(r.calibration).toMatchObject({ status: 'not_completed', completions: 0, recalibrations: 0, baselineBlinkRatePerMin: null });
    expect(r.audit).toMatchObject({ entries: 0, lastSeq: 0, hash: null, first: null, last: null, byKind: {} });
  });

  it('works out the calibration status from the audit log', () => {
    const status = (n: number) => buildRecord(input({ audit: auditOf(...Array<AuditKind>(n).fill('calibration_finished')) }), null).calibration;
    expect(status(0)).toMatchObject({ status: 'not_completed', recalibrations: 0 });
    expect(status(1)).toMatchObject({ status: 'completed', recalibrations: 0 });
    expect(status(3)).toMatchObject({ status: 'recalibrated', completions: 3, recalibrations: 2 });
  });

  it('counts the evidence: photos kept, photos missing, and photos dropped by the cap', () => {
    const events = [ev('ev-1', 1), ev('ev-2', 2, { photo: null }), ev('ev-3', 3, { photo: null })];
    const r = buildRecord(input({ events, audit: auditOf('evidence_dropped', 'evidence_dropped') }), null);
    expect(r.evidence).toMatchObject({ photos: 1, photosMissing: 2, droppedByCap: 2 });
  });

  it('counts the close-ups and strip frames of an event that has them', () => {
    const e: EventForIntegrity = { ...ev('ev-1', 1), eyeImage: new Blob(['e']), strip: [{ blob: new Blob(['a']), offsetMs: 0, slot: 'DURING', width: 1, height: 1 }] };
    expect(buildRecord(input({ events: [e] }), null).evidence).toMatchObject({ eyeCloseups: 1, stripFrames: 1 });
  });

  it('splits events by type', () => {
    const events = [ev('a', 1), { ...ev('b', 2), type: 'FALSE' as const }, { ...ev('c', 3), type: 'FALSE' as const }];
    expect(buildRecord(input({ events }), null).events.byType).toEqual({ AI_DETECTED: 1, FALSE: 2 });
  });

  it('copies the configuration, so a later change does not alter the record', () => {
    const config = { alert: { threshold: 75 } };
    const r = buildRecord(input({ config }), null);
    config.alert.threshold = 99;
    expect(r.configuration.fusion).toEqual({ alert: { threshold: 75 } });
  });

  it('carries the first and last audit entry and a count by kind', () => {
    const r = buildRecord(input(), null);
    expect(r.audit.first?.kind).toBe('session_started');
    expect(r.audit.last?.kind).toBe('evidence_stored');
    expect(r.audit.byKind).toEqual({ session_started: 1, calibration_finished: 1, alert: 1, evidence_stored: 1 });
  });

  it('is plain data that can be written as canonical JSON', () => {
    expect(() => canonicalJson(buildRecord(input(), null))).not.toThrow();
  });
});

describe('the integrity bundle', () => {
  it('has a chain, image hashes and a session record hash', async () => {
    const b = await buildIntegrity(input(), testDigest);
    expect(b.hashAvailable).toBe(true);
    expect(b.chain).toHaveLength(3);
    expect(Object.keys(b.images)).toEqual(['ev-1', 'ev-2', 'ev-3']);
    expect(b.sessionRecordHash).toMatch(/^[0-9a-f]{64}$/);
    expect(b.record.audit.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives the same session record hash for the same input, and a different one when the input changes', async () => {
    const a = await buildIntegrity(input(), testDigest);
    expect((await buildIntegrity(input(), testDigest)).sessionRecordHash).toBe(a.sessionRecordHash);
    for (const over of [
      { appVersion: '1.2.4' },
      { generatedAt: Date.UTC(2025, 0, 1, 12, 5, 0) },
      { config: { alert: { threshold: 76 } } },
      { speechAnalysis: 'on' as const },
      { events: [THREE[0], THREE[1], ev('ev-3', 3000, { confidence: 80.5 })] },
    ]) {
      expect((await buildIntegrity(input(over), testDigest)).sessionRecordHash).not.toBe(a.sessionRecordHash);
    }
  });

  it('makes the session record hash the last link of the chain extended by the record', async () => {
    const b = await buildIntegrity(input(), testDigest);
    expect(b.sessionRecordHash).toBe(hex(b.chain[2].hash + canonicalJson(b.record)));
  });

  it('starts from the case ID when there are no events', async () => {
    const b = await buildIntegrity(input({ events: [] }), testDigest);
    expect(b.chain).toEqual([]);
    expect(b.sessionRecordHash).toBe(hex('FOV-20250101-ABC123' + canonicalJson(b.record)));
  });

  it('caches no state between calls', async () => {
    const a = await buildIntegrity(input({ caseId: 'A' }), testDigest);
    const b = await buildIntegrity(input({ caseId: 'B' }), testDigest);
    expect(a.sessionRecordHash).not.toBe(b.sessionRecordHash);
    expect(a.chain[0].hash).not.toBe(b.chain[0].hash);
  });
});

describe('when hashing is not available', () => {
  it('builds the whole record with no hashes, for a missing digest function', async () => {
    const b = await buildIntegrity(input(), null);
    expect(b.hashAvailable).toBe(false);
    expect(b.sessionRecordHash).toBeNull();
    expect(b.chain).toEqual([]);
    expect(b.images).toEqual({});
    expect(b.record.audit.hash).toBeNull();
    expect(b.record.events.total).toBe(3);
    expect(b.record.configuration.appVersion).toBe('1.2.3');
  });

  it('does the same when the digest function fails part-way', async () => {
    let calls = 0;
    const flaky = async (d: Uint8Array) => {
      if (++calls > 3) throw new Error('boom');
      return sha256Bytes(d);
    };
    const b = await buildIntegrity(input(), flaky);
    expect(b.hashAvailable).toBe(false);
    expect(b.sessionRecordHash).toBeNull();
  });

  it('does the same when the digest function always fails', async () => {
    expect((await buildIntegrity(input(), failingDigest)).hashAvailable).toBe(false);
  });

  it('gives the same result as the explicit no-hash builder', async () => {
    expect(await buildIntegrity(input(), null)).toEqual(unhashedIntegrity(input()));
  });

  it('captions an image with "hash unavailable in this browser"', async () => {
    const b = await buildIntegrity(input(), null);
    expect(imageCaption(b, 'ev-1')).toBe('img sha256: hash unavailable in this browser');
    expect(HASH_UNAVAILABLE_TEXT).toBe('hash unavailable in this browser');
  });

  it('cannot re-check, and says why', async () => {
    const b = await buildIntegrity(input(), null);
    const r = await verifyRecord(b, { events: THREE, audit: input().audit }, testDigest);
    expect(r).toEqual({ status: 'unavailable', message: 'Cannot re-check: hash unavailable in this browser.' });
    const good = await buildIntegrity(input(), testDigest);
    expect((await verifyRecord(good, { events: THREE, audit: input().audit }, null)).status).toBe('unavailable');
  });
});

describe('image captions', () => {
  it('shows the first 12 characters of the photo hash', async () => {
    const b = await buildIntegrity(input(), testDigest);
    expect(imageCaption(b, 'ev-1')).toBe(`img sha256: ${hex('photo-ev-1').slice(0, 12)}`);
    expect(imageCaption(b, 'ev-1')).toMatch(/^img sha256: [0-9a-f]{12}$/);
  });

  it('says when the event has no photo, or is not known', async () => {
    const b = await buildIntegrity(input({ events: [ev('ev-1', 1, { photo: null })] }), testDigest);
    expect(imageCaption(b, 'ev-1')).toBe('img sha256: no photo stored for this event');
    expect(imageCaption(b, 'other')).toBe('img sha256: no photo stored for this event');
  });

  it('adds the close-up hash when there is one', async () => {
    const e: EventForIntegrity = { ...ev('ev-1', 1), eyeImage: new Blob(['eye']) };
    const b = await buildIntegrity(input({ events: [e] }), testDigest);
    expect(imageCaption(b, 'ev-1')).toBe(`img sha256: ${hex('photo-ev-1').slice(0, 12)}  eye sha256: ${hex('eye').slice(0, 12)}`);
  });
});

describe('re-checking the stored data against the record', () => {
  const setup = async () => {
    const audit = input().audit;
    const bundle = await buildIntegrity(input({ audit }), testDigest);
    return { bundle, audit };
  };

  it('matches when nothing has changed', async () => {
    const { bundle, audit } = await setup();
    expect(await verifyRecord(bundle, { events: THREE, audit }, testDigest)).toEqual({ status: 'matches', message: 'The stored data matches the record.' });
  });

  it('says which event differs when a stored event is edited', async () => {
    const { bundle, audit } = await setup();
    for (const k of [0, 1, 2]) {
      const edited = THREE.map((e, i) => (i === k ? { ...e, transcript: 'changed' } : e));
      const r = await verifyRecord(bundle, { events: edited, audit }, testDigest);
      expect(r).toEqual({ status: 'differs', where: 'event', eventIndex: k + 1, message: `The stored data differs from the record at event ${k + 1}.` });
    }
  });

  it('says which event differs when a stored image is edited', async () => {
    const { bundle, audit } = await setup();
    const edited = [THREE[0], THREE[1], ev('ev-3', 3000, { photo: 'something else' })];
    expect(await verifyRecord(bundle, { events: edited, audit }, testDigest)).toMatchObject({ status: 'differs', eventIndex: 3 });
  });

  it('notices a removed photo', async () => {
    const { bundle, audit } = await setup();
    const edited = [THREE[0], { ...THREE[1], image: null, imageSize: null }, THREE[2]];
    expect(await verifyRecord(bundle, { events: edited, audit }, testDigest)).toMatchObject({ status: 'differs', eventIndex: 2 });
  });

  it('notices a deleted event and an added one', async () => {
    const { bundle, audit } = await setup();
    expect(await verifyRecord(bundle, { events: [THREE[0], THREE[2]], audit }, testDigest)).toMatchObject({ status: 'differs', eventIndex: 2 });
    expect(await verifyRecord(bundle, { events: THREE.slice(0, 2), audit }, testDigest)).toMatchObject({ status: 'differs', eventIndex: 3 });
    expect(await verifyRecord(bundle, { events: [...THREE, ev('ev-4', 4000)], audit }, testDigest)).toMatchObject({ status: 'differs', eventIndex: 4 });
  });

  it('allows audit entries added after the report was built (previewing, downloading)', async () => {
    const { bundle, audit } = await setup();
    const log = new AuditLog();
    log.load(audit);
    log.add('report_previewed', 'Report preview opened.');
    log.add('report_downloaded', 'Report PDF downloaded.');
    expect(await verifyRecord(bundle, { events: THREE, audit: [...log.entries] }, testDigest)).toMatchObject({ status: 'matches' });
  });

  it('notices an audit entry that was edited or removed', async () => {
    const { bundle, audit } = await setup();
    const edited = audit.map((e, i) => (i === 1 ? { ...e, text: 'edited' } : e));
    expect(await verifyRecord(bundle, { events: THREE, audit: edited }, testDigest)).toEqual({
      status: 'differs',
      where: 'audit',
      eventIndex: null,
      message: 'The stored audit log differs from the record.',
    });
    expect(await verifyRecord(bundle, { events: THREE, audit: audit.slice(1) }, testDigest)).toMatchObject({ status: 'differs', where: 'audit' });
  });

  it('reports an event problem before an audit problem', async () => {
    const { bundle, audit } = await setup();
    const r = await verifyRecord(bundle, { events: [THREE[0], { ...THREE[1], confidence: 1 }, THREE[2]], audit: audit.slice(1) }, testDigest);
    expect(r).toMatchObject({ status: 'differs', where: 'event', eventIndex: 2 });
  });

  it('matches an empty session with an empty store', async () => {
    const bundle = await buildIntegrity(input({ events: [], audit: [] }), testDigest);
    expect((await verifyRecord(bundle, { events: [], audit: [] }, testDigest)).status).toBe('matches');
    expect((await verifyRecord(bundle, { events: [ev('x', 1)], audit: [] }, testDigest)).status).toBe('differs');
  });

  it('says it could not re-check, rather than that the data differs, when the digest fails', async () => {
    const { bundle, audit } = await setup();
    expect((await verifyRecord(bundle, { events: THREE, audit }, failingDigest)).status).toBe('unavailable');
  });
});

describe('the audit file (sidecar)', () => {
  it('has exactly the fields a later check needs', async () => {
    const b = await buildIntegrity(input(), testDigest);
    const pdfHash = hex('the pdf bytes');
    const s = buildSidecar(b, { filename: 'fovea-FOV-20250101-ABC123.pdf', sha256: pdfHash }, Date.UTC(2025, 0, 1, 12, 1, 2));
    expect(Object.keys(s).sort()).toEqual(
      ['caseId', 'chain', 'format', 'generatedAt', 'hashAlgorithm', 'hashAvailable', 'note', 'pdfFilename', 'pdfSha256', 'sessionRecordHash', 'version'].sort(),
    );
    expect(s).toMatchObject({
      format: 'fovea-audit-file',
      version: 1,
      hashAlgorithm: 'SHA-256',
      hashAvailable: true,
      caseId: 'FOV-20250101-ABC123',
      sessionRecordHash: b.sessionRecordHash,
      pdfFilename: 'fovea-FOV-20250101-ABC123.pdf',
      pdfSha256: pdfHash,
      generatedAt: '2025-01-01T12:01:02.000Z',
    });
    expect(s.chain).toEqual(b.chain);
    expect(s.note).toContain('To check a report later, hash the PDF and compare');
    expect(s.note).toContain('not signed');
  });

  it('is valid JSON that reads back to the same data', async () => {
    const b = await buildIntegrity(input(), testDigest);
    const s = buildSidecar(b, { filename: 'f.pdf', sha256: hex('x') }, 0);
    expect(JSON.parse(sidecarText(s))).toEqual(s);
  });

  it('has null hashes, and says so, when hashing was not available', async () => {
    const b = await buildIntegrity(input(), null);
    const s = buildSidecar(b, { filename: 'f.pdf', sha256: null }, 0);
    expect(s).toMatchObject({ hashAvailable: false, sessionRecordHash: null, pdfSha256: null, chain: [] });
  });

  it('is named after the case ID', () => {
    expect(sidecarFilename('FOV-20250101-ABC123')).toBe('fovea-FOV-20250101-ABC123-audit.json');
  });
});

describe('describeConfig', () => {
  it('lists every number and boolean as path=value, in a fixed order', () => {
    expect(describeConfig({ weights: { reading: 0.85, darting: 0.6 }, alert: { threshold: 75 }, on: true, name: 'x', nothing: null })).toEqual([
      'alert.threshold=75',
      'on=true',
      'weights.darting=0.6',
      'weights.reading=0.85',
    ]);
  });
});
