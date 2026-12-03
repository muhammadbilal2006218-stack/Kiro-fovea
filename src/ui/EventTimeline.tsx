import { useEffect, useRef } from 'react';
import { formatClock } from '../evidence/annotate';
import { ALERT_LABEL } from '../evidence/labels';
import { readUiColors } from '../theme/tokens';
import type { Theme } from '../theme/theme';
import type { AlertType, TimelinePoint } from './contract';

export interface TimelineEvent {
  id: string;
  type: AlertType;
  /** Milliseconds since the session started. */
  tMs: number;
  confidence: number;
  manual: boolean;
}

interface Props {
  /** Live confidence samples (one per second, session time). Read on a timer, so React does not re-render. */
  getPoints: () => TimelinePoint[];
  events: TimelineEvent[];
  simulated: boolean;
  theme?: Theme;
  /** When given, each listed moment gets an Inspect button that passes its event id. */
  onSelect?: (eventId: string) => void;
}

const W = 900;
const H = 170;
const PAD = { l: 44, r: 12, t: 10, b: 24 };
/** The chart shows the whole session up to this long, then scrolls. */
const MAX_SPAN_MS = 5 * 60 * 1000;
const MIN_SPAN_MS = 60 * 1000;


/** Live confidence over time with flagged moments marked, plus the same moments as a text list. */
export function EventTimeline({ getPoints, events, simulated, onSelect, theme = 'dark' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const draw = () => {
      const colors = readUiColors(document.documentElement);
      const pts = getPoints();
      const evs = eventsRef.current;
      const lastT = Math.max(pts.length ? pts[pts.length - 1].tMs : 0, evs.length ? evs[evs.length - 1].tMs : 0);
      const end = Math.max(lastT, MIN_SPAN_MS);
      const start = Math.max(0, end - MAX_SPAN_MS);
      const span = end - start;
      const x = (t: number) => PAD.l + ((W - PAD.l - PAD.r) * (t - start)) / span;
      const y = (c: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - c / 100);

      ctx.fillStyle = colors.panel;
      ctx.fillRect(0, 0, W, H);

      const band = (from: number, to: number, color: string) => {
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = color;
        ctx.fillRect(PAD.l, y(to), W - PAD.l - PAD.r, y(from) - y(to));
        ctx.globalAlpha = 1;
      };
      band(0, 40, colors.phosphor);
      band(40, 70, colors.amber);
      band(70, 100, colors.crimson);

      ctx.font = '13px "IBM Plex Mono", monospace';
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors['phosphor-dim'];
      ctx.fillStyle = colors.ink;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      for (const c of [0, 25, 50, 75, 100]) {
        ctx.beginPath();
        ctx.moveTo(PAD.l, y(c));
        ctx.lineTo(W - PAD.r, y(c));
        ctx.stroke();
        ctx.fillText(`${c}%`, PAD.l - 6, y(c));
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= 5; i++) {
        const t = start + (span * i) / 5;
        ctx.fillText(formatClock(t), x(t), H - PAD.b + 6);
      }

      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = colors.crimson;
      ctx.beginPath();
      ctx.moveTo(PAD.l, y(75));
      ctx.lineTo(W - PAD.r, y(75));
      ctx.stroke();
      ctx.setLineDash([]);

      let drawn = 0;
      ctx.strokeStyle = colors.phosphor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const p of pts) {
        if (p.tMs < start) continue;
        if (drawn === 0) ctx.moveTo(x(p.tMs), y(p.confidence));
        else ctx.lineTo(x(p.tMs), y(p.confidence));
        drawn++;
      }
      ctx.stroke();
      if (drawn < 2) {
        ctx.fillStyle = colors.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WAITING FOR CONFIDENCE DATA (STARTS AFTER CALIBRATION)', W / 2, H / 2);
      }

      evs.forEach((e, i) => {
        if (e.tMs < start) return;
        const ex = x(e.tMs);
        ctx.strokeStyle = colors.crimson;
        ctx.fillStyle = colors.crimson;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex, PAD.t);
        ctx.lineTo(ex, H - PAD.b);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, y(e.confidence), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(String(i + 1), ex + 4, PAD.t);
      });
    };

    draw();
    const id = setInterval(draw, 1000);
    return () => clearInterval(id);
  }, [getPoints, theme]);

  return (
    <section className="panel p-3" aria-label="Event timeline">
      <h2 className="font-display text-2xl text-phosphor glow">EVENT TIMELINE</h2>
      {simulated && <p className="text-xs text-amber">SIMULATED DATA (DEMO MODE)</p>}
      <canvas
        ref={ref}
        width={W}
        height={H}
        className="mt-1 h-auto w-full"
        role="img"
        aria-label="Confidence over time, with flagged moments marked. The same moments are listed below."
      />
      <p className="mt-1 text-xs text-ink/80">
        Confidence over session time. Dashed line: the 75% alert threshold. Numbered red marks: flagged moments.
      </p>
      {events.length === 0 ? (
        <p className="mt-2 text-sm text-ink/80">No flagged moments yet.</p>
      ) : (
        <ol className="mt-2 grid gap-x-6 text-sm sm:grid-cols-2">
          {events.map((e, i) => (
            <li key={e.id} className="border-b border-phosphor-dim/40 py-1">
              <span className="text-ink/80">{i + 1}.</span> T+{formatClock(e.tMs)}{' '}
              <span className="text-crimson">{ALERT_LABEL[e.type]}</span> {e.confidence.toFixed(1)}%
              {e.manual ? <span className="text-amber"> (manual scenario)</span> : null}
              {onSelect ? (
                <button type="button" className="btn ml-2 px-2 py-0 text-xs" onClick={() => onSelect(e.id)}>
                  Inspect<span className="sr-only"> moment {i + 1}</span>
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
