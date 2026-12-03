export type SourceKind = 'webcam' | 'screen';
export type CaptureErrorCode =
  | 'denied'
  | 'no-device'
  | 'constraints'
  | 'unreadable'
  | 'aborted'
  | 'no-frames'
  | 'cancelled'
  | 'ended'
  | 'unsupported'
  | 'unknown';

export interface CaptureSession {
  stream: MediaStream;
  kind: SourceKind;
  hasAudio: boolean;
  /** Device id actually in use (webcam only). */
  deviceId?: string;
}

export class CaptureError extends Error {
  constructor(
    public code: CaptureErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function mapError(e: unknown, kind: SourceKind): CaptureError {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    // For screen share, dismissing the picker also raises NotAllowedError.
    return kind === 'screen'
      ? new CaptureError('cancelled', 'SCREEN SHARE CANCELLED OR BLOCKED. Choose a window or tab to continue.')
      : new CaptureError('denied', 'CAMERA ACCESS DENIED. Allow camera access in the browser address bar, then retry.');
  }
  if (name === 'NotFoundError') {
    return new CaptureError('no-device', 'NO CAMERA FOUND. Connect a camera or choose another device.');
  }
  if (name === 'OverconstrainedError') {
    return kind === 'screen'
      ? new CaptureError('constraints', 'SCREEN CAPTURE CONSTRAINTS COULD NOT BE MET. Choose another window or tab.')
      : new CaptureError('constraints', 'SELECTED CAMERA UNAVAILABLE. Refresh the camera list and select the device again.');
  }
  if (name === 'NotReadableError') {
    return kind === 'screen'
      ? new CaptureError('unreadable', 'SCREEN CAPTURE COULD NOT START. Choose the window or tab again.')
      : new CaptureError(
          'unreadable',
          'CAMERA COULD NOT START. If this is OBS Virtual Camera, start Virtual Camera in OBS first. Otherwise close other apps using the camera, reselect it, and retry.',
        );
  }
  if (name === 'AbortError') {
    return kind === 'screen'
      ? new CaptureError('aborted', 'SCREEN CAPTURE START ABORTED. Choose the window or tab again.')
      : new CaptureError('aborted', 'CAMERA START ABORTED. Reselect the camera and retry.');
  }
  if (name === 'TypeError') {
    return new CaptureError('unsupported', 'CAPTURE NOT SUPPORTED in this browser. Use Chrome or Edge desktop.');
  }
  return new CaptureError('unknown', 'CAPTURE FAILED. Retry, or choose another source.');
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'videoinput');
}

/**
 * Video only. The webcam stream never carries audio: when speech analysis is on, SpeechRecognition opens its
 * own microphone capture, so asking for a second one here would only leave an unused microphone track open.
 */
export async function startWebcam(deviceId?: string): Promise<CaptureSession> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CaptureError('unsupported', 'CAMERA API NOT AVAILABLE.');
  const video: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
  };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    const track = stream.getVideoTracks()[0];
    if (!track) {
      stopStream(stream);
      throw new CaptureError('no-device', 'CAMERA STREAM HAS NO VIDEO TRACK. Select another camera and retry.');
    }
    const settings = track.getSettings();
    return { stream, kind: 'webcam', hasAudio: stream.getAudioTracks().length > 0, deviceId: settings.deviceId };
  } catch (e) {
    if (e instanceof CaptureError) throw e;
    throw mapError(e, 'webcam');
  }
}

export interface VideoSignalDiagnostics {
  trackReadyState: MediaStreamTrackState;
  trackMuted: boolean;
  trackEnabled: boolean;
  videoReadyState: number;
  width: number;
  height: number;
}

/** A snapshot of the browser track and video-element state, used in diagnostics and tests. */
export function inspectVideoSignal(video: HTMLVideoElement, track: MediaStreamTrack): VideoSignalDiagnostics {
  return {
    trackReadyState: track.readyState,
    trackMuted: track.muted,
    trackEnabled: track.enabled,
    videoReadyState: video.readyState,
    width: video.videoWidth,
    height: video.videoHeight,
  };
}

const signalReady = (d: VideoSignalDiagnostics): boolean =>
  d.trackReadyState === 'live' && !d.trackMuted && d.trackEnabled && d.videoReadyState >= 2 && d.width > 0 && d.height > 0;

/**
 * Wait until an acquired stream supplies a real frame. A virtual camera can open successfully but remain muted or
 * report zero dimensions; those states must not be mistaken for a working camera.
 */
export async function waitForVideoSignal(
  video: HTMLVideoElement,
  track: MediaStreamTrack,
  timeoutMs = 5000,
  label: 'CAMERA' | 'SHARED VIDEO' = 'CAMERA',
): Promise<VideoSignalDiagnostics> {
  const deadline = performance.now() + Math.max(0, timeoutMs);
  let state = inspectVideoSignal(video, track);
  while (!signalReady(state) && performance.now() < deadline) {
    if (state.trackReadyState === 'ended') break;
    await new Promise((resolve) => setTimeout(resolve, 50));
    state = inspectVideoSignal(video, track);
  }
  if (signalReady(state)) return state;
  if (state.trackReadyState === 'ended') {
    throw new CaptureError('ended', `${label} STREAM ENDED BEFORE A VIDEO FRAME ARRIVED. Reselect the source and retry.`);
  }
  if (!state.trackEnabled) {
    throw new CaptureError('no-frames', `${label} STREAM OPENED, BUT ITS VIDEO TRACK IS DISABLED. Enable the source and retry.`);
  }
  if (state.trackMuted) {
    throw new CaptureError(
      'no-frames',
      label === 'CAMERA'
        ? 'CAMERA STREAM OPENED, BUT THE VIDEO TRACK IS MUTED. If this is OBS Virtual Camera, start Virtual Camera and confirm the OBS scene is active, then retry.'
        : 'SHARED VIDEO STREAM OPENED, BUT THE VIDEO TRACK IS MUTED. Resume sharing or choose the window or tab again.',
    );
  }
  if (state.width === 0 || state.height === 0) {
    throw new CaptureError(
      'no-frames',
      `${label} STREAM OPENED, BUT VIDEO DIMENSIONS STAYED ${state.width} x ${state.height}. Start the source output, reselect it, and retry.`,
    );
  }
  throw new CaptureError('no-frames', `${label} STREAM OPENED, BUT NO VIDEO FRAME ARRIVED. Reselect the source and retry.`);
}

/** Attach a stream and verify that the video element receives actual frames. */
export async function attachVideoStream(
  video: HTMLVideoElement,
  stream: MediaStream,
  timeoutMs = 5000,
  label: 'CAMERA' | 'SHARED VIDEO' = 'CAMERA',
): Promise<VideoSignalDiagnostics> {
  const track = stream.getVideoTracks()[0];
  if (!track) throw new CaptureError('no-device', `${label} STREAM HAS NO VIDEO TRACK. Select another source and retry.`);
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    throw new CaptureError('unreadable', `${label} STREAM OPENED, BUT VIDEO PLAYBACK COULD NOT START. Reselect the source and retry.`);
  }
  return waitForVideoSignal(video, track, timeoutMs, label);
}

/**
 * Ask the user to share a window or tab. The shared audio is requested only when `withAudio` is true (speech
 * analysis is on). Fovea never analyzes or records it, so it is not requested otherwise.
 */
export async function startScreenShare(withAudio = false): Promise<CaptureSession> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new CaptureError('unsupported', 'SCREEN CAPTURE NOT AVAILABLE in this browser.');
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: withAudio });
    // Chrome only provides audio when a tab is shared. Absence is handled by the caller.
    return { stream, kind: 'screen', hasAudio: stream.getAudioTracks().length > 0 };
  } catch (e) {
    throw mapError(e, 'screen');
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/** Call `onEnd` once when any video track ends (user stopped sharing, camera unplugged). */
export function watchStreamEnd(stream: MediaStream, onEnd: () => void): () => void {
  let fired = false;
  const handler = () => {
    if (fired) return;
    fired = true;
    onEnd();
  };
  const tracks = stream.getVideoTracks();
  tracks.forEach((t) => t.addEventListener('ended', handler));
  return () => tracks.forEach((t) => t.removeEventListener('ended', handler));
}

export type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

/**
 * Report the browser's permission state for the camera or microphone and follow later changes.
 * Not every browser supports these queries, in which case the state is 'unknown'.
 * Returns an unsubscribe function.
 */
export function watchPermission(name: 'camera' | 'microphone', onChange: (s: PermState) => void): () => void {
  if (!navigator.permissions?.query) {
    onChange('unknown');
    return () => {};
  }
  let status: PermissionStatus | null = null;
  let dead = false;
  const handler = () => {
    if (status && !dead) onChange(status.state);
  };
  navigator.permissions
    .query({ name } as unknown as PermissionDescriptor)
    .then((s) => {
      if (dead) return;
      status = s;
      onChange(s.state);
      s.addEventListener('change', handler);
    })
    .catch(() => {
      if (!dead) onChange('unknown');
    });
  return () => {
    dead = true;
    status?.removeEventListener('change', handler);
  };
}

/**
 * Ask for camera access now (call from a click), release the camera again, and return the camera
 * list. Device names are only available after permission is granted.
 */
export async function requestCameraAccess(deviceId?: string): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CaptureError('unsupported', 'CAMERA API NOT AVAILABLE.');
  const probe = await startWebcam(deviceId);
  try {
    const video = document.createElement('video');
    await attachVideoStream(video, probe.stream);
    video.srcObject = null;
  } finally {
    stopStream(probe.stream);
  }
  return listCameras();
}
