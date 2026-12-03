import { colors } from '../theme/tokens';
import type { FaceBox } from '../capture/faceSelect';
import type { Pt } from './features';
import { LEFT_EYE, RIGHT_EYE, type EyeDef } from './landmarks';
import type { GazeSample } from '../detectors/types';

export interface OverlayInput {
  landmarks: Pt[] | null;
  sample: GazeSample | null;
  faceBoxes: FaceBox[];
  trackedIndex: number;
  locked: boolean;
  /** Horizontal sample values were normalized from mirrored source pixels. */
  frameMirrored?: boolean;
}

function drawEye(ctx: CanvasRenderingContext2D, lm: Pt[], eye: EyeDef, w: number, h: number): void {
  // Contour
  ctx.beginPath();
  eye.contour.forEach((idx, i) => {
    const p = lm[idx];
    if (i === 0) ctx.moveTo(p.x * w, p.y * h);
    else ctx.lineTo(p.x * w, p.y * h);
  });
  ctx.closePath();
  ctx.strokeStyle = colors['phosphor-dim'];
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Iris crosshair
  const c = lm[eye.iris];
  const cx = c.x * w;
  const cy = c.y * h;
  const edge = lm[eye.irisRing[1]];
  const r = Math.max(4, Math.hypot((edge.x - c.x) * w, (edge.y - c.y) * h));
  ctx.strokeStyle = colors.phosphor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.moveTo(cx - r * 1.8, cy);
  ctx.lineTo(cx + r * 1.8, cy);
  ctx.moveTo(cx, cy - r * 1.8);
  ctx.lineTo(cx, cy + r * 1.8);
  ctx.stroke();
}

/** Draw iris crosshairs, eye contours, gaze vector and face boxes. Coordinates are normalized. */
export function drawOverlay(canvas: HTMLCanvasElement, input: OverlayInput): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.shadowColor = colors.phosphor;
  ctx.shadowBlur = 6;

  // Face boxes (so the user can click to lock). Only show when more than one face is visible.
  if (input.faceBoxes.length > 1 || input.locked) {
    input.faceBoxes.forEach((b, i) => {
      const tracked = i === input.trackedIndex;
      ctx.strokeStyle = tracked ? colors.phosphor : colors['phosphor-dim'];
      ctx.setLineDash(tracked ? [] : [6, 4]);
      ctx.lineWidth = tracked ? 2 : 1;
      ctx.strokeRect(b.x * w, b.y * h, b.w * w, b.h * h);
      if (tracked) {
        ctx.setLineDash([]);
        ctx.fillStyle = colors.phosphor;
        ctx.font = '12px "IBM Plex Mono", monospace';
        ctx.fillText(input.locked ? 'SUBJECT LOCKED' : 'SUBJECT', b.x * w, Math.max(12, b.y * h - 6));
      }
    });
    ctx.setLineDash([]);
  }

  if (!input.landmarks || !input.sample) return;
  const lm = input.landmarks;
  drawEye(ctx, lm, RIGHT_EYE, w, h);
  drawEye(ctx, lm, LEFT_EYE, w, h);

  // Gaze vector from the midpoint between irises, length proportional to combined gaze angle.
  const a = lm[RIGHT_EYE.iris];
  const b = lm[LEFT_EYE.iris];
  const mx = ((a.x + b.x) / 2) * w;
  const my = ((a.y + b.y) / 2) * h;
  const scale = Math.min(w, h) * 0.006;
  const sourceAh = input.frameMirrored ? -input.sample.ah : input.sample.ah;
  const vx = sourceAh * scale;
  const vy = input.sample.av * scale;
  ctx.strokeStyle = colors.phosphor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + vx, my + vy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx + vx, my + vy, 3, 0, Math.PI * 2);
  ctx.fillStyle = colors.phosphor;
  ctx.fill();
}
