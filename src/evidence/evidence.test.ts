import { describe, expect, it } from 'vitest';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { buildReport, DISCLAIMER, type ReportData } from '../report/buildReport';
import { imagesToDrop } from './cap';
import { explain } from './explain';
import { unhashedIntegrity } from './integrity';
import type { EvidenceEvent } from './types';

describe('image cap', () => {
  const ev = (id: string, tMs: number, confidence: number, hasImage = true) => ({ id, tMs, confidence, hasImage });
  it('keeps everything under the cap', () => {
    expect(imagesToDrop([ev('a', 1, 80), ev('b', 2, 90)], 3)).toEqual([]);
  });
  it('drops the lowest-confidence image first, oldest among ties', () => {
    const list = [ev('a', 1, 90), ev('b', 2, 76), ev('c', 3, 76), ev('d', 4, 85)];
    expect(imagesToDrop(list, 3)).toEqual(['b']);
    expect(imagesToDrop(list, 2)).toEqual(['b', 'c']);
  });
  it('ignores events that already lost their image', () => {
    expect(imagesToDrop([ev('a', 1, 50, false), ev('b', 2, 90), ev('c', 3, 91)], 2)).toEqual([]);
  });
  it('never leaves more than 50 images after 200 events', () => {
    const list = Array.from({ length: 200 }, (_, i) => ev(`e${i}`, i, 76 + (i % 20)));
    const drop = new Set(imagesToDrop(list, 50));
    expect(list.filter((e) => !drop.has(e.id))).toHaveLength(50);
  });
});

describe('explain', () => {
  it('describes line-reading in plain English', () => {
    const out = explain({
      type: 'AI_DETECTED',
      signals: { ...ZERO_SIGNALS, rhythm: 1, fixation: 0.9 },
      contradiction: null,
      manual: false,
    });
    expect(out.join(' ')).toMatch(/left to right/);
    expect(out.join(' ')).toMatch(/line-by-line reading/);
  });
  it('quotes both contradicting statements', () => {
    const out = explain({
      type: 'FALSE',
      signals: { ...ZERO_SIGNALS, contradiction: 1, darting: 0.8 },
      contradiction: { earlier: 'I have 5 years.', later: 'I have 8 years.' },
      manual: false,
    });
    expect(out[0]).toContain('I have 5 years.');
    expect(out[0]).toContain('I have 8 years.');
    expect(out.join(' ')).toMatch(/darted/);
  });
  it('always returns at least one reason and flags manual scenarios', () => {
    const out = explain({ type: 'FALSE', signals: ZERO_SIGNALS, contradiction: null, manual: true });
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(out[out.length - 1]).toMatch(/manual demo scenario/);
  });
});

// A 1x1 PNG, enough for jsPDF to embed.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function sampleEvent(id: string, type: 'AI_DETECTED' | 'FALSE', tMs: number, confidence: number): EvidenceEvent {
  const signals = { ...ZERO_SIGNALS, rhythm: 1, fixation: 0.8, contradiction: type === 'FALSE' ? 1 : 0 };
  const contradiction = type === 'FALSE' ? { earlier: 'I have 5 years of Python.', later: 'I have 8 years of Python.' } : null;
  return {
    id,
    type,
    tMs,
    confidence,
    signals,
    contributions: { ...emptyContributions(), reading: 50, darting: 20, dwell: 6.5 },
    transcript: 'I have 5 years of Python. I have 8 years of Python.',
    contradiction,
    manual: false,
    explanation: explain({ type, signals, contradiction, manual: false }),
    image: null,
    imageSize: [640, 506],
  };
}

describe('PDF report', () => {
  const events = [sampleEvent('ev-1', 'AI_DETECTED', 42000, 78.4), sampleEvent('ev-2', 'FALSE', 71000, 81.9)];
  // The integrity page is covered in src/report/integrityReport.test.ts. Here the record has no hashes.
  const integrityFor = (evs: EvidenceEvent[]) =>
    unhashedIntegrity({
      caseId: 'FOV-20250101-ABC123',
      events: evs,
      audit: [],
      startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
      endedAt: Date.UTC(2025, 0, 1, 12, 1, 30),
      generatedAt: Date.UTC(2025, 0, 1, 12, 1, 31),
      durationMs: 90000,
      source: 'Local webcam',
      simulated: false,
      speechAnalysis: 'off',
      baselineBlinkRatePerMin: null,
      baselineEyeContactRatio: null,
      appVersion: '0.0.0-test',
      config: {},
      degraded: ['No transcript (visual signals only)'],
      imageCap: 50,
    });
  const data: ReportData = {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 90000,
    source: 'Local webcam',
    events,
    timeline: Array.from({ length: 91 }, (_, i) => ({ tMs: i * 1000, confidence: i > 40 && i < 50 ? 80 : 20 })),
    degraded: ['No transcript (visual signals only)'],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
    integrity: integrityFor(events),
  };

  async function text(blob: Blob): Promise<string> {
    return new TextDecoder('latin1').decode(await blob.arrayBuffer());
  }

  it('is a PDF with cover, observation summary, timeline, one page per event, methodology and the integrity record', async () => {
    const { blob, pages } = buildReport(data, { timelinePng: PIXEL, images: { 'ev-1': PIXEL, 'ev-2': PIXEL } });
    expect(pages).toBe(3 + events.length + 2);
    const raw = await text(blob);
    expect(raw.startsWith('%PDF')).toBe(true);
    expect(raw).toContain('FOV-20250101-ABC123');
    expect(raw).toContain('SESSION OBSERVATION SUMMARY');
    expect(raw).toContain('TIME IN EACH BAND');
    expect(raw).toContain('SIGNALS INVOLVED');
    expect(raw).toContain('SESSION TIMELINE');
    expect(raw).toContain('METHODOLOGY');
    expect(raw).toContain('LIMITATIONS');
    expect(raw).toContain('SESSION INTEGRITY RECORD');
  });

  it('prints exact confidence, time, and plain-English reasons for each event', async () => {
    const { blob } = buildReport(data, { timelinePng: PIXEL, images: { 'ev-1': PIXEL } });
    const raw = await text(blob);
    expect(raw).toContain('CONFIDENCE 78.4%');
    expect(raw).toContain('CONFIDENCE 81.9%');
    expect(raw).toContain('T+00:42');
    expect(raw).toContain('T+01:11');
    // jsPDF wraps long lines, so assert on a fragment that sits on one line.
    expect(raw).toContain('line-by-line reading behavior');
    expect(raw).toContain('I have 8 years of Python.');
  });

  it('includes the disclaimer and gives no single score or verdict', async () => {
    const { blob } = buildReport(data, { timelinePng: null, images: {} });
    const raw = await text(blob);
    expect(raw).toContain('not proof of deception or cheating');
    expect(raw).toContain('never replace one');
    expect(raw).toContain('not a score, a ranking or a verdict');
    expect(raw).not.toMatch(/trust/i);
    expect(raw).not.toContain('PENALTY');
    expect(DISCLAIMER.length).toBe(3);
  });

  it('prints the counts, band times and signals involved on the summary page', async () => {
    const { blob } = buildReport(data, { timelinePng: PIXEL, images: {} });
    const raw = await text(blob);
    expect(raw).toContain('2 flagged moments in this session.');
    expect(raw).toContain('AI DETECTED: 1');
    expect(raw).toContain('FALSE: 1');
    // PDF text strings store parentheses escaped as \( and \).
    expect(raw).toContain('Normal \\(0-39\\)');
    expect(raw).toContain('Alert \\(70-100\\)');
    expect(raw).toContain('Reading pattern');
    expect(raw).toContain('in 2 of 2 events');
  });

  it('still builds a complete report with no events', async () => {
    const { blob, pages } = buildReport({ ...data, events: [], degraded: [], integrity: integrityFor([]) }, { timelinePng: PIXEL, images: {} });
    expect(pages).toBe(5);
    expect(await text(blob)).toContain('No events were flagged in this session.');
  });
});
