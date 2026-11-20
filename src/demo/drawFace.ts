import type { GazeSample } from '../detectors/types';
import { colors } from '../theme/tokens';
import type { Pt } from '../tracking/features';
import { LEFT_EYE, RIGHT_EYE, type EyeDef } from '../tracking/landmarks';

function eye(ctx: CanvasRenderingContext2D, lm: Pt[], e: EyeDef, w: number, h: number) {
  ctx.beginPath();
  e.contour.forEach((idx, i) => {
    const p = lm[idx];
    if (i === 0) ctx.moveTo(p.x * w, p.y * h);
    else ctx.lineTo(p.x * w, p.y * h);
  });
  ctx.closePath();
  ctx.fillStyle = colors.ink;
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;

  const c = lm[e.iris];
  const edge = lm[e.irisRing[1]];
  const r = Math.hypot((edge.x - c.x) * w, (edge.y - c.y) * h);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = colors['phosphor-dim'];
  ctx.beginPath();
  ctx.arc(c.x * w, c.y * h, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.void;
  ctx.beginPath();
  ctx.arc(c.x * w, c.y * h, r * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Stylized stand-in for a camera frame in Demo Mode. Clearly labeled as simulated. */
export function drawDemoFace(canvas: HTMLCanvasElement, lm: Pt[], _s: GazeSample): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = colors.panel;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = colors['phosphor-dim'];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.5, w * 0.17, h * 0.38, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.45, h * 0.7);
  ctx.quadraticCurveTo(w * 0.5, h * 0.73, w * 0.55, h * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.5);
  ctx.lineTo(w * 0.48, h * 0.6);
  ctx.lineTo(w * 0.52, h * 0.6);
  ctx.stroke();

  eye(ctx, lm, RIGHT_EYE, w, h);
  eye(ctx, lm, LEFT_EYE, w, h);

  ctx.fillStyle = colors.amber;
  ctx.font = '14px "IBM Plex Mono", monospace';
  ctx.fillText('SIMULATED SUBJECT (DEMO MODE)', 12, h - 12);
}
