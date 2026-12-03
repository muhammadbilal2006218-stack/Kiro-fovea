import { describe, expect, it } from 'vitest';
import type { MonitoringMeta } from '../evidence/types';
import { unhashedIntegrity } from '../evidence/integrity';
import { outOfFrameReason, phoneUseReason } from '../monitoring/incidents';
import type { Incident } from '../monitoring/types';
import {
  buildReport,
  incidentHeadline,
  incidentTimeText,
  monitoringLines,
  reviewedText,
  type ReportAssets,
  type ReportData,
} from './buildReport';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// A different 1x1 PNG, so jsPDF stores it as its own image and not as a copy of the timeline.
const SNAP =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const META: MonitoringMeta = { sessionId: 'FOV-20250101-ABC123', candidateId: 'C-42', notesMode: false, objectCheck: false, snapshots: false, maxWarnings: 5 };

function inc(n: number, over: Partial<Incident> = {}): Incident {
  return {
    id: `s:inc-${n}`,
    candidateId: 'C-42',
    sessionId: META.sessionId,
    type: 'out_of_frame',
    startMs: 12000,
    endMs: 20000,
    durationMs: 8000,
    signals: [{ name: 'face-absent', strength: 1 }],
    reason: outOfFrameReason(8000),
    warning: 1,
    reviewed: 'none',
    ...over,
  };
}

const phone = (over: Partial<Incident> = {}) =>
  inc(2, {
    type: 'possible_phone_use',
    startMs: 61000,
    endMs: 70000,
    durationMs: 9000,
    reason: phoneUseReason('down', 2),
    signals: [
      { name: 'gaze', strength: 0.62 },
      { name: 'head-pose', strength: 0.71 },
      { name: 'combined', strength: 0.74 },
    ],
    repeats: 2,
    ...over,
  });

function data(over: Partial<ReportData> = {}): ReportData {
  return {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 90000,
    source: 'Local webcam',
    events: [],
    timeline: Array.from({ length: 91 }, (_, i) => ({ tMs: i * 1000, confidence: 20 })),
    degraded: [],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
    integrity: unhashedIntegrity({ caseId: 'FOV-20250101-ABC123', events: [], audit: [], startedAt: 0, endedAt: 0, generatedAt: 0, durationMs: 90000, source: 'Local webcam', simulated: false, speechAnalysis: 'off', baselineBlinkRatePerMin: null, baselineEyeContactRatio: null, appVersion: 'test', config: {}, degraded: [], imageCap: 50 }),
    ...over,
  };
}

const text = async (d: ReportData, assets: ReportAssets = { timelinePng: PIXEL, images: {} }) =>
  new TextDecoder('latin1').decode(await buildReport(d, assets).blob.arrayBuffer());

/** The text of a stretch of PDF, with wrapped lines joined and escapes undone, so wording can be matched as written. */
function flat(raw: string): string {
  return [...raw.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*Tj/g)].map((m) => m[1].replace(/\\([()\\])/g, '$1')).join(' ');
}

/** The part of the PDF text that belongs to the incidents page. */
function incidentsPage(raw: string): string {
  const start = raw.indexOf('INCIDENTS FOR HUMAN REVIEW');
  const end = raw.indexOf('METHODOLOGY AND LIMITATIONS', start);
  return flat(raw.slice(start, end));
}

describe('incidents section of the report', () => {
  it('adds no page when the checks did not run', async () => {
    const raw = await text(data());
    expect(raw).not.toContain('INCIDENTS FOR HUMAN REVIEW');
  });

  it('adds a page, even with no incidents, when the checks ran', async () => {
    const raw = await text(data({ monitoring: META, incidents: [] }));
    expect(raw).toContain('INCIDENTS FOR HUMAN REVIEW');
    expect(raw).toContain('No incidents were recorded in this session.');
  });

  it('lists each incident with its time, type, length, signals, reason and review state', async () => {
    const raw = incidentsPage(await text(data({ monitoring: META, incidents: [inc(1), phone()] })));
    expect(raw).toContain('1. T+00:12 to T+00:20  OUT OF FRAME  (8 s)');
    expect(raw).toContain('2. T+01:01 to T+01:10  POSSIBLE PHONE USE  (9 s)');
    expect(raw).toContain('Signals: gaze 62%, head-pose 71%, combined 74%');
    expect(raw).toContain('Possible phone use: pattern consistent with reading from a screen');
    expect(raw).toContain('Not yet reviewed.');
    expect(raw).toContain('Out of frame: 1   Possible phone use: 1   Camera issues: 0   Reviewed, no concern: 0');
  });

  it('shows a reviewed mark', async () => {
    const raw = incidentsPage(await text(data({ monitoring: META, incidents: [inc(1, { reviewed: 'no_concern' })] })));
    expect(raw).toContain('Reviewed by the interviewer: no concern.');
    expect(raw).toContain('Reviewed, no concern: 1');
  });

  it('lists a camera issue by its cause', async () => {
    const issue = inc(3, { type: 'camera_issue', detail: 'permission_denied', startMs: 0, endMs: 0, durationMs: 0, signals: [], reason: 'Camera access was denied, so no checks could run.' });
    const raw = incidentsPage(await text(data({ monitoring: META, incidents: [issue] })));
    expect(raw).toContain('CAMERA ACCESS DENIED');
    expect(raw).toContain('Camera issues: 1');
  });

  it('says what was checked, including notes mode and the candidate ID', async () => {
    const notes = incidentsPage(await text(data({ monitoring: { ...META, notesMode: true }, incidents: [] })));
    expect(notes).toContain('Possible phone use: not checked, because this interview allows notes.');
    expect(notes).toContain('Candidate ID: C-42');
    const normal = incidentsPage(await text(data({ monitoring: { ...META, objectCheck: true, snapshots: true }, incidents: [] })));
    expect(normal).toContain('and a phone-shaped object');
    expect(normal).toContain('Small snapshots: saved with incidents, on this device.');
  });

  it('places the page after the event pages and before the methodology', async () => {
    const raw = await text(data({ monitoring: META, incidents: [inc(1)] }));
    expect(raw.indexOf('SESSION TIMELINE')).toBeLessThan(raw.indexOf('INCIDENTS FOR HUMAN REVIEW'));
    expect(raw.indexOf('INCIDENTS FOR HUMAN REVIEW')).toBeLessThan(raw.indexOf('METHODOLOGY AND LIMITATIONS'));
  });

  it('embeds a snapshot when one is given', async () => {
    const withShot = await text(data({ monitoring: META, incidents: [inc(1)] }), {
      timelinePng: PIXEL,
      images: {},
      incidentImages: { 's:inc-1': { dataUrl: SNAP, width: 160, height: 90 } },
    });
    const without = await text(data({ monitoring: META, incidents: [inc(1)] }));
    expect(withShot.match(/\/Subtype \/Image/g)?.length ?? 0).toBeGreaterThan(without.match(/\/Subtype \/Image/g)?.length ?? 0);
    expect(incidentsPage(withShot)).toContain('Snapshots stay on this device and are removed by Wipe session data.');
  });

  it('points to the false-positive list, and says a person decides', async () => {
    const raw = incidentsPage(await text(data({ monitoring: META, incidents: [inc(1)] })));
    expect(raw).toContain('docs/FALSE_POSITIVES.md');
    expect(raw).toContain('A person decides what, if anything, it means.');
  });

  it('never accuses anyone anywhere on the page', async () => {
    const raw = incidentsPage(await text(data({ monitoring: META, incidents: [inc(1), phone(), inc(3, { type: 'camera_issue', detail: 'track_paused', signals: [], reason: 'x' })] })));
    expect(raw).not.toMatch(/\b(cheat\w*|fraud\w*|lying|liar|guilty|dishonest|forensic|integrity|caught|fake|deceiv\w*)\b/i);
  });

  it('keeps the rest of the report unchanged: the cover, the disclaimer and the privacy page are still there', async () => {
    const raw = await text(data({ monitoring: META, incidents: [inc(1)] }));
    expect(raw).toContain('INTERVIEW OBSERVATION SUMMARY');
    expect(raw).toContain('not proof of deception or cheating');
    expect(raw).toContain('PRIVACY AND DATA HANDLING');
  });
});

describe('incident helpers', () => {
  it('formats the time of an open or instant incident as a single time', () => {
    expect(incidentTimeText({ startMs: 65000, endMs: null })).toBe('T+01:05');
    expect(incidentTimeText({ startMs: 65000, endMs: 65000 })).toBe('T+01:05');
  });

  it('leaves out the length for an instant incident', () => {
    expect(incidentHeadline(1, inc(1, { durationMs: 0, endMs: 12000 }))).toBe('1. T+00:12  OUT OF FRAME');
  });

  it('says plainly whether an incident was reviewed', () => {
    expect(reviewedText({ reviewed: 'none' })).toBe('Not yet reviewed.');
    expect(reviewedText({ reviewed: 'no_concern' })).toBe('Reviewed by the interviewer: no concern.');
  });

  it('describes the settings without naming a verdict', () => {
    const lines = monitoringLines(META).join(' ');
    expect(lines).toContain('Reaching the limit does not end an interview.');
    expect(lines).not.toMatch(/fail|reject/i);
  });
});
