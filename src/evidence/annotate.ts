import type { GazeSample } from '../detectors/types';
import { colors } from '../theme/tokens';
import type { Pt } from '../tracking/features';
import { LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';

export interface Annotated {
  blob: Blob;
  width: number;
  height: number;
}

export interface StampInfo {
  label: string;
  confidence: number;
  /** Milliseconds since session start. */
  tMs: number;
  /** True when sample horizontal values were normalized from mirrored source pixels. */
  frameMirrored?: boolean;
}

const MAX_WIDTH = 640;
const FOOTER = 26;

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function drawEye(ctx: CanvasRenderingContext2D, lm: Pt[], eye: EyeDef, w: number, h: number, sample: GazeSample, frameMirrored: boolean) {
  const c = lm[eye.iris];
  const cx = c.x * w;
  const cy = c.y * h;
  const edge = lm[eye.irisRing[1]];
  const r = Math.max(5, Math.hypot((edge.x - c.x) * w, (edge.y - c.y) * h));

  ctx.strokeStyle = colors.crimson;
  ctx.fillStyle = colors.crimson;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
  ctx.stroke();

  // Gaze vector: direction of the combined gaze angle, length grows with the angle.
  const k = Math.min(w, h) * 0.01;
  const sourceAh = frameMirrored ? -sample.ah : sample.ah;
  const vx = sourceAh * k;
  const vy = sample.av * k;
  const len = Math.hypot(vx, vy);
  if (len > 2) {
    const ex = cx + vx;
    const ey = cy + vy;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const a = Math.atan2(vy, vx);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 9 * Math.cos(a - 0.4), ey - 9 * Math.sin(a - 0.4));
    ctx.lineTo(ex - 9 * Math.cos(a + 0.4), ey - 9 * Math.sin(a + 0.4));
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Grab the current video frame, draw red iris rings and gaze vectors, and stamp the time and
 * confidence. The frame is read synchronously, before any await, so it matches the alert.
 * Output is a JPEG at most 640 px wide.
 */
export async function annotateFrame(
  video: HTMLVideoElement | HTMLCanvasElement,
  landmarks: Pt[] | null,
  sample: GazeSample | null,
  stamp: StampInfo,
): Promise<Annotated | null> {
  const sw = video instanceof HTMLVideoElement ? video.videoWidth : video.width;
  const sh = video instanceof HTMLVideoElement ? video.videoHeight : video.height;
  if (sw === 0 || sh === 0) return null;
  const scale = Math.min(1, MAX_WIDTH / sw);
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h + FOOTER;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, w, h);
  if (landmarks && sample) {
    drawEye(ctx, landmarks, RIGHT_EYE, w, h, sample, stamp.frameMirrored === true);
    drawEye(ctx, landmarks, LEFT_EYE, w, h, sample, stamp.frameMirrored === true);
  }

  ctx.fillStyle = colors.void;
  ctx.fillRect(0, h, w, FOOTER);
  ctx.font = '14px "IBM Plex Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colors.crimson;
  ctx.fillText(`${stamp.label}  ${stamp.confidence.toFixed(1)}%`, 8, h + FOOTER / 2);
  ctx.fillStyle = colors.phosphor;
  ctx.textAlign = 'right';
  ctx.fillText(`T+${formatClock(stamp.tMs)}`, w - 8, h + FOOTER / 2);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  canvas.width = canvas.height = 0; // release the pixel buffer
  return blob ? { blob, width: w, height: h + FOOTER } : null;
}
