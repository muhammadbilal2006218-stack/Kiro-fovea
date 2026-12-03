import type { GazeSample } from '../detectors/types';
import { colors } from '../theme/tokens';
import type { Pt } from '../tracking/features';
import { LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';
import { closeupPadBelow, eyeCropBox, fitArrow, type Rect } from './eyeBox';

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
/** Degrees of gaze angle to arrow length, as a fraction of the crop height (not the padded height). */
const ARROW_PER_DEG = 0.03;
/** Room kept between the arrow tip and the image edge, enough for the arrow head. */
const ARROW_MARGIN = 12;

function frameSize(src: FrameSource): [number, number] {
  return src instanceof HTMLVideoElement ? [src.videoWidth, src.videoHeight] : [src.width, src.height];
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

interface Layout {
  /** Size of the cropped picture. */
  w: number;
  h: number;
  /** Height of the whole image: the crop plus the blank band below it. */
  totalH: number;
}

function drawIris(
  ctx: CanvasRenderingContext2D,
  lm: Pt[],
  eye: EyeDef,
  box: Rect,
  scale: number,
  frame: [number, number],
  layout: Layout,
  sample: GazeSample,
  frameMirrored: boolean,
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

  // Gaze arrow from the existing combined gaze angles (ah to the image right, av downward). It is shortened,
  // keeping its direction, so that the tip and head stay inside the image. The band below the crop gives a
  // downward arrow room to be drawn in full.
  const k = layout.h * ARROW_PER_DEG;
  const sourceAh = frameMirrored ? -sample.ah : sample.ah;
  const fit = fitArrow(cx, cy, sourceAh * k, sample.av * k, layout.w, layout.totalH, ARROW_MARGIN);
  const vx = fit.ex - cx;
  const vy = fit.ey - cy;
  if (Math.hypot(vx, vy) > 4) {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(fit.ex, fit.ey);
    ctx.stroke();
    const a = Math.atan2(vy, vx);
    ctx.beginPath();
    ctx.moveTo(fit.ex, fit.ey);
    ctx.lineTo(fit.ex - 10 * Math.cos(a - 0.4), fit.ey - 10 * Math.sin(a - 0.4));
    ctx.lineTo(fit.ex - 10 * Math.cos(a + 0.4), fit.ey - 10 * Math.sin(a + 0.4));
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Eye close-up for a flagged moment, cropped from the full-resolution frame (not the 640 px copy), scaled up,
 * with iris rings and a gaze arrow. A blank band is added below the crop so a downward arrow is drawn in full,
 * so the returned height is the crop plus that band. The frame is read synchronously, before any await, so call
 * it in the same tick as annotateFrame. Returns null (never throws) when there is no usable eye box.
 */
export async function captureEyeCloseup(
  src: FrameSource,
  landmarks: Pt[] | null,
  sample: GazeSample | null,
  frameMirrored = false,
): Promise<EyeImage | null> {
  const frame = frameSize(src);
  const box = eyeCropBox(landmarks, frame[0], frame[1], CLOSEUP_PADDING);
  if (!box || !landmarks) return null;
  const scale = Math.min(CLOSEUP_MAX_SCALE, CLOSEUP_WIDTH / box.w);
  const w = Math.max(1, Math.round(box.w * scale));
  const h = Math.max(1, Math.round(box.h * scale));
  const totalH = h + closeupPadBelow(h);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = colors.void;
  ctx.fillRect(0, 0, w, totalH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, w, h);
  if (sample) {
    const layout: Layout = { w, h, totalH };
    drawIris(ctx, landmarks, RIGHT_EYE, box, scale, frame, layout, sample, frameMirrored);
    drawIris(ctx, landmarks, LEFT_EYE, box, scale, frame, layout, sample, frameMirrored);
  }
  const blob = await toJpeg(canvas, 0.82);
  canvas.width = canvas.height = 0;
  return blob ? { blob, width: w, height: totalH } : null;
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
