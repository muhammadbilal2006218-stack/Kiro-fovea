import { describe, expect, it } from 'vitest';
import type { Baseline } from '../detectors/types';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { buildReport, DISCLAIMER, qualityLine, qualityTotals, type ReportData } from '../report/buildReport';
import { imagesToDrop } from './cap';
import { explain } from './explain';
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
  const data: ReportData = {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 90000,
    source: 'Local webcam',
    events,
    timeline: Array.from({ length: 91 }, (_, i) => ({ tMs: i * 1000, confidence: i > 40 && i < 50 ? 80 : 20 })),
    degraded: ['No transcript (visual signals only)'],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
  };

  async function text(blob: Blob): Promise<string> {
    return new TextDecoder('latin1').decode(await blob.arrayBuffer());
  }

  it('is a PDF with cover, observation summary, timeline, one page per event, and methodology', async () => {
    const { blob, pages } = buildReport(data, { timelinePng: PIXEL, images: { 'ev-1': PIXEL, 'ev-2': PIXEL } });
    // cover, observation summary, gaze summary, timeline, one page per event, methodology, privacy
    expect(pages).toBe(4 + events.length + 2);
    const raw = await text(blob);
    expect(raw.startsWith('%PDF')).toBe(true);
    expect(raw).toContain('FOV-20250101-ABC123');
    expect(raw).toContain('SESSION OBSERVATION SUMMARY');
    expect(raw).toContain('GAZE SUMMARY');
    expect(raw).toContain('TIME IN EACH BAND');
    expect(raw).toContain('SIGNALS INVOLVED');
    expect(raw).toContain('SESSION TIMELINE');
    expect(raw).toContain('METHODOLOGY');
    expect(raw).toContain('LIMITATIONS');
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
    expect(raw).toContain('POSSIBLE AI READING: 1');
    expect(raw).toContain('POSSIBLE INCONSISTENCY: 1');
    // PDF text strings store parentheses escaped as \( and \).
    expect(raw).toContain('Normal \\(0-39\\)');
    expect(raw).toContain('Alert \\(70-100\\)');
    expect(raw).toContain('Reading pattern');
    expect(raw).toContain('in 2 of 2 events');
  });

  it('still builds a complete report with no events', async () => {
    const { blob, pages } = buildReport({ ...data, events: [], degraded: [] }, { timelinePng: PIXEL, images: {} });
    expect(pages).toBe(6);
    expect(await text(blob)).toContain('No events were flagged in this session.');
  });

  it('says no gaze data was recorded when the gaze log is empty', async () => {
    const { blob } = buildReport(data, { timelinePng: PIXEL, images: {} });
    const raw = await text(blob);
    expect(raw).toContain('GAZE SUMMARY');
    expect(raw).toContain('No gaze data was recorded in this session.');
    expect(raw).not.toContain('DIRECTION BREAKDOWN');
    expect(raw).toContain('Eye close-up not available for this event');
  });
});

describe('PDF eye evidence', () => {
  const baseline: Baseline = {
    durationMs: 10000,
    blinkRatePerMin: 15,
    blinkSdPerMin: 4,
    earOpen: 0.3,
    earThreshold: 0.22,
    gazeSpreadH: 2,
    gazeSpreadV: 2,
    eyeContactRatio: 0.95,
    speechCadenceWpm: null,
  };
  const withEye = (e: EvidenceEvent): EvidenceEvent => ({
    ...e,
    imageSize: [640, 506],
    eyeImageSize: [480, 168],
    gaze: { ah: 22, av: 2, direction: 'away' },
  });
  const events = [withEye(sampleEvent('ev-1', 'AI_DETECTED', 42000, 78.4)), withEye(sampleEvent('ev-2', 'FALSE', 71000, 81.9))];
  // 60 s of gaze at 5 Hz: mostly center, with a stretch directed away.
  const gaze = Array.from({ length: 300 }, (_, i) => ({
    tMs: i * 200,
    ah: i >= 100 && i < 160 ? 22 : 1,
    av: 0,
  }));
  const data: ReportData = {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 60000,
    source: 'Local webcam',
    events,
    timeline: Array.from({ length: 61 }, (_, i) => ({ tMs: i * 1000, confidence: 20 })),
    degraded: [],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
    gaze,
    baseline,
  };
  const frame = (slot: 'BEFORE' | 'DURING' | 'AFTER', offsetMs: number) => ({
    slot,
    offsetMs,
    dataUrl: PIXEL,
    width: 160,
    height: 56,
  });
  const assets = {
    timelinePng: PIXEL,
    images: { 'ev-1': PIXEL, 'ev-2': PIXEL },
    eyeImages: { 'ev-1': PIXEL, 'ev-2': PIXEL },
    strips: {
      'ev-1': [
        frame('BEFORE', -4000),
        frame('BEFORE', -2000),
        frame('DURING', 0),
        frame('AFTER', 2000),
        frame('AFTER', 4000),
      ],
    },
  };

  async function text(blob: Blob): Promise<string> {
    return new TextDecoder('latin1').decode(await blob.arrayBuffer());
  }

  it('adds the gaze summary page after the observation summary, with direction, away time and eye contact', async () => {
    const { blob, pages } = buildReport(data, assets);
    expect(pages).toBe(4 + events.length + 2);
    const raw = await text(blob);
    expect(raw.indexOf('SESSION OBSERVATION SUMMARY')).toBeLessThan(raw.indexOf('GAZE SUMMARY'));
    expect(raw.indexOf('GAZE SUMMARY')).toBeLessThan(raw.indexOf('SESSION TIMELINE'));
    expect(raw).toContain("Left and right are the subject's own left and right");
    expect(raw).toContain('DIRECTION BREAKDOWN');
    expect(raw).toContain('CENTER');
    expect(raw).toContain('AWAY');
    // 60 samples of 200 ms directed away is 12 s.
    expect(raw).toContain('Total time gaze was directed away from the camera');
    expect(raw).toContain('Eye-contact ratio, this session: 0.80');
    expect(raw).toContain("this subject's own calibration baseline: 0.95");
    expect(raw).toContain('GAZE POSITION OVER THE SESSION');
    expect(raw).toContain("SUBJECT'S LEFT");
    expect(raw).toContain("SUBJECT'S RIGHT");
  });

  it('puts a caption with time, confidence, gaze direction and reason beside each close-up', async () => {
    const { blob } = buildReport(data, assets);
    const raw = await text(blob);
    expect(raw.match(/EYE REGION AT THE FLAGGED MOMENT/g)).toHaveLength(2);
    // Once in the page header and once in the caption.
    expect(raw.match(/CONFIDENCE 78\.4%/g)!.length).toBeGreaterThanOrEqual(2);
    expect(raw.match(/CONFIDENCE 81\.9%/g)!.length).toBeGreaterThanOrEqual(2);
    expect(raw).toContain('GAZE: directed away');
    expect(raw).toContain('REASON: Gaze moved steadily');
  });

  it('shows the before / during / after strip under the event when it exists', async () => {
    const { blob } = buildReport(data, assets);
    const raw = await text(blob);
    expect(raw.match(/BEFORE \/ DURING \/ AFTER/g)).toHaveLength(1);
    expect(raw).toContain('-4.0 s BEFORE');
    expect(raw).toContain('-2.0 s BEFORE');
    expect(raw).toContain('DURING');
    expect(raw).toContain('+2.0 s AFTER');
    expect(raw).toContain('+4.0 s AFTER');
  });

  it('keeps the eye-image privacy note and uses only hedged wording', async () => {
    const { blob } = buildReport(data, assets);
    const raw = await text(blob);
    expect(raw).toContain('Eye images stay on this device only and are removed by Wipe session data.');
    expect(raw).toContain('never replace one');
    expect(raw).not.toMatch(/trust/i);
    expect(raw).not.toMatch(/\blied\b|\blying\b|cheated/i);
  });

  it('builds a close-up page without a strip and without a full photo', async () => {
    const { blob, pages } = buildReport(data, { timelinePng: PIXEL, images: {}, eyeImages: { 'ev-1': PIXEL } });
    const raw = await text(blob);
    expect(pages).toBe(4 + events.length + 2);
    expect(raw).toContain('EYE REGION AT THE FLAGGED MOMENT');
    expect(raw).toContain('Annotated photo not available for this event');
    expect(raw).not.toContain('BEFORE / DURING / AFTER');
  });

  it('still builds when the event has no gaze sample', async () => {
    const noGaze = events.map((e) => ({ ...e, gaze: null }));
    const { blob } = buildReport({ ...data, events: noGaze }, assets);
    expect(await text(blob)).toContain('GAZE: not recorded for this event');
  });
});

describe('PDF wording, cover and privacy', () => {
  const events = [sampleEvent('ev-1', 'AI_DETECTED', 42000, 78.4), sampleEvent('ev-2', 'FALSE', 71000, 81.9)];
  const base: ReportData = {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 90000,
    source: 'Local webcam',
    events,
    timeline: Array.from({ length: 91 }, (_, i) => ({ tMs: i * 1000, confidence: 20 })),
    degraded: [],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
  };
  const text = async (d: ReportData) => {
    const { blob } = buildReport(d, { timelinePng: PIXEL, images: {} });
    return new TextDecoder('latin1').decode(await blob.arrayBuffer());
  };

  it('uses the observation title and never the old forensic or integrity wording', async () => {
    const raw = await text(base);
    expect(raw).toContain('GAZE OBSERVATION REPORT');
    expect(raw).toContain('INTERVIEW OBSERVATION SUMMARY');
    expect(raw).not.toMatch(/forensic|integrity/i);
  });

  it('names the flags POSSIBLE AI READING and POSSIBLE INCONSISTENCY everywhere', async () => {
    const raw = await text(base);
    expect(raw).toContain('EVENT 1: POSSIBLE AI READING');
    expect(raw).toContain('EVENT 2: POSSIBLE INCONSISTENCY');
    expect(raw).not.toContain('AI DETECTED');
    expect(raw).not.toMatch(/\bFALSE\b/);
  });

  it('states the speech choice on its own cover line', async () => {
    expect(await text({ ...base, speech: 'enabled' })).toContain('Speech analysis: enabled');
    expect(await text({ ...base, speech: 'not-enabled' })).toContain('Speech analysis: not enabled \\(by choice\\)');
    expect(await text({ ...base, speech: 'demo' })).toContain('Speech analysis: not used \\(demo mode\\)');
    expect(await text(base)).toContain('Speech analysis: not recorded for this session');
  });

  it('does not list leaving speech off as a degraded mode, even in a session stored by an older version', async () => {
    const raw = await text({ ...base, speech: 'not-enabled', degraded: ['Speech analysis off (visual signals only)'] });
    expect(raw).not.toContain('Speech analysis off');
    expect(raw).toContain('None recorded');
    const kept = await text({ ...base, speech: 'enabled', degraded: ['No transcript (visual signals only)'] });
    expect(kept).toContain('No transcript');
  });

  it('has a privacy section on the methodology page covering local processing, speech and storage', async () => {
    const raw = await text(base);
    expect(raw).toContain('PRIVACY');
    expect(raw).toContain('run entirely in your browser');
    expect(raw).toContain('Speech analysis is optional and off by default');
    expect(raw).toContain('may send microphone audio');
    expect(raw).toContain('transcript excerpts');
    expect(raw).toContain('removed by Wipe session data');
    expect(raw).toContain('never replace one');
    expect(raw).not.toMatch(/trust/i);
  });
});
describe('PDF video quality line', () => {
  const dark = (startMs: number, endMs: number) => ({ kind: 'dark' as const, startMs, endMs });
  const blurry = (startMs: number, endMs: number) => ({ kind: 'blurry' as const, startMs, endMs });

  it('adds up the seconds by kind and rounds them', () => {
    expect(qualityTotals([dark(0, 4000), blurry(10000, 13400), dark(20000, 28600)])).toEqual({ darkS: 13, blurryS: 3 });
    expect(qualityTotals([])).toEqual({ darkS: 0, blurryS: 0 });
    expect(qualityTotals([dark(5000, 3000)])).toEqual({ darkS: 0, blurryS: 0 });
  });

  it('says no problems were recorded when the check ran and found none', () => {
    expect(qualityLine([])).toBe('No video quality problems recorded');
  });

  it('gives the unusable seconds for each kind that occurred', () => {
    expect(qualityLine([dark(0, 12000)])).toBe('Video quality: unusable for 12 s (dark)');
    expect(qualityLine([blurry(0, 4000)])).toBe('Video quality: unusable for 4 s (blurry)');
    expect(qualityLine([dark(0, 12000), blurry(20000, 24000)])).toBe('Video quality: unusable for 12 s (dark) / 4 s (blurry)');
  });

  it('does not claim "no problems" for a demo or for a session stored before the check existed', () => {
    expect(qualityLine(undefined)).toBe('Video quality: not recorded for this session');
    expect(qualityLine(undefined, true)).toContain('not checked');
    expect(qualityLine([], true)).toContain('not checked');
  });

  const base: ReportData = {
    caseId: 'FOV-20250101-ABC123',
    startedAt: Date.UTC(2025, 0, 1, 12, 0, 0),
    durationMs: 90000,
    source: 'Local webcam',
    events: [],
    timeline: Array.from({ length: 91 }, (_, i) => ({ tMs: i * 1000, confidence: 20 })),
    degraded: [],
    cfg: { alertThreshold: 75, cooldownMs: 10000, alpha: 0.2, aiSustainMs: 4000 },
  };
  const text = async (d: ReportData) => {
    const { blob, pages } = buildReport(d, { timelinePng: PIXEL, images: {} });
    return { raw: new TextDecoder('latin1').decode(await blob.arrayBuffer()), pages };
  };

  it('prints the line on the cover, with a note about the timeline, when there was unusable video', async () => {
    const { raw } = await text({ ...base, speech: 'not-enabled', quality: [dark(0, 12000), blurry(30000, 34000)] });
    expect(raw).toContain('Video quality: unusable for 12 s \\(dark\\) / 4 s \\(blurry\\)');
    expect(raw).toContain('too dark or too blurry to analyze');
    expect(raw).toContain('count them as Normal');
    expect(raw).not.toMatch(/trust|forensic/i);
  });

  it('prints "No video quality problems recorded" on the cover, without the note', async () => {
    const { raw } = await text({ ...base, speech: 'not-enabled', quality: [] });
    expect(raw).toContain('No video quality problems recorded');
    expect(raw).not.toContain('too dark or too blurry');
  });

  it('says it was not checked in demo mode', async () => {
    const { raw } = await text({ ...base, speech: 'demo' });
    expect(raw).toContain('Video quality: not checked');
  });

  it('does not add a page to the report', async () => {
    const plain = await text({ ...base, speech: 'not-enabled', quality: [] });
    const withProblems = await text({ ...base, speech: 'not-enabled', quality: [dark(0, 12000), blurry(30000, 34000)] });
    expect(withProblems.pages).toBe(plain.pages);
  });
});