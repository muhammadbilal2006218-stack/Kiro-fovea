import type { GazeSample } from '../detectors/types';
import { colors } from '../theme/tokens';
import type { Pt } from '../tracking/features';
import { LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';
import { eyeCropBox, type Rect } from './eyeBox';

export interface EyeImage {
  blob: Blob;
  width: number;
  height: number;
}

export type FrameSource = HTMLVideoElement | HTMLCanvasElement;

export const CLOSEUP_WIDTH = 480;
export const CLOSEUP_MAX_SCALE = 8;
export const CLOSEUP_PADDING = 0.3;
export const TINY_WIDTH = 160;
export const TINY_PADDING = 0.2;

function frameSize(src: FrameSource): [number, number] {
  return src instanceof HTMLVideoElement ? [src.videoWidth, src.videoHeight] : [src.width, src.height];
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

function drawIris(
  ctx: CanvasRenderingContext2D,
  lm: Pt[],
  eye: EyeDef,
  box: Rect,
  scale: number,
  frame: [number, number],
  outH: number,
  sample: GazeSample,
) {
  const c = lm[eye.iris];
  const edge = lm[eye.irisRing[1]];
  if (!c || !edge) return;
  const cx = (c.x * frame[0] - box.x) * scale;
  const cy = (c.y * frame[1] - box.y) * scale;
  const r = Math.max(4, Math.hypot((edge.x - c.x) * frame[0], (edge.y - c.y) * frame[1]) * scale);

  ctx.strokeStyle = colors.crimson;
  ctx.fillStyle = colors.crimson;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
  ctx.stroke();

  // Gaze arrow from the existing combined gaze angles (ah to the image right, av downward).
  const k = outH * 0.03;
  let vx = sample.ah * k;
  let vy = sample.av * k;
  const len = Math.hypot(vx, vy);
  const maxLen = outH * 0.9;
  if (len > maxLen) {
    vx *= maxLen / len;
    vy *= maxLen / len;
  }
  if (Math.hypot(vx, vy) > 4) {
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
    ctx.lineTo(ex - 10 * Math.cos(a - 0.4), ey - 10 * Math.sin(a - 0.4));
    ctx.lineTo(ex - 10 * Math.cos(a + 0.4), ey - 10 * Math.sin(a + 0.4));
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Eye close-up for a flagged moment, cropped from the full-resolution frame (not the 640 px copy), scaled up,
 * with iris rings and a gaze arrow. The frame is read synchronously, before any await, so call it in the same
 * tick as annotateFrame. Returns null (never throws) when there is no usable eye box.
 */
export async function captureEyeCloseup(
  src: FrameSource,
  landmarks: Pt[] | null,
  sample: GazeSample | null,
): Promise<EyeImage | null> {
  const frame = frameSize(src);
  const box = eyeCropBox(landmarks, frame[0], frame[1], CLOSEUP_PADDING);
  if (!box || !landmarks) return null;
  const scale = Math.min(CLOSEUP_MAX_SCALE, CLOSEUP_WIDTH / box.w);
  const w = Math.max(1, Math.round(box.w * scale));
  const h = Math.max(1, Math.round(box.h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, w, h);
  if (sample) {
    drawIris(ctx, landmarks, RIGHT_EYE, box, scale, frame, h, sample);
    drawIris(ctx, landmarks, LEFT_EYE, box, scale, frame, h, sample);
  }
  const blob = await toJpeg(canvas, 0.82);
  canvas.width = canvas.height = 0;
  return blob ? { blob, width: w, height: h } : null;
}

/** Tiny (about 160 px wide) eye crop for the before / during / after strip. Same synchronous-read rule. */
export async function captureTinyEye(src: FrameSource, landmarks: Pt[] | null): Promise<EyeImage | null> {
  const frame = frameSize(src);
  const box = eyeCropBox(landmarks, frame[0], frame[1], TINY_PADDING);
  if (!box) return null;
  const scale = Math.min(4, TINY_WIDTH / box.w);
  const w = Math.max(1, Math.round(box.w * scale));
  const h = Math.max(1, Math.round(box.h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, w, h);
  const blob = await toJpeg(canvas, 0.6);
  canvas.width = canvas.height = 0;
  return blob ? { blob, width: w, height: h } : null;
}
