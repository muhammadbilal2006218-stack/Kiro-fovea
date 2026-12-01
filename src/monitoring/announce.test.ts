import { describe, expect, it } from 'vitest';
import { announcementsFor, FACE_RETURNED_TEXT, PHONE_FLAGGED_TEXT, sameMonitorState } from './announce';
import { CAMERA_ISSUE_TEXT, MONITORING_CONSENT, MONITORING_FALSE_POSITIVE_NOTE, OUT_OF_FRAME_BANNER } from './incidents';
import type { Incident, MonitorEvent, MonitorState } from './types';

const state = (over: Partial<MonitorState> = {}): MonitorState => ({
  status: 'ok',
  suspendedBy: null,
  phone: 'watching',
  warnings: 0,
  maxWarnings: 5,
  bannerVisible: false,
  absenceMs: 0,
  phoneScore: 0,
  signals: [],
  ...over,
});

const inc = (over: Partial<Incident> = {}): Incident => ({
  id: 'a',
  candidateId: null,
  sessionId: 's',
  type: 'out_of_frame',
  startMs: 0,
  endMs: null,
  durationMs: 0,
  signals: [],
  reason: '',
  reviewed: 'none',
  ...over,
});

describe('announcementsFor: only meaningful changes', () => {
  it('says nothing for an ordinary step', () => {
    expect(announcementsFor([], state(), state())).toEqual([]);
  });

  it('says nothing while the absence timer or the score ticks over', () => {
    expect(announcementsFor([], state({ absenceMs: 1000, phoneScore: 0.1 }), state({ absenceMs: 2000, phoneScore: 0.3 }))).toEqual([]);
  });

  it('announces the banner text once, when the alert is raised', () => {
    const e: MonitorEvent[] = [{ kind: 'out_of_frame_alert', warnings: 1, tMs: 4000 }, { kind: 'incident_opened', incident: inc() }];
    expect(announcementsFor(e, state(), state({ status: 'out_of_frame', bannerVisible: true, warnings: 1 }))).toEqual([OUT_OF_FRAME_BANNER]);
  });

  it('announces the return, once, when the banner clears because the face came back', () => {
    expect(announcementsFor([], state({ bannerVisible: true }), state({ bannerVisible: false, status: 'ok' }))).toEqual([FACE_RETURNED_TEXT]);
  });

  it('does not announce a return when the banner cleared only because the checks were suspended', () => {
    expect(announcementsFor([], state({ bannerVisible: true }), state({ bannerVisible: false, status: 'suspended', suspendedBy: 'hidden' }))).toEqual([]);
  });

  it('announces a phone-use flag as something for a person to review, never as a finding', () => {
    const e: MonitorEvent[] = [{ kind: 'incident_opened', incident: inc({ type: 'possible_phone_use' }) }];
    const [text] = announcementsFor(e, state(), state());
    expect(text).toBe(PHONE_FLAGGED_TEXT);
    expect(text).toMatch(/human review/);
    expect(text).not.toMatch(/cheat|fraud|lying|guilty/i);
  });

  it('announces a camera problem with its cause and what to do', () => {
    const e: MonitorEvent[] = [{ kind: 'incident_opened', incident: inc({ type: 'camera_issue', detail: 'permission_denied' }) }];
    const [text] = announcementsFor(e, state(), state());
    expect(text).toContain(CAMERA_ISSUE_TEXT.permission_denied.title);
    expect(text).toContain(CAMERA_ISSUE_TEXT.permission_denied.message);
  });

  it('does not announce unusable video a second time, because the picture-quality notice already does', () => {
    const e: MonitorEvent[] = [{ kind: 'incident_opened', incident: inc({ type: 'camera_issue', detail: 'video_unusable' }) }];
    expect(announcementsFor(e, state(), state())).toEqual([]);
  });

  it('does not announce a closing incident', () => {
    const e: MonitorEvent[] = [{ kind: 'incident_closed', incident: inc({ endMs: 5 }) }];
    expect(announcementsFor(e, state(), state())).toEqual([]);
  });
});

describe('sameMonitorState', () => {
  it('is true for identical states and for tiny changes that do not show', () => {
    expect(sameMonitorState(state(), state())).toBe(true);
    expect(sameMonitorState(state({ absenceMs: 1100 }), state({ absenceMs: 1900 }))).toBe(true);
    expect(sameMonitorState(state({ phoneScore: 0.31 }), state({ phoneScore: 0.34 }))).toBe(true);
  });

  it('is false when something visible changes', () => {
    expect(sameMonitorState(state(), state({ status: 'suspended' }))).toBe(false);
    expect(sameMonitorState(state(), state({ phone: 'building' }))).toBe(false);
    expect(sameMonitorState(state(), state({ warnings: 1 }))).toBe(false);
    expect(sameMonitorState(state(), state({ bannerVisible: true }))).toBe(false);
    expect(sameMonitorState(state({ absenceMs: 900 }), state({ absenceMs: 1100 }))).toBe(false);
  });
});

describe('consent notice', () => {
  const all = MONITORING_CONSENT.join(' ');

  it('lists exactly what is checked', () => {
    expect(all).toMatch(/face is in the camera view/);
    expect(all).toMatch(/where you are looking and how your head is turned/);
    expect(all).toMatch(/phone-shaped object/);
  });

  it('says the phone-shaped object is checked only when the interviewer ticked it', () => {
    expect(all).toMatch(/only if the interviewer ticked it/);
  });

  it('says it runs locally and nothing is uploaded or recorded', () => {
    expect(all).toMatch(/on this computer, in this browser/);
    expect(all).toMatch(/No video or audio is uploaded/);
  });

  it('says what is saved, and that a picture is saved only if the option is on', () => {
    expect(all).toMatch(/What is saved on this device/);
    expect(all).toMatch(/only if the interviewer ticked that option/);
    expect(all).toMatch(/Wipe session data deletes all of it/);
  });

  it('says the checks can be wrong and never end, fail or reject an interview', () => {
    expect(all).toMatch(/can be wrong/);
    expect(all).toMatch(/never ends, fails or rejects an interview/);
  });

  it('points to the false-positive list', () => {
    expect(MONITORING_FALSE_POSITIVE_NOTE).toContain('docs/FALSE_POSITIVES.md');
  });
});
