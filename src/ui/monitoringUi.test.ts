import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Compat } from '../capture/compat';
import { DEFAULT_CHECKS, type InterviewChecks } from '../monitoring/checks';
import { MONITORING_CONSENT, OUT_OF_FRAME_BANNER, outOfFrameReason, phoneUseReason } from '../monitoring/incidents';
import type { Incident, MonitorState } from '../monitoring/types';
import appSource from '../App.tsx?raw';
import { MonitoringPanel } from './MonitoringPanel';
import { OutOfFrameBanner } from './OutOfFrameBanner';
import { SetupScreen } from './SetupScreen';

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

const inc = (n: number, over: Partial<Incident> = {}): Incident => ({
  id: `s:inc-${n}`,
  candidateId: null,
  sessionId: 's',
  type: 'out_of_frame',
  startMs: n * 20000,
  endMs: n * 20000 + 8000,
  durationMs: 8000,
  signals: [{ name: 'face-absent', strength: 1 }],
  reason: outOfFrameReason(8000),
  reviewed: 'none',
  ...over,
});

const noop = () => undefined;
const panel = (over: Partial<Parameters<typeof MonitoringPanel>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(MonitoringPanel, {
      state: state(),
      incidents: [],
      elapsedMs: 120000,
      beepOn: true,
      onBeepChange: noop,
      onReview: noop,
      notesMode: false,
      objectCheck: false,
      ...over,
    }),
  );

describe('OutOfFrameBanner', () => {
  const html = (visible: boolean, warnings = 2, max = 5) => renderToStaticMarkup(createElement(OutOfFrameBanner, { visible, warnings, maxWarnings: max }));

  it('renders nothing while the face is in view', () => {
    expect(html(false)).toBe('');
  });

  it('shows the exact banner text and the warnings counter', () => {
    const h = html(true);
    expect(h).toContain(OUT_OF_FRAME_BANNER.replace("'", '&#x27;'));
    expect(h).toContain('Warning 2/5');
  });

  it('does not block the page: clicks pass through it', () => {
    expect(html(true)).toContain('pointer-events-none');
  });

  it('is hidden from screen readers, because the same words are announced once through the polite region', () => {
    const h = html(true);
    expect(h).toContain('aria-hidden="true"');
    expect(h).not.toContain('role=');
    expect(h).not.toContain('aria-live');
  });

  it('says at the limit that the interview goes on', () => {
    const h = html(true, 5, 5);
    expect(h).toContain('Warning 5/5');
    expect(h).toContain('Limit reached');
    expect(h).toContain('The interview goes on.');
  });

  it('never says the interview ends', () => {
    expect(html(true, 9, 5)).not.toMatch(/ended|terminated|failed|rejected/i);
  });
});

describe('MonitoringPanel', () => {
  it('shows the face status, the phone-use status and the warnings counter', () => {
    const h = panel({ state: state({ warnings: 2 }) });
    expect(h).toContain('FACE IN VIEW');
    expect(h).toContain('PHONE-USE CHECK: WATCHING');
    expect(h).toContain('2/5');
  });

  it('shows how long the face has been missing, and the out-of-frame status', () => {
    const h = panel({ state: state({ status: 'out_of_frame', absenceMs: 4800, bannerVisible: true }) });
    expect(h).toContain('OUT OF FRAME');
    expect(h).toContain('(4 s)');
  });

  it('says why the checks are on hold', () => {
    expect(panel({ state: state({ status: 'suspended', suspendedBy: 'hidden' }) })).toContain('this tab is hidden');
    expect(panel({ state: state({ status: 'suspended', suspendedBy: 'paused' }) })).toContain('the session is paused');
    expect(panel({ state: state({ status: 'suspended', suspendedBy: 'video' }) })).toContain('too dark or too blurry');
  });

  it('shows a pattern building and a flag, always as something to review', () => {
    expect(panel({ state: state({ phone: 'building' }) })).toContain('A PATTERN IS BUILDING');
    expect(panel({ state: state({ phone: 'flagged' }) })).toContain('FLAGGED FOR REVIEW');
  });

  it('says in notes mode that the phone-use check is off', () => {
    expect(panel({ notesMode: true, state: state({ phone: 'notes_mode' }) })).toContain('OFF (THIS INTERVIEW ALLOWS NOTES)');
  });

  it('has no live region of its own, so a changing status is never read out on every tick', () => {
    const h = panel({ incidents: [inc(1)], state: state({ status: 'out_of_frame', absenceMs: 9000 }) });
    expect(h).not.toContain('aria-live');
    expect(h).not.toContain('role="status"');
    expect(h).not.toContain('role="alert"');
  });

  it('lists incidents newest first with their numbers, a hedged reason and a review button', () => {
    const phone = inc(2, { type: 'possible_phone_use', reason: phoneUseReason('down', 2), signals: [{ name: 'gaze', strength: 0.6 }] });
    const h = panel({ incidents: [inc(1), phone] });
    expect(h.indexOf('2. T+00:40')).toBeGreaterThan(-1);
    expect(h.indexOf('2. T+00:40')).toBeLessThan(h.indexOf('1. T+00:20'));
    expect(h).toContain('pattern consistent with reading from a screen');
    expect(h).toContain('Signals: gaze 60%');
    expect(h).toContain('Not yet reviewed.');
    expect(h).toContain('aria-pressed="false"');
    expect(h).toContain('Reviewed, no concern</button>');
  });

  it('shows a reviewed incident as pressed, with an undo', () => {
    const h = panel({ incidents: [inc(1, { reviewed: 'no_concern' })] });
    expect(h).toContain('Reviewed by the interviewer: no concern.');
    expect(h).toContain('Reviewed, no concern (undo)');
    expect(h).toMatch(/aria-pressed="true"[^>]*>Reviewed, no concern \(undo\)/);
  });

  it('says so when there are no incidents', () => {
    expect(panel()).toContain('No incidents so far.');
  });

  it('has a timeline with a text alternative, and a beep switch', () => {
    const h = panel({ incidents: [inc(1), inc(2)] });
    expect(h).toContain('role="img"');
    expect(h).toContain('Timeline of 2 incidents');
    expect(h).toContain('Beep on');
    expect(panel({ beepOn: false })).toContain('Beep off');
  });

  it('says at the warning limit that nothing changes and the interview goes on', () => {
    const h = panel({ state: state({ warnings: 5 }) });
    expect(h).toContain('This changes nothing: the interview goes on.');
  });

  it('mentions the object check only when it is on, as a weak signal', () => {
    expect(panel({ objectCheck: true })).toContain('weak signal');
    expect(panel({ objectCheck: false })).not.toContain('weak signal');
  });

  it('never accuses anyone', () => {
    const h = panel({ incidents: [inc(1), inc(2, { type: 'possible_phone_use', reason: phoneUseReason('left', 3) })] });
    expect(h).not.toMatch(/\b(cheat\w*|fraud\w*|lying|liar|guilty|dishonest|forensic|caught|fake)\b/i);
  });
});

describe('Setup: interview checks and the consent notice', () => {
  const compat: Compat = { isChromium: true, getUserMedia: true, getDisplayMedia: true, speech: true, webgl: true, ok: true, problems: [], speechProblem: null };
  const setup = (checks: InterviewChecks = DEFAULT_CHECKS, source: 'webcam' | 'screen' | 'demo' = 'webcam') =>
    renderToStaticMarkup(
      createElement(SetupScreen, {
        compat,
        source,
        onSourceChange: noop,
        consented: false,
        onConsentChange: noop,
        speechEnabled: false,
        onSpeechChange: noop,
        checks,
        onChecksChange: noop,
        cameras: [],
        deviceId: '',
        onDeviceChange: noop,
        cameraPermission: 'unknown',
        micPermission: 'unknown',
        checkingCamera: false,
        onCheckCamera: noop,
        error: null,
        storedSession: false,
        onReviewStored: noop,
        onStart: noop,
        onBack: noop,
      }),
    );
  const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

  it('shows the consent notice listing what is checked and what is saved, before monitoring starts', () => {
    const h = decode(setup());
    expect(h).toContain('INTERVIEW CHECKS');
    for (const line of MONITORING_CONSENT) expect(h).toContain(line);
    expect(h).toContain('docs/FALSE_POSITIVES.md');
  });

  it('puts the consent box after the notice, and numbers the sections in order', () => {
    const h = setup();
    expect(h.indexOf('3. INTERVIEW CHECKS')).toBeGreaterThan(h.indexOf('2. SPEECH ANALYSIS'));
    expect(h.indexOf('4. CONSENT')).toBeGreaterThan(h.indexOf('3. INTERVIEW CHECKS'));
    expect(h.indexOf('INTERVIEW CHECKS</p>')).toBeLessThan(h.indexOf('4. CONSENT'));
  });

  it('offers notes mode, the object check, snapshots and a candidate ID, all off or empty by default', () => {
    const h = decode(setup());
    expect(h).toContain('This interview allows notes');
    expect(h).toContain('Also look for a phone-shaped object');
    expect(h).toContain('Save a small snapshot with each flagged moment');
    expect(h).toContain('Candidate ID (optional, kept on this device)');
    expect(h).toContain('maxLength="60"');
  });

  it('disables the object check in notes mode', () => {
    const h = setup({ ...DEFAULT_CHECKS, notesMode: true, objectCheck: true });
    const box = h.match(/<input[^>]*>(?=<span>Also look for a phone-shaped object)/)?.[0] ?? '';
    expect(box).toContain('disabled');
    expect(box).not.toContain('checked');
  });

  it('hides the options and the notice when the checks are off', () => {
    const h = setup({ ...DEFAULT_CHECKS, enabled: false });
    expect(h).toContain('Run the interview checks');
    expect(h).not.toContain('This interview allows notes');
    expect(h).not.toContain('What is saved on this device');
  });

  it('explains mirrored source pixels with an unambiguous left-hand check', () => {
    const h = decode(setup());
    expect(h).toContain("Source pixels are mirrored (in Fovea's live video, my physical left hand appears on the left)");
    expect(h).toContain('Leave this off when the hand appears on the right');
    expect(h).toContain('Start OBS Virtual Camera before checking it');
    expect(decode(setup(DEFAULT_CHECKS, 'screen'))).toContain('A shared self-view tile may be mirrored');
  });

  it('says the checks are not used in demo mode', () => {
    const h = setup(DEFAULT_CHECKS, 'demo');
    expect(h).toContain('Not used in demo mode.');
    expect(h).not.toContain('What is saved on this device');
  });
});

describe('App wiring', () => {
  it('passes the demo-mode and wipe paths through the monitoring hook', () => {
    expect(appSource).toContain('useInterviewMonitoring({');
    expect(appSource).toContain('monRef.current.reset();');
    expect(appSource).toContain('monRef.current.closeOpen();');
  });

  it('uses the selected device and applies explicit mirroring to webcam or shared-video sources', () => {
    expect(appSource).toContain('requestCameraAccess(deviceId || undefined)');
    expect(appSource).toContain('}, [deviceId]);');
    expect(appSource).toContain('trackerRef.current.setFrameMirrored(frameMirrored);');
    expect(appSource).not.toContain("source === 'webcam' && frameMirrored");
  });

  it('keeps the feed inside a try block, so a monitoring fault cannot stop tracking', () => {
    const at = appSource.indexOf('monRef.current.feed(');
    expect(at).toBeGreaterThan(-1);
    expect(appSource.slice(at - 80, at)).toContain('try {');
  });

  it('does not feed the monitoring result into the engine or the confidence gauge', () => {
    expect(appSource).not.toMatch(/engineRef\.current\.[a-zA-Z]+\([^)]*monitoring/);
  });
});
