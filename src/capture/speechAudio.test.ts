import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCompat } from './compat';
import { startWebcam } from './sources';

afterEach(() => vi.unstubAllGlobals());

function stubBrowser(speech: boolean) {
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
    mediaDevices: { getUserMedia: () => {}, getDisplayMedia: () => {} },
  });
  vi.stubGlobal('window', speech ? { SpeechRecognition: function SpeechRecognition() {} } : {});
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) });
}

describe('compat and speech', () => {
  it('does not put a missing speech recognizer in the general problems list', () => {
    stubBrowser(false);
    const c = detectCompat();
    expect(c.speech).toBe(false);
    expect(c.problems.join(' ')).not.toMatch(/speech/i);
    expect(c.ok).toBe(true);
    expect(c.speechProblem).toContain('Speech recognition is not available');
  });

  it('has no speech problem when the browser has a recognizer', () => {
    stubBrowser(true);
    const c = detectCompat();
    expect(c.speech).toBe(true);
    expect(c.speechProblem).toBeNull();
  });
});

describe('webcam capture', () => {
  it('asks for video only, whatever the speech choice, and returns a stream with no audio', async () => {
    const getUserMedia = vi.fn(async (_c: MediaStreamConstraints) => ({
      getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'cam-1' }) }],
      getAudioTracks: () => [],
    }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const session = await startWebcam('cam-1');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    const constraints = getUserMedia.mock.calls[0][0];
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toBeTruthy();
    expect(session.kind).toBe('webcam');
    expect(session.hasAudio).toBe(false);
    expect(session.deviceId).toBe('cam-1');
  });
});
