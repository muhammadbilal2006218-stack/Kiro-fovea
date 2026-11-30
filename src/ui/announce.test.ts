import { describe, expect, it } from 'vitest';
import { calibrationAnnouncement } from './announce';
import { canTakeFocus, nextTabTarget, pickReturnFocus } from './focusTrap';

describe('calibrationAnnouncement', () => {
  it('says the same thing for every value inside one quarter, so a screen reader is not told ten times a second', () => {
    const texts = new Set<string>();
    for (let pct = 0; pct <= 24; pct++) texts.add(calibrationAnnouncement('measuring', pct));
    expect([...texts]).toEqual(['Measuring baseline.']);
  });

  it('changes only at 25, 50 and 75 percent', () => {
    expect(calibrationAnnouncement('measuring', 24)).toBe('Measuring baseline.');
    expect(calibrationAnnouncement('measuring', 25)).toBe('Measuring baseline: 25 percent.');
    expect(calibrationAnnouncement('measuring', 49)).toBe('Measuring baseline: 25 percent.');
    expect(calibrationAnnouncement('measuring', 50)).toBe('Measuring baseline: 50 percent.');
    expect(calibrationAnnouncement('measuring', 74)).toBe('Measuring baseline: 50 percent.');
    expect(calibrationAnnouncement('measuring', 75)).toBe('Measuring baseline: 75 percent.');
  });

  it('never announces 100 percent, because "Calibration complete" is announced separately', () => {
    for (const pct of [90, 99, 100, 150]) expect(calibrationAnnouncement('measuring', pct)).toBe('Measuring baseline: 75 percent.');
  });

  it('gives only four different texts across the whole 0 to 100 range', () => {
    const texts = new Set<string>();
    for (let pct = 0; pct <= 100; pct++) texts.add(calibrationAnnouncement('measuring', pct));
    expect(texts.size).toBe(4);
  });

  it('copes with a value that is not a number or is out of range', () => {
    expect(calibrationAnnouncement('measuring', Number.NaN)).toBe('Measuring baseline.');
    expect(calibrationAnnouncement('measuring', -20)).toBe('Measuring baseline.');
  });

  it('announces each of the other steps once, with no changing numbers', () => {
    const loading = calibrationAnnouncement('loading', 0);
    const waiting = calibrationAnnouncement('waiting', 0);
    const video = calibrationAnnouncement('video', 0);
    expect(new Set([loading, waiting, video]).size).toBe(3);
    for (const pct of [0, 30, 80]) {
      expect(calibrationAnnouncement('loading', pct)).toBe(loading);
      expect(calibrationAnnouncement('waiting', pct)).toBe(waiting);
      expect(calibrationAnnouncement('video', pct)).toBe(video);
    }
    expect(video).toMatch(/waiting for usable video/);
    expect(waiting).toMatch(/face the camera/);
  });
});

describe('nextTabTarget', () => {
  it('wraps forward from the last control to the first', () => {
    expect(nextTabTarget(2, 1, false)).toBe(0);
  });

  it('wraps backward from the first control to the last', () => {
    expect(nextTabTarget(2, 0, true)).toBe(1);
  });

  it('leaves ordinary steps to the browser', () => {
    expect(nextTabTarget(3, 0, false)).toBeNull();
    expect(nextTabTarget(3, 1, false)).toBeNull();
    expect(nextTabTarget(3, 2, true)).toBeNull();
  });

  it('pulls focus back in when it is outside the dialog', () => {
    expect(nextTabTarget(2, -1, false)).toBe(0);
    expect(nextTabTarget(2, -1, true)).toBe(1);
  });

  it('does nothing when there is nothing to focus', () => {
    expect(nextTabTarget(0, -1, false)).toBeNull();
  });

  it('keeps a single control in place', () => {
    expect(nextTabTarget(1, 0, false)).toBe(0);
    expect(nextTabTarget(1, 0, true)).toBe(0);
  });
});

describe('pickReturnFocus', () => {
  const el = (over: Partial<{ isConnected: boolean; disabled: boolean; aria: string | null }> = {}) => ({
    isConnected: over.isConnected ?? true,
    disabled: over.disabled ?? false,
    getAttribute: (name: string) => (name === 'aria-disabled' ? (over.aria ?? null) : null),
  });

  it('returns the trigger when it can take focus', () => {
    const trigger = el();
    expect(pickReturnFocus([trigger, el()])).toBe(trigger);
  });

  it('skips a disabled trigger (End session is disabled once the session ends)', () => {
    const fallback = el();
    expect(pickReturnFocus([el({ disabled: true }), fallback])).toBe(fallback);
  });

  it('skips a trigger that is no longer on the page', () => {
    const fallback = el();
    expect(pickReturnFocus([el({ isConnected: false }), fallback])).toBe(fallback);
  });

  it('skips an element marked aria-disabled', () => {
    const fallback = el();
    expect(pickReturnFocus([el({ aria: 'true' }), fallback])).toBe(fallback);
  });

  it('skips missing elements and returns null when nothing is usable', () => {
    expect(pickReturnFocus([null, undefined, el({ disabled: true })])).toBeNull();
    expect(pickReturnFocus([])).toBeNull();
  });

  it('canTakeFocus rejects null', () => {
    expect(canTakeFocus(null)).toBe(false);
    expect(canTakeFocus(undefined)).toBe(false);
  });
});
