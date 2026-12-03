import { describe, expect, it } from 'vitest';
import { unhashedIntegrity } from '../evidence/integrity';
import { explain } from '../evidence/explain';
import type { GazePoint } from '../evidence/gazeLog';
import type { EvidenceEvent } from '../evidence/types';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { buildReport, type ReportAssets, type ReportData } from './buildReport';

// A 1x1 PNG, enough for jsPDF to embed.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function event(
  id: string,
  type: 'AI_DETECTED' | 'FALSE',
  signals: Partial<typeof ZERO_SIGNALS>,
  contradiction: EvidenceEvent['contradiction'] = null,
): EvidenceEvent {
  const full = { ...ZERO_SIGNALS, ...signals };
  return {
    id,
    type,
    tMs: type === 'AI_DETECTED' ? 42000 : 71000,
    confidence: 80,
    signals: full,
    contributions: { ...emptyContributions(), reading: 40, darting: 10 },
    transcript: '',
    contradiction,
    manual: false,
    explanation: explain({ type, signals: full, contradiction, manual: false }),
    image: null,
    imageSize: [640, 506],
    eyeImageSize: [480, 261],
  };
}

const centerGaze: GazePoint[] = Array.from({ length: 150 }, (_, i) => ({ tMs: i * 200, ah: 1, av: 0 }));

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
    speech: 'not-enabled',
    integrity: unhashedIntegrity({ caseId: 'FOV-20250101-ABC123', events: [], audit: [], startedAt: 0, endedAt: 0, generatedAt: 0, durationMs: 90000, source: 'Local webcam', simulated: false, speechAnalysis: 'off', baselineBlinkRatePerMin: null, baselineEyeContactRatio: null, appVersion: 'test', config: {}, degraded: [], imageCap: 50 }),
    ...over,
  };
}

async function pdfText(d: ReportData, assets: ReportAssets = { timelinePng: PIXEL, images: {} }): Promise<string> {
  return new TextDecoder('latin1').decode(await buildReport(d, assets).blob.arrayBuffer());
}

describe('gaze summary: the note under the direction breakdown', () => {
  const NOTE = 'LEFT, RIGHT, UP and DOWN count only gaze within the away limits';

  it('says that LEFT, RIGHT, UP and DOWN only count gaze inside the away limits, and sits between the breakdown and the observed time', async () => {
    const raw = await pdfText(data({ gaze: centerGaze }));
    expect(raw).toContain(NOTE);
    expect(raw.indexOf('DIRECTION BREAKDOWN')).toBeGreaterThan(-1);
    expect(raw.indexOf(NOTE)).toBeGreaterThan(raw.indexOf('DIRECTION BREAKDOWN'));
    expect(raw.indexOf(NOTE)).toBeLessThan(raw.indexOf('Observed gaze time'));
  });

  it('says that anything beyond the limits is AWAY, and keeps the limits and the AWAY label on the page', async () => {
    const raw = await pdfText(data({ gaze: centerGaze }));
    expect(raw).toContain('AWAY');
    expect(raw).toContain('whichever way it points');
    expect(raw).toContain('14 deg sideways');
  });

  it('is not printed when no gaze data was recorded', async () => {
    const raw = await pdfText(data());
    expect(raw).toContain('No gaze data was recorded in this session.');
    expect(raw).not.toContain(NOTE);
  });

  it('keeps the statement that left and right are the subject\'s own', async () => {
    const raw = await pdfText(data({ gaze: centerGaze }));
    expect(raw).toContain("Left and right are the subject's own left and right");
  });
});

describe('event page caption: the most relevant reason, not just the first line', () => {
  const assets = (ids: string[]): ReportAssets => ({
    timelinePng: PIXEL,
    images: Object.fromEntries(ids.map((id) => [id, PIXEL])),
    eyeImages: Object.fromEntries(ids.map((id) => [id, PIXEL])),
  });

  it('uses the strongest signal: held-away gaze beats a single weak reading cycle that comes first in the list', async () => {
    const e = event('ev-1', 'AI_DETECTED', { rhythm: 0.5, fixation: 0.9 });
    expect(e.explanation[0]).toContain('drifted slowly'); // the first line is the weaker one
    const raw = await pdfText(data({ events: [e] }), assets(['ev-1']));
    expect(raw).toContain('REASON: Gaze rested on one');
    expect(raw).not.toContain('REASON: Gaze drifted');
    // The full list below still carries every reason, including the first one.
    expect(raw).toContain('WHY IT WAS FLAGGED');
    expect(raw).toContain('drifted slowly');
  });

  it('uses the reading sentence when the rhythm is the strongest', async () => {
    const raw = await pdfText(data({ events: [event('ev-1', 'AI_DETECTED', { rhythm: 1, fixation: 0.8 })] }), assets(['ev-1']));
    expect(raw).toContain('REASON: Gaze drifted slowly');
  });

  it('uses the conflicting statements for a POSSIBLE INCONSISTENCY flag', async () => {
    const e = event('ev-2', 'FALSE', { contradiction: 1, darting: 0.8 }, { earlier: 'I have 5 years.', later: 'I have 8 years.' });
    const raw = await pdfText(data({ events: [e] }), assets(['ev-2']));
    expect(raw).toContain('REASON: Two statements appear to');
  });

  it('still prints time, confidence and gaze direction in the caption', async () => {
    const e = { ...event('ev-1', 'AI_DETECTED', { rhythm: 1 }), gaze: { ah: 1, av: 20, direction: 'away' as const } };
    const raw = await pdfText(data({ events: [e] }), assets(['ev-1']));
    expect(raw).toContain('EYE REGION AT THE FLAGGED MOMENT');
    // The caption column is narrow, so "downward" wraps onto its own line. Assert the two halves separately.
    expect(raw).toContain('GAZE: directed away from the camera');
    expect(raw).toContain('downward');
  });
});

describe('methodology: the reading indicator is direction-neutral', () => {
  it('says the drifts are in one direction, and never left-to-right, anywhere in the PDF', async () => {
    const raw = await pdfText(data({ events: [event('ev-1', 'AI_DETECTED', { rhythm: 1 })], gaze: centerGaze }));
    expect(raw).toContain('Reading indicators: repeated slow drifts');
    expect(raw).not.toMatch(/left.to.right/i);
  });

  it('keeps the disclaimer and the hedged wording on the same report', async () => {
    const raw = await pdfText(data({ events: [event('ev-1', 'AI_DETECTED', { rhythm: 1 })] }));
    expect(raw).toContain('not proof of deception or cheating');
    expect(raw).toContain('never replace one');
    expect(raw).not.toMatch(/trust|forensic|integrity|suspicious/i);
  });
});

describe('PDF document title', () => {
  it('is "Fovea gaze observation report" with the case ID, and never "dossier"', async () => {
    const raw = await pdfText(data());
    expect(raw).toContain('/Title (Fovea gaze observation report FOV-20250101-ABC123)');
    expect(raw).not.toMatch(/dossier/i);
  });
});
