import { describe, expect, it, vi } from 'vitest';
import { CaptureError } from '../capture/sources';
import { createEngineWith, MAX_FRAME_FAILURES } from './engine';
import { alertOf, fakeVideo, flush, harness } from './engine.fakes';
import { mapCaptureError } from './errors';
import type { UiFrame } from './uiOnly';
import type { CvError, CvEventUpdate, FrameObservation, LifecycleState } from './types';

function setup() {
  const h = harness();
  const e = createEngineWith(h.deps);
  const obs: FrameObservation[] = [];
  const updates: CvEventUpdate[] = [];
  const errors: CvError[] = [];
  const states: LifecycleState[] = [];
  const frames: UiFrame[] = [];
  e.onObservation((o) => obs.push(o));
  e.onEvent((u) => updates.push(u));
  e.onError((x) => errors.push(x));
  e.onStateChange((s) => states.push(s));
  e.onFrame((f) => frames.push(f));
  return { h, e, obs, updates, errors, states, frames };
}

describe('createEngine: construction', () => {
  it('does nothing until start()', () => {
    const { h, e } = setup();
    expect(e.state).toBe('idle');
    expect(e.simulated).toBe(false);
    expect(h.loadCalls).toEqual([]);
    expect(h.loop.starts).toBe(0);
  });
});

describe('start(video)', () => {
  it('calls the pipeline in the same order as App.tsx', async () => {
    const { h, e } = setup();
    const { video } = fakeVideo();
    await e.start(video);
    expect(h.log).toEqual(['load:2', 'tracker.mirrored:false', 'tracker.reset', 'fusion.reset', 'loop.start']);
    h.log.length = 0;
    h.loop.frame(2000);
    expect(h.log).toEqual(['detect:2000', 'track:2000:1.333', 'step:2000']);
    expect(e.state).toBe('running');
  });

  it('passes the tracker sample buffer, baseline and status to the fusion engine', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    const input = h.fusion.inputs[0];
    expect(input.nowMs).toBe(2000);
    expect(input.samples).toBe(h.tracker.samples);
    expect(input.status).toBe('tracking');
    expect(input.baseline).not.toBeNull();
  });

  it('passes explicit source mirroring to the tracker', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video, { frameMirrored: true });
    expect(h.tracker.mirrored).toBe(true);
    expect(h.log).toContain('tracker.mirrored:true');
  });

  it('steps no-subject output when the frame loop reports no drawable frame', async () => {
    const { h, e, obs, frames } = setup();
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    h.loop.unavailable(2200);
    await flush();
    expect(h.fusion.inputs.at(-1)?.status).toBe('no-subject');
    expect(obs.at(-1)?.faceDetected).toBe(false);
    expect(frames.at(-1)?.track.sample).toBeNull();
  });

  it('uses numFaces from config', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video, { numFaces: 1 });
    expect(h.loadCalls).toEqual([1]);
  });

  it('emits observations on the shared clock with the session origin', async () => {
    const { h, e, obs } = setup();
    await e.start(fakeVideo().video, { originMs: 500 });
    h.loop.frame(2500, { fps: 28, latencyMs: 11, targetFps: 30 });
    await flush();
    expect(obs).toHaveLength(1);
    expect(obs[0]).toMatchObject({ clockMs: 2500, timestampMs: 2000, simulated: false, processingFps: 28, targetFps: 30, delegate: 'GPU' });
  });

  it('defaults the origin to the clock at start()', async () => {
    const { h, e, obs } = setup();
    h.clock.t = 7000;
    await e.start(fakeVideo().video);
    h.loop.frame(7250);
    await flush();
    expect(obs[0].timestampMs).toBe(250);
  });

  it('reports the CPU delegate', async () => {
    const { h, e, obs } = setup();
    h.load.delegate = 'CPU';
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    await flush();
    expect(obs[0].delegate).toBe('CPU');
  });

  it('rejects a second start while running', async () => {
    const { e } = setup();
    await e.start(fakeVideo().video);
    await expect(e.start(fakeVideo().video)).rejects.toMatchObject({ code: 'invalid_state' });
  });

  it('waits for the video, then rejects source_not_ready after the timeout', async () => {
    const { h, e, states } = setup();
    const { video } = fakeVideo(false);
    await expect(e.start(video, { videoReadyTimeoutMs: 300 })).rejects.toMatchObject({ code: 'source_not_ready', recoverable: true });
    expect(e.state).toBe('idle');
    expect(h.loadCalls).toEqual([]);
    await flush();
    expect(states).toEqual(['starting', 'idle']);
  });

  it('starts once the video becomes ready during the wait', async () => {
    const { h, e } = setup();
    const v = fakeVideo(false);
    const p = e.start(v.video, { videoReadyTimeoutMs: 5000 });
    await Promise.resolve();
    v.setReady(true);
    await p;
    expect(e.state).toBe('running');
    expect(h.loadCalls).toEqual([2]);
  });

  it('maps a model load failure and returns to the previous state', async () => {
    const { h, e, errors } = setup();
    h.load.fail = new Error('wasm 404');
    await expect(e.start(fakeVideo().video)).rejects.toMatchObject({ code: 'model_load_failed', recoverable: false, message: 'wasm 404' });
    expect(e.state).toBe('idle');
    expect(h.loop.starts).toBe(0);
    await flush();
    expect(errors).toEqual([]); // start-time errors reject start(), never both
  });

  it('rejects unsupported_browser without loading anything', async () => {
    const { h, e } = setup();
    h.supported.value = false;
    await expect(e.start(fakeVideo().video)).rejects.toMatchObject({ code: 'unsupported_browser' });
    expect(h.loadCalls).toEqual([]);
  });

  it('rejects device_lost when the stream already ended', async () => {
    const { e } = setup();
    const v = fakeVideo();
    v.stream.tracks[0].readyState = 'ended';
    await expect(e.start(v.video)).rejects.toMatchObject({ code: 'device_lost' });
  });

  it('rejects device_lost if the stream ends while the model loads, and closes the loaded model', async () => {
    const { h, e } = setup();
    let release = () => {};
    h.load.gate = new Promise<void>((r) => (release = r));
    const v = fakeVideo();
    const p = e.start(v.video);
    await flush();
    v.stream.tracks[0].end();
    release();
    await expect(p).rejects.toMatchObject({ code: 'device_lost' });
    expect(h.landmarkers[0].closed).toBe(1);
    expect(e.state).toBe('idle');
  });

  it('stop() during start() aborts with start_aborted and leaves nothing running', async () => {
    const { h, e } = setup();
    let release = () => {};
    h.load.gate = new Promise<void>((r) => (release = r));
    const p = e.start(fakeVideo().video);
    await flush();
    e.stop();
    release();
    await expect(p).rejects.toMatchObject({ code: 'start_aborted' });
    expect(e.state).toBe('stopped');
    expect(h.loop.starts).toBe(0);
    expect(h.landmarkers[0].closed).toBe(1);
  });

  it('survives the React StrictMode double effect (start, stop, start)', async () => {
    const { h, e } = setup();
    let release = () => {};
    h.load.gate = new Promise<void>((r) => (release = r));
    const v = fakeVideo();
    const first = e.start(v.video).catch((x) => x);
    await flush();
    e.stop();
    h.load.gate = null;
    const second = e.start(v.video);
    release();
    expect(await first).toMatchObject({ code: 'start_aborted' });
    await second;
    expect(e.state).toBe('running');
    expect(h.loop.starts).toBe(1);
  });
});

describe('caller-owned MediaStream', () => {
  it('is never stopped by start, pause, resume, device loss or stop', async () => {
    const { e } = setup();
    const v = fakeVideo();
    const track = v.stream.tracks[0];
    const stopSpy = vi.spyOn(track, 'stop');
    await e.start(v.video);
    e.pause();
    e.resume();
    e.stop();
    await e.start(v.video);
    track.end(); // device lost
    e.stop();
    expect(stopSpy).not.toHaveBeenCalled();
    expect(track.stopCalls).toBe(0);
    expect(track.enabled).toBe(true);
    expect(v.video.srcObject).toBe(v.stream);
  });

  it('removes its track listeners on stop', async () => {
    const { e } = setup();
    const v = fakeVideo();
    await e.start(v.video);
    expect(v.stream.tracks[0].listenerCount()).toBe(1);
    e.stop();
    expect(v.stream.tracks[0].listenerCount()).toBe(0);
  });
});

describe('stop()', () => {
  it('stops the loop, closes the model, ends events, and is idempotent', async () => {
    const { h, e, updates, states } = setup();
    await e.start(fakeVideo().video);
    h.tracker.next = { status: 'no-subject', sample: null, faceBoxes: [] };
    h.loop.frame(2000);
    e.stop();
    e.stop();
    await flush();
    expect(h.loop.stops).toBe(1);
    expect(h.landmarkers[0].closed).toBe(1);
    expect(updates.map((u) => u.phase)).toEqual(['started', 'ended']);
    expect(states).toEqual(['starting', 'running', 'stopped']);
  });

  it('keeps the summary until the next start, then begins a new session', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video);
    for (let t = 2000; t <= 9000; t += 100) h.loop.frame(t);
    e.stop();
    expect(e.getSummary().durationMs).toBe(7000);
    await e.start(fakeVideo().video);
    expect(e.getSummary().durationMs).toBe(0);
    expect(h.tracker.resets).toBe(2); // a new session recalibrates, as App.tsx does
  });

  it('keeps subscriptions across stop and start', async () => {
    const { h, e, obs } = setup();
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    e.stop();
    await e.start(fakeVideo().video);
    h.loop.frame(3000);
    await flush();
    expect(obs).toHaveLength(2);
  });
});

describe('pause() and resume()', () => {
  it('reproduces the App.tsx pause and resume sequence', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video);
    h.log.length = 0;
    e.pause();
    expect(e.state).toBe('paused');
    expect(h.loop.running).toBe(false);
    e.resume();
    expect(h.log).toEqual(['fusion.reset', 'loop.start']);
    expect(h.tracker.samples).toHaveLength(0); // cleared, as App.tsx does
    expect(h.tracker.resets).toBe(1); // baseline kept: no tracker reset on resume
    expect(e.state).toBe('running');
  });

  it('ends ongoing events on pause and keeps the pause out of active time', async () => {
    const { h, e, updates } = setup();
    await e.start(fakeVideo().video);
    h.fusion.aiActive = true;
    h.fusion.nextAlert = alertOf('AI_DETECTED', 2000);
    h.loop.frame(2000);
    h.loop.frame(2100);
    e.pause();
    await flush();
    expect(updates.map((u) => `${u.phase}:${u.event.type}`)).toEqual([
      'started:possible_off_screen_reading',
      'ended:possible_off_screen_reading',
    ]);
    e.resume();
    h.fusion.aiActive = false;
    h.loop.frame(200000);
    h.loop.frame(200100);
    expect(e.getSummary().durationMs).toBe(200);
  });

  it('ignores pause and resume in the wrong state', async () => {
    const { h, e } = setup();
    e.pause();
    e.resume();
    expect(e.state).toBe('idle');
    await e.start(fakeVideo().video);
    e.resume();
    expect(h.loop.starts).toBe(1);
  });

  it('start(video) while paused continues the session on the new video', async () => {
    const { h, e } = setup();
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    e.pause();
    const other = fakeVideo();
    await e.start(other.video);
    expect(e.state).toBe('running');
    expect(h.loadCalls).toEqual([2]); // model kept
    expect(h.tracker.resets).toBe(1); // same session
    expect(h.fusion.resets).toBe(2);
    h.loop.frame(3000);
    expect(h.log.at(-2)).toMatch(/^track:3000:/);
  });
});

describe('device loss while running', () => {
  it('pauses, ends events, reports device_lost once, and creates no face event', async () => {
    const { h, e, updates, errors } = setup();
    const v = fakeVideo();
    await e.start(v.video);
    h.fusion.aiActive = true;
    h.fusion.nextAlert = alertOf('AI_DETECTED', 2000);
    h.loop.frame(2000);
    v.stream.tracks[0].end();
    await flush();
    expect(e.state).toBe('paused');
    expect(h.loop.running).toBe(false);
    expect(errors).toEqual([expect.objectContaining({ code: 'device_lost', recoverable: true })]);
    expect(updates.map((u) => u.phase)).toEqual(['started', 'ended']);
    expect(updates.some((u) => u.event.type === 'face_not_detected')).toBe(false);
  });

  it('refuses resume() on the dead stream and recovers with start(newVideo)', async () => {
    const { h, e, errors } = setup();
    const v = fakeVideo();
    await e.start(v.video);
    v.stream.tracks[0].end();
    e.resume();
    await flush();
    expect(e.state).toBe('paused');
    expect(errors.map((x) => x.code)).toEqual(['device_lost', 'device_lost']);
    const fresh = fakeVideo();
    await e.start(fresh.video);
    expect(e.state).toBe('running');
    h.loop.frame(5000);
    expect(fresh.stream.tracks[0].listenerCount()).toBe(1);
    expect(v.stream.tracks[0].listenerCount()).toBe(0);
  });

  it('reports device_lost while already paused by the user', async () => {
    const { e, errors } = setup();
    const v = fakeVideo();
    await e.start(v.video);
    e.pause();
    v.stream.tracks[0].end();
    await flush();
    expect(errors.map((x) => x.code)).toEqual(['device_lost']);
  });
});

describe('frame failures', () => {
  it('pauses with processing_failed after repeated exceptions', async () => {
    const { h, e, errors } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await e.start(fakeVideo().video);
    h.landmarkers[0].throwOnDetect = true;
    for (let i = 0; i < MAX_FRAME_FAILURES - 1; i++) h.loop.frame(2000 + i);
    expect(e.state).toBe('running');
    h.loop.frame(9000);
    await flush();
    expect(e.state).toBe('paused');
    expect(errors.map((x) => x.code)).toEqual(['processing_failed']);
    expect(err).toHaveBeenCalledTimes(1); // logged once, not per frame
    err.mockRestore();
  });

  it('resets the failure count after a good frame', async () => {
    const { h, e } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await e.start(fakeVideo().video);
    const lm = h.landmarkers[0];
    for (let round = 0; round < 3; round++) {
      lm.throwOnDetect = true;
      for (let i = 0; i < MAX_FRAME_FAILURES - 1; i++) h.loop.frame(2000);
      lm.throwOnDetect = false;
      h.loop.frame(2000);
    }
    expect(e.state).toBe('running');
    err.mockRestore();
  });
});

describe('events through the real adapters', () => {
  it('turns a gated fusion alert into a neutral event, also delivered raw on onFrame', async () => {
    const { h, e, updates, frames, obs } = setup();
    await e.start(fakeVideo().video, { originMs: 1000 });
    h.fusion.falseActive = true;
    h.fusion.nextAlert = alertOf('FALSE', 3000, 'ev-7');
    h.loop.frame(3000);
    await flush();
    expect(updates).toHaveLength(1);
    expect(updates[0].event).toMatchObject({ id: 'alert-ev-7', type: 'unusual_movement_pattern', gated: true, startMs: 2000 });
    expect(obs[0].activeEventIds).toEqual(['alert-ev-7']);
    expect(frames[0].alert?.id).toBe('ev-7');
  });

  it('never raises a gated event the fusion engine did not raise', async () => {
    const { h, e, updates } = setup();
    await e.start(fakeVideo().video);
    h.fusion.aiActive = true;
    h.fusion.falseActive = true;
    for (let t = 2000; t < 8000; t += 33) h.loop.frame(t);
    await flush();
    expect(updates.filter((u) => u.event.gated)).toEqual([]);
  });
});

describe('onFrame (UI-only)', () => {
  it('delivers track, engine and alert for every processed frame', async () => {
    const { h, e, frames } = setup();
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    h.fusion.nextAlert = alertOf('AI_DETECTED', 2033);
    h.fusion.aiActive = true;
    h.loop.frame(2033);
    await flush();
    expect(frames).toHaveLength(2);
    expect(frames[0].alert).toBeNull();
    expect(frames[0].track.sample?.t).toBe(2000);
    expect(frames[0].engine.active).toBe(true);
    expect(frames[1].alert?.type).toBe('AI_DETECTED');
  });

  it('unsubscribes', async () => {
    const { h, e } = setup();
    const got: UiFrame[] = [];
    const off = e.onFrame((f) => got.push(f));
    await e.start(fakeVideo().video);
    h.loop.frame(2000);
    await flush();
    off();
    h.loop.frame(2100);
    await flush();
    expect(got).toHaveLength(1);
  });

  it('is not part of the public contract type', () => {
    type ContractKeys = keyof import('./types').FoveaEngine;
    const hasOnFrame: 'onFrame' extends ContractKeys ? true : false = false;
    expect(hasOnFrame).toBe(false);
  });
});

describe('pass-throughs', () => {
  it('forward speech calls, cadence and force with neutral names mapped', async () => {
    const { h, e } = setup();
    e.addTranscript('I have 5 years of experience.', 1234);
    e.onSpeechStart(1300, 140);
    e.onSpeechEnd(1400);
    e.setSpeechCadence(130);
    e.force('possible_off_screen_reading', 1500);
    e.force('unusual_movement_pattern', 1600);
    expect(h.fusion.calls).toEqual([
      'transcript:I have 5 years of experience.:1234',
      'speechStart:1300:140',
      'speechEnd:1400',
      'force:AI_DETECTED:1500',
      'force:FALSE:1600',
    ]);
    expect(h.tracker.cadence).toBe(130);
  });
});

describe('mapCaptureError', () => {
  it('maps the existing capture errors', () => {
    expect(mapCaptureError(new CaptureError('denied', 'CAMERA ACCESS DENIED.'))).toEqual({
      code: 'permission_denied',
      message: 'CAMERA ACCESS DENIED.',
      recoverable: true,
    });
    expect(mapCaptureError(new CaptureError('no-device', 'x')).code).toBe('no_camera');
    expect(mapCaptureError(new CaptureError('constraints', 'x')).code).toBe('no_camera');
    expect(mapCaptureError(new CaptureError('unreadable', 'x')).code).toBe('no_camera');
    expect(mapCaptureError(new CaptureError('aborted', 'x')).code).toBe('start_aborted');
    expect(mapCaptureError(new CaptureError('no-frames', 'x')).code).toBe('source_not_ready');
    expect(mapCaptureError(new CaptureError('ended', 'x')).code).toBe('device_lost');
    expect(mapCaptureError(new CaptureError('unsupported', 'x'))).toMatchObject({ code: 'unsupported_browser', recoverable: false });
  });

  it('maps raw getUserMedia exceptions through the existing mapError', () => {
    expect(mapCaptureError({ name: 'NotAllowedError' }).code).toBe('permission_denied');
    expect(mapCaptureError({ name: 'NotFoundError' }).code).toBe('no_camera');
    expect(mapCaptureError({ name: 'NotReadableError' }).code).toBe('no_camera');
  });
});
