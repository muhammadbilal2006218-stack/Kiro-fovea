import { useEffect, useRef } from 'react';
import type { GazeSample } from './contract';
import { readUiColors } from '../theme/tokens';
import type { Theme } from '../theme/theme';
import { useReducedMotion } from './useReducedMotion';

interface Props {
  /** Returns the live sample buffer. Read every frame so React does not re-render. */
  getSamples: () => GazeSample[];
  theme?: Theme;
}

const W = 720;
const H = 120;
const WINDOW_MS = 10000;
const RANGE_DEG = 40;

/** Scrolling EKG-style trace of horizontal (bright) and vertical (dim) gaze angle. */
export function EkgTrace({ getSamples, theme = 'dark' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = 0;
    // Reduced motion: redraw a still snapshot every 2 s instead of a continuous scroll.
    const interval = reduced ? 2000 : 33;

    const y = (deg: number) => H / 2 - (Math.max(-RANGE_DEG, Math.min(RANGE_DEG, deg)) / RANGE_DEG) * (H / 2 - 6);

    const draw = (now: number) => {
      const colors = readUiColors(document.documentElement);
      raf = requestAnimationFrame(draw);
      if (now - last < interval) return;
      last = now;

      ctx.fillStyle = colors.panel;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = colors['phosphor-dim'];
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      for (let i = 1; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo((W * i) / 10, 0);
        ctx.lineTo((W * i) / 10, H);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      for (const d of [14, -14]) {
        ctx.beginPath();
        ctx.moveTo(0, y(d));
        ctx.lineTo(W, y(d));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      const s = getSamples();
      if (s.length < 2) {
        ctx.fillStyle = colors['phosphor-dim'];
        ctx.font = '14px "IBM Plex Mono", monospace';
        ctx.fillText('NO GAZE DATA', 12, H / 2 - 8);
        return;
      }
      const end = s[s.length - 1].t;
      const x = (t: number) => W - ((end - t) / WINDOW_MS) * W;
      let i = s.length - 1;
      while (i > 0 && end - s[i - 1].t <= WINDOW_MS) i--;

      const line = (pick: (g: GazeSample) => number, color: string, width: number, glow: boolean) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.shadowColor = glow ? colors.phosphor : 'transparent';
        ctx.shadowBlur = glow ? 6 : 0;
        ctx.beginPath();
        for (let k = i; k < s.length; k++) {
          const px = x(s[k].t);
          const py = y(pick(s[k]));
          if (k === i) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      };
      line((g) => g.av, colors['phosphor-dim'], 1.5, false);
      line((g) => g.ah, colors.phosphor, 2, true);

      // Blinks as small crimson ticks.
      ctx.fillStyle = colors.crimson;
      for (let k = i; k < s.length; k++) if (s[k].blink) ctx.fillRect(x(s[k].t) - 1, H - 8, 2, 8);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getSamples, reduced, theme]);

  return (
    <section className="panel p-3" aria-label="Gaze trace">
      <h2 className="font-display text-2xl text-phosphor glow">GAZE TRACE</h2>
      <canvas
        ref={ref}
        width={W}
        height={H}
        className="mt-1 h-auto w-full"
        role="img"
        aria-label="Scrolling trace of horizontal and vertical gaze angle over the last 10 seconds"
      />
      <p className="mt-1 text-xs text-ink/80">
        Bright line: horizontal gaze. Dim line: vertical gaze. Dashed lines: off-screen limits. Red ticks: blinks.
        {reduced ? ' Reduced motion: updates every 2 s.' : ''}
      </p>
    </section>
  );
}
