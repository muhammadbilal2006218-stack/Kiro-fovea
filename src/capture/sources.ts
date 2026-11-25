export type SourceKind = 'webcam' | 'screen';
export type CaptureErrorCode = 'denied' | 'no-device' | 'cancelled' | 'ended' | 'unsupported' | 'unknown';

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
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new CaptureError('no-device', 'NO CAMERA FOUND. Connect a camera or choose another device.');
  }
  if (name === 'AbortError' || name === 'NotReadableError') {
    return new CaptureError('no-device', 'CAMERA IN USE. Close other apps using the camera, then retry.');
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

/** Video only unless `withAudio` is true. Fovea asks for the microphone only when speech analysis is enabled. */
export async function startWebcam(deviceId?: string, withAudio = false): Promise<CaptureSession> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CaptureError('unsupported', 'CAMERA API NOT AVAILABLE.');
  const video: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
  };
  try {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video, audio: withAudio });
    } catch (e) {
      // If only the microphone is the problem, continue with video alone.
      const n = (e as { name?: string })?.name;
      if (withAudio && (n === 'NotAllowedError' || n === 'NotFoundError')) {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      } else {
        throw e;
      }
    }
    const settings = stream.getVideoTracks()[0]?.getSettings();
    return { stream, kind: 'webcam', hasAudio: stream.getAudioTracks().length > 0, deviceId: settings?.deviceId };
  } catch (e) {
    throw mapError(e, 'webcam');
  }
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
export async function requestCameraAccess(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CaptureError('unsupported', 'CAMERA API NOT AVAILABLE.');
  try {
    const probe = await navigator.mediaDevices.getUserMedia({ video: true });
    stopStream(probe);
  } catch (e) {
    throw mapError(e, 'webcam');
  }
  return listCameras();
}
