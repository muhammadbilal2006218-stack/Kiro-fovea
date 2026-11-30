import { describe, expect, it } from 'vitest';
import { ZERO_SIGNALS } from '../fusion/engine';
import { DEFAULT_CONFIG } from '../fusion/config';
import {
  explain,
  explainReasons,
  primaryReason,
  REASON_ACTIVE,
  readingCycles,
  readingSentence,
  type ExplainInput,
} from './explain';

const ai = (over: Partial<typeof ZERO_SIGNALS>, manual = false): ExplainInput => ({
  type: 'AI_DETECTED',
  signals: { ...ZERO_SIGNALS, ...over },
  contradiction: null,
  manual,
});
const falseEv = (over: Partial<typeof ZERO_SIGNALS>, contradiction: ExplainInput['contradiction'] = null): ExplainInput => ({
  type: 'FALSE',
  signals: { ...ZERO_SIGNALS, ...over },
  contradiction,
  manual: false,
});

describe('the line-reading sentence is direction-neutral', () => {
  it('never says which way the gaze moved, for any cycle count', () => {
    for (const rhythm of [0.41, 0.5, 0.75, 1]) {
      const s = readingSentence(rhythm);
      expect(s).not.toMatch(/left|right|leftward|rightward|clockwise/i);
      expect(s).toContain('in one direction');
    }
  });

  it('is hedged: it says the pattern can resemble reading, and never that anyone read anything', () => {
    for (const rhythm of [0.5, 1]) {
      expect(readingSentence(rhythm)).toContain('can resemble');
      expect(readingSentence(rhythm)).not.toMatch(/\b(proof|prove|cheat|lie|lied|read from)\b/i);
    }
  });

  it('stays free of left and right in the whole explanation of an event, not only in this sentence', () => {
    for (const e of [ai({ rhythm: 1, fixation: 0.9, regularity: 0.9, eyeContact: 0.9, dwell: 0.9 }), ai({ rhythm: 0.5 })]) {
      expect(explain(e).join(' ')).not.toMatch(/left.to.right|\bleft\b|\bright\b/i);
    }
  });
});

describe('the line-reading sentence is count-aware', () => {
  const full = DEFAULT_CONFIG.reading.fullCycles;

  it('recovers the number of cycles from the rhythm value', () => {
    expect(full).toBe(2); // the numbers below assume the detector's full-score count
    expect(readingCycles(0)).toBe(0);
    expect(readingCycles(-1)).toBe(0);
    expect(readingCycles(Number.NaN)).toBe(0);
    expect(readingCycles(0.5)).toBe(1); // one cycle
    expect(readingCycles(1)).toBe(2); // the full score, so "at least 2"
    expect(readingCycles(0.01)).toBe(1); // any positive rhythm is at least one cycle
    expect(readingCycles(5)).toBe(2); // capped, like the detector's own score
  });

  it('follows a different full-score count when one is given', () => {
    expect(readingCycles(0.5, 6)).toBe(3);
    expect(readingCycles(1, 6)).toBe(6);
  });

  it('says "at least once" for a single cycle and never "repeatedly" or a count', () => {
    const s = readingSentence(0.5);
    expect(s).toContain('at least once');
    expect(s).not.toMatch(/repeated|times|line-by-line/i);
    expect(s).toContain('reading a line of text');
  });

  it('says "at least N times" for more than one cycle', () => {
    const s = readingSentence(1);
    expect(s).toContain('at least 2 times');
    expect(s).toContain('line-by-line reading');
    expect(s).not.toContain('at least once');
  });

  it('uses the single-cycle wording right above the active level, and the count wording at the full score', () => {
    expect(explain(ai({ rhythm: REASON_ACTIVE + 1e-6 }))[0]).toContain('at least once');
    expect(explain(ai({ rhythm: 1 }))[0]).toContain('at least 2 times');
  });
});

describe('explainReasons and explain', () => {
  it('give the same lines in the same order', () => {
    const e = ai({ rhythm: 1, fixation: 0.8, regularity: 0.7, eyeContact: 0.6, dwell: 0.5 });
    expect(explain(e)).toEqual(explainReasons(e).map((r) => r.text));
    expect(explain(e)).toHaveLength(5);
  });

  it('tag each line with the signal behind it and its strength', () => {
    const r = explainReasons(ai({ rhythm: 1, fixation: 0.8 }));
    expect(r.map((x) => x.signal)).toEqual(['rhythm', 'fixation']);
    expect(r.map((x) => x.weight)).toEqual([1, 0.8]);
  });

  it('tag the held-away line with the strongest of the signals that justify it', () => {
    const r = explainReasons(ai({ rhythm: 0, fixation: 0.5, dwell: 0.9, eyeContact: 0.6 }));
    expect(r[0]).toMatchObject({ signal: 'heldAway', weight: 0.9 });
  });

  it('keep the manual-scenario note last, with the lowest weight', () => {
    const r = explainReasons(ai({ fixation: 0.9 }, true));
    expect(r[r.length - 1]).toMatchObject({ signal: 'manual', weight: -1 });
  });
});

describe('primaryReason: the most relevant reason, not just the first line', () => {
  it('is the line behind the strongest signal', () => {
    // A single reading cycle (rhythm 0.5) is first in the list, but the held-away gaze is stronger.
    const e = ai({ rhythm: 0.5, fixation: 0.9 });
    expect(explain(e)[0]).toContain('drifted slowly');
    expect(primaryReason(e)).toContain('Gaze rested on one region');
  });

  it('is the reading sentence when the rhythm is the strongest', () => {
    expect(primaryReason(ai({ rhythm: 1, fixation: 0.8 }))).toContain('at least 2 times');
  });

  it('breaks a tie in favor of the earlier line, which is the more specific one', () => {
    expect(primaryReason(ai({ rhythm: 1, fixation: 1 }))).toContain('drifted slowly');
    expect(primaryReason(falseEv({ contradiction: 1, darting: 1 }))).toContain('statement');
  });

  it('puts a contradiction first for a POSSIBLE INCONSISTENCY flag, quoting both statements', () => {
    const e = falseEv({ contradiction: 1, darting: 0.8 }, { earlier: 'I have 5 years.', later: 'I have 8 years.' });
    const text = primaryReason(e);
    expect(text).toContain('I have 5 years.');
    expect(text).toContain('I have 8 years.');
  });

  it('chooses darting over a weaker blink spike and a weaker pause', () => {
    expect(primaryReason(falseEv({ darting: 0.9, blink: 0.5, latency: 0.45 }))).toContain('darted');
    expect(primaryReason(falseEv({ darting: 0.5, blink: 0.9 }))).toContain('Blink rate');
  });

  it('never picks the manual-scenario note over a real reason', () => {
    const text = primaryReason(ai({ rhythm: 0, fixation: 0.5 }, true));
    expect(text).not.toContain('manual demo scenario');
  });

  it('falls back to the weaker-indicators sentence when no signal is active, and still not to the manual note', () => {
    expect(primaryReason(ai({}))).toContain('Several weaker indicators');
    expect(primaryReason(ai({}, true))).toContain('Several weaker indicators');
  });

  it('only counts a signal that is above the active level', () => {
    expect(primaryReason(ai({ rhythm: REASON_ACTIVE, fixation: REASON_ACTIVE }))).toContain('Several weaker indicators');
  });
});
