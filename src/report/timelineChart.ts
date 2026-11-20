import { formatClock } from '../evidence/annotate';
import type { EvidenceEvent, TimelinePoint } from '../evidence/types';
import { colors } from '../theme/tokens';

const W = 1200;
const H = 400;
const PAD = { l: 60, r: 20, t: 20, b: 46 };

export const TIMELINE_ASPECT = H / W;

/** Draw confidence over time with band shading and flagged moments. Returns a PNG data URL. */
export function drawTimeline(timeline: TimelinePoint[], events: EvidenceEvent[], durationMs: number): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const total = Math.max(durationMs, timeline.length ? timeline[timeline.length - 1].tMs : 0, 1000);
  const x = (t: number) => PAD.l + ((W - PAD.l - PAD.r) * t) / total;
  const y = (c: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - c / 100);

  ctx.fillStyle = colors.panel;
  ctx.fillRect(0, 0, W, H);

  // Bands
  const band = (from: number, to: number, color: string) => {
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = color;
    ctx.fillRect(PAD.l, y(to), W - PAD.l - PAD.r, y(from) - y(to));
    ctx.globalAlpha = 1;
  };
  band(0, 40, colors.phosphor);
  band(40, 70, colors.amber);
  band(70, 100, colors.crimson);

  // Axes and labels
  ctx.font = '16px monospace';
  ctx.fillStyle = colors.ink;
  ctx.strokeStyle = colors['phosphor-dim'];
  ctx.lineWidth = 1;
  for (const c of [0, 25, 50, 75, 100]) {
    ctx.beginPath();
    ctx.moveTo(PAD.l, y(c));
    ctx.lineTo(W - PAD.r, y(c));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${c}%`, PAD.l - 8, y(c));
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const ticks = 6;
  for (let i = 0; i <= ticks; i++) {
    const t = (total * i) / ticks;
    ctx.fillText(formatClock(t), x(t), H - PAD.b + 10);
  }

  // Alert threshold
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = colors.crimson;
  ctx.beginPath();
  ctx.moveTo(PAD.l, y(75));
  ctx.lineTo(W - PAD.r, y(75));
  ctx.stroke();
  ctx.setLineDash([]);

  // Confidence line
  if (timeline.length > 1) {
    ctx.strokeStyle = colors.phosphor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    timeline.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(p.tMs), y(p.confidence));
      else ctx.lineTo(x(p.tMs), y(p.confidence));
    });
    ctx.stroke();
  } else {
    ctx.fillStyle = colors.ink;
    ctx.textAlign = 'center';
    ctx.fillText('NO CONFIDENCE DATA RECORDED', W / 2, H / 2);
  }

  // Flagged moments
  ctx.lineWidth = 2;
  events.forEach((e, i) => {
    const ex = x(e.tMs);
    ctx.strokeStyle = colors.crimson;
    ctx.beginPath();
    ctx.moveTo(ex, PAD.t);
    ctx.lineTo(ex, H - PAD.b);
    ctx.stroke();
    ctx.fillStyle = colors.crimson;
    ctx.beginPath();
    ctx.arc(ex, y(e.confidence), 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(i + 1), ex, PAD.t + 16);
  });

  return canvas.toDataURL('image/png');
}
