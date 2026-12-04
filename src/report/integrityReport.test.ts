import { describe, expect, it } from 'vitest';
import { AuditLog, type AuditKind } from '../evidence/auditLog';
import {
  buildIntegrity,
  CHECK_LATER_TEXT,
  HASH_UNAVAILABLE_TEXT,
  INTEGRITY_HEDGE,
  INTEGRITY_NOT_SIGNATURE,
  linkEnds,
  PDF_HASH_NOTE,
  toHex,
  type DigestFn,
  type IntegrityInput,
} from '../evidence/integrity';
import { sha256Bytes, testDigest } from '../evidence/integrity.fixtures';
import { explain } from '../evidence/explain';
import type { EvidenceEvent } from '../evidence/types';
import { ZERO_SIGNALS } from '../fusion/engine';
import { DEFAULT_CONFIG } from '../fusion/config';
import { emptyContributions } from '../fusion/fuse';
import { buildReport, DISCLAIMER, type ReportData } from './buildReport';

// A 1x1 PNG, enough for jsPDF to embed.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const hex = (s: string) => toHex(sha256Bytes(new TextEncoder().encode(s)));
const CASE = 'FOV-20250101-ABC123';

function event(id: string, tMs: number, type: 'AI_DETECTED' | 'FALSE' = 'AI_DETECTED'): EvidenceEvent {
  const signals = { ...ZERO_SIGNALS, rhythm: 1, contradiction: type === 'FALSE' ? 1 : 0 };
  return {
    id,
    type,
    tMs,
    confidence: 80,
    signals,
    contributions: { ...emptyContributions(), reading: 40 },
    transcript: '',
    contradiction: type === 'FALSE' ? { earlier: 'I have 5 years.', later: 'I have 8 years.' } : null,
    manual: false,
    explanation: explain({ type, signals, contradiction: null, manual: false }),
    image: new Blob([`photo-${id}`], { type: 'image/jpeg' }),
    imageSize: [640, 480],
  };
}

function auditOf(...kinds: AuditKind[]) {
  const log = new AuditLog();
  kinds.forEach((k, i) => log.add(k, `${k.replace(/_/g, ' ')} text`, Date.UTC(2025, 0, 1, 12, 0, i)));
  return [...log.entries];
}

const THREE = [event('ev-1', 10000), event('ev-2', 20000, 'FALSE'), event('ev-3', 30000)];

function input(over: Partial<IntegrityInput> = {}): IntegrityInput {
  return {
    caseId: CASE,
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
    degraded: ['No transcript (visual signals only)'],
    imageCap: 50,
    ...over,
  };
}

/** The text of the PDF, with wrapped lines joined and escapes undone, so wording can be matched as written. */
function flat(raw: string): string {
  return [...raw.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*Tj/g)].map((m) => m[1].replace(/\\([()\\])/g, '$1')).join(' ');
}
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

async function make(over: Partial<IntegrityInput> = {}, digest: DigestFn | null = testDigest) {
  const inp = input(over);
  const integrity = await buildIntegrity(inp, digest);
  const data: ReportData = {
    caseId: CASE,
    startedAt: inp.startedAt,
    durationMs: inp.durationMs,
    source: inp.source,
    events: inp.events as EvidenceEvent[],
    timeline: Array.from({ length: 61 }, (_, i) => ({ tMs: i * 1000, confidence: 20 })),
    degraded: inp.degraded,
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
    integrity,
  };
  const { blob, pages } = buildReport(data, {
    timelinePng: PIXEL,
    images: Object.fromEntries(inp.events.map((e) => [e.id, PIXEL])),
  });
  const raw = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  const text = flat(raw);
  const page = text.slice(text.indexOf('SESSION EVIDENCE RECORD'));
  return { integrity, pages, raw, text, page };
}

describe('the integrity page', () => {
  it('has the heading SESSION RECORD HASH and the hash itself', async () => {
    const { page, integrity } = await make();
    expect(page).toContain('SESSION RECORD HASH');
    expect(integrity.sessionRecordHash).toMatch(/^[0-9a-f]{64}$/);
    expect(page).toContain(integrity.sessionRecordHash as string);
  });

  it('is the last page, after the methodology page', async () => {
    const { text, pages } = await make();
    expect(text.indexOf('METHODOLOGY AND LIMITATIONS')).toBeGreaterThan(-1);
    expect(text.indexOf('PRIVACY AND DATA HANDLING')).toBeGreaterThan(text.indexOf('METHODOLOGY AND LIMITATIONS'));
    expect(text.indexOf('SESSION EVIDENCE RECORD')).toBeGreaterThan(text.indexOf('PRIVACY AND DATA HANDLING'));
    // The evidence record is the final legitimate page; no configuration continuation page follows it.
    expect(pages).toBeGreaterThanOrEqual(3 + THREE.length + 4);
    expect(pages).toBeLessThanOrEqual(3 + THREE.length + 4);
    expect(text).toContain(`Page ${pages} of ${pages}`);
  });

  it('puts the hash and checking explanation before the audit summary and chain', async () => {
    const { page } = await make();
    const at = (s: string) => page.indexOf(s);
    expect(at('SESSION RECORD HASH')).toBeGreaterThan(-1);
    expect(at('SESSION RECORD HASH')).toBeLessThan(at(CHECK_LATER_TEXT));
    expect(at(CHECK_LATER_TEXT)).toBeLessThan(at('AUDIT LOG SUMMARY'));
    expect(at('AUDIT LOG SUMMARY')).toBeLessThan(at('EVENT HASH CHAIN'));
  });

  it('adds exactly one page to a session with no events', async () => {
    const { pages, page, integrity } = await make({ events: [], audit: [] });
    expect(pages).toBe(7); // cover, summary, gaze summary, timeline, methodology, privacy, evidence record
    expect(page).toContain('There are no events, so the chain has no links.');
    expect(integrity.sessionRecordHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('says in the required words that it is generated here, not signed, and not proof', async () => {
    const { page } = await make();
    const s = squash(page);
    expect(s).toContain(squash(INTEGRITY_HEDGE));
    expect(s).toContain('This page lets a reviewer notice if stored events or images were changed after the session.');
    expect(s).toContain('It is generated on this device and is not signed.');
    expect(s).toContain('Anyone with access to this device could regenerate it.');
    expect(s).toContain('It is not proof of authenticity or of what the subject did.');
    expect(s).toContain(INTEGRITY_NOT_SIGNATURE);
    expect(INTEGRITY_NOT_SIGNATURE).toContain('not a legal chain of custody');
  });

  it('says how to check the report later, and why its hash is not in the PDF', async () => {
    const { page } = await make();
    const s = squash(page);
    expect(s).toContain(CHECK_LATER_TEXT);
    expect(s).toContain(squash(PDF_HASH_NOTE));
    expect(s).toContain('recorded in the audit file, not in the PDF');
    expect(s).not.toContain('shown on screen');
  });

  it('shows the first and last 8 characters of every chain link, with the event and its time', async () => {
    const { page, integrity } = await make();
    expect(integrity.chain).toHaveLength(3);
    for (const l of integrity.chain) expect(page).toContain(linkEnds(l.hash));
    expect(page).toContain('ev-2');
    expect(page).toContain('T+00:20');
    // Only the ends are printed: the whole of a link is not.
    for (const l of integrity.chain) expect(page).not.toContain(l.hash);
  });

  it('has the session record as a table', async () => {
    const { page } = await make();
    for (const label of [
      'Session ID',
      'Started (UTC)',
      'Ended (UTC)',
      'Duration',
      'Input source',
      'Calibration',
      'Baseline',
      'Events generated',
      'Evidence captured',
      'Evidence not kept',
      'Report generated (UTC)',
      'Speech analysis',
      'App version',
      'Degraded modes',
    ]) {
      expect(page).toContain(label);
    }
    const s = squash(page);
    expect(s).toContain(CASE);
    expect(s).toContain('2025-01-01T12:00:00.000Z');
    expect(s).toContain('2025-01-01T12:01:01.000Z');
    expect(s).toContain('01:00');
    expect(s).toContain('Local webcam');
    expect(s).toContain('completed');
    expect(s).toContain('blink rate 14.2 per minute; eye-contact ratio 0.91');
    expect(s).toContain('3 (POSSIBLE AI READING 2, POSSIBLE INCONSISTENCY 1)');
    expect(s).toContain('photos 3, eye close-ups 0, strip frames 0');
    expect(s).toContain('0 events with no photo; 0 photos dropped by the 50-image cap');
    expect(s).toContain('1.2.3');
    expect(s).toContain('No transcript (visual signals only)');
  });

  it('omits internal detector configuration and does not add a trailing page', async () => {
    const { page, pages, text } = await make({ config: DEFAULT_CONFIG });
    for (const internal of [
      'FUSION CONFIGURATION',
      'aiDetected.readingThreshold',
      'alert.categoryActive',
      'blink.minWindowMs',
      'darting.fastVel',
      'dwell.fullMs',
      'reading.windowMs',
      'weights.blink',
      'weights.reading',
    ]) {
      expect(page).not.toContain(internal);
      expect(text).not.toContain(internal);
    }
    expect(pages).toBe(3 + THREE.length + 4);
    expect(text).toContain(`Page ${pages} of ${pages}`);
  });

  it('summarizes the audit log: counts, the first entry and the last entry', async () => {
    const { page, integrity } = await make();
    const s = squash(page);
    expect(s).toContain('4 (session started 1, calibration finished 1, alert 1, evidence stored 1)');
    expect(s).toContain('#1 2025-01-01T12:00:00.000Z session started text');
    expect(s).toContain('#4 2025-01-01T12:00:03.000Z evidence stored text');
    expect(s).toContain(integrity.record.audit.hash as string);
  });

  it('says a demo is SIMULATED', async () => {
    const { page } = await make({ simulated: true, source: 'Demo scenario (simulated data)' });
    expect(squash(page)).toContain('Demo scenario (simulated data) [SIMULATED]');
  });

  it('says how many times the subject was recalibrated', async () => {
    expect(squash((await make({ audit: auditOf('calibration_finished', 'calibration_finished', 'calibration_finished') })).page)).toContain('recalibrated 2 times');
    expect(squash((await make({ audit: auditOf('calibration_finished', 'calibration_finished') })).page)).toContain('recalibrated 1 time');
    expect(squash((await make({ audit: auditOf('session_started') })).page)).toContain('not completed');
  });

  it('says when the baseline was not recorded, and when the speech choice is not known', async () => {
    const { page } = await make({ baselineBlinkRatePerMin: null, baselineEyeContactRatio: null, speechAnalysis: 'unknown' });
    const s = squash(page);
    expect(s).toContain('blink rate not recorded; eye-contact ratio not recorded');
    expect(s).toContain('unknown (the session was recovered after a reload)');
  });

  it('counts photos that are missing, and photos dropped by the cap', async () => {
    const events = [event('ev-1', 1000), { ...event('ev-2', 2000), image: null, imageSize: null }];
    const { page, raw } = await make({ events, audit: auditOf('evidence_dropped') });
    expect(squash(page)).toContain('1 events with no photo; 1 photos dropped by the 50-image cap');
    expect(flat(raw)).toContain('img sha256: no photo stored for this event');
  });

  it('copes with many events: the page continues, and every link is still listed', async () => {
    const events = Array.from({ length: 60 }, (_, i) => event(`ev-${i + 1}`, (i + 1) * 1000));
    const { page, integrity, pages } = await make({ events });
    expect(integrity.chain).toHaveLength(60);
    for (const l of integrity.chain) expect(page).toContain(linkEnds(l.hash));
    expect(pages).toBeGreaterThan(3 + 60 + 2 - 1);
    expect(page).toContain('CONTINUED');
  });
});

describe('the image hash on each event page', () => {
  it('shows "img sha256:" and the first 12 characters of the photo hash, under the photo', async () => {
    const { text } = await make();
    for (const id of ['ev-1', 'ev-2', 'ev-3']) {
      expect(text).toContain(`img sha256: ${hex(`photo-${id}`).slice(0, 12)}`);
    }
    expect(text.indexOf('img sha256:')).toBeLessThan(text.indexOf('WHY IT WAS FLAGGED'));
  });
});

describe('when hashing is not available', () => {
  it('still has the whole record, with "hash unavailable in this browser" where a hash would be', async () => {
    const { page, text, pages, integrity } = await make({}, null);
    expect(integrity.hashAvailable).toBe(false);
    expect(pages).toBeGreaterThanOrEqual(3 + THREE.length + 3);
    expect(page).toContain('SESSION RECORD HASH');
    expect(page).toContain(HASH_UNAVAILABLE_TEXT);
    expect(squash(page)).toContain(`Hash chain: ${HASH_UNAVAILABLE_TEXT}. The record is complete but has no hashes.`);
    expect(squash(page)).toContain('3 (POSSIBLE AI READING 2, POSSIBLE INCONSISTENCY 1)');
    expect(squash(page)).toContain(squash(INTEGRITY_HEDGE));
    expect(text).toContain(`img sha256: ${HASH_UNAVAILABLE_TEXT}`);
  });

  it('does the same when the digest function fails', async () => {
    const failing: DigestFn = async () => {
      throw new Error('no');
    };
    const { page, integrity } = await make({}, failing);
    expect(integrity.hashAvailable).toBe(false);
    expect(page).toContain(HASH_UNAVAILABLE_TEXT);
  });
});

describe('the wording of the whole report', () => {
  // The existing disclaimer says "not proof of deception or cheating". That is the one place these words may appear.
  const BANNED = /\b(lied|cheated|proof of deception|verified authentic|tamper-?proof)\b/i;
  const withoutDisclaimer = (t: string) => DISCLAIMER.reduce((acc, line) => acc.split(line).join(''), t);

  it('keeps the existing disclaimer on the cover and on the methodology page', async () => {
    const { text } = await make();
    for (const line of DISCLAIMER) expect(text.split(line).length - 1).toBeGreaterThanOrEqual(2);
    expect(text).toContain('not proof of deception or cheating');
    expect(text).toContain('never replace one');
  });

  it('uses none of the banned words anywhere except inside that disclaimer', async () => {
    for (const over of [{}, { events: [] as EvidenceEvent[], audit: [] }, { simulated: true }]) {
      const { text } = await make(over);
      expect(withoutDisclaimer(text)).not.toMatch(BANNED);
    }
    expect((await make({}, null)).text).not.toMatch(/tamper-?proof|verified authentic/i);
  });

  it('uses none of them on the evidence record at all, and never accuses anyone', async () => {
    const { page } = await make();
    expect(page).not.toMatch(BANNED);
    expect(page).not.toMatch(/\b(lying|liar|fraud\w*|guilty|dishonest|trust\w*|cheat\w*)\b/i);
  });

  it('keeps the rule that the report has no trust score', async () => {
    const { raw } = await make();
    expect(raw).not.toMatch(/trust/i);
    expect(raw).not.toContain('PENALTY');
  });

  it('keeps the observation summary and the existing pages', async () => {
    const { text } = await make();
    for (const s of ['SESSION OBSERVATION SUMMARY', 'TIME IN EACH BAND', 'SESSION TIMELINE', 'METHODOLOGY', 'LIMITATIONS', 'RESPONSIBLE USE']) {
      expect(text).toContain(s);
    }
  });
});
