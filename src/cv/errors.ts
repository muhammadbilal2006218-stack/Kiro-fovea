import { CaptureError, mapError, type CaptureErrorCode } from '../capture/sources';
import type { CvError, CvErrorCode } from './types';

const FROM_CAPTURE: Record<CaptureErrorCode, { code: CvErrorCode; recoverable: boolean }> = {
  denied: { code: 'permission_denied', recoverable: true },
  // Dismissing the screen-share picker is reported by the browser as a refusal.
  cancelled: { code: 'permission_denied', recoverable: true },
  'no-device': { code: 'no_camera', recoverable: true },
  constraints: { code: 'no_camera', recoverable: true },
  unreadable: { code: 'no_camera', recoverable: true },
  aborted: { code: 'start_aborted', recoverable: true },
  'no-frames': { code: 'source_not_ready', recoverable: true },
  ended: { code: 'device_lost', recoverable: true },
  unsupported: { code: 'unsupported_browser', recoverable: false },
  unknown: { code: 'processing_failed', recoverable: true },
};

/**
 * Maps a capture failure to a CvError. Accepts the CaptureError the app's capture code throws,
 * or a raw getUserMedia/getDisplayMedia exception (mapped with the existing mapError).
 * The facade does not open the camera itself. The frontend can use this to report capture
 * failures in the same vocabulary as engine errors.
 */
export function mapCaptureError(e: unknown): CvError {
  const c = e instanceof CaptureError ? e : mapError(e, 'webcam');
  const m = FROM_CAPTURE[c.code];
  return { code: m.code, message: c.message, recoverable: m.recoverable };
}

export const cvError = (code: CvErrorCode, message: string, recoverable: boolean): CvError => ({
  code,
  message,
  recoverable,
});

export function isCvError(e: unknown): e is CvError {
  return typeof e === 'object' && e !== null && 'code' in e && 'recoverable' in e && 'message' in e;
}
