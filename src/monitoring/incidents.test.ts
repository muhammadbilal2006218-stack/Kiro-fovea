import { describe, expect, it } from 'vitest';
import { DEFAULT_MONITORING_CONFIG, resolveConfig } from './config';
import {
  CAMERA_ISSUE_TEXT,
  INCIDENT_LABEL,
  OUT_OF_FRAME_BANNER,
  cameraIssueReason,
  incidentTitle,
  outOfFrameReason,
  phoneUseReason,
  signalWords,
  warningsText,
} from './incidents';

/** Words that would present a pattern as a finding about the person. */
const ACCUSING = /\b(cheat\w*|fraud\w*|lying|liar|guilty|dishonest|forensic|integrity|proof|caught|fake|deceiv\w*)\b/i;

describe('wording', () => {
  const all = [
    OUT_OF_FRAME_BANNER,
    ...Object.values(INCIDENT_LABEL),
    ...Object.values(CAMERA_ISSUE_TEXT).flatMap((t) => [t.title, t.message, t.log]),
    outOfFrameReason(12000),
    phoneUseReason('down', 3),
    phoneUseReason('left', 2),
    phoneUseReason('right', 2),
    phoneUseReason(null, 2),
  ];

  it('never accuses anyone', () => {
    for (const text of all) expect(text).not.toMatch(ACCUSING);
  });

  it('uses the hedged phrases the spec asks for', () => {
    expect(phoneUseReason('down', 2)).toMatch(/Possible phone use/);
    expect(phoneUseReason('down', 2)).toMatch(/pattern consistent with reading from a screen/);
    expect(phoneUseReason('down', 2)).toMatch(/For human review/);
    expect(outOfFrameReason(5000)).toMatch(/For human review/);
  });

  it('says the banner text exactly', () => {
    expect(OUT_OF_FRAME_BANNER).toBe("We can't see you. Please return to the camera view.");
  });

  it('names the spot, never a conclusion', () => {
    expect(phoneUseReason('down', 2)).toMatch(/below the camera/);
    expect(phoneUseReason('left', 2)).toMatch(/beside the laptop/);
    expect(phoneUseReason('right', 2)).toMatch(/beside the laptop/);
  });

  it('rounds the absence to whole seconds and never says 0', () => {
    expect(outOfFrameReason(4400)).toMatch(/about 4 seconds/);
    expect(outOfFrameReason(100)).toMatch(/about 1 seconds/);
  });

  it('has a clear message and a log line for every camera problem', () => {
    for (const kind of Object.keys(CAMERA_ISSUE_TEXT) as Array<keyof typeof CAMERA_ISSUE_TEXT>) {
      expect(CAMERA_ISSUE_TEXT[kind].message.length).toBeGreaterThan(20);
      expect(cameraIssueReason(kind)).toBe(CAMERA_ISSUE_TEXT[kind].log);
    }
  });
});

describe('small helpers', () => {
  it('formats the warnings counter and caps it at the maximum', () => {
    expect(warningsText(2, 5)).toBe('2/5');
    expect(warningsText(7, 5)).toBe('5/5');
    expect(warningsText(0, 5)).toBe('0/5');
  });

  it('lists signals as percentages', () => {
    expect(signalWords([{ name: 'gaze', strength: 0.634 }])).toBe('gaze 63%');
    expect(signalWords([])).toBe('none');
  });

  it('titles incidents', () => {
    expect(incidentTitle({ type: 'out_of_frame' })).toBe('OUT OF FRAME');
    expect(incidentTitle({ type: 'possible_phone_use' })).toBe('POSSIBLE PHONE USE');
    expect(incidentTitle({ type: 'camera_issue', detail: 'permission_denied' })).toBe('CAMERA ACCESS DENIED');
  });
});

describe('config', () => {
  it('has the defaults the spec names', () => {
    const c = DEFAULT_MONITORING_CONFIG;
    expect(c.absenceThresholdMs).toBe(3000);
    expect(c.cooldownMs).toBe(10000);
    expect(c.maxWarnings).toBe(5);
    expect(c.phoneUseWindowMs).toBe(5000);
    expect(c.minRepeats).toBe(2);
    expect(c.checkIntervalMs).toBe(250);
    expect(c.weights.object).toBeLessThan(c.weights.gaze);
  });

  it('merges a partial config over the defaults', () => {
    const c = resolveConfig({ absenceThresholdMs: 5000, weights: { gaze: 0.5 } });
    expect(c.absenceThresholdMs).toBe(5000);
    expect(c.weights.gaze).toBe(0.5);
    expect(c.weights.headPose).toBe(DEFAULT_MONITORING_CONFIG.weights.headPose);
  });

  it('clamps out-of-range values and rejects non-numbers', () => {
    const c = resolveConfig({ absenceThresholdMs: 0, checkIntervalMs: 1, maxWarnings: 999, minRepeats: -4 });
    expect(c.absenceThresholdMs).toBe(500);
    expect(c.checkIntervalMs).toBe(50);
    expect(c.maxWarnings).toBe(100);
    expect(c.minRepeats).toBe(1);
    const bad = resolveConfig({ cooldownMs: Number.NaN, phoneUseWindowMs: 'soon' as unknown as number });
    expect(bad.cooldownMs).toBe(DEFAULT_MONITORING_CONFIG.cooldownMs);
    expect(bad.phoneUseWindowMs).toBe(DEFAULT_MONITORING_CONFIG.phoneUseWindowMs);
  });

  it('keeps ramps pointing the right way', () => {
    const c = resolveConfig({ directedMin: 0.9, directedFull: 0.5, head: { pitchMinDeg: 20, pitchFullDeg: 10, yawMinDeg: 30, yawFullDeg: 5 } });
    expect(c.directedFull).toBeGreaterThan(c.directedMin);
    expect(c.head.pitchFullDeg).toBeGreaterThan(c.head.pitchMinDeg);
    expect(c.head.yawFullDeg).toBeGreaterThan(c.head.yawMinDeg);
  });

  it('keeps the snapshots off until asked', () => {
    expect(DEFAULT_MONITORING_CONFIG.snapshots.enabled).toBe(false);
    expect(resolveConfig({ snapshots: { enabled: true, max: 3 } }).snapshots).toMatchObject({ enabled: true, max: 3 });
  });

  it('switches the phone check off in notes mode by default', () => {
    expect(DEFAULT_MONITORING_CONFIG.notesScale).toBe(0);
  });
});
