import { describe, expect, it } from 'vitest';
import type { EvidenceEvent, TimelinePoint } from '../evidence/types';
import { ZERO_SIGNALS } from '../fusion/engine';
import { emptyContributions } from '../fusion/fuse';
import { bandName, bandRangeLabel, MAX_GAP_MS, summarize } from './observationSummary';

const pt = (tMs: number, confidence: number): TimelinePoint => ({ tMs, confidence });

function ev(id: string, type: 'AI_DETECTED' | 'FALSE', contributions: Partial<ReturnType<typeof emptyContributions>>): EvidenceEvent {
  return {
    id,
    type,
    tMs: 1000,
    confidence: 80,
    signals: ZERO_SIGNALS,
    contributions: { ...emptyContributions(), ...contributions },
    transcript: '',
    contradiction: null,
    manual: false,
    explanation: [],
    image: null,
    imageSize: null,
  };
}

describe('bandName', () => {
  it('uses the gauge band edges', () => {
    expect(bandName(39.9)).toBe('NORMAL');
    expect(bandName(40)).toBe('SUSPICIOUS');
    expect(bandName(69.9)).toBe('SUSPICIOUS');
    expect(bandName(70)).toBe('ALERT');
  });
});

describe('summarize: time in each band', () => {
  it('adds up the time spent in each band', () => {
    // 11 samples one second apart: 5 s normal, 3 s suspicious, 2 s alert (the last sample has no interval).
    const tl = [...Array(5).fill(10), ...Array(3).fill(50), ...Array(3).fill(80)].map((c, i) => pt(i * 1000, c));
    const s = summarize(tl, [], 10000);
    const by = Object.fromEntries(s.bandTimes.map((b) => [b.band, b.ms]));
    expect(by).toEqual({ NORMAL: 5000, SUSPICIOUS: 3000, ALERT: 2000 });
    expect(s.observedMs).toBe(10000);
    expect(s.bandTimes.reduce((a, b) => a + b.fraction, 0)).toBeCloseTo(1);
    expect(s.bandTimes.map((b) => b.band)).toEqual(['NORMAL', 'SUSPICIOUS', 'ALERT']);
  });

  it('does not count a long gap as observed time', () => {
    const s = summarize([pt(0, 10), pt(1000, 10), pt(61000, 80)], [], 61000);
    expect(s.observedMs).toBe(1000 + MAX_GAP_MS);
    expect(s.bandTimes[0].ms).toBe(1000 + MAX_GAP_MS);
    expect(s.bandTimes[2].ms).toBe(0);
  });

  it('handles empty and single-point timelines without dividing by zero', () => {
    for (const tl of [[], [pt(0, 99)]]) {
      const s = summarize(tl, [], 5000);
      expect(s.observedMs).toBe(0);
      expect(s.bandTimes.every((b) => b.ms === 0 && b.fraction === 0)).toBe(true);
    }
  });

  it('ignores out-of-order points', () => {
    const s = summarize([pt(2000, 10), pt(1000, 10), pt(2000, 10)], [], 3000);
    expect(s.observedMs).toBe(1000);
  });
});

describe('summarize: flagged moments and signals', () => {
  it('counts events by type', () => {
    const s = summarize([], [ev('a', 'AI_DETECTED', {}), ev('b', 'FALSE', {}), ev('c', 'FALSE', {})], 0);
    expect([s.flaggedCount, s.aiDetectedCount, s.falseCount]).toEqual([3, 1, 2]);
  });

  it('lists involved signals, most frequent first, ignoring tiny contributions', () => {
    const events = [
      ev('a', 'AI_DETECTED', { reading: 50, darting: 20, dwell: 6.5, latency: 0.4 }),
      ev('b', 'FALSE', { reading: 10, contradiction: 30 }),
    ];
    const s = summarize([], events, 0);
    expect(s.signals.map((x) => x.id)).toEqual(['reading', 'contradiction', 'darting', 'dwell']);
    expect(s.signals[0]).toMatchObject({ eventCount: 2, totalPoints: 60, label: 'Reading pattern' });
    expect(s.signals.some((x) => x.id === 'latency')).toBe(false);
  });

  it('has no signals and no events for an empty session', () => {
    const s = summarize([], [], 0);
    expect(s.signals).toEqual([]);
    expect(s.flaggedCount).toBe(0);
  });

  it('has no single score field', () => {
    const keys = Object.keys(summarize([], [], 0));
    expect(keys.some((k) => /score|trust|verdict/i.test(k))).toBe(false);
  });
});

describe('bandRangeLabel: the middle band is called Elevated', () => {
  it('labels the three bands with their ranges', () => {
    expect(bandRangeLabel('NORMAL')).toBe('Normal (0-39)');
    expect(bandRangeLabel('SUSPICIOUS')).toBe('Elevated (40-69)'); // the code identifier is unchanged, the words are not
    expect(bandRangeLabel('ALERT')).toBe('Alert (70-100)');
  });

  it('follows custom band edges', () => {
    const bands = { yellow: 30, red: 60 };
    expect(bandRangeLabel('NORMAL', bands)).toBe('Normal (0-29)');
    expect(bandRangeLabel('SUSPICIOUS', bands)).toBe('Elevated (30-59)');
    expect(bandRangeLabel('ALERT', bands)).toBe('Alert (60-100)');
  });

  it('never shows the old word to a reader', () => {
    for (const band of ['NORMAL', 'SUSPICIOUS', 'ALERT'] as const) expect(bandRangeLabel(band)).not.toMatch(/suspicious/i);
  });
});