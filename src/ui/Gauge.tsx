import { uiColors as colors } from '../theme/tokens';
import type { Band } from './contract';

interface Props {
  /** Smoothed confidence 0..100. */
  value: number;
  band: Band;
  calibrating: boolean;
}

const BAND_LABEL: Record<Band, string> = { NORMAL: 'NORMAL', SUSPICIOUS: 'ELEVATED', ALERT: 'ALERT' };
const BAND_COLOR: Record<Band, string> = {
  NORMAL: colors.phosphor,
  SUSPICIOUS: colors.amber,
  ALERT: colors.crimson,
};

/** Point on the semicircle: 0 = left end, 100 = right end. */
function pt(v: number, r: number): [number, number] {
  const a = Math.PI * (1 - v / 100);
  return [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
}

function arc(from: number, to: number, r: number): string {
  const [x0, y0] = pt(from, r);
  const [x1, y1] = pt(to, r);
  return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
}

export function Gauge({ value, band, calibrating }: Props) {
  const v = Math.max(0, Math.min(100, value));
  const [nx, ny] = pt(v, 70);
  const color = calibrating ? colors['phosphor-dim'] : BAND_COLOR[band];
  const text = calibrating ? 'CALIBRATING' : `${Math.round(v)}% ${BAND_LABEL[band]}`;

  return (
    <section className="panel p-3" aria-label="Observation confidence gauge">
      <h2 className="font-display text-2xl text-phosphor glow">OBSERVATION CONFIDENCE</h2>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={calibrating ? undefined : Math.round(v)}
        aria-valuetext={text}
        aria-label="Observation confidence"
      >
        <svg viewBox="0 0 200 115" className="w-full" aria-hidden="true">
          <path d={arc(0, 40, 80)} stroke={colors.phosphor} strokeWidth="8" fill="none" opacity="0.55" />
          <path d={arc(40, 70, 80)} stroke={colors.amber} strokeWidth="8" fill="none" opacity="0.55" />
          <path d={arc(70, 100, 80)} stroke={colors.crimson} strokeWidth="8" fill="none" opacity="0.55" />
          {!calibrating && (
            <>
              <line x1="100" y1="100" x2={nx} y2={ny} stroke={color} strokeWidth="3" strokeLinecap="round" />
              <circle cx="100" cy="100" r="5" fill={color} />
            </>
          )}
          <text x="100" y="114" textAnchor="middle" fontSize="11" fill={color} fontFamily="monospace">
            {text}
          </text>
        </svg>
      </div>
      <p className="text-center text-xs text-ink/80">Signal agreement over recent observations, not gaze direction.</p>
    </section>
  );
}
