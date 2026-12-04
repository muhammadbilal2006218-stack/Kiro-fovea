import { describe, expect, it, vi } from 'vitest';
import { initGov, nextGov, GOV } from './fpsGovernor';
import { startFrameLoop } from './frameLoop';
import { inspectVideoSignal, mapError, startWebcam, waitForVideoSignal } from './sources';
import { initLock, pickFace, LOCK_EXPIRY_MS, type FaceBox } from './faceSelect';

describe('fpsGovernor', () => {
  it('stays at 30 FPS when frames are fast', () => {
    let s = initGov();
    for (let i = 0; i < 100; i++) s = nextGov(s, 15);
    expect(s.targetFps).toBe(30);
  });

  it('degrades to 15 FPS when the 30-frame mean exceeds 33 ms', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    expect(s.targetFps).toBe(15);
  });

  it('does not degrade before 30 frames are seen', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window - 1; i++) s = nextGov(s, 80);
    expect(s.targetFps).toBe(30);
  });

  it('recovers to 30 FPS after 90 consecutive fast frames', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    expect(s.targetFps).toBe(15);
    for (let i = 0; i < GOV.recoverFrames - 1; i++) s = nextGov(s, 10);
    expect(s.targetFps).toBe(15);
    s = nextGov(s, 10);
    expect(s.targetFps).toBe(30);
  });

  it('resets the recovery streak on a slow frame', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    for (let i = 0; i < 80; i++) s = nextGov(s, 10);
    s = nextGov(s, 40);
    for (let i = 0; i < 80; i++) s = nextGov(s, 10);
    expect(s.targetFps).toBe(15);
  });
});

describe('faceSelect', () => {
  const small: FaceBox = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
  const big: FaceBox = { x: 0.5, y: 0.3, w: 0.3, h: 0.3 };

  it('picks the largest face by default', () => {
    expect(pickFace([small, big], initLock(), 0).index).toBe(1);
  });

  it('returns -1 when there are no faces', () => {
    expect(pickFace([], initLock(), 0).index).toBe(-1);
  });

  it('locks to a clicked face and keeps it even if smaller', () => {
    const click: [number, number] = [0.15, 0.15];
    const first = pickFace([small, big], initLock(), 0, click);
    expect(first.index).toBe(0);
    const next = pickFace([small, big], first.lock, 100);
    expect(next.index).toBe(0);
  });

  it('holds the lock while the face is missing, then expires to the largest', () => {
    const locked = pickFace([small, big], initLock(), 0, [0.15, 0.15]).lock;
    const held = pickFace([big], locked, 1000);
    expect(held.index).toBe(-1);
    const expired = pickFace([big], locked, LOCK_EXPIRY_MS + 1);
    expect(expired.index).toBe(0);
    expect(expired.lock.center).toBeNull();
  });
});


describe('camera startup diagnostics', () => {
  it('distinguishes unavailable constraints, unreadable devices, aborted starts and denied permission', () => {
    expect(mapError({ name: 'NotFoundError' }, 'webcam').code).toBe('no-device');
    expect(mapError({ name: 'OverconstrainedError' }, 'webcam').code).toBe('constraints');
    expect(mapError({ name: 'NotReadableError' }, 'webcam').code).toBe('unreadable');
    expect(mapError({ name: 'AbortError' }, 'webcam').code).toBe('aborted');
    expect(mapError({ name: 'NotAllowedError' }, 'webcam').code).toBe('denied');
    expect(mapError({ name: 'NotReadableError' }, 'webcam').message).toContain('OBS Virtual Camera');
  });

  it('requests the selected virtual camera by exact device id', async () => {
    const track = { getSettings: () => ({ deviceId: 'obs-device' }), stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = { getVideoTracks: () => [track], getAudioTracks: () => [] } as unknown as MediaStream;
    const getUserMedia = vi.fn(async () => stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    await expect(startWebcam('obs-device')).resolves.toMatchObject({ deviceId: 'obs-device' });
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, deviceId: { exact: 'obs-device' } },
      audio: false,
    });
    vi.unstubAllGlobals();
  });

  it('recognizes a live track with actual video dimensions', async () => {
    const video = { readyState: 2, videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement;
    const track = { readyState: 'live', muted: false, enabled: true } as MediaStreamTrack;
    expect(inspectVideoSignal(video, track)).toMatchObject({
      trackReadyState: 'live', trackMuted: false, trackEnabled: true, videoReadyState: 2, width: 1280, height: 720,
    });
    await expect(waitForVideoSignal(video, track, 0)).resolves.toMatchObject({ width: 1280, height: 720 });
  });

  it('distinguishes an ended track, muted source and zero video dimensions', async () => {
    const video = { readyState: 0, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    const ended = { readyState: 'ended', muted: false, enabled: true } as MediaStreamTrack;
    const muted = { readyState: 'live', muted: true, enabled: true } as MediaStreamTrack;
    const dimensionless = { readyState: 'live', muted: false, enabled: true } as MediaStreamTrack;
    await expect(waitForVideoSignal(video, ended, 0)).rejects.toMatchObject({ code: 'ended' });
    await expect(waitForVideoSignal(video, muted, 0)).rejects.toMatchObject({ code: 'no-frames', message: expect.stringContaining('MUTED') });
    await expect(waitForVideoSignal(video, dimensionless, 0)).rejects.toMatchObject({
      code: 'no-frames', message: expect.stringContaining('0 x 0'),
    });
  });
});

describe('frame unavailability', () => {
  it('notifies the confidence pipeline instead of preserving stale UI state', () => {
    let frame: FrameRequestCallback | null = null;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) });
    const unavailable = vi.fn();
    const process = vi.fn();
    const stop = startFrameLoop({
      video: { readyState: 0, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement,
      process,
      onStats: vi.fn(),
      onFrameUnavailable: unavailable,
    });
    expect(frame).not.toBeNull();
    (frame as unknown as FrameRequestCallback)(100);
    expect(unavailable).toHaveBeenCalledWith(100);
    expect(process).not.toHaveBeenCalled();
    stop();
    vi.unstubAllGlobals();
  });
});